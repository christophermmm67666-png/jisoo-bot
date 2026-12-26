import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import { Boom } from '@hapi/boom';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers
} from '@whiskeysockets/baileys';
import config from '../config.js';
import { ROOT_DIR, normalizeId, store } from './store.js';

export const SUBBOTS_DIR = path.join(ROOT_DIR, 'sessions', 'subbots');

class SubbotManager {
  constructor() {
    this.sessions = new Map(); // id -> { id, sock, status, connectedAt, userJid, ownerJid, method }
    this.messageHandler = null;
    this.participantHandler = null;
    if (!fs.existsSync(SUBBOTS_DIR)) {
      fs.mkdirSync(SUBBOTS_DIR, { recursive: true });
    }
  }

  setHandlers({ onMessage, onParticipants }) {
    this.messageHandler = onMessage;
    this.participantHandler = onParticipants;
  }

  list() {
    return Array.from(this.sessions.values()).map((s) => ({
      id: s.id,
      status: s.status,
      connectedAt: s.connectedAt,
      userJid: s.userJid,
      method: s.method
    }));
  }

  countActive() {
    let n = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'open' || s.status === 'connecting') n += 1;
    }
    return n;
  }

  getSavedIds() {
    if (!fs.existsSync(SUBBOTS_DIR)) return [];
    return fs
      .readdirSync(SUBBOTS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .filter((name) => {
        const credsPath = path.join(SUBBOTS_DIR, name, 'creds.json');
        if (!fs.existsSync(credsPath)) return false;
        try {
          const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
          return Boolean(creds?.registered);
        } catch {
          return false;
        }
      });
  }

  async reconnectSaved() {
    if (!store.areSubbotsEnabled() || !config.subbots.autoReconnect) return;
    const saved = this.getSavedIds().slice(0, store.getMaxSubbots());
    for (const id of saved) {
      try {
        console.log(`[subbot] Reconectando sub-bot guardado: ${id}`);
        await this.startSubbot({ id, method: 'reconnect' });
      } catch (err) {
        console.error(`[subbot] Error reconectando ${id}:`, err.message);
      }
    }
  }

  async startSubbot({ id, phoneNumber, method = 'code', notifySock = null, notifyJid = null, quoted = null, retryCount = 0 }) {
    const cleanId = normalizeId(id || phoneNumber);
    if (!cleanId) {
      throw new Error('ID o número inválido para el sub-bot.');
    }

    const maxAllowed = store.getMaxSubbots();
    if (!this.sessions.has(cleanId) && this.countActive() >= maxAllowed) {
      throw new Error(`Se alcanzó el límite máximo de ${maxAllowed} sub-bots activos.`);
    }

    // Cerrar socket previo si existía
    if (this.sessions.has(cleanId)) {
      await this.stopSubbot(cleanId, { silent: true });
    }

    const sessionDir = path.join(SUBBOTS_DIR, cleanId);
    fs.mkdirSync(sessionDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest.version;
    } catch {
      version = undefined;
    }

    const logger = pino({ level: 'silent' });
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      logger,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      browser: Browsers.ubuntu('Chrome'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false
    });

    const record = {
      id: cleanId,
      sock,
      status: 'connecting',
      connectedAt: null,
      userJid: null,
      ownerJid: notifyJid,
      method,
      pairingSent: false,
      qrSent: false
    };
    this.sessions.set(cleanId, record);

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async (upsert) => {
      if (this.messageHandler) {
        await this.messageHandler(sock, upsert, { isSubbot: true, subbotId: cleanId });
      }
    });

    sock.ev.on('group-participants.update', async (update) => {
      if (this.participantHandler) {
        await this.participantHandler(sock, update, { isSubbot: true, subbotId: cleanId });
      }
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      // Enviar QR como imagen si el método elegido fue 'qr'
      if (qr && method === 'qr' && !sock.authState.creds.registered && !record.qrSent && notifySock && notifyJid) {
        record.qrSent = true;
        try {
          const pngBuffer = await QRCode.toBuffer(qr, { width: 320, margin: 2 });
          await notifySock.sendMessage(
            notifyJid,
            {
              image: pngBuffer,
              caption:
                `*Sub-bot QR (${cleanId})*\n\n` +
                `Escanea este código en:\n` +
                `WhatsApp > Dispositivos vinculados > Vincular un dispositivo.\n\n` +
                `_Si estás en el mismo celular, usa el comando .code <tu_numero>._`
            },
            quoted ? { quoted } : undefined
          );
        } catch (err) {
          console.error(`[subbot:${cleanId}] Error enviando QR:`, err.message);
        }
      }

      // Enviar código de 8 dígitos si el método elegido fue 'code'
      if (
        method === 'code' &&
        !sock.authState.creds.registered &&
        !record.pairingSent &&
        (connection === 'connecting' || qr)
      ) {
        record.pairingSent = true;
        setTimeout(async () => {
          try {
            const targetPhone = normalizeId(phoneNumber || cleanId);
            const rawCode = await sock.requestPairingCode(targetPhone);
            const prettyCode = rawCode.match(/.{1,4}/g)?.join('-') || rawCode;
            if (notifySock && notifyJid) {
              await notifySock.sendMessage(
                notifyJid,
                {
                  text:
                    `*Sub-bot listo para vincular*\n\n` +
                    `Número: *+${targetPhone}*\n` +
                    `Código de emparejamiento:\n\n` +
                    `\`\`\`${prettyCode}\`\`\`\n\n` +
                    `Pasos en WhatsApp:\n` +
                    `1. Ajustes > Dispositivos vinculados\n` +
                    `2. Vincular un dispositivo\n` +
                    `3. Toca *Vincular con el número de teléfono*\n` +
                    `4. Ingresa el código de arriba.`
                },
                quoted ? { quoted } : undefined
              );
            } else {
              console.log(`[subbot:${cleanId}] Código de emparejamiento: ${prettyCode}`);
            }
          } catch (err) {
            if (notifySock && notifyJid) {
              await notifySock.sendMessage(
                notifyJid,
                { text: `No pude generar el código de emparejamiento: ${err.message}` },
                quoted ? { quoted } : undefined
              );
            }
          }
        }, 1800);
      }

      if (connection === 'open') {
        record.status = 'open';
        record.connectedAt = Date.now();
        record.userJid = sock.user?.id || `${cleanId}@s.whatsapp.net`;
        console.log(`[subbot:${cleanId}] Conectado correctamente.`);
        if (notifySock && notifyJid) {
          try {
            await notifySock.sendMessage(
              notifyJid,
              { text: `Sub-bot *+${cleanId}* conectado y activo.` },
              quoted ? { quoted } : undefined
            );
          } catch {
            // ignorar
          }
          notifySock = null;
        }
      }

      if (connection === 'close') {
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        const intentionallyStopped = record.status === 'stopped';
        const isRegistered = Boolean(sock.authState.creds.registered);

        if (intentionallyStopped) return;

        if (loggedOut) {
          record.status = 'logged_out';
          this.sessions.delete(cleanId);
          this.deleteSessionFiles(cleanId);
          console.log(`[subbot:${cleanId}] Sesión cerrada/desvinculada. Archivos eliminados.`);
          if (notifySock && notifyJid) {
            notifySock.sendMessage(notifyJid, { text: `Sub-bot *+${cleanId}* fue desvinculado.` }).catch(() => {});
          }
          return;
        }

        const maxRetries = isRegistered ? 5 : 2;
        if (retryCount >= maxRetries) {
          record.status = 'failed';
          this.sessions.delete(cleanId);
          if (!isRegistered) this.deleteSessionFiles(cleanId);
          console.log(`[subbot:${cleanId}] Se detuvo tras ${maxRetries} reintentos (código ${statusCode}).`);
          if (notifySock && notifyJid) {
            notifySock
              .sendMessage(
                notifyJid,
                { text: `No se pudo vincular el sub-bot *+${cleanId}* (tiempo agotado). Vuelve a intentarlo con *.code <numero>*.` }
              )
              .catch(() => {});
          }
          return;
        }

        record.status = 'reconnecting';
        const nextRetry = retryCount + 1;
        console.log(`[subbot:${cleanId}] Conexión perdida (código ${statusCode}). Reintento ${nextRetry}/${maxRetries} en 5s...`);
        setTimeout(() => {
          if (this.sessions.get(cleanId) !== record) return;
          this.startSubbot({ id: cleanId, method: 'reconnect', retryCount: nextRetry }).catch((err) => {
            console.error(`[subbot:${cleanId}] Error al reconectar:`, err.message);
          });
        }, 5000);
      }
    });

    return record;
  }

  async stopSubbot(id, { silent = false } = {}) {
    const cleanId = normalizeId(id);
    const record = this.sessions.get(cleanId);
    if (!record) return false;
    record.status = 'stopped';
    this.sessions.delete(cleanId);
    try {
      record.sock.end(new Error('Sub-bot detenido manualmente'));
    } catch {
      // ignorar
    }
    if (!silent) {
      console.log(`[subbot:${cleanId}] Detenido manualmente.`);
    }
    return true;
  }

  deleteSessionFiles(id) {
    const cleanId = normalizeId(id);
    const sessionDir = path.join(SUBBOTS_DIR, cleanId);
    if (fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }
  }

  async deleteSubbot(id) {
    const cleanId = normalizeId(id);
    await this.stopSubbot(cleanId, { silent: true });
    this.deleteSessionFiles(cleanId);
    return true;
  }

  async stopAll() {
    for (const id of Array.from(this.sessions.keys())) {
      await this.stopSubbot(id, { silent: true });
    }
  }
}

export const subbotManager = new SubbotManager();
