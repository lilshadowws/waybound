import assert from 'node:assert/strict';
import { road, toLonLat } from './rallyfixtures.mjs';
import { buildNotes, gradeFor, profileNotes, stepInfo } from '../js/rally/analyze.js';
import { resample, pointAt, segBearing } from '../js/rally/geometry.js';
import { callText, noteWords, noteShort, PACE_LANGS } from '../js/rally/phrases.js';
import { createCaller, createMemory, roundDistance, LEAD_TIME, talkTime } from '../js/rally/caller.js';
import { createRally } from '../js/rally/session.js';
import { roadAhead } from '../js/rally/roadahead.js';
import { parseGpx, toGpx, thin, encodePolyline, decodeGeometry, offlineRoute } from '../js/rally/routes.js';
import { terrariumHeight, tilePos, sampleTile, createElevation } from '../js/rally/elevation.js';
import { cumulative } from '../js/geo.js';
import { LANGS } from '../js/voice.js';

const kinds = (notes) => notes.map((n) => `${n.kind}${n.dir || ''}${n.dir2 || ''}${n.kind === 'corner' || n.kind === 'chicane' ? n.grade : ''}`);

// ---- grading -------------------------------------------------------------------------------
assert.equal(gradeFor(10), 1);
assert.equal(gradeFor(30), 2);
assert.equal(gradeFor(50), 3);
assert.equal(gradeFor(90), 4);
assert.equal(gradeFor(150), 5);
assert.equal(gradeFor(200), 6);
assert.equal(gradeFor(400), 7);

// Each radius of a clean arc gets its grade, at the right place.
for (const [radius, grade] of [[28, 2], [48, 3], [80, 4], [130, 5], [210, 6]]) {
  const r = road().straight(300).arc(radius, 70, 'R').straight(300);
  const { notes } = buildNotes({ coords: r.coords() });
  assert.equal(notes.length, 1, `one corner for R${radius}`);
  const n = notes[0];
  assert.equal(n.kind, 'corner'); assert.equal(n.dir, 'R'); assert.equal(n.grade, grade, `R${radius} is a ${grade}`);
  assert.ok(Math.abs(n.start - 300) < 15, `starts where the arc starts (${n.start})`);
  assert.ok(Math.abs(n.end - (300 + radius * 70 * Math.PI / 180)) < 20, 'ends where the arc ends');
}

// A whole stage: square, hairpin, chicane, tightening and long corners, a junction-like vertex.
{
  const r = road().straight(300).arc(15, 90, 'L').straight(200).arc(80, 60, 'R').straight(150).arc(10, 180, 'L').straight(100)
    .arc(40, 45, 'L').straight(5).arc(40, 45, 'R').straight(200).arc(120, 40, 'R').arc(30, 60, 'R').straight(300)
    .arc(60, 130, 'L').straight(300).vertex(90, 'R').straight(200).arc(400, 20, 'L').straight(100);
  const { notes } = buildNotes({ coords: r.coords() });
  assert.deepEqual(kinds(notes), ['squareL', 'cornerR4', 'hairpinL', 'chicaneLR3', 'cornerR5', 'cornerL3', 'squareR']);
  assert.ok(notes[0].mods.caution, 'a slow corner after 300 m of straight: caution');
  assert.equal(notes[4].mods.tightens, 2, 'the 120 m into 30 m corner tightens to a 2');
  assert.ok(notes[5].mods.long, '130 degrees of a 60 m radius is long');
  assert.ok(notes[6].mods.maybe, 'a corner mapped as one sharp point is not presented as measured');
  // positions are on the map, ids unique
  assert.equal(new Set(notes.map((n) => n.id)).size, notes.length);
  for (const n of notes) assert.ok(Array.isArray(n.pos) && Number.isFinite(n.pos[0]));
}

// Opening corner.
{
  const r = road().straight(300).arc(25, 50, 'L').arc(90, 50, 'L').straight(300);
  const n = buildNotes({ coords: r.coords() }).notes[0];
  assert.equal(n.grade, 2); assert.equal(n.mods.opens, 4);
}

