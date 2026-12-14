// Street and road names as they should be spoken.
//
// Map data is written for the eye: "Hauptstr.", "A1", "N Main St", "I-95". A voice reads those badly
// ("Hauptstr" like a word, "A1" as one lump). This expands abbreviations, spaces road numbers
// ("A 1", spoken "A eins"), and for German picks the article ("die Hauptstraße", "den Ring") so the
// sentence is grammatical. The rules are small on purpose; a name nobody has a rule for is spoken as written.

const fam = (lang) => String(lang || '').slice(0, 2).toLowerCase();

// Whole-word abbreviations, per language. Patterns are matched on word edges, dots optional.
const ABBR = {
  en: [
    [/\bSt\b\.?(?=\s*$)/, 'Street'], [/^St\b\.?(?=\s+\S)/, 'Saint'], [/\bSt\b\.?/, 'Street'], [/\bAve\b\.?/, 'Avenue'], [/\bRd\b\.?/, 'Road'],
    [/\bBlvd\b\.?/, 'Boulevard'], [/\bDr\b\.?(?=\s*$)/, 'Drive'], [/^Dr\b\.?(?=\s+\S)/, 'Doctor'], [/\bLn\b\.?/, 'Lane'], [/\bCt\b\.?/, 'Court'],
    [/\bHwy\b\.?/, 'Highway'], [/\bPkwy\b\.?/, 'Parkway'], [/\bFwy\b\.?/, 'Freeway'], [/\bExpy\b\.?/, 'Expressway'], [/\bTpke\b\.?/, 'Turnpike'],
    [/\bPl\b\.?/, 'Place'], [/\bTer\b\.?/, 'Terrace'], [/\bCir\b\.?/, 'Circle'], [/\bMt\b\.?/, 'Mount'],
    [/(^|\s)N\.?(?=\s)/, '$1North'], [/(^|\s)S\.?(?=\s)/, '$1South'], [/(^|\s)E\.?(?=\s)/, '$1East'], [/(^|\s)W\.?(?=\s)/, '$1West'],
    [/\bI[- ]?(\d+)\b/, 'Interstate $1'], [/\bUS[- ]?(\d+)\b/, 'U S $1'], [/\b(?:SR|State Route)[- ]?(\d+)\b/, 'State Route $1'], [/\bCR[- ]?(\d+)\b/, 'County Road $1'],
  ],
  de: [
    [/(\w)str\.(?=\s|$)/i, '$1straße'], [/\bStr\.(?=\s|$)/, 'Straße'], [/(\w)pl\.(?=\s|$)/i, '$1platz'], [/\bPl\.(?=\s|$)/, 'Platz'],
    [/\bDr\.-/, 'Doktor-'], [/\bProf\.-/, 'Professor-'], [/\bSt\.-/, 'Sankt-'], [/\bDr\.\s*/, 'Doktor '], [/\bProf\.\s*/, 'Professor '], [/\bSt\.\s*/, 'Sankt '], [/\bHbf\b\.?/, 'Hauptbahnhof'], [/\bBhf\b\.?/, 'Bahnhof'],
    [/\bNr\.\s*/, ''], [/\bGeb\.\s*/, 'Gebäude '], [/\bLandstr\.?/, 'Landstraße'], [/\bBAB\s*/, 'Autobahn '],
  ],
  fr: [
    [/\bAv\.(?=\s|$)/, 'Avenue'], [/\bBd\.?(?=\s|$)/, 'Boulevard'], [/\bBld\.?(?=\s|$)/, 'Boulevard'], [/\bPl\.(?=\s|$)/, 'Place'], [/\bCh\.(?=\s|$)/, 'Chemin'],
    [/\bR\.(?=\s|$)/, 'Rue'], [/\bSte\b\.?(?=\s)/, 'Sainte'], [/\bSt\b\.?(?=\s)/, 'Saint'], [/\bDr\.?(?=\s)/, 'Docteur'], [/\bQ\.(?=\s|$)/, 'Quai'], [/\bImp\.(?=\s|$)/, 'Impasse'],
  ],
  es: [
    [/^C\/\s*/, 'Calle '], [/\bAvda?\.(?=\s|$)/, 'Avenida'], [/\bPza\.?(?=\s|$)/, 'Plaza'], [/\bCtra\.?(?=\s|$)/, 'Carretera'], [/\bPº\b\.?/, 'Paseo'], [/\bCno\.(?=\s|$)/, 'Camino'],
    [/\bDr\.(?=\s)/, 'Doctor'], [/\bSta\.(?=\s)/, 'Santa'], [/\bSto\.(?=\s)/, 'Santo'], [/\bGral\.(?=\s)/, 'General'],
  ],
  it: [
    [/\bV\.le\b/, 'Viale'], [/\bP\.za\b/, 'Piazza'], [/\bC\.so\b/, 'Corso'], [/\bV\.(?=\s)/, 'Via'], [/\bStr\.(?=\s|$)/, 'Strada'], [/\bS\.S\.\s*/, 'Strada Statale '],
    [/\bS\.P\.\s*/, 'Strada Provinciale '], [/\bLgo\.?(?=\s)/, 'Largo'], [/\bDott\.(?=\s)/, 'Dottor'], [/\bS\.(?=\s)/, 'San'],
  ],
  nl: [
    [/(\w)str\.(?=\s|$)/i, '$1straat'], [/(\w)ln\.(?=\s|$)/i, '$1laan'], [/\bPl\.(?=\s|$)/, 'Plein'], [/\bDr\.\s*/, 'Dokter '], [/\bBurg\.\s*/, 'Burgemeester '], [/\bSt\.\s*/, 'Sint '],
  ],
  pt: [
    [/\bR\.(?=\s)/, 'Rua'], [/\bAv\.(?=\s)/, 'Avenida'], [/\bPç\.?(?=\s)/, 'Praça'], [/\bDr\.(?=\s)/, 'Doutor'], [/\bEng\.(?=\s)/, 'Engenheiro'], [/\bSta\.?(?=\s)/, 'Santa'], [/\bSto\.?(?=\s)/, 'Santo'],
  ],
  pl: [
    [/\bul\.\s*/i, 'ulica '], [/\bal\.\s*/i, 'aleja '], [/\bpl\.\s*/i, 'plac '], [/\bos\.\s*/i, 'osiedle '], [/\bśw\.\s*/i, 'świętego '], [/\bks\.\s*/i, 'księdza '], [/\bgen\.\s*/i, 'generała '], [/\bdr\.?\s+/i, 'doktora '],
  ],
  cs: [
    [/\bul\.\s*/i, 'ulice '], [/\bnám\.\s*/i, 'náměstí '], [/\btř\.\s*/i, 'třída '], [/\bsv\.\s*/i, 'svatého '], [/\bnábř\.\s*/i, 'nábřeží '], [/\bgen\.\s*/i, 'generála '],
  ],
};
const AND = { en: 'and', de: 'und', fr: 'et', es: 'y', it: 'e', nl: 'en', pt: 'e', pl: 'i', cs: 'a' };

