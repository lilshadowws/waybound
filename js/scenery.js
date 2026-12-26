// The 3D scenery on the map: sloped roofs, trees, street lamps and the small
// things of each game world, with building shadows by day and pools of light at
// night. Two custom map layers share this module's own small renderer:
//   wb-shade  flat on the ground: shadows and light, drawn once per frame into
//             a half-size picture so overlapping shadows never add up
//   wb-scene  solid geometry, hidden correctly behind and in front of buildings
// js/blocks.js hands over the buildings of each tile; populate() decides where
// trees and lamps stand from the roads, parks and woods around you. Positions
// come from a grid fixed to the world, so every player sees the same trees.
import { Mesh, STRIDE, MAT_KEYS, matIndex } from './mesh.js';
import { PROPS, WORLD, LIGHTS } from './props.js';
import { worldOf } from './worldmats.js';
import { plainRoof } from './roofs.js';
import { STUD_R, STUD_H } from './brickroof.js';
import { roadMetres } from './roads.js';
import earcut from '../vendor/earcut.js';

const EARTH = 40075016.686;
const MIN_ZOOM = 14.4, PROP_ZOOM = 15.4, ROOF_ZOOM = 15.3;
const MAX_PROPS = 1100;
// Buildings are kept in cells of CELL metres. The cells nearest the view get full roofs, shadows and
// light, up to NEAR_MAX buildings; all others a plain roof in the right colour, which costs little.
const CELL = 220, NEAR_MAX = 1500;

const mercX = (lon) => (lon + 180) / 360;
const mercY = (lat) => { const r = (lat * Math.PI) / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
const latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

const VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in vec3 aMat;
layout(location=4) in vec4 iPos; layout(location=5) in vec2 iRot;
uniform mat4 uM; uniform float uInst; uniform vec4 uMat[${MAT_KEYS.length}],uStud;
out vec3 vN; out vec2 vUv; out vec3 vC; flat out float vS;
void main(){ vec3 p=aPos,n=aNor; float t=aMat.y/128.0,mi=aMat.x;
 if(uInst>1.5){ mi=iRot.x; t*=iRot.y; float f=1.0-smoothstep(0.7,1.0,distance(iPos.xy,uStud.xy)/uStud.z); p=vec3(p.xy*iPos.w,p.z*iPos.w*f*uStud.w-0.02)+iPos.xyz; }
 else if(uInst>0.5){ float c=cos(iRot.x),s=sin(iRot.x); p=vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z)*iPos.w+iPos.xyz; n=vec3(n.x*c-n.y*s,n.x*s+n.y*c,n.z); t*=iRot.y; }
 vec4 m=uMat[int(mi+0.5)]; vC=m.rgb*t; vS=aMat.z>0.5?aMat.z-1.0:m.a; vN=n; vUv=aUv; gl_Position=uM*vec4(p,1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vN; in vec2 vUv; in vec3 vC; flat in float vS;
uniform vec3 uSun; uniform float uNight,uFade; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing&&n.z<-0.2) n=-n; int s=int(vS+0.5); vec3 c=vC; vec2 u=vUv; vec2 w=fwidth(u); float px=max(w.x,w.y);
 float d=max(dot(n,uSun),0.0); vec3 sunC=mix(vec3(1.0,0.95,0.86),vec3(0.55,0.65,0.95),uNight);
 vec3 L=mix(vec3(0.60,0.64,0.72),vec3(0.66,0.69,0.78),uNight)*(0.80+0.18*n.z)+sunC*d*0.46;
 if(s==5){ o=vec4(c*uFade,uFade); return; }
 float k=1.0;
 if(s==1){ float f=1.0-smoothstep(0.08,0.3,px); float r=floor(u.y/0.36); float x=abs(fract(u.x/0.3+0.5*mod(r,2.0))-0.5)*2.0; float y=fract(u.y/0.36); k=mix(1.0,(0.78+0.34*sqrt(max(1.0-x*x,0.0)))*(y<0.16?0.7:1.0)*(0.92+0.16*h(vec2(floor(u.x/0.3+0.5*mod(r,2.0)),r))),f); }
 else if(s==2||s==3){ float a=s==2?0.42:0.34,b=s==2?0.3:0.26; float f=1.0-smoothstep(0.08,0.32,px); float r=floor(u.y/b); float q=u.x/a+0.5*mod(r,2.0); float y=fract(u.y/b); k=mix(1.0,(y<0.18?0.68:1.0)*(fract(q)<0.08?0.76:1.0)*(0.84+0.32*h(vec2(floor(q),r))),f); }
 else if(s==4){ float f=1.0-smoothstep(0.1,0.4,px); k=mix(1.0,fract(u.x/0.6)<0.12?0.74:(fract(u.x/0.6)<0.22?1.14:1.0),f); }
 else if(s==6){ float f=1.0-smoothstep(0.1,0.45,px); k=mix(1.0,0.78+0.44*h(floor(u*3.2)),f)*(0.8+0.28*n.z); }
 else if(s==7){ float f=1.0-smoothstep(0.1,0.4,px); k=mix(1.0,0.9+0.2*h(floor(u*4.0)),f); vec2 g=abs(fract(u/4.0)-0.5); k*=mix(1.0,max(g.x,g.y)>0.485?0.86:1.0,1.0-smoothstep(0.1,0.5,px)); }
 else if(s==8){ vec2 g=floor(u/0.6); float a=mod(g.x+g.y,2.0); c=mix(c,vec3(0.09)*mix(1.0,0.6,uNight),a*(1.0-smoothstep(0.3,1.2,px))*0.92); }
 else if(s==9){ float f=1.0-smoothstep(0.12,0.5,px); float r=floor(u.y/0.5); float q=u.x/0.9+0.5*mod(r,2.0); k=mix(1.0,(fract(u.y/0.5)<0.09||fract(q)<0.06?0.72:1.0)*(0.88+0.24*h(vec2(floor(q),r))),f); }
 else if(s==10){ vec2 g=floor(u/vec2(0.55,0.62)); float a=h(g+floor(c.rg*7.0)); vec3 k2=mix(c,mix(c.gbr,c.brg,step(0.5,a)),step(0.45,a)); float e=step(0.12,fract(u.x/0.55))*step(0.22,fract(u.y/0.62)); c=mix(c*0.28,k2,e*step(0.25,a)); if(uNight>0.5){ o=vec4(c*1.05*uFade,uFade); return; } }
 else if(s==11){ vec2 g=u/1.5; vec2 q=fract(g)-0.5; float r=length(q-0.22*(vec2(h(floor(g)),h(floor(g)+7.0))-0.5)); k=mix(1.0,1.18,(1.0-smoothstep(0.2,0.24,r))*(1.0-smoothstep(0.2,0.7,px))); }
 else if(s==12){ vec2 g=abs(fract(u/1.4)-0.5); float e=smoothstep(0.5-0.05-px/1.4,0.5,max(g.x,g.y)); c=mix(c,c*1.9+0.06,e*(1.0-smoothstep(0.3,1.4,px)*0.7)); L=mix(L,vec3(1.0),0.5); }
 else if(s==13){ float f=1.0-smoothstep(0.05,0.2,px); float r=floor(u.y/0.2); float q=u.x/0.45+0.5*mod(r,2.0); k=mix(1.0,(fract(u.y/0.2)<0.14||fract(q)<0.08?1.22:1.0)*(0.86+0.24*h(vec2(floor(q),r))),f); }
 // Bricks: u and v in studs. Painted studs, plates of 2 x 4 laid in bond, the joints of slopes and walls.
 else if(s==14||s==17){ vec2 g=s==14?u:vec2(u.x+0.5,u.y); float f=1.0-smoothstep(0.22,0.7,px); vec2 q=fract(g)-0.5; k=mix(1.03,length(q)<0.3?1.12:(length(q-vec2(0.08,-0.1))<0.33?0.7:1.0),f);
  vec2 b=s==14?vec2(g.x/4.0+0.5*mod(floor(g.y/2.0),2.0),g.y/2.0):vec2(g.x/2.0,0.5); vec2 e=min(fract(b),1.0-fract(b))*(s==14?vec2(4.0,2.0):vec2(2.0,1.0)); float a=max(0.035,px*0.6); k*=mix(1.0,0.74,(1.0-smoothstep(a*0.6,a*1.4,min(e.x,e.y)))*(1.0-smoothstep(0.12,0.45,px))); k*=1.0+0.05*(h(floor(b))-0.5); }
 else if(s==15){ float q=u.x/2.0; float e=min(fract(q),1.0-fract(q))*2.0,a=max(0.03,px*0.6); k=mix(1.0,0.7,(1.0-smoothstep(a*0.6,a*1.4,e))*(1.0-smoothstep(0.12,0.5,px)))*(1.0+0.07*(h(vec2(floor(q),3.0))-0.5)); }
 else if(s==16){ float r=floor(u.y/1.2+0.001); float q=u.x/2.0+0.5*mod(r,2.0); vec2 e=vec2(min(fract(q),1.0-fract(q))*2.0,abs(fract(u.y/1.2+0.5)-0.5)*1.2); float a=max(0.03,px*0.6); k=mix(1.0,0.72,(1.0-smoothstep(a*0.6,a*1.4,min(e.x,e.y)))*(1.0-smoothstep(0.12,0.45,px)))*(1.0+0.06*(h(vec2(floor(q),r))-0.5)); }
 o=vec4(c*k*L*uFade,uFade); }`;
// Ground pass. aV: x y (metres), height or kind, colour index; three programs in one by uMode.
const GVS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec4 aV; layout(location=1) in vec4 iP;
uniform mat4 uM; uniform int uMode; uniform vec2 uSh; uniform vec3 uCol[8]; out vec2 q; out vec4 c;
void main(){ vec2 p=aV.xy; q=vec2(0.0); c=vec4(0.0,0.0,0.0,1.0);
 if(uMode==0){ p+=uSh*aV.z; }
 else if(uMode==1){ c=vec4(uCol[int(aV.w+0.5)]*aV.z,0.0); }
 else { q=aV.xy; vec2 d=normalize(uSh+1e-6); if(uMode==2){ float len=iP.z*length(uSh)*0.5; p=iP.xy+uSh*iP.z*0.5+d*q.x*(len+iP.w)+vec2(-d.y,d.x)*q.y*iP.w; } else { p=iP.xy+q*iP.z; c=vec4(uCol[int(iP.w+0.5)],0.0); } }
 gl_Position=uM*vec4(p,0.0,1.0); }`;