// Straight roads, and slight curves of fast roads, give no notes.
assert.equal(buildNotes({ coords: road().straight(2000).coords() }).notes.length, 0);
assert.equal(buildNotes({ coords: road().straight(500).arc(800, 15, 'L').straight(500).coords() }).notes.length, 0);

// The result does not depend on how densely the road is mapped (within a grade).
for (const every of [3, 8, 12]) {
  const r = road().straight(300).arc(45, 80, 'L', every).straight(300).arc(12, 170, 'R', every).straight(300);
  const ks = kinds(buildNotes({ coords: r.coords() }).notes);
  assert.ok(['cornerL3', 'cornerL2'].includes(ks[0]) && ks[1] === 'hairpinR', `points every ${every} m: ${ks}`);
}

// GPS-like jitter of half a metre does not invent or drop corners.
{
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const r = road().straight(300).arc(45, 80, 'L').straight(300).arc(100, 60, 'R').straight(300);
  const noisy = r.coords().map(([x, y]) => [x + rnd() * 0.000008, y + rnd() * 0.000006]);
  assert.deepEqual(kinds(buildNotes({ coords: noisy }).notes).map((k) => k.slice(0, 7)), ['cornerL', 'cornerR']);
}

// ---- route steps: junctions, roundabouts, forks ------------------------------------------------
{
  const r = road().straight(400).mark('j1').vertex(90, 'L').straight(300).mark('rb').arc(12, 60, 'R').arc(12, 200, 'L').arc(12, 50, 'R').mark('rbx').straight(300).mark('fork').straight(300);
  const ll = r.coords();
  const at = (k) => ll[r.marks[k]];
  const steps = [
    { distance: 400, maneuver: { type: 'depart', location: ll[0] } },
    { distance: 300, maneuver: { type: 'turn', modifier: 'left', location: at('j1') } },
    { distance: 80, maneuver: { type: 'roundabout', exit: 2, modifier: 'straight', location: at('rb') } },
    { distance: 300, maneuver: { type: 'exit roundabout', modifier: 'straight', location: at('rbx') } },
    { distance: 300, maneuver: { type: 'fork', modifier: 'slight right', location: at('fork') } },
    { distance: 0, maneuver: { type: 'arrive', location: ll[ll.length - 1] } },
  ];
  const info = stepInfo(ll, cumulative(ll), steps);
  assert.ok(Math.abs(info[1].at - 400) < 5 && info[2].at > info[1].at && info[4].at > info[3].at, 'steps placed in order along the line');
  const { notes } = buildNotes({ coords: ll, steps });
  assert.deepEqual(kinds(notes), ['squareL', 'roundabout', 'keepR']);
  assert.ok(notes[0].mods.junction && !notes[0].mods.maybe, 'the left turn is a junction, and certain');
  assert.equal(notes[1].exit, 2);
  assert.equal(noteWords(notes[1], 'en'), 'roundabout, exit 2');
  assert.equal(callText({ notes: [{ note: notes[0] }] }, 'en'), 'Junction, left square.');
}

// T junction: "end of road".
{
  const r = road().straight(400).mark('t').vertex(90, 'R').straight(300);
  const ll = r.coords();
  const steps = [{ distance: 400, maneuver: { type: 'depart', location: ll[0] } }, { distance: 300, maneuver: { type: 'end of road', modifier: 'right', location: ll[r.marks.t] } }];
  const n = buildNotes({ coords: ll, steps }).notes[0];
  assert.ok(n.mods.tjunction);
  assert.equal(callText({ notes: [{ note: n }] }, 'en'), 'T junction, right square.');
}

