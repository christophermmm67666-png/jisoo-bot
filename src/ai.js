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
  const model = config.ai.model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = history.map((item) => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.text }]
  }));

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: config.ai.systemPrompt }]
      },
      contents,
      generationConfig: {
        temperature: config.ai.temperature ?? 0.7,
        maxOutputTokens: 700
      }
    }),
    signal: AbortSignal.timeout(30000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  return (
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text)
      .filter(Boolean)
      .join('\n') || ''
  );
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
