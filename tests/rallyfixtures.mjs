// Synthetic roads for the pace-note tests: drawn in metres from a start point and heading, then turned
// into [lon, lat] like map data. A corner is an arc of a given radius drawn with points every `every` m.
const LAT0 = 47.3, LON0 = 13.0;
const KY = 110540, KX = Math.cos(LAT0 * Math.PI / 180) * 111320;

export function road(start = [0, 0], heading = 0) {
  let x = start[0], y = start[1], h = heading; // h: degrees, 0 = north, clockwise
  const pts = [[x, y]];
  const marks = {};
  const api = {
    straight(len, every = 25) {
      const n = Math.max(1, Math.round(len / every));
      for (let i = 1; i <= n; i++) {
        x += Math.sin(h * Math.PI / 180) * len / n; y += Math.cos(h * Math.PI / 180) * len / n;
        pts.push([x, y]);
      }
      return api;
    },
    // dir 'L' or 'R'; angle in degrees
    arc(radius, angle, dir, every = 5) {
      const arcLen = radius * angle * Math.PI / 180;
      const n = Math.max(1, Math.round(arcLen / every));
      const dh = (dir === 'R' ? 1 : -1) * angle / n;
      const seg = 2 * radius * Math.sin((angle / n) * Math.PI / 360);
      for (let i = 0; i < n; i++) {
        const mid = h + dh / 2;
        x += Math.sin(mid * Math.PI / 180) * seg; y += Math.cos(mid * Math.PI / 180) * seg;
        h += dh;
        pts.push([x, y]);
      }
      return api;
    },
    // a sharp turn at one vertex, like a junction in map data
    vertex(angle, dir) { h += (dir === 'R' ? 1 : -1) * angle; return api; },
    mark(name) { marks[name] = pts.length - 1; return api; },
    coords() { return pts.map(([px, py]) => [LON0 + px / KX, LAT0 + py / KY]); },
    local() { return pts.slice(); },
    marks,
  };
  return api;
}

export const toLonLat = ([px, py]) => [LON0 + px / KX, LAT0 + py / KY];
export const toLocal = ([lon, lat]) => [(lon - LON0) * KX, (lat - LAT0) * KY];
