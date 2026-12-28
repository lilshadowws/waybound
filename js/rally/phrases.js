// What a rally co-driver says, always in English. A call is one or more notes linked by "into" (the next
// corner follows right away) or "and" (shortly after), and may end with the distance to the note after it:
// "Caution, left 2 tightens 1 into right 4, 150."
//
// Notes read direction first, then grade (1 slowest to 6 fastest), then what changes in the corner.
// Distances are rally-style metres without a unit. The calls are recorded (clips.js); these sentences are
// for the phone's or a downloaded voice, which speak when the recordings cannot be loaded.

const SIDE = { L: 'left', R: 'right' };

// One note in words, without its link.
export function noteWords(note) {
  const d = SIDE[note.dir] || '', m = note.mods || {};
  let core;
  switch (note.kind) {
    case 'corner': core = `${d} ${note.grade}`; break;
    case 'hairpin': case 'square': core = `${d} ${note.kind}`; break;
    case 'kink': case 'keep': case 'exit': core = `${note.kind} ${d}`; break;
    case 'chicane': core = `chicane ${d} ${SIDE[note.dir2]}${note.grade <= 6 ? ` ${note.grade}` : ''}`; break;
    case 'roundabout': core = note.exit ? `roundabout, exit ${note.exit}` : `roundabout ${d}`.trim(); break;
    case 'crest': case 'dip': core = m.big ? `big ${note.kind}` : note.kind; break;
    case 'tjunction': core = 'T junction'; break;
    default: core = '';
  }
  const out = [];
  if (m.junction && note.kind !== 'tjunction') out.push(m.tjunction ? 'T junction,' : 'junction,');
  out.push(core);
  if (m.maybe) out.push('maybe');
  if (m.tightens) out.push(`tightens${typeof m.tightens === 'number' ? ' ' + m.tightens : ''}`);
  if (m.opens) out.push(`opens${typeof m.opens === 'number' ? ' ' + m.opens : ''}`);
  if (m.veryLong) out.push('very long'); else if (m.long) out.push('long');
  if (m.overCrest) out.push('over crest');
  return out.join(' ');
}

// A whole call: { notes: [{ note, link }], distAfter, brake } -> one sentence.
export function callText(call) {
  let text = call.notes.map(({ note, link }, i) => (i ? (link === 'into' ? 'into ' : 'and ') : '') + noteWords(note)).join(' ');
  if (call.brake) text = `brake, ${text}`;
  else if (call.notes[0].note.mods.caution) text = `caution, ${text}`;
  if (call.distAfter) text += `, ${call.distAfter}`;
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

// Compact form for the screen: "L4 tightens 2", "R hairpin", "Crest".
export function noteShort(note) {
  const d = note.dir || '';
  const m = note.mods || {};
  let s;
  switch (note.kind) {
    case 'corner': s = `${d}${note.grade}`; break;
    case 'hairpin': s = `${d} hairpin`; break;
    case 'square': s = `${d} square`; break;
    case 'kink': s = `${d} kink`; break;
    case 'chicane': s = `Chicane ${note.dir}${note.dir2}`; break;
    case 'keep': s = `Keep ${d}`; break;
    case 'exit': s = `Exit ${d}`; break;
    case 'roundabout': s = note.exit ? `Roundabout ${note.exit}` : 'Roundabout'; break;
    case 'crest': s = m.big ? 'Big crest' : 'Crest'; break;
    case 'dip': s = m.big ? 'Big dip' : 'Dip'; break;
    case 'tjunction': s = 'T junction'; break;
    default: s = note.kind;
  }
  if (m.maybe) s += '?';
  if (m.tightens) s += ` tightens${typeof m.tightens === 'number' ? ' ' + m.tightens : ''}`;
  if (m.opens) s += ` opens${typeof m.opens === 'number' ? ' ' + m.opens : ''}`;
  if (m.veryLong) s += ' very long'; else if (m.long) s += ' long';
  if (m.overCrest) s += ' over crest';
  if (m.junction) s += ' (junction)';
  return s;
}

// A big glyph for the banner arrow: "L4", "R⮌", "⟳".
export function noteGlyph(note) {
  switch (note.kind) {
    case 'corner': return `${note.dir}${note.grade}`;
    case 'hairpin': return `${note.dir}⮌`;
    case 'square': return `${note.dir}⌐`;
    case 'kink': return `${note.dir}~`;
    case 'chicane': return '≷';
    case 'keep': case 'exit': return note.dir === 'L' ? '↖' : '↗';
    case 'roundabout': return '⟳';
    case 'crest': return '⌒';
    case 'dip': return '◡';
    case 'tjunction': return '⊤';
    default: return '•';
  }
}
