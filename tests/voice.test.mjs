import assert from 'node:assert/strict';
import { hazardSpeech, LANGS, chooseLang, deviceLang, distanceWords, stepSpeech, instruction, pickVoice, sayable } from '../js/voice.js';

const turn = (type, modifier, name = '', extra = {}) => ({ maneuver: { type, modifier, ...extra }, name });

// Language by country
assert.equal(chooseLang('auto', 'AT', 'en-US'), 'de-DE'); // Austria and Switzerland get German
assert.equal(chooseLang('auto', 'CH', 'en-US'), 'de-DE');
assert.equal(chooseLang('auto', 'DE', 'en-US'), 'de-DE');
assert.equal(chooseLang('auto', 'FR', 'en-US'), 'fr-FR');
assert.equal(chooseLang('auto', 'BE', 'fr-BE'), 'fr-FR');
assert.equal(chooseLang('auto', 'BE', 'en-US'), 'nl-NL');
assert.equal(chooseLang('auto', 'GB', 'de-DE'), 'en-GB');
assert.equal(chooseLang('auto', 'JP', 'it-IT'), 'it-IT'); // unknown country: the phone's language
assert.equal(chooseLang('auto', null, 'xx'), 'en-US');
assert.equal(chooseLang('de-DE', 'FR', 'en'), 'de-DE'); // a choice always wins
assert.equal(chooseLang('de-AT', 'FR', 'en'), 'fr-FR'); // a removed variant saved earlier falls back to Automatic
assert.equal(deviceLang('de-AT'), 'de-DE');
assert.equal(deviceLang('de'), 'de-DE');
assert.equal(deviceLang('pt-BR'), 'pt-PT');

// Every language says every kind of step without leftovers
const steps = [
  turn('depart', 'straight', 'Main St'), turn('depart', 'straight'), turn('arrive'),
  turn('turn', 'left', 'Park Ave'), turn('turn', 'sharp right'), turn('turn', 'slight left'), turn('turn', 'uturn'), turn('turn', 'straight', 'Elm'),
  turn('roundabout', 'right', 'Ring', { exit: 2 }), turn('roundabout', 'right'), turn('exit roundabout', 'right', 'B1'),
  turn('merge', 'slight right', 'A1'), turn('on ramp', 'right', 'A1'), turn('off ramp', 'right', 'A1'),
  turn('fork', 'left', 'A2'), turn('end of road', 'left', 'Side'), turn('continue', 'straight', 'Long'), turn('new name', 'slight left', 'X'),
];
for (const l of LANGS) {
  for (const s of steps) {
    const text = stepSpeech(s, l.id);
    assert.ok(text && !/[{}]/.test(text) && !/undefined/.test(text), `${l.id}: ${JSON.stringify(s)} -> ${text}`);
  }
  const full = instruction(turn('turn', 'right', 'Main St'), l.id, 300, false);
  assert.ok(/300/.test(full) && !/[{}]/.test(full), `${l.id}: ${full}`);
}

// Wording
const say = (type, mod, name, lang, extra) => stepSpeech(turn(type, mod, name, extra), lang);
assert.equal(say('turn', 'left', 'Park Ave', 'en-US'), 'Turn left onto Park Avenue');
assert.equal(instruction(turn('turn', 'right', 'Main St'), 'en-US', 250, false), 'In 250 meters, turn right onto Main Street');
assert.equal(say('roundabout', 'right', 'Ring Rd', 'en-US', { exit: 2 }), 'At the roundabout, take the second exit onto Ring Road');
assert.equal(say('turn', 'right', 'I-95', 'en-US'), 'Turn right onto Interstate 95');
assert.equal(say('depart', 'straight', 'St Paul’s Road', 'en-US'), 'Head out on Saint Paul’s Road');
// German: infinitive instructions, the right article, no name in the roundabout
assert.equal(say('turn', 'left', 'Hauptstr.', 'de-DE'), 'Links abbiegen auf die Hauptstraße');
assert.match(say('turn', 'right', 'Dr.-Karl-Renner-Ring', 'de-DE'), /Doktor-Karl-Renner-Ring/);
assert.equal(say('turn', 'right', 'Kärntner Ring', 'de-DE'), 'Rechts abbiegen auf den Kärntner Ring');
assert.equal(say('turn', 'right', 'A1', 'de-DE'), 'Rechts abbiegen auf die A 1');
assert.equal(say('continue', 'straight', 'Mariahilfer Straße', 'de-DE'), 'Weiter auf der Mariahilfer Straße');
assert.equal(say('turn', 'left', 'Am Graben', 'de-DE'), 'Links abbiegen, Am Graben');
assert.equal(say('roundabout', 'right', 'Ringstraße', 'de-DE', { exit: 2 }), 'Im Kreisverkehr die zweite Ausfahrt nehmen');
assert.equal(instruction(turn('turn', 'right', 'Bahnhofplatz'), 'de-DE', 300, false), 'In 300 Metern rechts abbiegen auf den Bahnhofplatz');
assert.equal(instruction(turn('end of road', 'left', 'Lange Gasse'), 'de-DE', null, false), 'Am Ende der Straße links abbiegen auf die Lange Gasse');
// French, Spanish, Dutch: the article; Polish and Czech: the name stays as it is, no wrong case
assert.equal(say('turn', 'right', 'Rue de la Paix', 'fr-FR'), 'Tournez à droite sur la rue de la Paix');
assert.equal(say('turn', 'right', 'Avenue Foch', 'fr-FR'), 'Tournez à droite sur l’avenue Foch');
assert.equal(say('turn', 'right', 'Calle Mayor', 'es-ES'), 'Gire a la derecha por la calle Mayor');
assert.equal(say('turn', 'right', 'Hoofdstraat', 'nl-NL'), 'Sla rechtsaf naar de Hoofdstraat');
assert.equal(say('turn', 'right', 'ul. Główna', 'pl-PL'), 'Skręć w prawo, ulica Główna');
assert.equal(sayable('In 300 meters, turn left'), 'In 300 meters, turn left.');
assert.equal(sayable('Done!'), 'Done!');

