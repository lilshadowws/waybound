// What a rally co-driver says, in every voice language. A call is one or more notes linked by "into"
// (the next corner follows right away) or "and" (shortly after), and may end with the distance to the
// note after it: "Caution, left 2 tightens 1 into right 4, 150."
//
// Notes read direction first, then grade (1 slowest to 6 fastest), then what changes in the corner.
// Distances are rally-style metres without a unit.

const W = {
  en: {
    L: 'left', R: 'right', side: { L: 'left', R: 'right' },
    corner: '{d} {g}', hairpin: '{d} hairpin', square: '{d} square', kink: 'kink {d}', chicane: 'chicane {d} {d2}',
    keep: 'keep {s}', exit: 'exit {s}', roundabout: 'roundabout', roundaboutExit: 'roundabout, exit {n}', roundaboutSide: 'roundabout {s}',
    crest: 'crest', bigCrest: 'big crest', dip: 'dip', bigDip: 'big dip', tjunction: 'T junction', junction: 'junction',
    caution: 'caution', brake: 'brake', tightens: 'tightens', opens: 'opens', long: 'long', veryLong: 'very long',
    overCrest: 'over crest', maybe: 'maybe', into: 'into', and: 'and', comma: ', ',
  },
  de: {
    L: 'links', R: 'rechts', side: { L: 'links', R: 'rechts' },
    corner: '{d} {g}', hairpin: 'Haarnadel {d}', square: '{d} rechtwinklig', kink: 'Knick {d}', chicane: 'Schikane {d} {d2}',
    keep: '{s} halten', exit: 'Ausfahrt {s}', roundabout: 'Kreisverkehr', roundaboutExit: 'Kreisverkehr, Ausfahrt {n}', roundaboutSide: 'Kreisverkehr {s}',
    crest: 'Kuppe', bigCrest: 'große Kuppe', dip: 'Senke', bigDip: 'tiefe Senke', tjunction: 'T-Kreuzung', junction: 'Kreuzung',
    caution: 'Achtung', brake: 'bremsen', tightens: 'macht zu', opens: 'macht auf', long: 'lang', veryLong: 'sehr lang',
    overCrest: 'über Kuppe', maybe: 'vielleicht', into: 'in', and: 'und', comma: ', ',
  },
  fr: {
    L: 'gauche', R: 'droite', side: { L: 'gauche', R: 'droite' },
    corner: '{d} {g}', hairpin: 'épingle {d}', square: 'angle {d}', kink: 'cassure {d}', chicane: 'chicane {d} {d2}',
    keep: 'reste à {s}', exit: 'sortie à {s}', roundabout: 'rond-point', roundaboutExit: 'rond-point, sortie {n}', roundaboutSide: 'rond-point à {s}',
    crest: 'bosse', bigCrest: 'grosse bosse', dip: 'creux', bigDip: 'gros creux', tjunction: 'carrefour en T', junction: 'carrefour',
    caution: 'attention', brake: 'freine', tightens: 'serre', opens: 'ouvre', long: 'long', veryLong: 'très long',
    overCrest: 'sur bosse', maybe: 'peut-être', into: 'dans', and: 'et', comma: ', ',
  },
  es: {
    L: 'izquierda', R: 'derecha', side: { L: 'izquierda', R: 'derecha' },
    corner: '{d} {g}', hairpin: 'horquilla a {d}', square: 'escuadra a {d}', kink: 'ligera a {d}', chicane: 'chicane {d} {d2}',
    keep: 'mantente a la {s}', exit: 'salida a la {s}', roundabout: 'rotonda', roundaboutExit: 'rotonda, salida {n}', roundaboutSide: 'rotonda a la {s}',
    crest: 'cambio de rasante', bigCrest: 'cambio de rasante fuerte', dip: 'badén', bigDip: 'badén fuerte', tjunction: 'cruce en T', junction: 'cruce',
    caution: 'cuidado', brake: 'frena', tightens: 'cierra', opens: 'abre', long: 'larga', veryLong: 'muy larga',
    overCrest: 'en rasante', maybe: 'quizá', into: 'seguida', and: 'y', comma: ', ',
  },
  it: {
    L: 'sinistra', R: 'destra', side: { L: 'sinistra', R: 'destra' },
    corner: '{d} {g}', hairpin: 'tornante a {d}', square: 'squadra a {d}', kink: 'leggera a {d}', chicane: 'chicane {d} {d2}',
    keep: 'tieni la {s}', exit: 'uscita a {s}', roundabout: 'rotonda', roundaboutExit: 'rotonda, uscita {n}', roundaboutSide: 'rotonda a {s}',
    crest: 'dosso', bigCrest: 'dosso forte', dip: 'avvallamento', bigDip: 'avvallamento forte', tjunction: 'incrocio a T', junction: 'incrocio',
    caution: 'attenzione', brake: 'frena', tightens: 'chiude', opens: 'apre', long: 'lunga', veryLong: 'molto lunga',
    overCrest: 'su dosso', maybe: 'forse', into: 'in', and: 'e', comma: ', ',
  },
  nl: {
    L: 'links', R: 'rechts', side: { L: 'links', R: 'rechts' },
    corner: '{d} {g}', hairpin: 'haarspeld {d}', square: 'haaks {d}', kink: 'knik {d}', chicane: 'chicane {d} {d2}',
    keep: 'houd {s} aan', exit: 'afrit {s}', roundabout: 'rotonde', roundaboutExit: 'rotonde, afslag {n}', roundaboutSide: 'rotonde {s}',
    crest: 'top', bigCrest: 'grote top', dip: 'dip', bigDip: 'diepe dip', tjunction: 'T-splitsing', junction: 'kruising',
    caution: 'let op', brake: 'remmen', tightens: 'sluit', opens: 'opent', long: 'lang', veryLong: 'heel lang',
    overCrest: 'over top', maybe: 'misschien', into: 'in', and: 'en', comma: ', ',
  },
  pt: {
    L: 'esquerda', R: 'direita', side: { L: 'esquerda', R: 'direita' },
    corner: '{d} {g}', hairpin: 'gancho à {d}', square: 'esquadria à {d}', kink: 'ligeira à {d}', chicane: 'chicane {d} {d2}',
    keep: 'mantém a {s}', exit: 'saída à {s}', roundabout: 'rotunda', roundaboutExit: 'rotunda, saída {n}', roundaboutSide: 'rotunda à {s}',
    crest: 'lomba', bigCrest: 'lomba forte', dip: 'depressão', bigDip: 'depressão forte', tjunction: 'entroncamento em T', junction: 'cruzamento',
    caution: 'cuidado', brake: 'trava', tightens: 'fecha', opens: 'abre', long: 'longa', veryLong: 'muito longa',
    overCrest: 'em lomba', maybe: 'talvez', into: 'para', and: 'e', comma: ', ',
  },
  pl: {
    L: 'lewy', R: 'prawy', side: { L: 'w lewo', R: 'w prawo' },
    corner: '{d} {g}', hairpin: 'nawrót {d}', square: '{d} dziewięćdziesiąt', kink: 'załamanie {d}', chicane: 'szykana {d} {d2}',
    keep: 'odbij {s}', exit: 'zjazd {s}', roundabout: 'rondo', roundaboutExit: 'rondo, zjazd {n}', roundaboutSide: 'rondo {s}',
    crest: 'hopa', bigCrest: 'duża hopa', dip: 'dołek', bigDip: 'duży dołek', tjunction: 'skrzyżowanie T', junction: 'skrzyżowanie',
    caution: 'uwaga', brake: 'hamuj', tightens: 'zacieśnia', opens: 'otwiera', long: 'długi', veryLong: 'bardzo długi',
    overCrest: 'na hopie', maybe: 'może', into: 'w', and: 'i', comma: ', ',
  },
  cs: {
    L: 'levá', R: 'pravá', side: { L: 'vlevo', R: 'vpravo' },
    corner: '{d} {g}', hairpin: 'vracečka {d}', square: '{d} devadesát', kink: 'zlom {d}', chicane: 'šikana {d} {d2}',
    keep: 'drž se {s}', exit: 'výjezd {s}', roundabout: 'kruhový objezd', roundaboutExit: 'kruhový objezd, výjezd {n}', roundaboutSide: 'kruhový objezd {s}',
    crest: 'horizont', bigCrest: 'velký horizont', dip: 'propad', bigDip: 'velký propad', tjunction: 'křižovatka T', junction: 'křižovatka',
    caution: 'pozor', brake: 'brzdi', tightens: 'utahuje', opens: 'otevírá', long: 'dlouhá', veryLong: 'velmi dlouhá',
    overCrest: 'přes horizont', maybe: 'možná', into: 'do', and: 'a', comma: ', ',
  },
};

