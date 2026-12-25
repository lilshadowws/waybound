// Real road widths in metres by class, so streets, pavements, lane markings and
// street lamps all agree and roads keep their true size when you zoom in.
const WIDTH = { motorway: 11, trunk: 9.5, primary: 10, secondary: 8.6, tertiary: 7.6, minor: 6, service: 3.6, track: 2.6, path: 2, rail: 2.6, transit: 2.6 };
export const roadMetres = (cls) => WIDTH[cls] || 2.5;

// Pixels for a width in metres, growing from `px14` at zoom 14 to the true size
// from zoom 16.5 on (worked out for 45 degrees of latitude).
const PX20 = 2 ** 20 / (78271.517 * Math.cos(Math.PI / 4)); // pixels per metre at zoom 20
export const metresToPx = (m, z) => (m * PX20) / 2 ** (20 - z);
export function widthExpr(m, px = {}) {
  const { z5 = m * 0.03, z10 = m * 0.075, z14 = Math.max(m * 0.24, 0.9) } = px;
  return ['interpolate', ['exponential', 2], ['zoom'], 5, z5, 10, z10, 14, z14, 16.5, metresToPx(m, 16.5), 22, metresToPx(m, 22)];
}
