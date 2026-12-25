// Spoken directions in several languages.
//
// Routing gives us OSRM steps (maneuver type, modifier, street name). This turns a step into a spoken
// sentence in the chosen language, picks the language from the country you are in when set to
// "Automatic", and finds the best matching voice the phone has.
//
// Placeholders in the templates: {n} street name, {o} exit ordinal, {d} distance, {t} the sentence
// that follows "in 300 metres", {k} a "keep left" phrase.

import { spokenName, germanOn, frenchOn, spanishOn, dutchOn } from './names.js';

const EN = {
  left: 'Turn left', right: 'Turn right', 'slight left': 'Bear left', 'slight right': 'Bear right',
  'sharp left': 'Turn sharp left', 'sharp right': 'Turn sharp right', straight: 'Go straight', uturn: 'Make a U-turn',
  keepleft: 'Keep left', keepright: 'Keep right', keepstraight: 'Continue straight',
  onto: ' onto {n}', on: ' on {n}',
  depart: 'Head out', arrive: 'You have arrived', round: 'Enter the roundabout',
  roundExit: 'At the roundabout, take the {o} exit', exitRound: 'Exit the roundabout',
  merge: 'Merge', ramp: 'Take the ramp', offramp: 'Take the exit', fork: 'At the fork, {k}',
  endroad: 'At the end of the road, {t}', cont: 'Continue', in: 'In {d}, {t}', updated: 'Route updated',
  ord: ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'],
  unit: { m: (n) => (n === 1 ? 'meter' : 'meters'), km: (n) => (n === 1 ? 'kilometer' : 'kilometers'), ft: () => 'feet', mi: (n) => (n === 1 ? 'mile' : 'miles') },
  sample: 'In 300 meters, turn right onto Main Street',
};

const DE = {
  left: 'Links abbiegen', right: 'Rechts abbiegen', 'slight left': 'Leicht links abbiegen', 'slight right': 'Leicht rechts abbiegen',
  'sharp left': 'Scharf links abbiegen', 'sharp right': 'Scharf rechts abbiegen', straight: 'Geradeaus weiterfahren', uturn: 'Bitte wenden',
  keepleft: 'Links halten', keepright: 'Rechts halten', keepstraight: 'Geradeaus weiterfahren',
  prep: (name, kind) => germanOn(name, kind),
  depart: 'Losfahren', arrive: 'Sie haben Ihr Ziel erreicht', round: 'In den Kreisverkehr einfahren',
  roundExit: 'Im Kreisverkehr die {o} Ausfahrt nehmen', exitRound: 'Den Kreisverkehr verlassen', roundNoName: true,
  merge: 'Einfädeln', ramp: 'Auffahren', offramp: 'Die Ausfahrt nehmen', fork: 'An der Gabelung {k}',
  endroad: 'Am Ende der Straße {t}', cont: 'Weiter', in: 'In {d} {t}', updated: 'Die Route wurde neu berechnet',
  ord: ['', 'erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte'],
  unit: { m: (n) => (n === 1 ? 'Meter' : 'Metern'), km: (n) => (n === 1 ? 'Kilometer' : 'Kilometern') },
  sample: 'In 300 Metern rechts abbiegen auf die Hauptstraße',
};

const FR = {
  left: 'Tournez à gauche', right: 'Tournez à droite', 'slight left': 'Tournez légèrement à gauche', 'slight right': 'Tournez légèrement à droite',
  'sharp left': 'Tournez franchement à gauche', 'sharp right': 'Tournez franchement à droite', straight: 'Continuez tout droit', uturn: 'Faites demi-tour',
  keepleft: 'Restez à gauche', keepright: 'Restez à droite', keepstraight: 'Continuez tout droit',
  prep: (name) => frenchOn(name),
  depart: 'Démarrez', arrive: 'Vous êtes arrivé', round: 'Entrez dans le rond-point',
  roundExit: 'Au rond-point, prenez la {o} sortie', exitRound: 'Sortez du rond-point',
  merge: 'Insérez-vous', ramp: 'Prenez la bretelle', offramp: 'Prenez la sortie', fork: 'À la bifurcation, {k}',
  endroad: 'Au bout de la route, {t}', cont: 'Continuez', in: 'Dans {d}, {t}', updated: 'Itinéraire mis à jour',
  ord: ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième'],
  unit: { m: (n) => (n === 1 ? 'mètre' : 'mètres'), km: (n) => (n === 1 ? 'kilomètre' : 'kilomètres') },
  sample: 'Dans 300 mètres, tournez à droite sur la rue principale',
};