export const PACE_LANGS = Object.keys(W);
const table = (lang) => W[String(lang || 'en').slice(0, 2).toLowerCase()] || W.en;
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

// One note in words, without its link.
export function noteWords(note, lang) {
  const t = table(lang);
  const d = note.dir ? t[note.dir] : '';
  const s = note.dir ? t.side[note.dir] : '';
  let core;
  switch (note.kind) {
    case 'corner': core = fill(t.corner, { d, g: note.grade }); break;
    case 'hairpin': core = fill(t.hairpin, { d }); break;
    case 'square': core = fill(t.square, { d }); break;
    case 'kink': core = fill(t.kink, { d }); break;
    case 'chicane': core = fill(t.chicane, { d, d2: t[note.dir2] }) + (note.grade <= 6 ? ` ${note.grade}` : ''); break;
    case 'keep': core = fill(t.keep, { s }); break;
    case 'exit': core = fill(t.exit, { s }); break;
    case 'roundabout': core = note.exit ? fill(t.roundaboutExit, { n: note.exit }) : note.dir ? fill(t.roundaboutSide, { s }) : t.roundabout; break;
    case 'crest': core = note.mods.big ? t.bigCrest : t.crest; break;
    case 'dip': core = note.mods.big ? t.bigDip : t.dip; break;
    case 'tjunction': core = t.tjunction; break;
    default: core = '';
  }
  const m = note.mods || {};
  const out = [];
  if (m.junction && note.kind !== 'tjunction') out.push((m.tjunction ? t.tjunction : t.junction) + t.comma.trimEnd());
  out.push(core);
  if (m.maybe) out.push(t.maybe);
  if (m.tightens) out.push(`${t.tightens}${typeof m.tightens === 'number' ? ' ' + m.tightens : ''}`);
  if (m.opens) out.push(`${t.opens}${typeof m.opens === 'number' ? ' ' + m.opens : ''}`);
  if (m.veryLong) out.push(t.veryLong); else if (m.long) out.push(t.long);
  if (m.overCrest) out.push(t.overCrest);
  return out.join(' ');
}

