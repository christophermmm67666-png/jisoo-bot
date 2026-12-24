import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { commandRegistry } from '../src/commandLoader.js';
import { handleMessagesUpsert } from '../src/handler.js';
import { store } from '../src/store.js';
import {
  createAkinatorSession,
  applyAnswer,
  advanceAkinator,
  getCharacters,
  getQuestions
} from '../src/akinator.js';
import { gamesState } from '../src/gamesState.js';
import config from '../config.js';

function createMockSock() {
  const sent = [];
  return {
    sent,
    user: { id: '5210000000001:1@s.whatsapp.net' },
    async sendMessage(jid, content) {
      sent.push({ jid, content });
      return { key: { remoteJid: jid, id: `msg-${sent.length}` } };
    },
    async readMessages() {},
    async sendPresenceUpdate() {},
    async groupMetadata() {
      return { subject: 'Grupo Test', participants: [] };
    }
  };
}

function makeTextMsg(chatId, senderId, text, pushName = 'Chris') {
  return {
    key: {
      remoteJid: chatId,
      fromMe: false,
      id: `in-${Math.random().toString(36).slice(2)}`,
      participant: chatId.endsWith('@g.us') ? `${senderId}@s.whatsapp.net` : undefined
    },
    pushName,
    message: { conversation: text }
  };
}

function makeButtonReplyMsg(chatId, senderId, buttonId, displayText) {
  return {
    key: {
      remoteJid: chatId,
      fromMe: false,
      id: `btn-${Math.random().toString(36).slice(2)}`
    },
    pushName: 'Chris',
    message: {
      templateButtonReplyMessage: {
        selectedId: buttonId,
        selectedDisplayText: displayText
      }
    }
  };
}