const ES = {
  left: 'Gire a la izquierda', right: 'Gire a la derecha', 'slight left': 'Gire ligeramente a la izquierda', 'slight right': 'Gire ligeramente a la derecha',
  'sharp left': 'Gire bruscamente a la izquierda', 'sharp right': 'Gire bruscamente a la derecha', straight: 'Siga recto', uturn: 'Haga un cambio de sentido',
  keepleft: 'Manténgase a la izquierda', keepright: 'Manténgase a la derecha', keepstraight: 'Siga recto',
  prep: (name, kind) => spanishOn(name, kind),
  depart: 'Comience el recorrido', arrive: 'Ha llegado a su destino', round: 'Entre en la rotonda',
  roundExit: 'En la rotonda, tome la {o} salida', exitRound: 'Salga de la rotonda',
  merge: 'Incorpórese', ramp: 'Tome la rampa', offramp: 'Tome la salida', fork: 'En la bifurcación, {k}',
  endroad: 'Al final de la calle, {t}', cont: 'Continúe', in: 'En {d}, {t}', updated: 'Ruta actualizada',
  ord: ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava', 'novena'],
  unit: { m: (n) => (n === 1 ? 'metro' : 'metros'), km: (n) => (n === 1 ? 'kilómetro' : 'kilómetros') },
  sample: 'En 300 metros, gire a la derecha por la calle Mayor',
};

const IT = {
  left: 'Svolta a sinistra', right: 'Svolta a destra', 'slight left': 'Svolta leggermente a sinistra', 'slight right': 'Svolta leggermente a destra',
  'sharp left': 'Svolta decisamente a sinistra', 'sharp right': 'Svolta decisamente a destra', straight: 'Prosegui dritto', uturn: 'Fai inversione a U',
  keepleft: 'Mantieni la sinistra', keepright: 'Mantieni la destra', keepstraight: 'Prosegui dritto',
  onto: ' su {n}', on: ' su {n}',
  depart: 'Parti', arrive: 'Sei arrivato a destinazione', round: 'Entra nella rotonda',
  roundExit: 'Alla rotonda prendi la {o} uscita', exitRound: 'Esci dalla rotonda',
  merge: 'Immettiti', ramp: 'Prendi la rampa', offramp: 'Prendi l’uscita', fork: 'Al bivio, {k}',
  endroad: 'Alla fine della strada, {t}', cont: 'Continua', in: 'Tra {d}, {t}', updated: 'Percorso aggiornato',
  ord: ['', 'prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava', 'nona'],
  unit: { m: (n) => (n === 1 ? 'metro' : 'metri'), km: (n) => (n === 1 ? 'chilometro' : 'chilometri') },
  sample: 'Tra 300 metri, svolta a destra su via Roma',
};

const NL = {
  left: 'Sla linksaf', right: 'Sla rechtsaf', 'slight left': 'Sla iets linksaf', 'slight right': 'Sla iets rechtsaf',
  'sharp left': 'Sla scherp linksaf', 'sharp right': 'Sla scherp rechtsaf', straight: 'Ga rechtdoor', uturn: 'Keer om',
  keepleft: 'Houd links aan', keepright: 'Houd rechts aan', keepstraight: 'Ga rechtdoor',
  prep: (name, kind) => dutchOn(name, kind),
  depart: 'Vertrek', arrive: 'U bent gearriveerd', round: 'Ga de rotonde op',
  roundExit: 'Neem op de rotonde de {o} afslag', exitRound: 'Verlaat de rotonde',
  merge: 'Voeg in', ramp: 'Neem de oprit', offramp: 'Neem de afslag', fork: 'Bij de splitsing, {k}',
  endroad: 'Aan het einde van de weg, {t}', cont: 'Ga verder', in: 'Over {d}, {t}', updated: 'Route bijgewerkt',
  ord: ['', 'eerste', 'tweede', 'derde', 'vierde', 'vijfde', 'zesde', 'zevende', 'achtste', 'negende'],
  unit: { m: () => 'meter', km: () => 'kilometer' },
  sample: 'Over 300 meter, sla rechtsaf naar de Hoofdstraat',
};