// ---- crests and dips from elevation ----------------------------------------------------------------
{
  // a road over a hill: climbs 7 %, tops out over 40 m, then falls 7 %
  const r = road().straight(2000, 10);
  const ll = r.coords();
  const lat0 = ll[0][1];
  const along = (p) => (p[1] - lat0) * 110540;
  const hill = (p) => { const x = along(p); if (x < 800) return 300; if (x < 1000) return 300 + (x - 800) * 0.07; if (x < 1040) return 314; if (x < 1240) return 314 - (x - 1040) * 0.07; return 300; };
  const { notes } = buildNotes({ coords: ll, elevation: hill });
  const kinds2 = notes.map((n) => n.kind);
  assert.deepEqual(kinds2, ['crest'], 'the foot of a 7 % climb is not a dip; the top is a crest');
  const crest = notes[0];
  assert.ok(!crest.mods.big && Math.abs((crest.start + crest.end) / 2 - 1020) < 30, `crest at the top (${crest.start})`);
  const sharp = (p) => { const x = along(p); return 300 + Math.max(0, 12 - Math.abs(x - 1000) * 0.11); };
  const big = buildNotes({ coords: ll, elevation: sharp }).notes.filter((n) => n.kind === 'crest');
  assert.ok(big.length === 1 && big[0].mods.big, 'a sharp 11 % over 11 % top is a big crest');

  // a bridge over a valley: the terrain drops far more steeply than a road can: not called
  const valley = (p) => { const x = along(p); return x > 900 && x < 1100 ? 300 - 40 * Math.sin(((x - 900) / 200) * Math.PI) : 300; };
  assert.equal(buildNotes({ coords: ll, elevation: valley }).notes.length, 0, 'no dip for a bridge over a valley');
  // no data: no calls
  assert.equal(buildNotes({ coords: ll, elevation: () => NaN }).notes.length, 0);
  // a crest inside a corner is said with the corner
  const r2 = road().straight(900, 10).arc(80, 60, 'L').straight(900, 10);
  const ll2 = r2.coords();
  const c2 = cumulative(ll2);
  const s2 = resample(ll2, c2, 5);
  const posAlong = (p) => { let best = 0, bd = Infinity; s2.pts.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = s2.along[i]; } }); return best; };
  const hill2 = (p) => { const x = posAlong(p); const top = 942; return 300 - Math.min(14, Math.max(0, Math.abs(x - top) - 20) * 0.07); };
  const corner = buildNotes({ coords: ll2, elevation: hill2 }).notes.find((n) => n.kind === 'corner');
  assert.ok(corner.mods.overCrest, 'left 4 over crest');
  assert.match(noteWords(corner, 'en'), /over crest$/);
  // only the requested window is looked at
  assert.equal(profileNotes(resample(ll, cumulative(ll), 5), hill, [0, 600]).length, 0);
}

// ---- phrases: every app language, no gaps ------------------------------------------------------------
{
  const sample = [
    { kind: 'corner', dir: 'L', grade: 3, mods: { caution: true, tightens: 2, long: true } },
    { kind: 'hairpin', dir: 'R', grade: 1, mods: { overCrest: true } },
    { kind: 'square', dir: 'L', grade: 1, mods: { junction: true, maybe: true } },
    { kind: 'chicane', dir: 'R', dir2: 'L', grade: 4, mods: {} },
    { kind: 'kink', dir: 'R', grade: 7, mods: {} },
    { kind: 'keep', dir: 'L', grade: 5, mods: {} },
    { kind: 'exit', dir: 'R', grade: 5, mods: {} },
    { kind: 'roundabout', exit: 3, mods: {} },
    { kind: 'roundabout', dir: 'R', mods: {} },
    { kind: 'crest', mods: { big: true } },
    { kind: 'dip', mods: {} },
    { kind: 'tjunction', mods: {} },
    { kind: 'corner', dir: 'R', grade: 5, mods: { opens: 6, veryLong: true } },
  ];
  for (const l of LANGS) {
    for (const note of sample) {
      const w = noteWords(note, l.id);
      assert.ok(w && !/[{}]|undefined|null/.test(w), `${l.id} ${note.kind}: "${w}"`);
    }
    const t = callText({ notes: [{ note: sample[0] }, { note: sample[1], link: 'into' }, { note: sample[3], link: 'and' }], distAfter: 150 }, l.id);
    assert.ok(/\.$/.test(t) && t.includes('150') && !/\s{2}|undefined/.test(t), `${l.id}: ${t}`);
    assert.equal(t[0], t[0].toLocaleUpperCase());
  }
  assert.deepEqual(PACE_LANGS.sort(), [...new Set(LANGS.map((l) => l.id.slice(0, 2)))].sort(), 'pace notes exist for every voice language');
  assert.equal(callText({ notes: [{ note: sample[0] }, { note: sample[1], link: 'into' }], distAfter: 150 }, 'en'),
    'Caution, left 3 tightens 2 long into right hairpin over crest, 150.');
  assert.equal(callText({ notes: [{ note: sample[0] }], brake: true }, 'de-DE'), 'Bremsen, links 3 macht zu 2 lang.');
  assert.equal(callText({ notes: [{ note: { kind: 'corner', dir: 'R', grade: 4, mods: {} } }] }, 'fr-FR'), 'Droite 4.');
  assert.equal(noteShort(sample[0]), 'L3 tightens 2 long');
}

