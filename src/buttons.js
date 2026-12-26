import { getInteractiveResponse, extractMessageContent } from '@whiskeysockets/baileys';
import config from '../config.js';
import { store } from './store.js';

/**
 * Envía un mensaje con botones interactivos reales de WhatsApp (quick_reply)
 * y siempre incluye respaldo legible para clientes que no muestren botones.
 */
export async function sendButtons(sock, jid, { body, footer, title, buttons = [], quoted, mentions } = {}) {
  const safeFooter = footer ?? `▸ 𝐈𝐆: @${store.getInstagram()}`;
  const cleanButtons = buttons.slice(0, 10).map((btn, idx) => ({
    id: String(btn.id ?? `btn_${idx + 1}`),
    text: String(btn.text ?? `Opción ${idx + 1}`).slice(0, 24)
  }));

  const fallbackLines = cleanButtons.map((b, i) => `${i + 1}. ${b.text}`);
  const fallbackText = [
    title ? `*${title}*` : '',
    body || '',
    '',
    fallbackLines.join('\n'),
    '',
    `_Responde tocando un botón o escribiendo el número (1-${cleanButtons.length})._`,
    safeFooter
  ]
    .filter((line, idx, arr) => line !== '' || arr[idx - 1] !== '')
    .join('\n')
    .trim();

  if (config.buttonMode === 'text' || cleanButtons.length === 0) {
    return sock.sendMessage(
      jid,
      { text: fallbackText, ...(mentions?.length ? { mentions } : {}) },
      quoted ? { quoted } : undefined
    );
  }

  try {
    const bodyWithHint = `${body || ''}\n\n_O responde con: ${cleanButtons
      .map((b, i) => `${i + 1}=${b.text}`)
      .join(' | ')}_`.trim();

    return await sock.sendMessage(
      jid,
      {
        replyButtons: {
          ...(title ? { header: { title } } : {}),
          body: bodyWithHint,
          footer: safeFooter,
          buttons: cleanButtons
        },
        ...(mentions?.length ? { mentions } : {})
      },
      quoted ? { quoted } : undefined
    );
  } catch {
    return sock.sendMessage(
      jid,
      { text: fallbackText, ...(mentions?.length ? { mentions } : {}) },
      quoted ? { quoted } : undefined
    );
  }
}

/**
 * Extrae el texto plano o el ID/texto de un botón presionado.
 */
export function extractMessageInput(msg) {
  const interactive = getInteractiveResponse(msg);
  if (interactive) {
    return {
      isInteractive: true,
      buttonId: interactive.id || '',
      text: interactive.text || interactive.title || interactive.id || ''
    };
  }

  const m = extractMessageContent(msg?.message);
  if (!m) return { isInteractive: false, buttonId: '', text: '' };

  const text =
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    '';

  return {
    isInteractive: false,
    buttonId: '',
    text: String(text).trim()
  };
}
