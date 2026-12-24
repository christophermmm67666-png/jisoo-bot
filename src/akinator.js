import path from 'node:path';
import config from '../config.js';
import { DATA_DIR, readJson, writeJsonAtomic } from './store.js';

const CHARACTERS_FILE = path.join(DATA_DIR, 'characters.json');
const QUESTIONS_FILE = path.join(DATA_DIR, 'questions.json');

export const ANSWER_MAP = {
  // IDs de botones
  aki_yes: 1,
  aki_no: 0,
  aki_maybe: 0.5,
  aki_unknown: null,
  // Números
  '1': 1,
  '2': 0,
  '3': 0.5,
  '4': null,
  // Texto natural
  si: 1,
  sí: 1,
  s: 1,
  yes: 1,
  no: 0,
  n: 0,
  talvez: 0.5,
  'tal vez': 0.5,
  quizas: 0.5,
  quizás: 0.5,
  'a veces': 0.5,
  maybe: 0.5,
  nolose: null,
  'no lo se': null,
  'no lo sé': null,
  nose: null,
  'no se': null,
  'no sé': null,
  idk: null
};

export const ANSWER_BUTTONS = [
  { id: 'aki_yes', text: 'Sí' },
  { id: 'aki_no', text: 'No' },
  { id: 'aki_maybe', text: 'Tal vez' },
  { id: 'aki_unknown', text: 'No lo sé' }
];

export const CONFIRM_BUTTONS = [
  { id: 'aki_guess_yes', text: 'Sí, acertaste' },
  { id: 'aki_guess_no', text: 'No, sigue' }
];

let charactersCache = readJson(CHARACTERS_FILE, []);
let questionsCache = readJson(QUESTIONS_FILE, []);

export function reloadAkinatorData() {
  charactersCache = readJson(CHARACTERS_FILE, []);
  questionsCache = readJson(QUESTIONS_FILE, []);
  return { characters: charactersCache.length, questions: questionsCache.length };
}

export function getCharacters() {
  return charactersCache;
}

export function getQuestions() {
  return questionsCache;
}

export function addCharacter(name, hint, traitOverrides = {}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Nombre inválido');

  const traits = {};
  for (const q of questionsCache) {
    traits[q.key] = traitOverrides[q.key] !== undefined ? Number(traitOverrides[q.key]) : 0.5;
  }

  const existingIdx = charactersCache.findIndex(
    (c) => c.name.toLowerCase() === cleanName.toLowerCase()
  );

  const entry = {
    name: cleanName,
    hint: String(hint || 'Agregado por el dueño del bot.').trim(),
    traits
  };

  if (existingIdx >= 0) {
    charactersCache[existingIdx] = entry;
  } else {
    charactersCache.push(entry);
  }

  writeJsonAtomic(CHARACTERS_FILE, charactersCache);
  return entry;
}

export function createAkinatorSession() {
  const weights = {};
  for (const char of charactersCache) {
    weights[char.name] = 1;
  }
  return {
    weights,
    askedKeys: [],
    currentKey: null,
    currentGuess: null,
    excluded: [],
    answers: {},
    step: 0,
    phase: 'asking', // 'asking' | 'guessing'
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

function getNormalizedDistribution(session) {
  const entries = charactersCache
    .filter((c) => !session.excluded.includes(c.name))
    .map((c) => ({ character: c, weight: Math.max(session.weights[c.name] ?? 0, 1e-6) }));

  const total = entries.reduce((sum, e) => sum + e.weight, 0) || 1;
  return entries
    .map((e) => ({ character: e.character, prob: e.weight / total }))
    .sort((a, b) => b.prob - a.prob);
}

/**
 * Actualiza las probabilidades de cada personaje según la respuesta.
 * answerValue: 1 (Sí), 0 (No), 0.5 (Tal vez), null (No lo sé)
 */
export function applyAnswer(session, key, answerValue) {
  session.askedKeys.push(key);
  session.updatedAt = Date.now();
  session.step += 1;

  if (answerValue === null) return; // No lo sé -> no altera pesos

  session.answers[key] = answerValue;

  for (const char of charactersCache) {
    if (session.excluded.includes(char.name)) continue;
    const expected = char.traits?.[key] ?? 0.5;
    const diff = Math.abs(expected - answerValue);
    // Factor suave para tolerar respuestas dudosas sin eliminar al personaje por completo
    const likelihood =
      diff <= 0.05 ? 1.0 :
      diff <= 0.55 ? 0.42 :
      0.08;
    session.weights[char.name] = (session.weights[char.name] ?? 1) * likelihood;
  }
}

/**
 * Elige la siguiente pregunta que mejor divide a los candidatos activos.
 */
export function pickNextQuestion(session) {
  const available = questionsCache.filter((q) => !session.askedKeys.includes(q.key));
  if (available.length === 0) return null;

  const dist = getNormalizedDistribution(session);
  if (dist.length <= 1) return null;

  let bestQ = null;
  let bestScore = -1;

  for (const q of available) {
    let probYes = 0;
    let probNo = 0;
    for (const item of dist) {
      const val = item.character.traits?.[q.key] ?? 0.5;
      if (val >= 0.75) probYes += item.prob;
      else if (val <= 0.25) probNo += item.prob;
    }
    const splitQuality = Math.min(probYes, probNo) + (probYes + probNo) * 0.25;
    const variance = 1 - Math.abs(probYes - probNo);
    const score = splitQuality * 0.7 + variance * 0.3;

    if (score > bestScore && probYes > 0.01 && probNo > 0.01) {
      bestScore = score;
      bestQ = q;
    }
  }

  return bestQ || available[0];
}

export function getBestGuess(session) {
  const dist = getNormalizedDistribution(session);
  return dist[0] || null;
}

export function shouldGuessNow(session) {
  const best = getBestGuess(session);
  if (!best) return false;
  if (session.step >= config.akinator.maxQuestions) return true;
  if (session.step >= 4 && best.prob >= config.akinator.confidenceThreshold) return true;
  const dist = getNormalizedDistribution(session);
  if (dist.length <= 1) return true;
  if (session.askedKeys.length >= questionsCache.length) return true;
  return false;
}

export function rejectGuess(session, name) {
  session.excluded.push(name);
  session.currentGuess = null;
  session.phase = 'asking';
  session.updatedAt = Date.now();
}

export function advanceAkinator(session) {
  if (shouldGuessNow(session)) {
    const guess = getBestGuess(session);
    if (!guess) return { type: 'exhausted' };
    session.currentGuess = guess.character;
    session.phase = 'guessing';
    session.updatedAt = Date.now();
    return { type: 'guess', character: guess.character, confidence: Math.round(guess.prob * 100) };
  }

  const nextQ = pickNextQuestion(session);
  if (!nextQ) {
    const guess = getBestGuess(session);
    if (!guess) return { type: 'exhausted' };
    session.currentGuess = guess.character;
    session.phase = 'guessing';
    session.updatedAt = Date.now();
    return { type: 'guess', character: guess.character, confidence: Math.round(guess.prob * 100) };
  }

  session.currentKey = nextQ.key;
  session.phase = 'asking';
  session.updatedAt = Date.now();
  return { type: 'question', question: nextQ, step: session.step + 1, max: config.akinator.maxQuestions };
}

export function parseAkinatorAnswer(input = '') {
  const key = String(input).trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ANSWER_MAP, key)) {
    return { matched: true, value: ANSWER_MAP[key] };
  }
  return { matched: false, value: null };
}