const PT = {
  left: 'Vire à esquerda', right: 'Vire à direita', 'slight left': 'Vire ligeiramente à esquerda', 'slight right': 'Vire ligeiramente à direita',
  'sharp left': 'Vire acentuadamente à esquerda', 'sharp right': 'Vire acentuadamente à direita', straight: 'Siga em frente', uturn: 'Faça o retorno',
  keepleft: 'Mantenha-se à esquerda', keepright: 'Mantenha-se à direita', keepstraight: 'Siga em frente',
  onto: ' para {n}', on: ' em {n}',
  depart: 'Inicie o trajeto', arrive: 'Chegou ao seu destino', round: 'Entre na rotunda',
  roundExit: 'Na rotunda, pegue a {o} saída', exitRound: 'Saia da rotunda',
  merge: 'Incorpore-se', ramp: 'Pegue a rampa', offramp: 'Pegue a saída', fork: 'Na bifurcação, {k}',
  endroad: 'No fim da rua, {t}', cont: 'Continue', in: 'Em {d}, {t}', updated: 'Rota atualizada',
  ord: ['', 'primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona'],
  unit: { m: (n) => (n === 1 ? 'metro' : 'metros'), km: (n) => (n === 1 ? 'quilómetro' : 'quilómetros') },
  sample: 'Em 300 metros, vire à direita para a Rua Principal',
};

const PL = {
  left: 'Skręć w lewo', right: 'Skręć w prawo', 'slight left': 'Skręć lekko w lewo', 'slight right': 'Skręć lekko w prawo',
  'sharp left': 'Skręć ostro w lewo', 'sharp right': 'Skręć ostro w prawo', straight: 'Jedź prosto', uturn: 'Zawróć',
  keepleft: 'Trzymaj się lewej strony', keepright: 'Trzymaj się prawej strony', keepstraight: 'Jedź prosto',
  onto: ', {n}', on: ', {n}', roundNoName: true, departNoName: true,
  depart: 'Ruszaj', arrive: 'Dotarłeś do celu', round: 'Wjedź na rondo',
  roundExit: 'Na rondzie zjedź {o} zjazdem', exitRound: 'Zjedź z ronda',
  merge: 'Włącz się do ruchu', ramp: 'Wjedź na rampę', offramp: 'Skorzystaj ze zjazdu', fork: 'Na rozwidleniu, {k}',
  endroad: 'Na końcu drogi, {t}', cont: 'Jedź dalej', in: 'Za {d}, {t}', updated: 'Trasa zaktualizowana',
  ord: ['', 'pierwszym', 'drugim', 'trzecim', 'czwartym', 'piątym', 'szóstym', 'siódmym', 'ósmym', 'dziewiątym'],
  unit: {
    m: (n) => (n === 1 ? 'metr' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'metry' : 'metrów'),
    km: (n) => (n === 1 ? 'kilometr' : Number.isInteger(n) ? (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'kilometry' : 'kilometrów') : 'kilometra'),
  },
  sample: 'Za 300 metrów, skręć w prawo w ulicę Główną',
};

const CS = {
  left: 'Odbočte doleva', right: 'Odbočte doprava', 'slight left': 'Odbočte mírně doleva', 'slight right': 'Odbočte mírně doprava',
  'sharp left': 'Odbočte ostře doleva', 'sharp right': 'Odbočte ostře doprava', straight: 'Jeďte rovně', uturn: 'Otočte se',
  keepleft: 'Držte se vlevo', keepright: 'Držte se vpravo', keepstraight: 'Pokračujte rovně',
  onto: ', {n}', on: ', {n}', roundNoName: true, departNoName: true,
  depart: 'Vyjeďte', arrive: 'Dorazili jste do cíle', round: 'Vjeďte na kruhový objezd',
  roundExit: 'Na kruhovém objezdu vyjeďte {o} výjezdem', exitRound: 'Opusťte kruhový objezd',
  merge: 'Zařaďte se', ramp: 'Najeďte na nájezd', offramp: 'Použijte výjezd', fork: 'Na rozcestí, {k}',
  endroad: 'Na konci silnice, {t}', cont: 'Pokračujte', in: 'Za {d}, {t}', updated: 'Trasa aktualizována',
  ord: ['', 'prvním', 'druhým', 'třetím', 'čtvrtým', 'pátým', 'šestým', 'sedmým', 'osmým', 'devátým'],
  unit: {
    m: (n) => (n === 1 ? 'metr' : n >= 2 && n <= 4 ? 'metry' : 'metrů'),
    km: (n) => (n === 1 ? 'kilometr' : Number.isInteger(n) ? (n >= 2 && n <= 4 ? 'kilometry' : 'kilometrů') : 'kilometru'),
  },
  sample: 'Za 300 metrů odbočte doprava na Hlavní ulici',
};