// ---- the caller ------------------------------------------------------------------------------------
assert.equal(roundDistance(140), 150);
assert.equal(roundDistance(63), 70);
{
  const notes = [
    { id: 'a', kind: 'corner', dir: 'L', grade: 4, start: 500, end: 540, pos: toLonLat([0, 500]), mods: {}, radius: 80 },
    { id: 'b', kind: 'corner', dir: 'R', grade: 3, start: 555, end: 590, pos: toLonLat([0, 555]), mods: {}, radius: 50 },  // 15 m later: "into"
    { id: 'c', kind: 'corner', dir: 'L', grade: 5, start: 620, end: 660, pos: toLonLat([0, 620]), mods: {}, radius: 140 }, // 30 m: "and"
    { id: 'd', kind: 'corner', dir: 'R', grade: 2, start: 810, end: 830, pos: toLonLat([0, 810]), mods: {}, radius: 25 },  // 150 m on
    { id: 'e', kind: 'hairpin', dir: 'L', grade: 1, start: 1500, end: 1530, pos: toLonLat([0, 1500]), mods: {}, radius: 10 },
  ];
  let t = 0;
  const caller = createCaller({ memory: createMemory({ now: () => t }) });
  caller.setPlan({ id: 'p1', notes });
  const v = 20; // m/s, 72 km/h: lead = 20 * (5 + 0.6 + time to say the call)
  const calls = [];
  for (let along = 0; along < 1600; along += 5) {
    t += 250;
    const c = caller.update({ along, speed: v });
    if (c) calls.push({ along, c });
  }
  assert.deepEqual(calls.map(({ c }) => c.notes.map((x) => x.note.id).join('+')), ['a+b+c', 'd', 'e'], 'every note once, close ones together');
  assert.equal(calls[0].c.notes[1].link, 'into'); assert.equal(calls[0].c.notes[2].link, 'and');
  assert.equal(calls[0].c.distAfter, 150);
  for (const { along, c } of calls) {
    const ahead = c.at - along;
    const want = v * (LEAD_TIME + 0.6 + c.talk);
    assert.ok(c.talk >= 0.8, 'the time to say it is counted');
    assert.ok(ahead <= want && ahead >= want - 5, `said in full about 5 s ahead (${ahead} m, wanted ${want})`);
  }
  // timed with the speed of the moment: faster means earlier, and a longer call starts earlier too
  {
    const at = (speed, ns) => { const c = createCaller(); c.setPlan({ id: 's' + speed, notes: ns }); for (let a = 0; a < 2000; a += 1) { const r = c.update({ along: a, speed }); if (r) return r.at - a; } return null; };
    const one = [{ ...notes[3], start: 1000, end: 1020 }];
    assert.ok(at(36, one) > at(14, one) * 2, 'at 130 km/h the call comes much further out than at 50 km/h');
    assert.ok(at(14, notes.slice(0, 3)) > at(14, [notes[0]]) + 10, 'a three-note call starts earlier than a one-note call');
    assert.ok(talkTime([{ note: notes[0] }]) < talkTime([{ note: notes[0] }, { note: notes[1], link: 'into' }], 150));
  }
  // a hairpin at 72 km/h: brake
  assert.equal(calls[2].c.brake, true);
  assert.equal(calls[0].c.brake, true, 'the right 3 in the chain is too fast at 72 km/h');
  const fast = createCaller();
  fast.setPlan({ id: 'f', notes: [notes[0]] });
  assert.equal(fast.update({ along: 400, speed: 20 }).brake, false, 'a 4 at 72 km/h needs no braking call');

  // slow driving: never less than 70 m ahead
  const slow = createCaller();
  slow.setPlan({ id: 'p2', notes });
  let first = null;
  for (let along = 0; along < 600 && !first; along += 2) { const c = slow.update({ along, speed: 3 }); if (c) first = { along, c }; }
  assert.ok(first.c.at - first.along <= 70 && first.c.at - first.along >= 66);

  // jumping in right before a corner: it is dropped, not read behind you
  const late = createCaller();
  late.setPlan({ id: 'p3', notes });
  assert.equal(late.update({ along: 790, speed: 25 }), null, 'the corner 20 m ahead at 90 km/h is not read');
  assert.equal(late.update({ along: 1360, speed: 25 }).notes[0].note.id, 'e', 'the next one is');

  // a new plan of the same road (re-route): nothing read again
  const mem = createMemory({ now: () => t });
  const a1 = createCaller({ memory: mem });
  a1.setPlan({ id: 'r1', notes });
  assert.ok(a1.update({ along: 400, speed: 20 }));
  const moved = notes.map((n) => ({ ...n, id: 'x' + n.id, start: n.start - 300, end: n.end - 300 })); // the new route starts elsewhere
  a1.setPlan({ id: 'r2', notes: moved });
  const again = a1.update({ along: 100, speed: 20 });
  assert.equal(again, null, 'a, b and c are not read twice after the re-route');
  // a loop driven twice: the same corner on the next lap is read again
  const lap = createCaller();
  const loopNotes = [notes[0], { ...notes[0], id: 'a2', start: 5500, end: 5540 }];
  lap.setPlan({ id: 'loop', notes: loopNotes });
  assert.ok(lap.update({ along: 400, speed: 20 }));
  assert.ok(lap.update({ along: 5400, speed: 20 }), 'second lap');
  // peek does not mark anything
  const pk = createCaller();
  pk.setPlan({ id: 'pk', notes });
  assert.equal(pk.peek({ along: 0, speed: 20 }).notes[0].note.id, 'a');
  assert.equal(pk.update({ along: 0, speed: 20 }), null);
  assert.equal(pk.update({ along: 380, speed: 20 }).notes[0].note.id, 'a');
}

