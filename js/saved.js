// Home, work, starred places and recent destinations, kept on this phone only.
const KEY = 'wb.places', MAX_RECENT = 12, MAX_STARS = 60;
const clean = (p) => ({ title: String(p.title || ''), subtitle: String(p.subtitle || ''), kind: p.kind || '', icon: p.icon || '', coord: [Number(p.coord[0]), Number(p.coord[1])] });
// The same place: within about 25 m.
const same = (a, b) => Math.abs(a.coord[0] - b.coord[0]) < 0.0003 && Math.abs(a.coord[1] - b.coord[1]) < 0.00025;
const valid = (p) => p && Array.isArray(p.coord) && p.coord.length === 2 && p.coord.every(Number.isFinite);

export function createSaved(storage = localStorage) {
  let d = { home: null, work: null, stars: [], recent: [] };
  try {
    const v = JSON.parse(storage.getItem(KEY) || 'null');
    if (v) d = { home: valid(v.home) ? v.home : null, work: valid(v.work) ? v.work : null, stars: (v.stars || []).filter(valid), recent: (v.recent || []).filter(valid) };
  } catch { /* start empty */ }
  const save = () => { try { storage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode: for this visit only */ } };
  return {
    get home() { return d.home; },
    get work() { return d.work; },
    stars: () => d.stars.slice(),
    recent: () => d.recent.slice(),
    // 'home', 'work', 'star' or null
    roleOf(p) { return d.home && same(d.home, p) ? 'home' : d.work && same(d.work, p) ? 'work' : d.stars.some((x) => same(x, p)) ? 'star' : null; },
    set(role, p) { // home or work; p null forgets it
      if (role !== 'home' && role !== 'work') return;
      d[role] = p ? clean(p) : null; save();
    },
    toggleStar(p) {
      const had = d.stars.some((x) => same(x, p));
      d.stars = d.stars.filter((x) => !same(x, p));
      if (!had) d.stars = [clean(p), ...d.stars].slice(0, MAX_STARS);
      save();
      return !had;
    },
    visit(p) { // a place you asked directions to
      if (!valid(p) || p.kind === 'friend' || p.kind === 'party') return; // people move; do not keep where they were
      d.recent = [clean(p), ...d.recent.filter((x) => !same(x, p))].slice(0, MAX_RECENT); save();
    },
    forget(p) { d.recent = d.recent.filter((x) => !same(x, p)); save(); },
    clearRecent() { d.recent = []; save(); },
  };
}