// Alerts for reported and fixed speed traps: "<what> ahead".
EN.hz = { police: 'Police ahead', mobile: 'Mobile speed camera ahead', camera: 'Fixed speed camera ahead' };
DE.hz = { police: 'Polizei voraus', mobile: 'Mobile Radarkontrolle voraus', camera: 'Fester Blitzer voraus' };
FR.hz = { police: 'Police devant', mobile: 'Radar mobile devant', camera: 'Radar fixe devant' };
ES.hz = { police: 'Policía adelante', mobile: 'Radar móvil adelante', camera: 'Radar fijo adelante' };
IT.hz = { police: 'Polizia più avanti', mobile: 'Autovelox mobile più avanti', camera: 'Autovelox fisso più avanti' };
NL.hz = { police: 'Politie voor u', mobile: 'Mobiele flitser voor u', camera: 'Vaste flitser voor u' };
PT.hz = { police: 'Polícia à frente', mobile: 'Radar móvel à frente', camera: 'Radar fixo à frente' };
PL.hz = { police: 'Policja z przodu', mobile: 'Mobilny fotoradar z przodu', camera: 'Stały fotoradar z przodu' };
CS.hz = { police: 'Policie před vámi', mobile: 'Mobilní radar před vámi', camera: 'Stacionární radar před vámi' };

// Joins two turns that come right after each other, and the warning for driving too fast.
EN.then = 'then'; EN.over = 'You are over the speed limit';
DE.then = 'dann'; DE.over = 'Sie fahren zu schnell';
FR.then = 'puis'; FR.over = 'Vous dépassez la limite de vitesse';
ES.then = 'luego'; ES.over = 'Supera el límite de velocidad';
IT.then = 'poi'; IT.over = 'Stai superando il limite di velocità';
NL.then = 'daarna'; NL.over = 'U rijdt te hard';
PT.then = 'depois'; PT.over = 'Está a exceder o limite de velocidade';
PL.then = 'następnie'; PL.over = 'Przekraczasz dozwoloną prędkość';
CS.then = 'poté'; CS.over = 'Překračujete povolenou rychlost';

// id, name shown in the list, BCP 47 tag for the speech engine, and the text table
export const LANGS = [
  { id: 'en-US', name: 'English (US)', speech: 'en-US', t: EN },
  { id: 'en-GB', name: 'English (UK)', speech: 'en-GB', t: EN },
  { id: 'de-DE', name: 'Deutsch', speech: 'de-DE', t: DE },
  { id: 'fr-FR', name: 'Français', speech: 'fr-FR', t: FR },
  { id: 'es-ES', name: 'Español', speech: 'es-ES', t: ES },
  { id: 'it-IT', name: 'Italiano', speech: 'it-IT', t: IT },
  { id: 'nl-NL', name: 'Nederlands', speech: 'nl-NL', t: NL },
  { id: 'pt-PT', name: 'Português', speech: 'pt-PT', t: PT },
  { id: 'pl-PL', name: 'Polski', speech: 'pl-PL', t: PL },
  { id: 'cs-CZ', name: 'Čeština', speech: 'cs-CZ', t: CS },
];
const byId = (id) => LANGS.find((l) => l.id === id) || null;