// ---- a whole trip through the session, with a re-route halfway --------------------------------------
{
  const r = road().straight(300).arc(30, 90, 'L').straight(400).arc(80, 70, 'R').straight(150).arc(15, 160, 'L').straight(500);
  const geometry = r.coords();
  const cum = cumulative(geometry);
  const spoken = [];
  let t = 0;
  const rally = createRally({ speak: (call) => spoken.push(callText(call, 'en')), now: () => t });
  const nav = { id: 'n1', geometry, cum, route: { steps: [] } };
  for (let along = 0; along < 900; along += 10) { t += 500; rally.route(nav, along, 20); }
  // re-route from 900 m: same road ahead, new plan
  const rest = geometry.filter((_, i) => cum[i] >= 880);
  const nav2 = { id: 'n2', geometry: rest, cum: cumulative(rest), route: { steps: [] } };
  for (let along = 0; along < nav2.cum[nav2.cum.length - 1]; along += 10) { t += 500; rally.route(nav2, along, 20); }
  assert.deepEqual(spoken, ['Brake, left 2, 400.', 'Right 4, 150.', 'Brake, left hairpin.'], 'each corner once, across the re-route');
  assert.equal(rally.upcoming(5000).length, 0);
}

// ---- driving without a route: follow the road ----------------------------------------------------------
{
  // a main road with a bend, a side road joining it, and a T junction at its end
  const main = road([0, 0], 0).straight(200, 20).mark('side').straight(200, 20).arc(40, 90, 'R', 6).straight(150, 25).mark('t').local();
  const tEnd = main[main.length - 1];
  const ways = [
    { id: 1, tags: { highway: 'secondary', name: 'Hill Road' }, pts: main.map(toLonLat) },
    { id: 2, tags: { highway: 'residential', name: 'Side Lane' }, pts: [main[10], [-150, 200]].map(toLonLat) },
    { id: 3, tags: { highway: 'tertiary', name: 'Cross Street' }, pts: [[tEnd[0], tEnd[1] - 200], tEnd, [tEnd[0], tEnd[1] + 200]].map(toLonLat) },
  ];
  const ra = roadAhead(ways, toLonLat([0.5, 20]), 0);
  assert.equal(ra.end, 'tjunction');
  const len = ra.cum[ra.cum.length - 1];
  assert.ok(Math.abs(len - (380 + 40 * Math.PI / 2 + 150)) < 10, `follows Hill Road to the T junction (${len})`);
  // heading the other way on the same road: away from the bend
  const back = roadAhead(ways, toLonLat([0.5, 300]), 180);
  assert.ok(back.coords[back.coords.length - 1][1] < toLonLat([0, 1])[1], 'heads south');
  // a one-way road against its direction is not followed
  const one = [{ id: 9, tags: { highway: 'residential', oneway: 'yes' }, pts: [[0, 0], [0, 300]].map(toLonLat) }];
  assert.equal(roadAhead(one, toLonLat([0, 100]), 180), null);

  const spoken = [];
  let t = 0;
  const rally = createRally({ speak: (call) => spoken.push(callText(call, 'en')), now: () => t });
  // drive along Hill Road, 14 m/s, a fix every 10 m
  for (let d = 20; d < len - 20; d += 10) {
    t += 700;
    const p = pointAt(ra.coords, ra.cum, d).p, q = pointAt(ra.coords, ra.cum, d + 3).p;
    rally.free(ways, p, segBearing(p, q), 14);
  }
  assert.deepEqual(spoken, ['Right 3, 150.', 'T junction.'], 'the bend, then the junction, each once');
}