const GFS = `#version 300 es
precision highp float; precision highp int; in vec2 q; in vec4 c; uniform int uMode; out vec4 o;
void main(){ if(uMode==0){ o=vec4(0.0,0.0,0.0,1.0); } else if(uMode==1){ o=c; } else { float r=length(q); float a=1.0-smoothstep(uMode==2?0.55:0.0,1.0,r); if(uMode==3) a=a*a*(3.0-2.0*a); o=c*a; } }`;
const CVS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const CFS = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec2 uS; uniform vec4 uK; out vec4 o;
void main(){ vec2 t=gl_FragCoord.xy/uS; vec2 e=0.75/vec2(textureSize(uT,0)); vec4 m=(texture(uT,t+e)+texture(uT,t-e)+texture(uT,t+vec2(e.x,-e.y))+texture(uT,t+vec2(-e.x,e.y)))*0.25; vec3 g=m.rgb*uK.y; g=g/(1.0+0.55*max(g.r,max(g.g,g.b))); o=vec4(g,m.a*uK.x)*uK.z; }`;

const HOUSE_COLS = 4; // light colours 0-3 come from houses, 4-7 from lamps and signs
const LIGHT_COL = { lampNeon: 4, beacon: 4, holoAd: 5, vending: 6, neonSign: 5, prizeBox: 7, holoTree: 6, gold: 7, crystal: 6, pylon: 6 };
const LIGHT_MATS = ['lamp', 'glow', 'glowb', 'glowc'];
const ARM = { lampModern: 1, lampNeon: 1, signal: -1 }; // lamps with an arm: it reaches over the road
const BLOB = { lampModern: 0.25, telegraph: 0.3, flags: 0.4 }; // width of a thing's shadow in metres, default by size

// Calls slow() when this phone cannot keep up: the usual wait for a picture is over 34 ms (fewer than about 30 a
// second), over 90 pictures or 6 seconds. One long wait (something loading, the app in the background) says nothing.
export function createJudge(slow) {
  const waits = []; let sum = 0;
  return (ms) => {
    if (!(ms > 0) || ms > 1500) return;
    waits.push(ms); sum += ms; if (waits.length < 90 && (waits.length < 12 || sum < 6000)) return;
    const mid = waits.sort((a, b) => a - b)[waits.length >> 1]; waits.length = 0; sum = 0;
    if (mid > 34) slow();
  };
}

export function createScenery(map, getLook) {
  const chunks = new Map(); // tile -> { items, cells, caps }
  let O = null; // everything is stored in metres around this origin
  let R = null; // GL resources
  let world = null, worldKey = '';
  let props = null; // { list per kind, lights, blobs }
  let placed = '';
  const extents = {};
  for (const [k, m] of Object.entries(PROPS)) { let r = 0, h = 0; for (let i = 0; i < m.v.length; i += STRIDE) { r = Math.max(r, Math.hypot(m.v[i], m.v[i + 1])); h = Math.max(h, m.v[i + 2]); } extents[k] = { r, h }; }

  const themeOf = () => { try { return /-night$/.test(map.getStyle().name) ? 'night' : 'day'; } catch { return 'day'; } };

  // ---- GL ------------------------------------------------------------------------
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || 'link');
    return new Proxy({ p }, { get: (o, k) => (k === 'p' ? o.p : k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) });
  }
  function setup(gl) {
    if (R && R.gl === gl && gl.isProgram(R.solid.p)) return;
    studded = null; R = { gl, solid: program(gl, VS, FS), ground: program(gl, GVS, GFS), comp: program(gl, CVS, CFS), empty: gl.createVertexArray(), tex: null, fbo: null, tw: 0, th: 0, prop: {} };
    for (const [k, m] of Object.entries(PROPS)) R.prop[k] = { vbo: upload(gl, solidBytes([m], null)), n: m.count, inst: gl.createBuffer(), count: 0, vao: null };
    R.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0, -1, -1, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0]), gl.STATIC_DRAW);
    R.blob = gl.createBuffer(); R.light = gl.createBuffer(); R.blobN = R.lightN = 0;
    for (const c of chunks.values()) { c.gpu = null; for (const q of c.cells) q.near = null; }
    if (props) props.dirty = true;
  }
  const upload = (gl, bytes) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW); return b; };
  // Packs meshes: position 3f, normal 3 bytes, uv 2f, material, tint and pattern 3 bytes: 28 bytes a vertex.
  const VB = 28;
  function solidBytes(meshes, shift) {
    const n = meshes.reduce((s, m) => s + m.count, 0), buf = new ArrayBuffer(n * VB), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    let o = 0;
    meshes.forEach((m, k) => {
      const v = m.v, s = shift ? shift[k] : null;
      for (let i = 0; i < v.length; i += STRIDE, o += VB) {
        const q = o >> 2;
        f[q] = v[i] * (s ? s[2] : 1) + (s ? s[0] : 0); f[q + 1] = v[i + 1] * (s ? s[3] : 1) + (s ? s[1] : 0); f[q + 2] = v[i + 2];
        b[o + 12] = v[i + 3] * 127; b[o + 13] = v[i + 4] * 127; b[o + 14] = v[i + 5] * 127;
        f[q + 4] = v[i + 6]; f[q + 5] = v[i + 7];
        u[o + 24] = v[i + 8] & 255; u[o + 25] = Math.min(255, v[i + 9] * 128); u[o + 26] = v[i + 8] >> 8;
      }
    });
    return buf;
  }
  function solidVao(gl, vbo, inst) {
    const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VB, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, VB, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, VB, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.UNSIGNED_BYTE, false, VB, 24);
    if (inst) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (const [l, n, off] of [[4, 4, 0], [5, 2, 16]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 24, off); gl.vertexAttribDivisor(l, 1); } }
    gl.bindVertexArray(null);
    return a;
  }
  function groundVao(gl, vbo, inst) {
    const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    if (inst) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(1, 1); }
    gl.bindVertexArray(null); return a;
  }
  const free = (g) => { if (!g || !R) return; for (const b of g.buf) R.gl.deleteBuffer(b); for (const v of g.vao) R.gl.deleteVertexArray(v); };

  // Camera matrix for metres around an origin (mercator x, y; metres per unit).
  function matrix(main, o) {
    const m = new Float32Array(16), k = o.k;
    for (let i = 0; i < 4; i++) { m[i] = main[i] * k; m[4 + i] = -main[4 + i] * k; m[8 + i] = main[8 + i] * k; m[12 + i] = main[i] * o.x + main[4 + i] * o.y + main[12 + i]; }
    return m;
  }
  const originAt = (x, y) => { const lat = latOf(y); return { x, y, k: 1 / (EARTH * Math.cos((lat * Math.PI) / 180)) }; };

  function refreshWorld() { const key = getLook() + themeOf(); if (key !== worldKey) { worldKey = key; world = worldOf(getLook(), themeOf()); } return world; }
  const mainOf = (args) => (args && args.defaultProjectionData ? args.defaultProjectionData.mainMatrix : args);
  const usable = () => map.getZoom() >= MIN_ZOOM && world && O && (chunks.size || props);

  // Flat roofs of a whole tile, cell after cell.
  function capsGpu(gl, c) {
    if (c.gpu) return c.gpu;
    const n = c.cells.reduce((k, q) => k + q.capN, 0), g = { buf: [], vao: [] };
    const buf = new ArrayBuffer(n * VB), f = new Float32Array(buf), u = new Uint8Array(buf);
    let o = 0;
    for (const q of c.cells) {
      q.cap0 = o / VB;
      for (const it of q.items) if (it.mat >= 0) for (const i of it.tris) { const x = it.flat[i * 2], y = it.flat[i * 2 + 1], w = o >> 2; f[w] = x; f[w + 1] = y; f[w + 2] = it.top + 0.06 + it.h * 0.12; u[o + 14] = 127; f[w + 4] = x - q.x; f[w + 5] = y - q.y; u[o + 24] = it.mat; u[o + 25] = 106 + it.h * 36; o += VB; }
    }
    const v = upload(gl, buf); g.buf.push(v); g.caps = solidVao(gl, v, null); g.vao.push(g.caps);
    c.gpu = g; return g;
  }
  // For row houses: a test whether a place (in the metres of building `me`) lies in another house about as high.
  const DOOR = 24;
  function doorAt(ch, me) {
    if (!ch.doors) {
      ch.doors = new Map();
      for (const q of ch.cells) for (const it of q.items) {
        const b = it.box = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of it.rings[0]) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
        for (let i = Math.floor(b[0] / DOOR); i <= Math.floor(b[2] / DOOR); i++) for (let j = Math.floor(b[1] / DOOR); j <= Math.floor(b[3] / DOOR); j++) { const k = i + ',' + j, l = ch.doors.get(k); if (l) l.push(it); else ch.doors.set(k, [it]); }
      }
    }
    return (mx, my) => {
      const x = me.at[0] + mx * me.at[2], y = me.at[1] + my * me.at[3];
      for (const it of ch.doors.get(Math.floor(x / DOOR) + ',' + Math.floor(y / DOOR)) || []) {
        if (it === me || it.top < me.top - 3 || it.base > me.top || x < it.box[0] || x > it.box[2] || y < it.box[1] || y > it.box[3]) continue;
        let inn = false; for (const r of it.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inn = !inn;
        if (inn) return true;
      }
      return false;
    };
  }
  // Full detail of one cell: roofs, the shadows and the light round its buildings.
  function buildNear(gl, q, ch) {
    const meshes = [], shifts = [], pr = [], rows = [], shadow = [], halo = [];
    q.items.forEach((it, n) => {
      const r = it.made.roof && it.made.roof(getLook() === 'lego' ? doorAt(ch, it) : undefined);
      if (r) { if (r.mesh.count) { meshes.push(r.mesh); shifts.push(it.at); } for (const [k, px, py, z, a, s] of r.props) pr.push([k, it.at[0] + px * it.at[2], it.at[1] + py * it.at[3], z, s, a]); for (const [px, py, dx, dy, k, z, mat, t] of r.rows) rows.push(it.at[0] + px * it.at[2], it.at[1] + py * it.at[3], dx * it.at[2], dy * it.at[3], k, z, matIndex(mat), t); }
      if (it.base > 4) return;
      const H = it.top;
      for (const i of it.tris) shadow.push(it.flat[i * 2], it.flat[i * 2 + 1], H, 0);
      const col = (n * 7 + it.tris.length) % HOUSE_COLS, reach = 7;
      it.rings.forEach((g, k) => {
        for (let i = 0; i < g.length; i++) {
          const a = g[i], b = g[(i + 1) % g.length]; shadow.push(...a, 0, 0, ...b, 0, 0, ...b, H, 0, ...a, 0, 0, ...b, H, 0, ...a, H, 0);
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (k || l < 2) continue;
          const nx = ((b[1] - a[1]) / l) * reach, ny = (-(b[0] - a[0]) / l) * reach; // light falls out of the front
          halo.push(...a, 1, col, ...b, 1, col, b[0] + nx, b[1] + ny, 0, col, ...a, 1, col, b[0] + nx, b[1] + ny, 0, col, a[0] + nx, a[1] + ny, 0, col);
        }
      });
    });
    const solid = solidBytes(meshes, shifts), g = { buf: [upload(gl, solid), upload(gl, new Float32Array(shadow)), upload(gl, new Float32Array(halo))], vao: [], n: solid.byteLength / VB, shadowN: shadow.length / 4, haloN: halo.length / 4, props: pr, rows };
    g.solid = solidVao(gl, g.buf[0], null); g.shadow = groundVao(gl, g.buf[1]); g.halo = groundVao(gl, g.buf[2]); g.vao.push(g.solid, g.shadow, g.halo);
    return g;
  }
  // Decides which cells are near and builds what is missing, a few milliseconds at a time.
  let refining = 0, spent = 0;
  function refine() {
    if (!R || !O || !world || map.getZoom() < MIN_ZOOM - 0.4) return;
    const c = map.getCenter(), b = (map.getBearing() * Math.PI) / 180, ahead = Math.min(500, (40000 / 2 ** (map.getZoom() - 8)) * (map.getPitch() / 60));
    const x = (mercX(c.lng) - O.x) / O.k + Math.sin(b) * ahead, y = (O.y - mercY(c.lat)) / O.k + Math.cos(b) * ahead;
    const all = []; for (const ch of chunks.values()) for (const q of ch.cells) all.push([Math.hypot(q.x - x, q.y - y), q, ch]);
    all.sort((p, r) => p[0] - r[0]);
    const t0 = performance.now(); let n = 0, changed = false, more = false;
    for (const [d, q, ch] of all) {
      n += q.items.length;
      const near = d < 1500 && (n <= nearMax() || d < CELL);
      if (near && !q.near) { if (performance.now() - t0 > 9) { more = true; continue; } const t = performance.now(); q.near = buildNear(R.gl, q, ch); spent += performance.now() - t; changed = true; }
      else if (!near && q.near && n > nearMax() * 1.35) { free(q.near); q.near = null; changed = true; }
    }
    if (changed) { if (!more || performance.now() - studT > 300) studded = null; roofProps(); map.triggerRepaint(); }
    if (more && !refining) refining = setTimeout(() => { refining = 0; refine(); }, 24);
  }
  function roofProps() { // dormers, chimneys, tanks... of every near roof, as one instance list per thing
    const list = {}; for (const ch of chunks.values()) for (const q of ch.cells) if (q.near) for (const [k, x, y, z, s, a] of q.near.props) (list[k] = list[k] || []).push(x, y, z, s, a, 1);
    const gl = R.gl;
    for (const [k, r] of Object.entries(R.prop)) { const a = list[k]; r.roofN = a ? a.length / 6 : 0; if (!a) continue; r.roof = r.roof || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, r.roof); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW); r.roofVao = r.roofVao || solidVao(gl, r.vbo, r.roof); }
  }
  // Brick Town: the studs of the roofs around you as real little cylinders, exactly on the painted ones.
  let studded = null, studT = 0; // where and when the list was made
  function studs(gl, x, y, r, max) {
    if (!R.stud) { const m = new Mesh().tube(0, 0, 0, STUD_R, STUD_R, STUD_H, 'white', 8, false).tint(1.1); m.tube(0, 0, STUD_H - 0.001, STUD_R, STUD_R, 0.001, 'white', 8); m.v.splice(8 * 6 * STRIDE, 8 * 6 * STRIDE); R.stud = { n: m.count, vbo: upload(gl, solidBytes([m], null)), inst: gl.createBuffer(), count: 0 }; R.stud.vao = solidVao(gl, R.stud.vbo, R.stud.inst); }
    if (studded && studded.r === r && Math.hypot(studded.x - x, studded.y - y) < r * 0.3) return studded;
    const wide = r * 1.3, cells = [], a = [];
    for (const ch of chunks.values()) for (const q of ch.cells) if (q.near && q.near.rows.length) { const d = Math.hypot(q.x - x, q.y - y); if (d < q.r + wide) cells.push([d, q.near.rows]); }
    cells.sort((p, q) => p[0] - q[0]);
    let far = wide;
    for (const [, w] of cells) for (let i = 0; i < w.length; i += 8) {
      const dx = w[i + 2], dy = w[i + 3], n = w[i + 4], px = w[i] - x, py = w[i + 1] - y, l = dx * dx + dy * dy;
      // the part of the row inside the circle
      const mid = -(px * dx + py * dy) / l, off = px * px + py * py - mid * mid * l, half = far * far - off; if (half <= 0) continue;
      const s = Math.sqrt(half / l), i0 = Math.max(0, Math.ceil(mid - s)), i1 = Math.min(n - 1, Math.floor(mid + s)), p = Math.sqrt(l);
      for (let k = i0; k <= i1; k++) a.push(w[i] + dx * k, w[i + 1] + dy * k, w[i + 5], p, w[i + 6], w[i + 7]);
    }
    let data = new Float32Array(a), n = a.length / 6, reach = r;
    if (n > max) { // too many: the nearest ones only
      const d = new Float32Array(n), o = new Uint32Array(n); for (let i = 0; i < n; i++) { d[i] = Math.hypot(a[i * 6] - x, a[i * 6 + 1] - y); o[i] = i; }
      const lim = d.slice().sort()[max - 1], keep = o.filter((i) => d[i] <= lim), q = new Float32Array(keep.length * 6);
      keep.forEach((i, j) => q.set(data.subarray(i * 6, i * 6 + 6), j * 6)); data = q; n = keep.length; reach = lim / 1.3;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, R.stud.inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); R.stud.count = n; studT = performance.now();
    return (studded = { x, y, r, reach });
  }
  function propGpu(gl) {
    if (!props || !props.dirty) return;
    props.dirty = false;
    for (const [k, r] of Object.entries(R.prop)) { const a = props.list[k]; r.count = a ? a.length / 6 : 0; if (a) { gl.bindBuffer(gl.ARRAY_BUFFER, r.inst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW); r.vao = r.vao || solidVao(gl, r.vbo, r.inst); } }
    gl.bindBuffer(gl.ARRAY_BUFFER, R.blob); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(props.blobs), gl.DYNAMIC_DRAW); R.blobN = props.blobs.length / 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, R.light); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(props.lights), gl.DYNAMIC_DRAW); R.lightN = props.lights.length / 4;
    R.blobVao = R.blobVao || groundVao(gl, R.quad, R.blob); R.lightVao = R.lightVao || groundVao(gl, R.quad, R.light);
  }
  // The four side planes of the view, for skipping cells outside it.
  function viewOf(m) {
    const P = []; for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const p = [0, 1, 2, 3].map((i) => m[i * 4 + 3] + s * m[i * 4 + r]), l = Math.hypot(p[0], p[1], p[2]) || 1; P.push(p.map((v) => v / l)); }
    return (q, z = 20) => P.every((p) => p[0] * q.x + p[1] * q.y + p[2] * z + p[3] > -(q.r + 60));
  }

  // ---- drawing ---------------------------------------------------------------------
  const shade = {
    id: 'wb-shade', type: 'custom', renderingMode: '2d',
    onAdd(_, gl) { setup(gl); },
    prerender(gl, args) {
      refreshWorld(); this.ready = false;
      if (!usable()) return;
      const M = mainOf(args), P = R.ground;
      const w = Math.max(1, gl.drawingBufferWidth >> 1), h = Math.max(1, gl.drawingBufferHeight >> 1);
      if (R.tw !== w || R.th !== h) {
        if (R.tex) { gl.deleteTexture(R.tex); gl.deleteFramebuffer(R.fbo); }
        R.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
        R.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, R.tex, 0); R.tw = w; R.th = h;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.fbo); gl.viewport(0, 0, w, h); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(P.p); propGpu(gl);
      const r = world.reach / Math.hypot(world.sun[0], world.sun[1]); gl.uniform2f(P.uSh, -world.sun[0] * r, -world.sun[1] * r);
      const cols = []; for (let i = 0; i < HOUSE_COLS; i++) cols.push(...world.houseCol[i % world.houseCol.length].map((v) => v * world.house * 0.5));
      for (const k of LIGHT_MATS) { const i = matIndex(k) * 4; cols.push(...[0, 1, 2].map((j) => world.mats[i + j] * world.lamp * 0.45)); }
      gl.uniform3fv(P.uCol, cols);
      const m = matrix(M, O), see = viewOf(m); gl.uniformMatrix4fv(P.uM, false, m);
      const pass = (mode) => { gl.uniform1i(P.uMode, mode); for (const c of chunks.values()) for (const q of c.cells) if (q.near && see(q)) { gl.bindVertexArray(mode ? q.near.halo : q.near.shadow); gl.drawArrays(gl.TRIANGLES, 0, mode ? q.near.haloN : q.near.shadowN); } };
      pass(0); if (world.glow) pass(1);
      if (props && map.getZoom() >= PROP_ZOOM) {
        if (R.blobN) { gl.uniform1i(P.uMode, 2); gl.bindVertexArray(R.blobVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, R.blobN); }
        if (R.lightN && world.glow) { gl.uniform1i(P.uMode, 3); gl.bindVertexArray(R.lightVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, R.lightN); }
      }
      gl.bindVertexArray(null); gl.blendEquation(gl.FUNC_ADD); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.ready = true;
    },
    render(gl) {
      if (!this.ready) return;
      const P = R.comp; gl.useProgram(P.p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.uniform1i(P.uT, 0); gl.uniform2f(P.uS, gl.drawingBufferWidth, gl.drawingBufferHeight);
      const f = Math.min(1, Math.max(0, (map.getZoom() - MIN_ZOOM) / 0.8)); gl.uniform4f(P.uK, world.shadow, world.glow, f, 0);
      gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    },
  };
  const scene = {
    id: 'wb-scene', type: 'custom', renderingMode: '3d',
    onAdd(_, gl) { setup(gl); },
    render(gl, args) {
      refreshWorld(); if (!usable()) return;
      const M = mainOf(args), P = R.solid, z = map.getZoom();
      gl.useProgram(P.p); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -8); /* roofs win over the flat top of the walls below them */ gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4fv(P.uMat, world.mats); gl.uniform3fv(P.uSun, world.sun); gl.uniform1f(P.uNight, world.night ? 1 : 0);
      gl.uniform1f(P.uFade, Math.min(1, Math.max(0, (z - 14.4) / 0.6)));
      const m = matrix(M, O), see = viewOf(m); gl.uniformMatrix4fv(P.uM, false, m); gl.uniform1f(P.uInst, 0);
      drawn = 0;
      const full = z >= ROOF_ZOOM; // further out plain roofs read better and cost less
      const tri = (n) => { gl.drawArrays(gl.TRIANGLES, 0, n); drawn += n / 3; };
      for (const c of chunks.values()) {
        const g = capsGpu(gl, c); let from = -1, to = 0;
        const flush = () => { if (from >= 0 && to > from) { gl.bindVertexArray(g.caps); gl.drawArrays(gl.TRIANGLES, from, to - from); drawn += (to - from) / 3; } from = -1; };
        for (const q of c.cells) { if (!(q.near && full) && q.capN && see(q)) { if (from < 0) from = q.cap0; to = q.cap0 + q.capN; } else flush(); }
        flush();
        for (const q of c.cells) if (full && q.near && q.near.n && see(q)) { gl.bindVertexArray(q.near.solid); tri(q.near.n); }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (getLook() === 'lego' && z > 17.2 && quality) { // studs grow out of the painted ones as you come closer
        const c = map.getCenter(), b = (map.getBearing() * Math.PI) / 180, mpx = EARTH * Math.cos((c.lat * Math.PI) / 180) / 512 / 2 ** z, view = 0.75 * Math.hypot(gl.drawingBufferWidth, gl.drawingBufferHeight) / (globalThis.devicePixelRatio || 1), r = Math.min(170, Math.sqrt(2 ** Math.round(Math.log2(view * mpx) * 2))), ahead = r * 0.35 * Math.min(1, map.getPitch() / 60);
        const x = (mercX(c.lng) - O.x) / O.k + Math.sin(b) * ahead, y = (O.y - mercY(c.lat)) / O.k + Math.cos(b) * ahead, s = studs(gl, x, y, r, quality > 1 ? 9000 : 3500);
        if (R.stud.count) { gl.uniform1f(P.uInst, 2); gl.uniform4f(P.uStud, x, y, s.reach, Math.min(1, (z - 17.2) / 0.6)); gl.bindVertexArray(R.stud.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, R.stud.n, R.stud.count); drawn += (R.stud.n * R.stud.count) / 3; }
      }
      if (z < PROP_ZOOM) { gl.bindVertexArray(null); return; }
      propGpu(gl); gl.uniform1f(P.uInst, 1); gl.uniform1f(P.uFade, Math.min(1, (z - PROP_ZOOM) / 0.4));
      for (const r of Object.values(R.prop)) {
        if (r.roofN) { gl.bindVertexArray(r.roofVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, r.n, r.roofN); drawn += (r.n * r.roofN) / 3; }
        if (props && r.count) { gl.bindVertexArray(r.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, r.n, r.count); drawn += (r.n * r.count) / 3; }
      }
      gl.bindVertexArray(null);
    },
  };

  function attach() { // after every style change
    if (!world || !map.getSource('wb-blocks') || typeof WebGL2RenderingContext === 'undefined' || !(map.painter.context.gl instanceof WebGL2RenderingContext)) return; // old phones keep the flat roofs
    const first = map.getStyle().layers;
    if (!map.getLayer('wb-shade')) map.addLayer(shade, map.getLayer('building') ? 'building' : undefined);
    if (!map.getLayer('wb-scene')) { const after = first.findIndex((l) => l.id === 'building-3d'), next = first[after + 1]; map.addLayer(scene, next && next.id); }
  }

  // ---- buildings of one tile (from blocks.js) ----------------------------------------
  // items: [polygon, blockFeatures() result] of every building of a map tile.
  function chunk(key, items) {
    drop(key);
    if (!refreshWorld() || !items.length) return;
    const p0 = items[0][0][0][0];
    if (!O || Math.hypot(mercX(p0[0]) - O.x, mercY(p0[1]) - O.y) / O.k > 25000) { // far from the old origin: start again there
      O = originAt(mercX(p0[0]), mercY(p0[1])); props = null; placed = ''; studded = null;
      // Tiles that are still close are placed again; those far away are forgotten (blocks.js brings them back when needed).
      const old = [...chunks]; chunks.clear();
      for (const [k, c] of old) { release(c); const q = c.items[0][0][0][0]; if (Math.hypot(mercX(q[0]) - O.x, mercY(q[1]) - O.y) / O.k <= 25000) chunk(k, c.items); }
    }
    const X = (lon) => (mercX(lon) - O.x) / O.k, Y = (lat) => (O.y - mercY(lat)) / O.k, cells = new Map();
    for (const [poly, made] of items) {
      if (!made.info) continue;
      const { top, base, kind, h1, h2, at } = made.info, [lo, la] = at, x = X(lo), y = Y(la);
      // blocks.js works in metres around the building's first corner; these are its axes here
      const sx = (X(lo + 0.001) - x) / 0.001 / (111320 * Math.cos((la * Math.PI) / 180)), sy = (Y(la + 0.001) - y) / 0.001 / 110540;
      const rings = poly.map((r, i) => { const q = r.slice(0, -1).map(([a, b]) => [X(a), Y(b)]); let s = 0; for (let j = 0, k = q.length - 1; j < q.length; k = j++) s += q[k][0] * q[j][1] - q[j][0] * q[k][1]; return (s > 0) === (i === 0) ? q : q.reverse(); });
      const flat = [], holes = []; rings.forEach((r, i) => { if (i) holes.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); });
      const tris = earcut(flat, holes), mat = made.roof ? matIndex(plainRoof(getLook(), kind, top, h1, h2, made.info.wall)) : -1;
      const ck = Math.floor(x / CELL) + ',' + Math.floor(y / CELL); let q = cells.get(ck);
      if (!q) cells.set(ck, (q = { x: (Math.floor(x / CELL) + 0.5) * CELL, y: (Math.floor(y / CELL) + 0.5) * CELL, r: CELL * 0.71, items: [], capN: 0, near: null }));
      for (const r of rings) for (const p of r) q.r = Math.max(q.r, Math.hypot(p[0] - q.x, p[1] - q.y));
      if (mat >= 0) q.capN += tris.length;
      q.items.push({ poly, made, rings, flat, tris, top, base, at: [x, y, sx, sy], mat, h: h2 });
    }
    chunks.set(key, { items, cells: [...cells.values()], gpu: null });
    placed = ''; refine(); map.triggerRepaint();
  }
  const release = (c) => { free(c.gpu); for (const q of c.cells) free(q.near); };
  function drop(key) { const c = chunks.get(key); if (c) { release(c); chunks.delete(key); placed = ''; } }

  // ---- trees, lamps and the rest around the view -----------------------------------------
  const hash = (i, j, s) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s + 11, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const choose = (w, r) => { const e = Object.entries(w); let t = e.reduce((s, [, v]) => s + v, 0) * r; for (const [k, v] of e) if ((t -= v) <= 0) return k; return e[0][0]; };
  let raster = null, drawn = 0;
  // Phones that cannot keep up get less scenery: 2 everything, 1 about half, 0 the nearest houses only.
  // Judged by how long the screen waits for the next picture after a movement, not by how often the map moves:
  // on foot and with the battery saver it moves seldom on purpose.
  let quality = (globalThis.navigator && navigator.deviceMemory <= 2) ? 1 : 2, asked = false;
  const judge = createJudge(() => { if (quality) { quality--; placed = ''; } map.fire('wb.slow'); }), raf = globalThis.requestAnimationFrame || (() => {});
  const watch = () => { if (asked) return; asked = true; raf((a) => raf((b) => { asked = false; judge(b - a); })); };
  const nearMax = () => [350, 800, NEAR_MAX][quality], propMax = () => [250, 550, MAX_PROPS][quality];
  const pause = () => new Promise((r) => setTimeout(r));
  let run = 0;

  async function populate() {
    const look = getLook(), W = WORLD[look];
    refine();
    if (!W || !O || !refreshWorld() || !map.getSource('wb-blocks') || map.getZoom() < PROP_ZOOM - 0.3) return;
    const c = map.getCenter(), b = (map.getBearing() * Math.PI) / 180, tilt = map.getPitch() / 60;
    const reach = map.getZoom() >= 17.4 ? 230 : map.getZoom() >= 16.4 ? 330 : 430;
    // The middle of the populated circle lies a little ahead of the view's centre.
    const lat0 = Math.round(c.lat), unit = EARTH * Math.cos((lat0 * Math.PI) / 180); // lattice units, the same for everyone in this degree of latitude
    const gx = mercX(c.lng) * unit + Math.sin(b) * reach * 0.45 * tilt, gy = mercY(c.lat) * unit - Math.cos(b) * reach * 0.45 * tilt;
    const snap = reach / 3, sx = Math.round(gx / snap) * snap, sy = Math.round(gy / snap) * snap;
    const key = `${look}|${reach}|${sx}|${sy}|${chunks.size}`;
    if (key === placed) return;
    placed = key; const mine = ++run;
    // Done in four short pieces, so no single picture has to wait for all of it.
    await pause(); if (mine !== run) return;
    const N = reach * 2 + 40, h = N / 2; // one pixel a metre
    if (!raster) { raster = document.createElement('canvas'); }
    raster.width = N; raster.height = N;
    const g = raster.getContext('2d', { willReadFrequently: true });
    const PX = (lon) => mercX(lon) * unit - sx + h, PY = (lat) => mercY(lat) * unit - sy + h;
    const trace = (coords, shut) => { for (const r of coords) { r.forEach(([lo, la], i) => (i ? g.lineTo(PX(lo), PY(la)) : g.moveTo(PX(lo), PY(la)))); if (shut) g.closePath(); } };
    const polysOf = (ge) => (ge.type === 'Polygon' ? [ge.coordinates] : ge.type === 'MultiPolygon' ? ge.coordinates : []);
    const linesOf = (ge) => (ge.type === 'LineString' ? [ge.coordinates] : ge.type === 'MultiLineString' ? ge.coordinates : []);
    const q = (l) => { try { return map.querySourceFeatures('omt', { sourceLayer: l }); } catch { return []; } };
    const off = ([lo, la]) => { const x = PX(lo), y = PY(la); return x < -400 || y < -400 || x > N + 400 || y > N + 400; };
    // Land use first, in shades of grey; then what must stay free on top.
    const LAND = { park: 40, grass: 60, wood: 80, grave: 100, bare: 120 };
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    const area = (list, v) => { g.fillStyle = `rgb(${v},0,0)`; for (const f of list) for (const p of polysOf(f.geometry)) { g.beginPath(); trace(p, true); g.fill('evenodd'); } };
    const land = q('landcover'), use = q('landuse'), cl = (l, ...k) => l.filter((f) => k.includes(f.properties.class));
    area(cl(land, 'grass'), LAND.grass); area(q('park'), LAND.park); area(cl(land, 'wood'), LAND.wood); area(cl(use, 'cemetery'), LAND.grave);
    area([...cl(land, 'sand', 'rock', 'farmland', 'ice'), ...cl(use, 'pitch', 'stadium', 'track', 'playground', 'industrial', 'railway')], LAND.bare);
    const BLUE = 'rgb(200,0,0)'; g.fillStyle = BLUE;
    for (const f of q('water')) for (const p of polysOf(f.geometry)) { g.beginPath(); trace(p, true); g.fill('evenodd'); }
    g.strokeStyle = BLUE; g.lineCap = 'round'; g.lineJoin = 'round';
    const roads = [];
    for (const f of q('transportation')) {
      const { class: k, brunnel } = f.properties; if (brunnel === 'tunnel') continue;
      for (const p of polysOf(f.geometry)) { g.fillStyle = 'rgb(140,0,0)'; g.beginPath(); trace(p, true); g.fill(); }
      const wide = roadMetres(k);
      for (const l of linesOf(f.geometry)) { if (l.length < 2 || (off(l[0]) && off(l[l.length - 1]))) continue; roads.push([l, k, wide, brunnel]); g.lineWidth = wide + 1.6; g.beginPath(); trace([l]); g.stroke(); }
    }
    g.fillStyle = 'rgb(255,0,0)'; g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = 2;
    for (const ch of chunks.values()) for (const q of ch.cells) for (const { poly } of q.items) { if (off(poly[0][0])) continue; g.beginPath(); trace(poly, true); g.fill('evenodd'); g.stroke(); }
    await pause(); if (mine !== run || !O) return;
    const px = g.getImageData(0, 0, N, N).data;
    const val = (x, y) => { const i = x | 0, j = y | 0; return i < 0 || j < 0 || i >= N || j >= N ? 255 : px[(j * N + i) * 4]; };
    const clear = (x, y, r, lim = 150) => val(x, y) < lim && val(x + r, y) < lim && val(x - r, y) < lim && val(x, y + r) < lim && val(x, y - r) < lim;
    const take = (x, y, r) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const u = (x + i) | 0, v = (y + j) | 0; if (u >= 0 && v >= 0 && u < N && v < N) px[(v * N + u) * 4] = 255; } };
    const cand = [];
    const put = (k, x, y, a, s, r = 1) => { take(x, y, r); cand.push([Math.hypot(x - h, y - h), k, x, y, a, s]); };
    const off0 = [sx - h, sy - h];

    // Along the roads: the point of each lattice cell that lies nearest its middle.
    const rows = [[W.lamp, 31, 3, ['primary', 'secondary', 'tertiary', 'minor', 'trunk'], 1], [W.street, 17, 4, ['primary', 'secondary', 'tertiary', 'minor'], look === 'west' ? 0.35 : 0.62], [W.verge, 37, 5, ['primary', 'secondary', 'tertiary', 'minor'], 0.55]];
    for (const [what, cell, salt, classes, keep] of rows) {
      const best = new Map();
      for (const [l, k, wide, brunnel] of roads) {
        if (!classes.includes(k) || brunnel === 'bridge') continue;
        for (let i = 1; i < l.length; i++) {
          const x0 = PX(l[i - 1][0]) + off0[0], y0 = PY(l[i - 1][1]) + off0[1], x1 = PX(l[i][0]) + off0[0], y1 = PY(l[i][1]) + off0[1], len = Math.hypot(x1 - x0, y1 - y0);
          if (len < 0.5 || (Math.abs(x0 - sx) > h + len || Math.abs(y0 - sy) > h + len)) continue;
          for (let s = 0, st = Math.max(1, Math.round(len / 3)); s <= st; s++) {
            const x = x0 + ((x1 - x0) * s) / st, y = y0 + ((y1 - y0) * s) / st, ci = Math.floor(x / cell), cj = Math.floor(y / cell), dd = Math.hypot(x - (ci + 0.5) * cell, y - (cj + 0.5) * cell), id = ci + ',' + cj, o = best.get(id);
            if (!o || dd < o[0] - 0.01) best.set(id, [dd, x, y, (x1 - x0) / len, (y1 - y0) / len, wide, ci, cj]);
          }
        }
      }
      for (const [, x, y, ux, uy, wide, ci, cj] of best.values()) {
        if (hash(ci, cj, salt) > keep) continue;
        const side0 = hash(ci, cj, salt + 20) < 0.5 ? 1 : -1, k = typeof what === 'string' ? what : choose(what, hash(ci, cj, salt + 40)), e = extents[k];
        for (const side of [side0, -side0]) {
          const d = wide / 2 + (e.r > 1.8 && salt === 5 ? e.r + 0.4 : 1.25), X = x - uy * side * d - off0[0], Y = y + ux * side * d - off0[1];
          if (!clear(X, Y, salt === 4 ? 1.6 : 0.9, 199) || (salt !== 3 && !clear(X, Y, Math.min(2.4, e.r * 0.7), 254))) continue;
          const tx = uy * side, ty = -ux * side; // towards the road; the lattice's y runs south
          const a = ARM[k] ? Math.atan2(-ty * ARM[k], tx * ARM[k]) : Math.atan2(tx, ty);
          put(k, X, Y, k === 'telegraph' ? Math.atan2(-uy, ux) + Math.PI / 2 : a, 0.94 + hash(ci, cj, salt + 60) * 0.18, 2);
          break;
        }
      }
    }
    await pause(); if (mine !== run || !O) return;
    // Everywhere else: trees and things on a jittered lattice.
    for (const [cell, salt] of [[8, 1], [19, 2]]) {
      const i0 = Math.floor((sx - reach) / cell), i1 = Math.floor((sx + reach) / cell), j0 = Math.floor((sy - reach) / cell), j1 = Math.floor((sy + reach) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = (i + 0.15 + hash(i, j, salt) * 0.7) * cell - off0[0], y = (j + 0.15 + hash(i, j, salt + 7) * 0.7) * cell - off0[1];
        if (Math.hypot(x - h, y - h) > reach) continue;
        const v = val(x, y), r = hash(i, j, salt + 14); let k = null;
        if (v >= 110) continue;
        if (salt === 1) { if (v === LAND.wood) k = r < 0.9 && W.wood; else if (v === LAND.park) k = r < 0.34 && W.park; else if (v === LAND.grass) k = r < 0.2 && W.park; else if (v === LAND.grave) k = r < 0.6 ? W.grave : r < 0.72 && W.wood; else if (v === 0) k = r < 0.1 && W.yard; } else if (v === LAND.park || v === LAND.grass || v === 0) k = r < (v ? 0.5 : 0.16) && W.open;
        if (!k) continue;
        const name = choose(k, hash(i, j, salt + 21)), e = extents[name];
        if (!clear(x, y, salt === 1 && v !== LAND.grave ? 2.2 : Math.max(1, e.r * 0.8))) continue;
        put(name, x, y, v === LAND.grave && salt === 1 ? 0.1 : hash(i, j, salt + 28) * 6.283, (v === LAND.wood ? 1 : 0.86) + hash(i, j, salt + 35) * 0.42, salt === 1 ? 1 : 2);
      }
    }
    cand.sort((p, r) => p[0] - r[0]);
    const f = 1 / O.k / unit, ox = (sx / unit - O.x) / O.k, oy = (O.y - sy / unit) / O.k, list = {}, lights = [], blobs = [];
    for (const [, k, x, y, a, s] of cand.slice(0, propMax())) {
      const X = ox + (x - h) * f, Y = oy - (y - h) * f, e = extents[k];
      (list[k] = list[k] || []).push(X, Y, 0, s, a, 0.93 + ((x * 7 + y * 3) % 5) * 0.035);
      blobs.push(X, Y, e.h * s * 0.9, (BLOB[k] ?? Math.max(0.25, e.r * 0.72)) * s);
      if (LIGHTS[k]) { const arm = ARM[k] ? 1.4 : 0; lights.push(X + Math.cos(a) * arm, Y + Math.sin(a) * arm, LIGHTS[k], LIGHT_COL[k] ?? 4); }
    }
    props = { list, lights, blobs, dirty: true, n: Math.min(cand.length, propMax()) };
    map.triggerRepaint();
  }

  map.on('style.load', () => { worldKey = ''; refreshWorld(); placed = ''; if (!world) { props = null; } try { attach(); } catch (e) { console.warn('No 3D scenery on this device:', e); } });
  let tick = 0;
  map.on('move', () => { watch(); const n = Date.now(); if (n - tick > 700) { tick = n; populate(); } }); // while driving the map never settles
  const stats = () => { let near = 0, all = 0; for (const c of chunks.values()) for (const q of c.cells) { all += q.items.length; if (q.near) near += q.items.length; } return { chunks: chunks.size, buildings: all, near, tris: Math.round(drawn), props: props ? props.n : 0, ms: Math.round(spent), quality, busy: !!refining }; };
  return { chunk, drop, has: (key) => !refreshWorld() || chunks.has(key), populate, stats };
}