// Which voice language suits a country (ISO 3166-1 alpha-2). Unknown countries: the phone's language.
const BY_COUNTRY = {
  AT: 'de-DE', CH: 'de-DE', LI: 'de-DE', DE: 'de-DE', LU: 'de-DE',
  FR: 'fr-FR', MC: 'fr-FR', ES: 'es-ES', AD: 'es-ES', MX: 'es-ES', AR: 'es-ES', CO: 'es-ES', CL: 'es-ES', PE: 'es-ES',
  IT: 'it-IT', SM: 'it-IT', VA: 'it-IT', NL: 'nl-NL', PT: 'pt-PT', BR: 'pt-PT', PL: 'pl-PL', CZ: 'cs-CZ',
  GB: 'en-GB', IE: 'en-GB', US: 'en-US', CA: 'en-US', AU: 'en-GB', NZ: 'en-GB',
};

// The phone's language as one of ours (Austrian and Swiss German phones get German).
export function deviceLang(tag = (typeof navigator !== 'undefined' && navigator.language) || 'en-US') {
  const t = String(tag).replace('_', '-');
  const exact = LANGS.find((l) => l.id.toLowerCase() === t.toLowerCase());
  if (exact) return exact.id;
  const base = t.split('-')[0].toLowerCase();
  const hit = LANGS.find((l) => l.id.split('-')[0] === base);
  return hit ? hit.id : 'en-US';
}

// The language to speak: your choice, or (Automatic) the country's, else the phone's.
export function chooseLang(setting, country, device) {
  if (setting && setting !== 'auto' && byId(setting)) return setting;
  const cc = String(country || '').toUpperCase();
  if (cc === 'BE') return /^fr/i.test(device || '') ? 'fr-FR' : 'nl-NL';
  return BY_COUNTRY[cc] || deviceLang(device);
}

const lcfirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const fill = (s, v) => s.replace(/\{(\w)\}/g, (_, k) => v[k] ?? '');

// "300 meters", "1.2 kilometers"; English can use feet and miles.
export function distanceWords(m, imperial, lang) {
  const t = (byId(lang) || LANGS[0]).t;
  const en = t === EN;
  const dec = (x) => (en ? String(x) : String(x).replace('.', ','));
  if (en && imperial) {
    const ft = m * 3.28084;
    if (ft < 1000) { const r = Math.max(50, Math.round(ft / 50) * 50); return `${r} ${t.unit.ft()}`; }
    const mi = Math.round((m / 1609.344) * 10) / 10;
    return `${dec(mi)} ${t.unit.mi(mi)}`;
  }
  if (m < 950) {
    const r = m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50;
    return `${r} ${t.unit.m(r)}`;
  }
  const km = m < 10000 ? Math.round(m / 100) / 10 : Math.round(m / 1000);
  return `${dec(km)} ${t.unit.km(km)}`;
}

// The sentence for one OSRM step, in the language.
export function stepSpeech(step, lang) {
  const t = (byId(lang) || LANGS[0]).t;
  const m = step.maneuver || {};
  const name = spokenName(step.name || step.ref || '', lang);
  const phrase = (kind) => (!name ? '' : t.prep ? t.prep(name, kind) : fill(t[kind], { n: name }));
  const onto = phrase('onto');
  const on = phrase('on');
  const mod = m.modifier || 'straight';
  const turn = t[mod] || t.straight;
  switch (m.type) {
    case 'depart': return `${t.depart}${t.departNoName ? '' : on}`;
    case 'arrive': return t.arrive;
    case 'roundabout':
    case 'rotary':
      return m.exit ? `${fill(t.roundExit, { o: t.ord[m.exit] || m.exit })}${t.roundNoName ? '' : onto}` : `${t.round}${t.roundNoName ? '' : onto}`;
    case 'exit roundabout':
    case 'exit rotary': return `${t.exitRound}${t.roundNoName ? '' : onto}`;
    case 'merge': return `${t.merge}${onto}`;
    case 'on ramp': return `${t.ramp}${onto}`;
    case 'off ramp': return `${t.offramp}${onto}`;
    case 'fork': return fill(t.fork, { k: lcfirst(mod.includes('left') ? t.keepleft : t.keepright) }) + onto;
    case 'end of road': return `${fill(t.endroad, { t: lcfirst(turn) })}${onto}`;
    case 'continue':
    case 'new name':
      if (mod === 'straight') return `${t.cont}${on}`;
      return `${mod.includes('left') ? t.keepleft : t.keepright}${onto}`;
    default:
      return `${turn}${onto}`;
  }
}