// Distances
assert.equal(distanceWords(38, false, 'en-US'), '40 meters');
assert.equal(distanceWords(262, false, 'en-US'), '250 meters');
assert.equal(distanceWords(1240, false, 'en-US'), '1.2 kilometers');
assert.equal(distanceWords(1240, false, 'de-DE'), '1,2 Kilometern');
assert.equal(distanceWords(30, true, 'en-US'), '100 feet');
assert.equal(distanceWords(1609, true, 'en-US'), '1 mile');
assert.equal(distanceWords(300, false, 'pl-PL'), '300 metrów');
assert.equal(distanceWords(200, false, 'cs-CZ'), '200 metrů');

// Voices: the exact region first, then the same language; local voices before network ones
const v = (lang, local = true, def = false) => ({ lang, localService: local, default: def, name: lang });
assert.equal(pickVoice('de-DE', [v('de-AT'), v('de-DE'), v('en-US')]).lang, 'de-DE');
assert.equal(pickVoice('de-DE', [v('en-US'), v('de-AT')]).lang, 'de-AT'); // any German beats none
assert.equal(pickVoice('de-DE', [v('en-US')]), null);
assert.equal(pickVoice('en_GB', [v('en-GB'), v('en-US')]).lang, 'en-GB');
for (const l of LANGS) for (const k of ['police', 'mobile', 'camera']) assert.ok(hazardSpeech(k, l.id), `${l.id} ${k}`);
// Joke voices are skipped, natural and on-phone ones win
const named = (name, lang, local = true) => ({ name, lang, localService: local });
assert.equal(pickVoice('en-US', [named('Bubbles', 'en-US'), named('Fred', 'en-US'), named('Samantha', 'en-US')]).name, 'Samantha');
assert.equal(pickVoice('de-DE', [named('Zarvox', 'de-DE'), named('Anna', 'de-DE', false), named('Anna (Enhanced)', 'de-DE')]).name, 'Anna (Enhanced)');
assert.equal(pickVoice('en-US', [named('Whisper', 'en-US')]), null);
console.log('voice tests ok');
// The best phone voice wins: premium over enhanced over a plain one
{
  const mk = (name, extra = {}) => ({ name, lang: 'de-DE', localService: true, ...extra });
  const picked = pickVoice('de-DE', [mk('Helena'), mk('Anna (Enhanced)'), mk('Anna (Premium)'), mk('Markus (Compact)')]);
  assert.equal(picked.name, 'Anna (Premium)');
  assert.equal(pickVoice('de-DE', [mk('Anna (Compact)'), mk('Anna (Enhanced)')]).name, 'Anna (Enhanced)');
}
console.log('voice choice ok');

// One rule for every language: a good phone voice beats the downloaded one, a plain one does not
{
  const { hasStrongPhoneVoice, voiceQuality } = await import('../js/voice.js');
  const V = (name, lang, extra = {}) => ({ name, lang, voiceURI: name, localService: true, ...extra });
  const phone = [V('Siri Voice 2', 'fr-FR'), V('Monica', 'es-ES'), V('Google polski', 'pl-PL'), V('Zuzana', 'cs-CZ'), V('Anna (Enhanced)', 'de-DE'), V('Generic', 'nl-NL', { name: 'xx', voiceURI: 'xx' })];
  for (const tag of ['fr-FR', 'es-ES', 'pl-PL', 'cs-CZ', 'de-DE']) assert.ok(hasStrongPhoneVoice(tag, phone), tag);
  assert.ok(!hasStrongPhoneVoice('nl-NL', phone));
  assert.ok(!hasStrongPhoneVoice('it-IT', phone));
  assert.ok(voiceQuality(V('Anna (Premium)', 'de-DE')) > voiceQuality(V('Anna', 'de-DE')));
}
// The engine follows the phone-voice rule: the same rule for every language, German gets no special treatment
{
  const { stepSpeech } = await import('../js/voice.js');
  const { createNeural } = await import('../js/neural/engine.js');
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, val) => mem.set(k, val) };
  const neural = createNeural({ store, makeWorker: () => ({ postMessage() {}, terminate() {} }), strongPhoneVoice: (fam) => fam === 'pl' });
  assert.equal(neural.phoneFirst('de'), false, 'German: no premium phone voice, so the natural voice');
  assert.equal(neural.phoneFirst('pl'), true, 'Polish: a premium phone voice, so it speaks');
  neural.setPhoneFirst('pl', false);
  assert.equal(neural.phoneFirst('pl'), false, 'your choice wins');
  // English fork wording (was "keep keep right at the fork")
  assert.equal(stepSpeech({ maneuver: { type: 'fork', modifier: 'slight right' }, name: '' }, 'en-US'), 'At the fork, keep right');
}
console.log('premium voices ok');
