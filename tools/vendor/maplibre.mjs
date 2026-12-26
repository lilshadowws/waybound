// Makes vendor/maplibre-gl.js: the original from npm with Waybound's three changes to the pattern shaders.
//
//   npm pack maplibre-gl@5.24.2 && tar xzf maplibre-gl-5.24.2.tgz      (in an empty folder)
//   node tools/maplibre/patch.mjs <that folder>/package                 then: node tools/vendor.mjs --write
//
// 1. Full float precision: phones otherwise compute texture coordinates in half precision and windows wobble at close zoom.
// 2. Building patterns have a fixed size on the ground (texel = 1 CSS px at zoom 19) instead of a fixed size in screen
//    pixels within a zoom level, so windows keep their size and place at every zoom.
// 3. wbAA averages several texture samples along the slant: map textures have no mipmaps, and thin lines otherwise shimmer
//    on walls seen at a grazing angle. Far away they fade to the average of 16 spread-out samples.
// Every change has to be found exactly as often as expected; a new MapLibre that moved something stops here.
import fs from 'node:fs';
import path from 'node:path';

const swap = (s, from, to, times = 1) => {
  const n = s.split(from).length - 1;
  if (n !== times) throw new Error(`found ${n} times instead of ${times}: ${from.slice(0, 90)}`);
  return s.replaceAll(from, () => to);
};
const wbAA = (n, m) => `vec4 wbAA(vec2 vp,vec2 tl,vec2 br){vec2 sz=br-tl;vec2 dx=dFdx(vp);vec2 dy=dFdy(vp);float lx=length(dx*sz);float ly=length(dy*sz);vec2 ma=lx>ly?dx:dy;vec2 mi=lx>ly?dy:dx;float l1=max(lx,ly);float l2=min(lx,ly);vec2 a=tl/u_texsize;vec2 b=br/u_texsize;if(l1<=1.0){return textureLod(u_image,mix(a,b,mod(vp,1.0)),0.0);}`
  + `float n=min(ceil(l1/2.0),${n}.0);float m=min(ceil(l2/2.0),${m}.0);vec4 c=vec4(0.0);for(float j=0.0;j<${m}.0;j+=1.0){if(j>=m){break;}for(float i=0.0;i<${n}.0;i+=1.0){if(i>=n){break;}vec2 q=vp+ma*((i+0.5)/n-0.5)+mi*((j+0.5)/m-0.5);c+=textureLod(u_image,mix(a,b,mod(q,1.0)),0.0);}}vec4 r=c/(n*m);float t=smoothstep(3.0,6.0,max(l1/n,l2/m));`
  + 'if(t>0.0){vec4 e=vec4(0.0);for(float j=0.0;j<4.0;j+=1.0){for(float i=0.0;i<4.0;i+=1.0){e+=textureLod(u_image,mix(a,b,fract((i*4.0+j+0.5)*vec2(0.754878,0.56984))),0.0);}}r=mix(r,e/16.0,t);}return r;}\\n';

// One shader, `name:Xx("fragment","vertex")`, by its name
function shader(s, name, change) {
  const found = [...s.matchAll(new RegExp(`,${name}:\\w+\\("`, 'g'))];
  if (found.length !== 1) throw new Error(`${found.length} shaders called ${name}`);
  const at = found[0].index, end = s.indexOf('"),', at);
  return s.slice(0, at) + change(s.slice(at, end)) + s.slice(end);
}
function sharp(s) { // both pattern shaders
  s = swap(s, 'define lowp vec4 pattern_from', 'define highp vec4 pattern_from', 2);
  s = swap(s, 'define lowp vec4 pattern_to', 'define highp vec4 pattern_to', 2);
  s = swap(s, 'initialize mediump vec4 pattern_from', 'initialize highp vec4 pattern_from', 2);
  s = swap(s, 'initialize mediump vec4 pattern_to', 'initialize highp vec4 pattern_to', 2);
  s = swap(s, 'vec4 color1=texture(u_image,pos);', 'vec4 color1=wbAA(v_pos_a,pattern_tl_a,pattern_br_a);');
  return swap(s, 'vec4 color2=texture(u_image,pos2);', 'vec4 color2=u_fade>0.001?wbAA(v_pos_b,pattern_tl_b,pattern_br_b):color1;');
}
const before = (s, main, add) => { const at = s.indexOf(main); if (at < 0) throw new Error('no ' + main); return s.slice(0, at) + add + s.slice(at); }; // the fragment shader comes first

export function patch(s) {
  s = shader(s, 'fillPattern', (x) => before(sharp(x), 'void main() {', wbAA(8, 2)));
  s = shader(s, 'fillExtrusionPattern', (x) => before(sharp(x), 'void main() {', wbAA(10, 3)).replace('("', () => '("#ifdef GL_ES\\nprecision highp float;\\n#endif\\n'));
  // The size of a pattern: a fourth argument fixes the zoom it is meant for, and then nothing is scaled or faded
  const size = /function (\w+)\((\w+),(\w+),(\w+)\)\{const (\w+)=1\/([\w.]+)\(\4,1,\3\.transform\.tileZoom\),(\w+=Math\.pow\(2,\4\.tileID\.overscaledZ\),\w+=\4\.tileSize\*Math\.pow\(2,)\3\.transform\.tileZoom(\)[^{}]*\{u_image:0,u_texsize:\4\.imageAtlasTexture\.size,u_scale:\[\5,)\2\.fromScale,\2\.toScale\],u_fade:\2\.t,/g;
  const found = [...s.matchAll(size)];
  if (found.length !== 1) throw new Error(`the size of the patterns: found ${found.length} times`);
  const [all, fn, c, map, tile, scale, px, a, b] = found[0];
  s = swap(s, all, `function ${fn}(${c},${map},${tile},Z){const Q=Z||${map}.transform.tileZoom,${scale}=1/${px}(${tile},1,Q),${a}Q${b}Z?1:${c}.fromScale,Z?1:${c}.toScale],u_fade:Z?0:${c}.t,`);
  const call = [...s.matchAll(new RegExp(`${fn.replace('$', '\\$')}\\((\\w+,\\w+,\\w+)\\),\\{u_height_factor:`, 'g'))];
  if (call.length !== 1) throw new Error(`the walls: found ${call.length} times`);
  return swap(s, call[0][0], `${fn}(${call[0][1]},19),{u_height_factor:`);
}

if (process.argv[1] === import.meta.filename) {
  const from = process.argv[2], to = process.argv[3] || path.resolve(import.meta.dirname, '../../vendor');
  if (!from) { console.error('usage: node tools/maplibre/patch.mjs <package folder> [where to]'); process.exit(1); }
  const { version } = JSON.parse(fs.readFileSync(path.join(from, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(to, 'maplibre-gl.js'), patch(fs.readFileSync(path.join(from, 'dist/maplibre-gl.js'), 'utf8')));
  fs.copyFileSync(path.join(from, 'dist/maplibre-gl.css'), path.join(to, 'maplibre-gl.css'));
  console.log(`MapLibre ${version} with Waybound's pattern shaders`);
}
