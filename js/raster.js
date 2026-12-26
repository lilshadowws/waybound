// A very small 3D renderer in plain JavaScript, for things drawn once: how much light reaches each
// part of the kart (js/kart.js) and the pictures of the cursors in the settings (js/locmark.js, js/model.js).
// P holds x, y, z of every corner, three corners to a triangle: x and y in pixels, z towards the viewer.
// Returns the depth of every pixel and, unless `depthOnly`, what is seen there: the number of the
// triangle and the weights u, v of its second and third corner.
export function raster(P, W, H, depthOnly = false) {
  const depth = new Float32Array(W * H).fill(-Infinity), N = depthOnly ? 0 : W * H, tri = new Int32Array(N).fill(-1), u = new Float32Array(N), v = new Float32Array(N);
  for (let t = 0, i = 0; i < P.length; t++, i += 9) {
    const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3] - ax, by = P[i + 4] - ay, cx = P[i + 6] - ax, cy = P[i + 7] - ay, area = bx * cy - cx * by;
    if (area > -1e-7 && area < 1e-7) continue;
    const x0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(ax + Math.max(0, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(ay + Math.max(0, by, cy) - 0.5));
    if (x0 > x1 || y0 > y1) continue;
    const bz = P[i + 5] - az, cz = P[i + 8] - az, bStep = cy / area, cStep = -by / area;
    for (let y = y0; y <= y1; y++) {
      const px = x0 + 0.5 - ax, py = y + 0.5 - ay;
      let b = (px * cy - cx * py) / area, c = (bx * py - px * by) / area;
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, b += bStep, c += cStep) {
        if (b < 0 || c < 0 || b + c > 1) continue;
        const z = az + bz * b + cz * c;
        if (z > depth[o]) { depth[o] = z; if (!depthOnly) { tri[o] = t; u[o] = b; v[o] = c; } }
      }
    }
  }
  return { depth, tri, u, v };
}

// Which way is right, up and towards your eye (east, north, up) when the map is turned and tilted (degrees).
export function viewFrom(bearing, pitch) {
  const b = (bearing * Math.PI) / 180, p = (pitch * Math.PI) / 180, s = Math.sin(b), c = Math.cos(b);
  return { right: [c, -s, 0], up: [s * Math.cos(p), c * Math.cos(p), Math.sin(p)], eye: [-s * Math.sin(p), -c * Math.sin(p), Math.cos(p)] };
}

// Pictures of a model (x, y, z first in every `stride` numbers of v), px by px, filling them, with smooth edges
// on nothing. Give the function it returns the colour of a spot, [r, g, b] from 0 to 1, from the triangle's
// number and the weights of its second and third corner: one model, a picture per colour.
export function pictures(v, stride, px, { right, up, eye }) {
  const S = px * 2, n = v.length / stride, P = new Float32Array(n * 3), dot = (o, w) => v[o] * w[0] + v[o + 1] * w[1] + v[o + 2] * w[2], box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const x = (P[i * 3] = dot(i * stride, right)), y = (P[i * 3 + 1] = -dot(i * stride, up)); P[i * 3 + 2] = dot(i * stride, eye);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  const k = (S - 4) / Math.max(box[2] - box[0], box[3] - box[1]), dx = S / 2 - (k * (box[0] + box[2])) / 2, dy = S / 2 - (k * (box[1] + box[3])) / 2;
  for (let i = 0; i < n * 3; i += 3) { P[i] = P[i] * k + dx; P[i + 1] = P[i + 1] * k + dy; }
  const seen = raster(P, S, S);
  return (colour) => {
    const sum = new Float32Array(px * px * 4), out = new Uint8ClampedArray(px * px * 4);
    for (let i = 0; i < S * S; i++) {
      if (seen.tri[i] < 0) continue;
      const c = colour(seen.tri[i], seen.u[i], seen.v[i]), o = (((i / S) >> 1) * px + ((i % S) >> 1)) * 4;
      for (let q = 0; q < 3; q++) sum[o + q] += Math.min(1, c[q]); sum[o + 3]++;
    }
    for (let o = 0; o < out.length; o += 4) if (sum[o + 3]) { for (let q = 0; q < 3; q++) out[o + q] = (sum[o + q] / sum[o + 3]) * 255; out[o + 3] = (sum[o + 3] / 4) * 255; }
    return out;
  };
}
