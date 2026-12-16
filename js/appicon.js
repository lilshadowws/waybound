// Home screen icons: one per look, drawn on a canvas (original art). The page
// swaps its icon links (and the web manifest) to the chosen one, which is what
// "Add to Home Screen" and the browser tab pick up.

export const ICON_LOOKS = ['block', 'la', 'souls', 'cyber', 'west', 'kart', 'lego', 'stellar'];

const poly = (g, pts, s) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.closePath(); };
const grad = (g, s, stops, vertical = true) => {
  const gr = vertical ? g.createLinearGradient(0, 0, 0, s) : g.createLinearGradient(0, 0, s, s);
  stops.forEach(([t, c]) => gr.addColorStop(t, c));
  return gr;
};

// Everything is drawn in a 100 x 100 box scaled to the canvas, full bleed:
// the phone rounds the corners itself.
const ART = {
  souls(g, s) {
    g.fillStyle = grad(g, s, [[0, '#2a251d'], [1, '#12100c']]); g.fillRect(0, 0, s, s);
    const outer = [[50, 14], [20, 84], [29, 74], [38, 70], [46, 68], [50, 77], [54, 68], [62, 70], [71, 74], [80, 84]];
    g.fillStyle = grad(g, s, [[0, '#f0c860'], [1, '#b98a28']]); poly(g, outer, s / 100); g.fill();
    const inner = outer.map(([x, y]) => [50 + (x - 50) * 0.72, 56 + (y - 56) * 0.72]);
    g.fillStyle = '#26221b'; poly(g, inner, s / 100); g.fill();
    g.strokeStyle = '#e8c15a'; g.lineWidth = s * 0.02; g.beginPath();
    g.moveTo(50 * s / 100, 24 * s / 100); g.lineTo(50 * s / 100, 66 * s / 100); // spine and stem
    g.moveTo(32 * s / 100, 56 * s / 100); g.lineTo(68 * s / 100, 56 * s / 100); // crossbar
    g.stroke();
    g.beginPath(); g.arc(50 * s / 100, 56 * s / 100, 7 * s / 100, 0, Math.PI * 2); g.fillStyle = '#26221b'; g.fill(); g.strokeStyle = '#f0c860'; g.lineWidth = s * 0.03; g.stroke();
  },
  cyber(g, s) {
    g.fillStyle = grad(g, s, [[0, '#1c1631'], [1, '#05030c']]); g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,43,214,0.35)'; g.lineWidth = s * 0.004;
    for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(0, (i * s) / 8); g.lineTo(s, (i * s) / 8); g.stroke(); }
    g.shadowColor = '#00f0ff'; g.shadowBlur = s * 0.07; g.strokeStyle = '#00f0ff'; g.lineWidth = s * 0.045; g.lineJoin = 'round';
    poly(g, [[50, 16], [20, 82], [50, 64], [80, 82]], s / 100); g.stroke();
    g.shadowBlur = s * 0.05; g.shadowColor = '#ff2bd6'; g.fillStyle = '#ff2bd6'; g.beginPath(); g.arc(50 * s / 100, 52 * s / 100, 4 * s / 100, 0, Math.PI * 2); g.fill();
  },
  la(g, s) {
    g.fillStyle = grad(g, s, [[0, '#ffb347'], [0.55, '#ff5a6e'], [1, '#6a3cc8']]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(50 * s / 100, 54 * s / 100, 20 * s / 100, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1d1230'; g.fillRect(0, 72 * s / 100, s, 28 * s / 100);
    g.fillStyle = '#2fd35f'; poly(g, [[50, 22], [31, 74], [50, 62], [69, 74]], s / 100); g.fill();
    g.strokeStyle = '#06220f'; g.lineWidth = s * 0.025; g.lineJoin = 'round'; g.stroke();
  },
  west(g, s) {
    g.fillStyle = grad(g, s, [[0, '#ecd9a6'], [1, '#c9a96a']]); g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(90,58,26,0.5)'; g.lineWidth = s * 0.03; g.setLineDash([s * 0.05, s * 0.03]); g.strokeRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88); g.setLineDash([]);
    const pts = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 17 : 38; pts.push([50 + Math.sin(a) * r, 52 - Math.cos(a) * r]); }
    g.fillStyle = '#5a3a1a'; poly(g, pts.map(([x, y]) => [50 + (x - 50) * 1.1, 52 + (y - 52) * 1.1]), s / 100); g.fill();
    g.fillStyle = grad(g, s, [[0, '#f0c860'], [1, '#b98a28']]); poly(g, pts, s / 100); g.fill();
    g.fillStyle = '#f0c860';
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.beginPath(); g.arc((50 + Math.sin(a) * 38) * s / 100, (52 - Math.cos(a) * 38) * s / 100, 5 * s / 100, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#9b2f1a'; g.beginPath(); g.arc(50 * s / 100, 52 * s / 100, 8 * s / 100, 0, Math.PI * 2); g.fill();
  },
  stellar(g, s) {
    g.fillStyle = grad(g, s, [[0, '#12274d'], [1, '#050c1c']]); g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(111,194,255,0.28)'; g.lineWidth = s * 0.004;
    for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo(0, (i * s) / 10); g.lineTo(s, (i * s) / 10); g.moveTo((i * s) / 10, 0); g.lineTo((i * s) / 10, s); g.stroke(); }
    g.strokeStyle = '#6fc2ff'; g.lineWidth = s * 0.012; g.strokeRect(s * 0.14, s * 0.14, s * 0.72, s * 0.72);
    g.shadowColor = '#ff8f1c'; g.shadowBlur = s * 0.07; g.fillStyle = '#ffb53b';
    poly(g, [[50, 22], [58, 40], [62, 56], [57, 70], [50, 76], [43, 70], [38, 56], [42, 40]], s / 100); g.fill();
    for (const [x, y] of [[30, 30], [70, 30], [30, 68], [70, 68]]) { g.beginPath(); g.arc(x * s / 100, y * s / 100, 6 * s / 100, 0, Math.PI * 2); g.fill(); }
  },
  kart(g, s) {
    g.fillStyle = grad(g, s, [[0, '#5ec8ff'], [1, '#2f8bff']]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#7ed957'; g.fillRect(0, 72 * s / 100, s, 28 * s / 100);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff3d4a'; g.fillRect(i * s / 8, 70 * s / 100, s / 8, 5 * s / 100); }
    g.fillStyle = '#8d8d9c'; g.fillRect(28 * s / 100, 16 * s / 100, 4 * s / 100, 58 * s / 100);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) { g.fillStyle = (x + y) % 2 ? '#ffffff' : '#1b1b1f'; g.fillRect((32 + x * 9) * s / 100, (16 + y * 8) * s / 100, 9 * s / 100, 8 * s / 100); }
  },
  lego(g, s) {
    g.fillStyle = grad(g, s, [[0, '#2a7be0'], [1, '#0055bf']]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#8f1206'; g.beginPath(); g.roundRect(14 * s / 100, 40 * s / 100, 72 * s / 100, 44 * s / 100, 4 * s / 100); g.fill();
    g.fillStyle = grad(g, s, [[0, '#ff4a35'], [1, '#c91a09']]); g.beginPath(); g.roundRect(14 * s / 100, 36 * s / 100, 72 * s / 100, 44 * s / 100, 4 * s / 100); g.fill();
    for (const cx of [30, 70]) {
      g.fillStyle = '#a81408'; g.beginPath(); g.ellipse(cx * s / 100, 34 * s / 100, 11 * s / 100, 5 * s / 100, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d92410'; g.fillRect((cx - 11) * s / 100, 24 * s / 100, 22 * s / 100, 10 * s / 100);
      g.fillStyle = '#ff5a45'; g.beginPath(); g.ellipse(cx * s / 100, 24 * s / 100, 11 * s / 100, 5 * s / 100, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#f2cd37'; poly(g, [[50, 62], [40, 76], [60, 76]], s / 100); g.fill();
  },
  block(g, s) {
    const grass = ['#6aa84f', '#73b04f', '#5e9e3c'];
    const px = s / 10;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { g.fillStyle = grass[(x * 7 + y * 3) % 3]; g.fillRect(x * px, y * px, px + 1, px + 1); }
    const rows = ['....XX....', '...XXXX...', '..XXXXXX..', '.XXXXXXXX.', 'XXXX..XXXX', '....XX....', '....XX....', '....XX....'];
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (ch !== 'X') return;
      g.fillStyle = '#000'; g.fillRect(x * px, (y + 1) * px, px + 1, px + 1);
      g.fillStyle = x % 2 ? '#3f76e4' : '#9ec3ff'; g.fillRect(x * px + 2, (y + 1) * px + 2, px - 3, px - 3);
    }));
  },
};

export function drawAppIcon(look, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g.roundRect) g.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
  (ART[look] || ART.souls)(g, size);
  return c;
}