// A step announced ahead of time: "In 300 meters, turn right onto …".
export function instruction(step, lang, dist, imperial) {
  const t = (byId(lang) || LANGS[0]).t;
  const text = stepSpeech(step, lang);
  return dist == null ? text : fill(t.in, { d: distanceWords(dist, imperial, lang), t: lcfirst(text) });
}

// "Turn right onto …, then turn left".
export function instructionThen(step, after, lang, dist, imperial) {
  const t = (byId(lang) || LANGS[0]).t;
  return `${instruction(step, lang, dist, imperial)}, ${t.then} ${lcfirst(stepSpeech(after, lang))}`;
}

// Sentence-final punctuation gives the voice its falling tone and a clean stop.
export const sayable = (text) => { const x = String(text || '').trim(); return x && !/[.!?…]$/.test(x) ? x + '.' : x; };
export const hazardSpeech = (type, lang) => ((byId(lang) || LANGS[0]).t.hz[type]) || '';
export const phrase = (key, lang) => (byId(lang) || LANGS[0]).t[key] || '';
export const sampleOf = (lang) => (byId(lang) || LANGS[0]).t.sample;
export const speechTag = (lang) => (byId(lang) || LANGS[0]).speech;

// Voices that are jokes or very robotic (iOS and macOS ship them for every language).
const BAD_VOICE = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa)\b/i;
// Natural-sounding ones: Siri, premium and enhanced voices, network/neural voices (Google, Microsoft) and the
// well-known standard voices of every language we speak.
const GOOD_VOICE = /siri|premium|enhanced|neural|natural|wavenet|online|network|google|microsoft|samantha|daniel|karen|moira|serena|anna|petra|markus|helena|thomas|amelie|audrey|alice|luca|monica|paulina|joana|ellen|claire|zuzana|zosia|ewa|milena|flo\b|eddy|sandy|shelley|tessa|ava\b|allison|susan|catherine|jorge|juan|diego|marisol|carmit|federica|paola|xander|claire|ioana|katja|stefan|vicki|hedda|conrad|denise|henri|elvira|alvaro|isabella|elsa|diego|francisca|antonio|fernanda|colette|maarten|fenna|zofia|marek|vlasta/i;

const vname = (v) => String(v.name || '') + ' ' + String(v.voiceURI || '');
// How good a phone voice is: 0 plain/compact, up to 10 for premium and neural ones.
export function voiceQuality(v) {
  const n = vname(v);
  return (/premium/i.test(n) ? 6 : 0) + (/enhanced|neural|natural|siri|wavenet|online|network|google/i.test(n) ? 4 : 0) + (GOOD_VOICE.test(String(v.name || '')) ? 3 : 0) + (/compact/i.test(n) ? -1 : 0);
}

// The best installed voice for a language tag: same region first, then the same language (Swiss and
// Austrian German fall back to German). Joke voices are never used; natural ones and voices that run
// on the phone itself (they do not cut out without a connection) win.
export function pickVoice(tag, voices) {
  const want = String(tag).toLowerCase().replace('_', '-');
  const base = want.split('-')[0];
  const list = (voices || []).map((v) => ({ v, l: String(v.lang || '').toLowerCase().replace('_', '-') }))
    .filter((x) => !BAD_VOICE.test(String(x.v.name || '')));
  const score = (x) => voiceQuality(x.v) + (x.v.localService ? 1 : 0) + (x.v.default ? 0.5 : 0);
  const pool = list.filter((x) => x.l === want);
  const same = pool.length ? pool : list.filter((x) => x.l.split('-')[0] === base);
  return same.sort((a, b) => score(b) - score(a))[0]?.v || null;
}

// Does the phone have a good voice (premium, enhanced, Siri, network, or a well-known named one) for this language? Then it beats a downloaded neural voice
// (those models are small); otherwise the downloaded one is the better choice. Same rule for every language.
export const STRONG_VOICE = 3;
export function hasStrongPhoneVoice(tag, voices) {
  const v = pickVoice(tag, voices);
  return !!v && voiceQuality(v) >= STRONG_VOICE;
}