// ---- custom routes: GPX, thinning, storage format ---------------------------------------------------
{
  const gpx = `<?xml version="1.0"?><gpx><trk><name>Col de Turini</name><trkseg>
    <trkpt lat="43.9770" lon="7.3920"><ele>1600</ele></trkpt>
    <trkpt lon='7.3930' lat='43.9780'/>
    <trkpt lat="43.9790" lon="7.3950"></trkpt></trkseg></trk></gpx>`;
  const g = parseGpx(gpx);
  assert.equal(g.name, 'Col de Turini');
  assert.deepEqual(g.points, [[7.392, 43.977], [7.393, 43.978], [7.395, 43.979]]);
  assert.deepEqual(parseGpx('<gpx><rte><rtept lat="1" lon="2"/><rtept lat="1.1" lon="2.1"/></rte></gpx>').points, [[2, 1], [2.1, 1.1]]);
  assert.equal(parseGpx('not xml').points.length, 0);
  const back = parseGpx(toGpx('A & B', g.points));
  assert.equal(back.name, 'A & B');
  for (const n of ['Tom & Anna <3 "Rax" [Nord]', "&amp; stays &amp;", 'Großglockner 🏔']) assert.equal(parseGpx(toGpx(n, g.points)).name, n, 'a name comes back as it was');
  for (const [xml, n] of [['&#75;&#x61;r&#x74;', 'Kart'], ['<![CDATA[ A &amp; B [1] <b> ]]>', 'A &amp; B [1] <b>'], ['a&#0;b&#x110000;c', 'a b c'], ['&auml; & x', '&auml; & x']]) assert.equal(parseGpx(`<gpx><trk><name>${xml}</name></trk></gpx>`).name, n, xml);
  assert.deepEqual(back.points, g.points);
  // a winding 600-point track becomes at most 25 points that keep its corners
  const track = road().straight(500, 5).arc(50, 90, 'L', 5).straight(500, 5).arc(30, 120, 'R', 5).straight(800, 5).coords();
  const th = thin(track, 25);
  assert.ok(th.length <= 25 && th.length >= 4, `${th.length} points`);
  assert.deepEqual(th[0], track[0]); assert.deepEqual(th[th.length - 1], track[track.length - 1]);
  const enc = decodeGeometry(encodePolyline(track));
  assert.ok(enc.every((p, i) => Math.abs(p[0] - track[i][0]) < 1e-6 && Math.abs(p[1] - track[i][1]) < 1e-6));
  const off = offlineRoute(track, 'x');
  assert.equal(off.steps[0].maneuver.type, 'depart'); assert.equal(off.steps[1].maneuver.type, 'arrive');
  assert.ok(Math.abs(off.distance - cumulative(track).at(-1)) < 1e-6);
  // a custom route gets the same analysis as any route
  assert.ok(buildNotes({ coords: enc }).notes.length >= 2);
}