async function run() {
  console.log('1) Cargando comandos...');
  const loaded = await commandRegistry.loadAll();
  assert.ok(loaded.commands >= 25, `Esperaba >=25 comandos, cargados ${loaded.commands}`);
  console.log(`   OK: ${loaded.commands} comandos desde ${loaded.files} archivos.`);

  console.log('2) Verificando JSON de datos...');
  const chars = getCharacters();
  const qs = getQuestions();
  assert.ok(chars.length >= 30, 'Deben existir al menos 30 personajes');
  assert.ok(qs.length >= 20, 'Deben existir al menos 20 preguntas');
  for (const c of chars) {
    assert.ok(c.name && c.hint && c.traits, `Personaje inválido: ${JSON.stringify(c)}`);
  }
  console.log(`   OK: ${chars.length} personajes y ${qs.length} preguntas.`);

  console.log('3) Simulando Akinator completo buscando a "Jisoo (BLACKPINK)"...');
  const target = chars.find((c) => c.name.includes('Jisoo'));
  assert.ok(target, 'Debe existir Jisoo en characters.json');
  const akiSession = createAkinatorSession();
  let guessedRight = false;
  for (let i = 0; i < 20; i++) {
    const step = advanceAkinator(akiSession);
    if (step.type === 'question') {
      const val = target.traits[step.question.key] ?? 0.5;
      applyAnswer(akiSession, step.question.key, val);
    } else if (step.type === 'guess') {
      guessedRight = step.character.name === target.name;
      console.log(`   OK: Adivinó "${step.character.name}" (confianza ${step.confidence}%) en ${akiSession.step} preguntas.`);
      break;
    } else {
      break;
    }
  }
  assert.ok(guessedRight, 'Akinator debió adivinar a Jisoo');

  console.log('4) Probando menú, casino, Akinator con botones y fallback numérico...');
  const sock = createMockSock();
  const userId = '5219998887777';
  const chatId = `${userId}@s.whatsapp.net`;

  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.menu')] });
  const menuOut = sock.sent.at(-1)?.content?.text || '';
  assert.ok(menuOut.includes('01chrischr'), 'El menú debe incluir IG 01chrischr');
  assert.ok(menuOut.includes('𝐉𝐢𝐬𝐨𝐨'), 'El menú debe incluir la tipografía estilizada de Jisoo bot');
  console.log('   OK: Menú contiene nombre estilizado e IG 01chrischr.');

  // Iniciar Akinator
  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.adivina')] });
  const akiMsg = sock.sent.at(-1)?.content;
  assert.ok(akiMsg?.replyButtons, 'Akinator debe enviar replyButtons');
  assert.equal(akiMsg.replyButtons.buttons.length, 4, 'Deben ser 4 botones');
  assert.deepEqual(
    akiMsg.replyButtons.buttons.map((b) => b.text),
    ['Sí', 'No', 'Tal vez', 'No lo sé'],
    'Botones exactos requeridos'
  );
  console.log('   OK: Botones de Akinator = Sí / No / Tal vez / No lo sé.');

  // Responder tocando botón "No lo sé" y luego con número "1"
  await handleMessagesUpsert(sock, {
    type: 'notify',
    messages: [makeButtonReplyMsg(chatId, userId, 'aki_unknown', 'No lo sé')]
  });
  await handleMessagesUpsert(sock, {
    type: 'notify',
    messages: [makeTextMsg(chatId, userId, '1')]
  });
  assert.equal(gamesState.akinator.get(gamesState.key(chatId, userId))?.step, 2);
  console.log('   OK: Respuestas por botón y respaldo numérico funcionan.');

  // Casino: slots, moneda, dado, ruleta, blackjack
  for (const cmd of ['.balance', '.daily', '.work', '.slots 50', '.moneda cara 50', '.dado alto 50', '.ruleta rojo 50', '.blackjack 50']) {
    await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, cmd)] });
  }
  const bjSent = sock.sent.at(-1)?.content;
  if (gamesState.blackjack.has(gamesState.key(chatId, userId))) {
    assert.ok(bjSent?.replyButtons, 'Blackjack debe enviar botones');
    await handleMessagesUpsert(sock, {
      type: 'notify',
      messages: [makeButtonReplyMsg(chatId, userId, 'bj_stand', 'Plantarse')]
    });
  }
  console.log('   OK: Casino y Blackjack probados sin errores.');

  // PPT con botones
  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.ppt')] });
  assert.ok(sock.sent.at(-1)?.content?.replyButtons, 'PPT debe enviar botones');
  await handleMessagesUpsert(sock, {
    type: 'notify',
    messages: [makeButtonReplyMsg(chatId, userId, 'ppt_piedra', 'Piedra')]
  });
  console.log('   OK: PPT con botones funciona.');

  // Utilidades e IA sin clave
  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.calc 12 * 5 + 4')] });
  assert.ok((sock.sent.at(-1)?.content?.text || '').includes('64'), 'Calc debe devolver 64');
  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.ia hola')] });
  assert.ok((sock.sent.at(-1)?.content?.text || '').includes('API key'), 'IA sin key debe guiar al usuario');
  await handleMessagesUpsert(sock, { type: 'notify', messages: [makeTextMsg(chatId, userId, '.owner')] });
  assert.ok((sock.sent.at(-1)?.content?.text || '').includes('01chrischr'), 'Owner debe mostrar 01chrischr');
  console.log('   OK: calc, ia (sin key) y owner/ig verificados.');

  // Limpiar usuario de prueba y archivos temporales de data/
  delete store.users[userId];
  gamesState.akinator.clear();
  gamesState.blackjack.clear();
  const tempUsers = path.join(process.cwd(), 'data', 'users.json');
  const tempGroups = path.join(process.cwd(), 'data', 'groups.json');
  if (fs.existsSync(tempUsers)) fs.unlinkSync(tempUsers);
  if (fs.existsSync(tempGroups)) fs.unlinkSync(tempGroups);

  // Confirmar config intacto
  assert.equal(config.instagram, '01chrischr');
  console.log('\n✅ TODAS LAS PRUEBAS PASARON EXITOSAMENTE.');
}

run().catch((err) => {
  console.error('❌ FALLÓ:', err);
  process.exit(1);
});
