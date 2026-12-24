import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { Boom } from '@hapi/boom';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  Browsers
} from '@whiskeysockets/baileys';

import config from './config.js';
import { ROOT_DIR, store, normalizeId } from './src/store.js';
import { commandRegistry } from './src/commandLoader.js';
import { handleMessagesUpsert, handleParticipantsUpdate } from './src/handler.js';
import { subbotManager } from './src/subbotManager.js';

const MAIN_SESSION_DIR = path.join(ROOT_DIR, 'sessions', 'main');
const usePairingCode = process.argv.includes('--code');
let startedSubbots = false;

export const botStats = {
  startedAt: Date.now()
};

function askTerminal(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function printBanner() {
  console.clear?.();
  console.log('┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓');
  console.log('┃   JISOO BOT - BY CHRIS                ┃');
  console.log(`┃   IG: @${config.instagram.padEnd(30)}┃`);
  console.log('┃   Termux / Android · Multi Sub-bots   ┃');
  console.log('┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛');
}

async function startMainBot() {
  fs.mkdirSync(MAIN_SESSION_DIR, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(MAIN_SESSION_DIR);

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

  sock.ev.on('creds.update', saveCreds);

  // Vinculación con código de 8 dígitos (ideal para celular / Termux!)
  if (usePairingCode && !sock.authState.creds.registered) {
    const rawNumber = await askTerminal(
      '\nEscribe tu número de WhatsApp con código de país (sin +, ej: 5215512345678): '
    );
    const phoneNumber = normalizeId(rawNumber);
    if (!phoneNumber || phoneNumber.length < 8) {
      console.error('Número inválido. Vuelve a ejecutar: npm run code');
      process.exit(1);
    }
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phoneNumber);
        const pretty = code.match(/.{1,4}/g)?.join('-') || code;
        console.log('\n┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓');
        console.log(`┃  CÓDIGO DE VINCULACIÓN: ${pretty.padEnd(14)}┃`);
        console.log('┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛');
        console.log('En WhatsApp ve a:');
        console.log('  Ajustes > Dispositivos vinculados > Vincular un dispositivo');
        console.log('  > Vincular con el número de teléfono > ingresa ese código.\n');
      } catch (err) {
        console.error('Error pidiendo el código de vinculación:', err.message);
      }
    }, 2500);
  }

  sock.ev.on('messages.upsert', async (upsert) => {
    await handleMessagesUpsert(sock, upsert, { isSubbot: false, subbotId: null });
  });

  sock.ev.on('group-participants.update', async (update) => {
    await handleParticipantsUpdate(sock, update);
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr && !usePairingCode) {
      console.log('\nEscanea este QR desde WhatsApp > Dispositivos vinculados:\n');
      qrcode.generate(qr, { small: true });
      console.log('\nTip (si estás en el mismo celular): usa  npm run code  para vincular con código de 8 dígitos.\n');
    }

    if (connection === 'open') {
      console.log(`\n[OK] ${store.getBotName()} conectado como +${normalizeId(sock.user?.id || '')}`);
      console.log(`[OK] Prefijo activo: ${store.getPrefix()}  |  Comandos: ${commandRegistry.commands.size}`);
      console.log(`[OK] IG: @${store.getInstagram()}\n`);

      if (!startedSubbots) {
        startedSubbots = true;
        await subbotManager.reconnectSaved();
      }
    }

    if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;

      if (loggedOut) {
        console.log('\n[!] Sesión principal cerrada o desvinculada.');
        console.log('    Borra sessions/main y vuelve a iniciar para vincular de nuevo.');
        store.flushAll();
        process.exit(0);
      } else {
        console.log(`[!] Desconectado (código ${statusCode}). Reconectando en 4 segundos...`);
        setTimeout(() => startMainBot(), 4000);
      }
    }
  });
}

async function bootstrap() {
  printBanner();
  const loaded = await commandRegistry.loadAll();
  console.log(`[init] Cargados ${loaded.commands} comandos desde ${loaded.files} archivos.`);

  subbotManager.setHandlers({
    onMessage: handleMessagesUpsert,
    onParticipants: handleParticipantsUpdate
  });

  const gracefulExit = async () => {
    console.log('\n[exit] Guardando datos y cerrando sesiones...');
    store.flushAll();
    await subbotManager.stopAll();
    process.exit(0);
  };

  process.on('SIGINT', gracefulExit);
  process.on('SIGTERM', gracefulExit);
  process.on('uncaughtException', (err) => console.error('[uncaughtException]', err.message));
  process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err?.message || err));

  await startMainBot();
}

bootstrap();
