import config from '../config.js';
import { store } from './store.js';

const memory = new Map();

export function clearMemory(sessionKey) {
  memory.delete(sessionKey);
}

function getHistory(sessionKey) {
  if (!memory.has(sessionKey)) memory.set(sessionKey, []);
  return memory.get(sessionKey);
}

function pushHistory(sessionKey, role, text) {
  const hist = getHistory(sessionKey);
  hist.push({ role, text });
  const max = Math.max(2, Number(config.ai.maxHistory) || 8);
  while (hist.length > max) hist.shift();
}

export function isAiConfigured() {
  return Boolean((config.ai.apiKey || '').trim());
}

export async function askAI(sessionKey, prompt) {
  const apiKey = (config.ai.apiKey || '').trim();
  const provider = (config.ai.provider || 'gemini').toLowerCase();

  if (!apiKey) {
    return (
      `La IA aún no tiene API key configurada.\n\n` +
      `Configúrala en 1 minuto:\n` +
      `1. Entra a https://aistudio.google.com/apikey (gratis con Gemini).\n` +
      `2. Copia tu archivo *.env.example* a *.env*.\n` +
      `3. Pega tu clave en *AI_API_KEY=...* y reinicia (o edita *config.js*).\n\n` +
      `▸ 𝐈𝐆: @${store.getInstagram()}`
    );
  }

  if (!store.runtime.aiEnabled) {
    return 'La función de IA está desactivada por el dueño en este momento.';
  }

  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Prompt vacío');

  pushHistory(sessionKey, 'user', cleanPrompt);
  const history = getHistory(sessionKey);

  try {
    let reply = '';
    if (provider === 'gemini') {
      reply = await callGemini(apiKey, history);
    } else {
      reply = await callOpenAICompatible(apiKey, history);
    }

    const finalReply = (reply || 'No obtuve respuesta de la IA. Intenta de nuevo.').trim();
    pushHistory(sessionKey, 'assistant', finalReply);
    return finalReply;
  } catch (err) {
    // Quitamos el último prompt para no contaminar el historial si falló la red
    const hist = getHistory(sessionKey);
    if (hist.length && hist[hist.length - 1].role === 'user') hist.pop();
    throw err;
  }
}

async function callGemini(apiKey, history) {
  const configured = (config.ai.model || 'gemini-3.8-flash').trim();
  const candidates = [
    configured,
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite'
  ].filter((m, i, arr) => m && arr.indexOf(m) === i);

  const contents = history.map((item) => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.text }]
  }));

  let lastError = null;
  for (const model of candidates) {
    const isGemini3OrNewer = /^gemini-(3|4)/i.test(model);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const generationConfig = {
      maxOutputTokens: 1024
    };
    if (isGemini3OrNewer) {
      generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    } else {
      generationConfig.temperature = config.ai.temperature ?? 0.7;
    }

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: config.ai.systemPrompt }]
          },
          contents,
          generationConfig
        }),
        signal: AbortSignal.timeout(15000)
      });
    } catch (netErr) {
      lastError = new Error(`Gemini (${model}) sin respuesta: ${netErr.message}`);
      continue;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastError = new Error(`Gemini (${model}) HTTP ${res.status}: ${errText.slice(0, 180)}`);
      // Si el modelo está saturado (503/429/500), no existe (404) o no está disponible (403), probar el siguiente respaldo
      const shouldFallback =
        res.status === 503 ||
        res.status === 500 ||
        res.status === 429 ||
        res.status === 404 ||
        (res.status === 403 && /model|not available|restricted/i.test(errText));
      if (shouldFallback) continue;
      throw lastError;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought && p.text)
      .map((p) => p.text)
      .join('\n');
    if (text) return text;
    lastError = new Error(`Gemini (${model}) devolvió respuesta vacía.`);
  }

  throw lastError || new Error('No se pudo conectar con ningún modelo de Gemini.');
}

async function callOpenAICompatible(apiKey, history) {
  const baseUrl = String(config.ai.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = config.ai.model || 'gpt-4o-mini';

  const messages = [
    { role: 'system', content: config.ai.systemPrompt },
    ...history.map((item) => ({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: item.text
    }))
  ];

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: config.ai.temperature ?? 0.7,
      max_tokens: 700
    }),
    signal: AbortSignal.timeout(30000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`AI HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}