// "A1" -> "A 1", "B227" -> "B 227", "E45" -> "E 45": letters and digits apart, so "A 1" is read as a road.
const spaceRefs = (s) => s.replace(/\b([A-Za-z]{1,3})[- ]?(\d{1,4})([a-z]?)\b/g, (m, l, d, x) => (/^[A-Z]{1,3}$/.test(l) ? `${l} ${d}${x}` : m));

export function spokenName(name, lang) {
  let s = String(name || '').trim();
  if (!s) return '';
  const f = fam(lang);
  s = s.replace(/\([^)]*\)/g, ' ').replace(/\s*;\s*/g, ', ').replace(/\s+&\s+/g, ` ${AND[f] || 'and'} `).replace(/\s*\/\s*/g, ' / ');
  for (const [re, to] of ABBR[f] || []) s = s.replace(re, to);
  s = spaceRefs(s);
  return s.replace(/\s{2,}/g, ' ').trim();
}

// ---- German articles ----------------------------------------------------------------------------
const FEM = /(stra(ß|ss)e|gasse|allee|chaussee|br(ü|u)cke|promenade|zeile|bahn|passage|lände|steige|siedlung|autobahn|umfahrung|tangente|ring ?stra(ß|ss)e)$/i;
const MASC = /(weg|platz|ring|damm|markt|pfad|kai|steig|graben|hof|tunnel|berg|park|wall|gürtel|zubringer|korso|boulevard|bogen|stieg|kamp|anger|rain|pass|bund|steg|quai|ufer ?weg)$/i;
const NEUT = /(ufer|tor|viertel|zentrum|feld|dreieck|kreuz)$/i;
const BARE = /^(am|an der|an den|auf dem|auf der|im|in der|in den|zum|zur|zu den|bei|beim|unter|über|vor|hinter|neben)(?=\s)/i;
const REF = /^(A|B|L|K|S|E|Q|AS|AD)\s?\d+[a-z]?$/;

