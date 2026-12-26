// Cursors that are a full 3D model (js/kart.js, js/minecart.js): the light on them, their pictures for the
// settings and their layer on the map. A model has
//   corners()          its triangles, built the first time: FLOATS numbers a corner, in the unit space of
//                      js/locmark.js (+y is the way you face, x to the right, z up, about -1 to 1)
//   materials(colour)  [red, green, blue, gloss, kind] of every part, in a colour of js/cursorcolors.js
//   box                how far it may reach: x and y to both sides, z up
//   shadow             on the road: half its width and length, the softness of its edge, how dark
// Kinds of material: 0 paint, up to 1 metal that mirrors the sky, 2 a lamp that shines at night, and CUBE, a
// matt cube with a fixed light on each side, whose gloss says how much it glows by itself.
import { pictures, viewFrom } from './raster.js';

export const FLOATS = 8; // x y z, nx ny nz, part, light that reaches it (0 to 1)
export const CUBE = 4;
const NIGHT = [0.78, 0.82, 0.95]; // moonlight on the paint
const PARTS = 24, SHADOW = 100; // the most parts a model may have; the part that is the shadow on the road

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (n) => { const l = Math.hypot(n[0], n[1], n[2]); return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : null; };
// The light comes over your left shoulder, whatever way the map is turned.
const sunOf = ({ right, up, eye }) => unit([0, 1, 2].map((i) => -0.45 * right[i] + 0.55 * up[i] + 0.75 * eye[i]));

// ---- as a picture, for the settings ----------------------------------------------
// px by px, by day; the same light as FS below. Returns a function that paints it in a colour.
export function modelPictures(model, px, view) {
  const v = model.corners(), { eye, right } = view, sun = sunOf(view), half = unit([0, 1, 2].map((i) => sun[i] + eye[i])), paint = pictures(v, FLOATS, px, view);
  return (colour) => {
    const mats = model.materials(colour);
    return paint((t, b, c) => {
      const o = t * FLOATS * 3, at = (k) => v[o + k] * (1 - b - c) + v[o + FLOATS + k] * b + v[o + 2 * FLOATS + k] * c, [r, g, bl, gloss, kind] = mats[v[o + 6]], L = at(7);
      let n = unit([at(3), at(4), at(5)]) || eye;
      if (kind === CUBE) { const k = gloss > 0.99 ? 1 : (n[2] > 0.5 ? 1 : 0.7 + 0.35 * gloss - 0.13 * dot(n, right)) * (0.4 + 0.6 * L); return [r * k, g * k, bl * k]; }
      let e = dot(n, eye); if (e < 0) { n = n.map((x) => -x); e = -e; }
      const d = Math.max(0, dot(n, sun)), s = Math.min(1, Math.max(0, (2 * e * n[2] - eye[2] + 0.1) / 0.6)), m = kind > 1.5 ? 0 : kind, shine = 0.7 * Math.max(0, dot(n, half)) ** (10 + 70 * gloss);
      return [r, g, bl].map((x, i) => { const sky = [0.22, 0.22, 0.25][i] * (1 - s) + [0.86, 0.93, 1][i] * s; return x * ((0.42 + 0.2 * n[2]) * L + 0.62 * d * (0.45 + 0.55 * L)) * (1 - m) + x * (sky * (0.32 + 0.58 * L) + 0.2 * d) * m + (sky * (0.04 + 0.45 * (1 - e) ** 4) + shine) * gloss * L; });
    });
  };
}