// A whole call: { notes: [{ note, link }], distAfter, brake, caution } -> one sentence.
export function callText(call, lang) {
  const t = table(lang);
  let text = '';
  call.notes.forEach(({ note, link }, i) => {
    const w = noteWords(note, lang);
    if (i === 0) text = w;
    else text += ` ${link === 'into' ? t.into : t.and} ${w}`;
  });
  const lead = [];
  if (call.brake) lead.push(t.brake);
  else if (call.notes[0].note.mods.caution) lead.push(t.caution);
  if (lead.length) text = `${lead.join(t.comma)}${t.comma}${text}`;
  if (call.distAfter) text += `${t.comma}${call.distAfter}`;
  text = text.replace(/\s+/g, ' ').trim();
  return text.charAt(0).toLocaleUpperCase() + text.slice(1) + '.';
}

// The words of the compact form that is not simply taken from the table above.
const SHORT = { de: { hairpin: 'Haarnadel', square: 'rechtwinklig', kink: 'Knick', chicane: 'Schikane', keep: 'Halten', exit: 'Ausfahrt' } };

// Compact form for the screen: "L4 tightens 2", "R hairpin", "Crest".
export function noteShort(note, lang = 'en') {
  if (SHORT[lang]) return noteShortIn(note, table(lang), SHORT[lang]);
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

function noteShortIn(note, t, w) {
  const d = note.dir || '', m = note.mods || {};
  const s = {
    corner: `${d}${note.grade}`, hairpin: `${d} ${w.hairpin}`, square: `${d} ${w.square}`, kink: `${d} ${w.kink}`,
    chicane: `${w.chicane} ${d}${note.dir2 || ''}`, keep: `${d} ${w.keep}`, exit: `${w.exit} ${d}`,
    roundabout: note.exit ? `${t.roundabout} ${note.exit}` : t.roundabout,
    crest: m.big ? t.bigCrest : t.crest, dip: m.big ? t.bigDip : t.dip, tjunction: t.tjunction,
  }[note.kind] || note.kind;
  const out = [s + (m.maybe ? '?' : '')];
  if (m.tightens) out.push(t.tightens + (typeof m.tightens === 'number' ? ` ${m.tightens}` : ''));
  if (m.opens) out.push(t.opens + (typeof m.opens === 'number' ? ` ${m.opens}` : ''));
  if (m.veryLong) out.push(t.veryLong); else if (m.long) out.push(t.long);
  if (m.overCrest) out.push(t.overCrest);
  if (m.junction) out.push(`(${t.junction})`);
  const text = out.join(' ');
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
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
