import assert from 'node:assert/strict';
import { hazardSpeech, LANGS, chooseLang, deviceLang, distanceWords, stepSpeech, instruction, pickVoice } from '../js/voice.js';

const turn = (type, modifier, name = '', extra = {}) => ({ maneuver: { type, modifier, ...extra }, name });

// Language by country
assert.equal(chooseLang('auto', 'AT', 'en-US'), 'de-AT');
assert.equal(chooseLang('auto', 'CH', 'de-DE'), 'de-CH');
assert.equal(chooseLang('auto', 'DE', 'en-US'), 'de-DE');
assert.equal(chooseLang('auto', 'FR', 'en-US'), 'fr-FR');
assert.equal(chooseLang('auto', 'BE', 'fr-BE'), 'fr-FR');
assert.equal(chooseLang('auto', 'BE', 'en-US'), 'nl-NL');
assert.equal(chooseLang('auto', 'GB', 'de-DE'), 'en-GB');
assert.equal(chooseLang('auto', 'JP', 'it-IT'), 'it-IT'); // unknown country: the phone's language
assert.equal(chooseLang('auto', null, 'xx'), 'en-US');
assert.equal(chooseLang('de-CH', 'FR', 'en'), 'de-CH'); // a choice always wins
assert.equal(deviceLang('de-AT'), 'de-AT');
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

// Wording and regional variants
assert.equal(stepSpeech(turn('turn', 'left', 'Park Ave'), 'en-US'), 'Turn left onto Park Ave');
assert.equal(instruction(turn('turn', 'right', 'Main St'), 'en-US', 250, false), 'In 250 meters, Turn right onto Main St');
assert.equal(stepSpeech(turn('turn', 'left', 'Hauptstraße'), 'de-DE'), 'Links abbiegen auf Hauptstraße');
assert.equal(stepSpeech(turn('roundabout', 'right', '', { exit: 2 }), 'de-DE'), 'Nehmen Sie im Kreisverkehr die zweite Ausfahrt');
assert.equal(stepSpeech(turn('roundabout', 'right', '', { exit: 2 }), 'de-CH'), 'Nehmen Sie im Kreisel die zweite Ausfahrt');
assert.match(stepSpeech(turn('arrive'), 'de-AT'), /Servus/);
assert.match(stepSpeech(turn('arrive'), 'de-CH'), /Merci/);
assert.match(stepSpeech(turn('end of road', 'left', 'Hauptstraße'), 'de-CH'), /Strasse/);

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
assert.equal(pickVoice('de-AT', [v('de-DE'), v('de-AT'), v('en-US')]).lang, 'de-AT');
assert.equal(pickVoice('de-CH', [v('en-US'), v('de-DE', false), v('de-AT')]).lang, 'de-AT');
assert.equal(pickVoice('de-CH', [v('en-US')]), null);
assert.equal(pickVoice('en_GB', [v('en-GB'), v('en-US')]).lang, 'en-GB');
for (const l of LANGS) for (const k of ['police', 'mobile', 'camera']) assert.ok(hazardSpeech(k, l.id), `${l.id} ${k}`);
assert.equal(hazardSpeech('camera', 'de-CH'), 'Fixes Radar voraus');
// Joke voices are skipped, natural and on-phone ones win
const named = (name, lang, local = true) => ({ name, lang, localService: local });
assert.equal(pickVoice('en-US', [named('Bubbles', 'en-US'), named('Fred', 'en-US'), named('Samantha', 'en-US')]).name, 'Samantha');
assert.equal(pickVoice('de-DE', [named('Zarvox', 'de-DE'), named('Anna', 'de-DE', false), named('Anna (Enhanced)', 'de-DE')]).name, 'Anna (Enhanced)');
assert.equal(pickVoice('en-US', [named('Whisper', 'en-US')]), null);
console.log('voice tests ok');