// ---- on the map ------------------------------------------------------------------
// Drawn into a small picture of its own, with smooth edges (the map itself has none), and laid over the
// map pixel for pixel.
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aPart; layout(location=3) in float aLight;
uniform mat4 uM; uniform vec2 uTurn; uniform vec3 uCol[${PARTS}]; uniform vec2 uShine[${PARTS}];
out vec3 vN,vC; out vec2 vP; out float vL; flat out vec2 vS;
vec3 turn(vec3 p){ return vec3(p.x*uTurn.x+p.y*uTurn.y,p.y*uTurn.x-p.x*uTurn.y,p.z); }
void main(){ int i=int(aPart+0.5); vN=turn(aNor); vC=vec3(0.0); vS=vec2(-1.0); if(i<${PARTS}){ vC=uCol[i]; vS=uShine[i]; } vL=aLight; vP=aPos.xy; gl_Position=uM*vec4(turn(aPos),1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN,vC; in vec2 vP; in float vL; flat in vec2 vS; uniform vec3 uEye,uSun,uRight; uniform vec4 uShadow; uniform float uNight; out vec4 o;
const vec3 NIGHT=vec3(${NIGHT});
void main(){
 if(vS.x<0.0){ float d=length(max(abs(vP)-uShadow.xy,0.0))/uShadow.z; o=vec4(0.0,0.0,0.0,uShadow.w*(1.0-smoothstep(0.0,1.0,d))); return; }
 vec3 n=normalize(vN); float g=vS.x;
 if(vS.y>3.5){ // CUBE
  float k=g>0.99?1.0:(n.z>0.5?1.0:0.7+0.35*g-0.13*dot(n,uRight))*(0.4+0.6*vL);
  o=vec4(vC*k*mix(vec3(1.0),NIGHT,uNight*(1.0-g)),1.0); return; }
 float e=dot(n,uEye); if(e<0.0){ n=-n; e=-e; }
 float d=max(dot(n,uSun),0.0),m=min(vS.y,1.0)*step(vS.y,1.5);
 vec3 sky=mix(vec3(0.22,0.22,0.25),vec3(0.86,0.93,1.0),clamp((2.0*e*n.z-uEye.z+0.1)/0.6,0.0,1.0));
 vec3 c=mix(vC*((0.42+0.2*n.z)*vL+0.62*d*(0.45+0.55*vL)),vC*(sky*(0.32+0.58*vL)+0.2*d),m);
 c+=(sky*(0.04+0.45*pow(1.0-e,4.0))+0.7*pow(max(dot(n,normalize(uSun+uEye)),0.0),10.0+70.0*g))*g*vL;
 c*=mix(vec3(1.0),NIGHT,uNight); if(vS.y>1.5) c=mix(c,vC*1.1,uNight); o=vec4(c,1.0); }`;
const LAY_VS = `#version 300 es
void main(){ gl_Position=vec4(float((gl_VertexID<<1)&2)*2.0-1.0,float(gl_VertexID&2)*2.0-1.0,0.0,1.0); }`;
const LAY_FS = `#version 300 es
precision highp float; uniform sampler2D uT; uniform ivec2 uAt; out vec4 o; void main(){ o=texelFetch(uT,ivec2(gl_FragCoord.xy)-uAt,0); }`;

// A model as a layer of the map. now(): { model, pos, course, colour, night, size } with size in CSS pixels
// per unit. failed() is called when this phone can not draw it.
export function modelLayer(map, id, now, failed) {
  let R = null, at = null; // what lives on the graphics chip (gone when the phone takes the chip away); where the picture lies on the screen
  map.on('webglcontextlost', () => { R = null; });
  const program = (gl, vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q)); gl.attachShader(p, q); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return new Proxy({ p }, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) });
  };
  function setup(gl) {
    if (R && R.gl === gl) return;
    if (!gl.texStorage2D) throw new Error('needs WebGL 2');
    R = { gl, solid: program(gl, VS, FS), lay: program(gl, LAY_VS, LAY_FS), none: gl.createVertexArray(), size: 0, shapes: new Map() };
  }
  function shape(gl, model) { // its triangles on the graphics chip, behind a quad for the shadow on the road
    if (R.shapes.has(model)) return R.shapes.get(model);
    // 20 bytes a corner: position 3 floats, normal 3 bytes, part, light.
    const v = model.corners(), n = v.length / FLOATS + 6, quad = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    quad.forEach(([x, y], i) => { f[i * 5] = x * model.box[0]; f[i * 5 + 1] = y * model.box[1]; b[i * 20 + 14] = 127; b[i * 20 + 15] = SHADOW; });
    for (let q = 6, o = 0; q < n; o += FLOATS, q++) { for (let k = 0; k < 3; k++) { f[q * 5 + k] = v[o + k]; b[q * 20 + 12 + k] = v[o + 3 + k] * 127; } b[q * 20 + 15] = v[o + 6]; u[q * 20 + 16] = v[o + 7] * 255; }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    for (const [i, k, type, norm, off] of [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.BYTE, true, 12], [2, 1, gl.BYTE, false, 15], [3, 1, gl.UNSIGNED_BYTE, true, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, type, norm, 20, off); }
    gl.bindVertexArray(null);
    R.shapes.set(model, { vao, n });
    return R.shapes.get(model);
  }
  function room(gl, size) { // the picture: drawn with four samples a pixel, then resolved into a texture
    if (R.size >= size) return;
    if (R.size) { gl.deleteTexture(R.tex); gl.deleteRenderbuffer(R.col); gl.deleteRenderbuffer(R.dep); gl.deleteFramebuffer(R.many); gl.deleteFramebuffer(R.one); }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = (format) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, size, size); return b; };
    R.size = 0; R.col = rb(gl.RGBA8); R.dep = rb(gl.DEPTH_COMPONENT24); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    R.many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.many); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, R.col); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, R.dep);
    R.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    R.one = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.one); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, R.tex, 0);
    for (const f of [R.many, R.one]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no room to draw in'); }
    R.size = size;
  }
  function draw(gl, args) {
    const s = now(); if (!s.pos) return;
    setup(gl);
    const { model } = s, { vao, n } = shape(gl, model), [bx, by, bz] = model.box;
    // One unit of the model in the map's own measure (the whole world is 1 wide), and the camera for it.
    const main = args.defaultProjectionData ? args.defaultProjectionData.mainMatrix : args, k = s.size / (512 * 2 ** map.getZoom()), lat = (s.pos[1] * Math.PI) / 180;
    const x = (s.pos[0] + 180) / 360, y = (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2, m = new Array(16);
    for (let i = 0; i < 4; i++) { m[i] = main[i] * k; m[4 + i] = -main[4 + i] * k; m[8 + i] = main[8 + i] * k; m[12 + i] = main[i] * x + main[4 + i] * y + main[12 + i]; }
    // Where on the screen it falls.
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, a = (s.course * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a), box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const px of [-bx, bx]) for (const py of [-by, by]) for (const pz of [0, bz]) {
      const e = px * c + py * t, q = py * c - px * t, [cx, cy, , cw] = [0, 1, 2, 3].map((i) => m[i] * e + m[4 + i] * q + m[8 + i] * pz + m[12 + i]); if (cw <= 0) return;
      const u = (cx / cw / 2 + 0.5) * W, v = (cy / cw / 2 + 0.5) * H; box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], v); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], v);
    }
    const need = Math.ceil(Math.max(box[2] - box[0], box[3] - box[1])) + 4;
    if (box[2] < 0 || box[3] < 0 || box[0] > W || box[1] > H || need > 2048) return;
    room(gl, Math.ceil(need / 64) * 64);
    const S = R.size, ox = Math.floor(box[0]) - 1, oy = Math.floor(box[1]) - 1, crop = new Float32Array(m); // the camera, cut to that square
    for (let i = 0; i < 16; i += 4) { crop[i] = (m[i] * W + m[i + 3] * (W - 2 * ox)) / S - m[i + 3]; crop[i + 1] = (m[i + 1] * H + m[i + 3] * (H - 2 * oy)) / S - m[i + 3]; }
    const P = R.solid, V = viewFrom(map.getBearing(), map.getPitch()), mats = model.materials(s.colour);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.many); gl.viewport(0, 0, S, S); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(P.p); gl.uniformMatrix4fv(P.uM, false, crop); gl.uniform2f(P.uTurn, c, t); gl.uniform3fv(P.uEye, V.eye); gl.uniform3fv(P.uSun, sunOf(V)); gl.uniform3fv(P.uRight, V.right); gl.uniform4fv(P.uShadow, model.shadow); gl.uniform1f(P.uNight, s.night ? 1 : 0);
    gl.uniform3fv(P.uCol, mats.flatMap((q) => q.slice(0, 3))); gl.uniform2fv(P.uShine, mats.flatMap((q) => q.slice(3)));
    gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, n); gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.one); gl.blitFramebuffer(0, 0, S, S, 0, 0, S, S, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    at = [ox, oy, S];
  }
  return {
    id, type: 'custom', renderingMode: '2d',
    prerender(gl, args) { at = null; try { draw(gl, args); } catch (e) { if (!gl.isContextLost()) { console.warn('the cursor:', e); failed(); } } },
    render(gl) {
      if (!at) return;
      const P = R.lay; gl.useProgram(P.p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.tex); gl.uniform1i(P.uT, 0); gl.uniform2i(P.uAt, at[0], at[1]);
      gl.viewport(at[0], at[1], at[2], at[2]); gl.bindVertexArray(R.none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    },
  };
}