export const iconUrl = (look, size) => drawAppIcon(look, size).toDataURL('image/png');

// Points the page's icon links and manifest at a look's icon. `look` null
// restores the icons that ship with the app.
let baseManifest = null;
export async function setAppIcon(look) {
  const apple = document.querySelector('link[rel="apple-touch-icon"]');
  const fav = document.querySelectorAll('link[rel="icon"]');
  const man = document.querySelector('link[rel="manifest"]');
  if (!look || !ART[look]) {
    if (apple) apple.href = 'icons/apple-touch-icon.png';
    fav.forEach((l) => { l.href = l.sizes?.value === '32x32' ? 'icons/favicon-32.png' : 'icons/icon-192.png'; });
    if (man && baseManifest) man.href = baseManifest;
    return;
  }
  if (apple) apple.href = iconUrl(look, 180);
  fav.forEach((l) => { l.href = iconUrl(look, l.sizes?.value === '32x32' ? 32 : 192); });
  if (man) {
    if (!baseManifest) baseManifest = man.getAttribute('href');
    try {
      const res = await fetch(baseManifest);
      const json = await res.json();
      json.start_url = new URL(json.start_url || './', new URL(baseManifest, location.href)).href;
      json.scope = new URL(json.scope || './', new URL(baseManifest, location.href)).href;
      json.icons = [192, 512].map((n) => ({ src: iconUrl(look, n), sizes: `${n}x${n}`, type: 'image/png' }))
        .concat([{ src: iconUrl(look, 512), sizes: '512x512', type: 'image/png', purpose: 'maskable' }]);
      man.href = URL.createObjectURL(new Blob([JSON.stringify(json)], { type: 'application/manifest+json' }));
    } catch { /* offline: the apple icon and favicon are enough */ }
  }
}