// 'f' | 'm' | 'n' | '' (unknown: say the name without an article)
export function germanGender(name) {
  const s = String(name || '').trim();
  if (!s || BARE.test(s)) return '';
  if (REF.test(s)) return 'f'; // die A 1, die B 227
  const last = s.split(/[\s-]+/).pop();
  if (FEM.test(last)) return 'f';
  if (MASC.test(last)) return 'm';
  if (NEUT.test(last)) return 'n';
  return '';
}
const ART = { acc: { f: 'die', m: 'den', n: 'das' }, dat: { f: 'der', m: 'dem', n: 'dem' } };
// "auf die Hauptstraße" (onto, accusative) / "auf der Hauptstraße" (on, dative); unknown names get no article.
export function germanOn(name, kind) {
  const g = germanGender(name);
  if (!g) return `, ${name}`;
  return ` auf ${ART[kind === 'onto' ? 'acc' : 'dat'][g]} ${name}`;
}

// ---- French, Spanish, Dutch: the article before the kind of street --------------------------------------
const lc1 = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export function frenchOn(name) {
  const m = /^(rue|avenue|boulevard|place|route|chemin|quai|pont|allée|impasse|promenade|cours|passage|square|voie|esplanade|autoroute|rocade)\b/i.exec(name);
  if (!m) return ` sur ${name}`;
  const k = m[1].toLowerCase();
  const rest = lc1(name);
  if (/^[aeiouhéèà]/.test(k)) return ` sur l’${rest}`;
  return /^(boulevard|chemin|quai|pont|cours|passage|square|esplanade)$/.test(k) ? ` sur le ${rest}` : ` sur la ${rest}`;
}
export function spanishOn(name, kind) {
  const m = /^(calle|avenida|plaza|paseo|carretera|camino|ronda|travesía|autovía|autopista|glorieta|vía)\b/i.exec(name);
  const prep = kind === 'onto' ? ' por' : ' por';
  if (!m) return `${prep} ${name}`;
  const k = m[1].toLowerCase();
  return `${prep} ${/^(paseo|camino)$/.test(k) ? 'el' : 'la'} ${lc1(name)}`;
}
export function dutchOn(name, kind) {
  const prep = kind === 'onto' ? ' naar' : ' op';
  if (/(plein|marktplein|pad|plantsoen|eiland|hof|centrum)$/i.test(name.split(/\s+/).pop())) return `${prep} het ${name}`;
  if (/(straat|laan|weg|gracht|dijk|singel|kade|steeg|baan|plein|brug|lei|park|boulevard|allee)$/i.test(name.split(/\s+/).pop())) return `${prep} de ${name}`;
  return `${prep} ${name}`;
}