// ---- elevation tiles --------------------------------------------------------------------------------
{
  assert.equal(terrariumHeight(128, 0, 0), 0);
  assert.equal(terrariumHeight(129, 44, 128), 300.5);
  const p = tilePos(13.0, 47.3, 13);
  assert.equal(p.tx, 4391); assert.equal(p.ty, 2871);
  const h = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) h[y * 256 + x] = x * 2 + y;
  assert.ok(Math.abs(sampleTile(h, 100.5, 50.5) - 250) < 1e-6);
  assert.ok(Math.abs(sampleTile(h, 101, 50.5) - 251) < 1e-6, 'bilinear between pixels');
  // loads each tile once, answers NaN until it is there
  const loads = [];
  let ready = null;
  const el = createElevation({ load: (u) => { loads.push(u); return new Promise((r) => { ready = () => r(h); }); }, onTile: () => {} });
  assert.ok(Number.isNaN(el.at([13.0, 47.3])));
  el.at([13.0, 47.3]); el.prepare([[13.0, 47.3]]);
  assert.equal(loads.length, 1);
  assert.match(loads[0], /terrarium\/13\/4391\/2871\.png$/);
  ready();
  await Promise.resolve(); await Promise.resolve();
  assert.ok(Number.isFinite(el.at([13.0, 47.3])));
}

// ---- the speech queue: a pace call that the natural voice cannot prepare in time goes to the phone voice sooner
{
  const { createSpeaker } = await import('../js/speaker.js');
  let t = 0; const list = [];
  const timers = { set: (fn, ms) => { list.push({ at: t + ms, fn }); return list.length; }, clear: (id) => { if (list[id - 1]) list[id - 1].fn = () => {}; } };
  const run = async (ms) => { t += ms; for (const x of list) if (x.at <= t && x.fn) { const f = x.fn; x.fn = null; f(); } for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const events = [];
  const slow = { available: () => true, prepare: () => new Promise(() => {}), play: () => ({ stop() {} }) };
  const quick = { available: () => true, prepare: (it) => Promise.resolve({ text: it.text, duration: 1 }), play: () => ({ stop() {} }) };
  const sp = createSpeaker({ engine: slow, fallback: quick, now: () => t, timers, prepareTimeout: 4000, onEvent: (e) => events.push(e) });
  sp.say({ id: 'pn:1', text: 'Left 4.', prepareTimeout: 1800 });
  await run(1900);
  assert.ok(events.some((e) => e.type === 'fallback' && e.id === 'pn:1'), 'pace call fell back after 1.8 s');
  sp.say({ id: 'turn:1', text: 'Turn left.' });
  await run(1900);
  assert.ok(!events.some((e) => e.type === 'fallback' && e.id === 'turn:1'), 'a normal sentence still waits for the natural voice');
}

console.log('rally tests passed');
