import config from '../config.js';
import { store, normalizeId } from './store.js';
import { commandRegistry } from './commandLoader.js';
import { extractMessageInput, sendButtons } from './buttons.js';
import { gamesState } from './gamesState.js';
import {
  ANSWER_BUTTONS,
  CONFIRM_BUTTONS,
  applyAnswer,
  advanceAkinator,
  parseAkinatorAnswer,
  rejectGuess
} from './akinator.js';
import { handleBlackjackAction } from '../commands/casino.js';
import { handleHangmanInput, handleRpsChoice } from '../commands/fun.js';
import { cardHeader, footer, formatNumber } from './style.js';

const LINK_REGEX = /(https?:\/\/)?(chat\.whatsapp\.com|wa\.me\/invite|t\.me\/joinchat)\/[\w-]+/i;

function getSenderJid(msg) {
  if (msg.key.fromMe) return '';
  return msg.key.participant || msg.key.remoteJid || '';
}

function getPrefixes() {
  const p = store.getPrefix();
  return Array.isArray(p) ? p : [p];
}

async function resolveSenderPhoneJid(sock, msg, senderJid) {
  if (!senderJid) return '';
  if (!senderJid.endsWith('@lid')) return senderJid;

  const isGroup = String(msg?.key?.remoteJid || '').endsWith('@g.us');
  const alt = isGroup ? msg?.key?.participantAlt : msg?.key?.remoteJidAlt;
  if (alt && !String(alt).endsWith('@lid')) return alt;

  try {
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(senderJid);
    if (pn && !String(pn).endsWith('@lid')) return pn;
  } catch {
    // ignorar si el mapeo aún no está en caché
  }
  return senderJid;
}

function getOwnerList() {
  const configured = Array.isArray(config.ownerNumbers) ? config.ownerNumbers : [config.ownerNumbers];
  const extraOwners = Array.isArray(store.runtime?.extraOwners) ? store.runtime.extraOwners : [];
  const extraLids = Array.isArray(store.runtime?.ownerLids) ? store.runtime.ownerLids : [];
  return [...configured, ...extraOwners, ...extraLids].map(normalizeId).filter(Boolean);
}

export function isOwner(senderIds, msg) {
  if (msg?.key?.fromMe) return true;
  const list = Array.isArray(senderIds) ? senderIds : [senderIds];
  const owners = getOwnerList();
  return list.some((candidate) => {
    const clean = normalizeId(candidate);
    if (!clean) return false;
    if (owners.includes(clean)) return true;
    // Compara también los últimos 10 dígitos en México/LATAM por diferencia entre 52 y 521
    if (clean.length >= 10) {
      const tail = clean.slice(-10);
      return owners.some((o) => o.length >= 10 && o.slice(-10) === tail);
    }
    return false;
  });
}

async function getGroupContext(sock, chatId, senderId) {
  try {
    const meta = await sock.groupMetadata(chatId);
    const botId = normalizeId(sock.user?.id || '');
    const senderClean = normalizeId(senderId);
    const participant = meta.participants.find((p) => normalizeId(p.id) === senderClean);
    const botPart = meta.participants.find((p) => normalizeId(p.id) === botId);
    const isAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin';
    const isBotAdmin = botPart?.admin === 'admin' || botPart?.admin === 'superadmin';
    return { meta, isAdmin, isBotAdmin };
  } catch {
    return { meta: null, isAdmin: false, isBotAdmin: false };
  }
}

export async function handleParticipantsUpdate(sock, update) {
  const { id: groupId, participants, action } = update;
  if (!groupId || !participants?.length) return;
  const groupCfg = store.getGroup(groupId);
  if (!groupCfg.welcome) return;

  let groupName = 'el grupo';
  try {
    const meta = await sock.groupMetadata(groupId);
    groupName = meta.subject || groupName;
  } catch {
    // ignorar
  }

  const prefix = getPrefixes()[0];
  for (const userJid of participants) {
    const num = normalizeId(userJid);
    if (action === 'add') {
      const tpl = groupCfg.welcomeText || config.groups.defaultWelcome;
      const text = tpl
        .replace(/@user/gi, `@${num}`)
        .replace(/\{group\}/gi, groupName)
        .replace(/\{prefix\}/gi, prefix);
      await sock.sendMessage(groupId, { text, mentions: [userJid] }).catch(() => {});
    } else if (action === 'remove') {
      const text = config.groups.defaultBye.replace(/@user/gi, `@${num}`);
      await sock.sendMessage(groupId, { text, mentions: [userJid] }).catch(() => {});
    }
  }
}

async function tryHandleInteractiveGames(sock, msg, ctx) {
  const { chatId, senderId, input, isGroup } = ctx;
  const key = gamesState.key(chatId, senderId);
  const rawLower = (input.buttonId || input.text || '').trim().toLowerCase();

  // 1. Piedra, Papel o Tijera por botón
  if (input.buttonId?.startsWith('ppt_')) {
    const handled = await handleRpsChoice(sock, msg, ctx, input.buttonId);
    if (handled) return true;
  }

  // 2. Blackjack activo (botones o texto 'pedir'/'plantarse')
  if (gamesState.blackjack.has(key)) {
    const handled = await handleBlackjackAction(sock, msg, ctx, rawLower);
    if (handled) return true;
  }

  // 3. Adivina el personaje (Akinator)
  const aki = gamesState.akinator.get(key);
  if (aki) {
    if (aki.phase === 'guessing') {
      if (['aki_guess_yes', '1', 'si', 'sí', 's', 'yes', 'acertaste'].includes(rawLower)) {
        const user = store.getUser(senderId);
        const reward = config.akinator.rewardWin;
        user.balance += reward;
        user.akiWins = (user.akiWins || 0) + 1;
        store.saveUsers();
        gamesState.akinator.delete(key);

        await sock.sendMessage(
          chatId,
          {
            text:
              `${cardHeader('ADIVINÉ TU PERSONAJE')}\n\n` +
              `Personaje: *${aki.currentGuess?.name}*\n` +
              `Bono por jugar: *+${formatNumber(reward)} ${config.economy.currencyName}* ${config.economy.currencyEmoji}\n` +
              `Saldo actual: *${formatNumber(user.balance)}*\n\n` +
              `Usa *${ctx.prefix}adivina* para jugar otra ronda.\n` +
              footer(store.getInstagram())
          },
          { quoted: msg }
        );
        return true;
      }

      if (['aki_guess_no', '2', 'no', 'n', 'sigue', 'seguir'].includes(rawLower)) {
        rejectGuess(aki, aki.currentGuess?.name);
        const step = advanceAkinator(aki);
        if (step.type === 'question') {
          await sendButtons(sock, chatId, {
            title: `Adivina el personaje · ${step.step}/${step.max}`,
            body: `Ok, sigo intentando.\n\n*${step.question.text}*`,
            buttons: ANSWER_BUTTONS,
            quoted: msg
          });
        } else if (step.type === 'guess') {
          await sendButtons(sock, chatId, {
            title: 'Segunda apuesta',
            body:
              `¿Tu personaje es *${step.character.name}*?\n` +
              `_${step.character.hint}_\n` +
              `Confianza: *${step.confidence}%*`,
            buttons: CONFIRM_BUTTONS,
            quoted: msg
          });
        } else {
          gamesState.akinator.delete(key);
          await sock.sendMessage(
            chatId,
            {
              text:
                `Me rendí esta vez, no estaba en mi lista.\n` +
                `El dueño puede agregarlo con *${ctx.prefix}addpersonaje Nombre | Pista*.`
            },
            { quoted: msg }
          );
        }
        return true;
      }
    }

    if (aki.phase === 'asking') {
      const parsed = parseAkinatorAnswer(rawLower);
      if (parsed.matched && aki.currentKey) {
        applyAnswer(aki, aki.currentKey, parsed.value);
        const step = advanceAkinator(aki);

        if (step.type === 'question') {
          await sendButtons(sock, chatId, {
            title: `Adivina el personaje · ${step.step}/${step.max}`,
            body: `*${step.question.text}*`,
            buttons: ANSWER_BUTTONS,
            quoted: msg
          });
        } else if (step.type === 'guess') {
          await sendButtons(sock, chatId, {
            title: '¡Creo que ya lo tengo!',
            body:
              `¿Tu personaje es *${step.character.name}*?\n` +
              `_${step.character.hint}_\n` +
              `Confianza: *${step.confidence}%*`,
            buttons: CONFIRM_BUTTONS,
            quoted: msg
          });
        } else {
          gamesState.akinator.delete(key);
          await sock.sendMessage(
            chatId,
            {
              text:
                `Me quedé sin ideas. ¡Me ganaste!\n` +
                `Puedes agregar tu personaje en *data/characters.json* o con *${ctx.prefix}addpersonaje*.`
            },
            { quoted: msg }
          );
        }
        return true;
      }
    }
  }

  // 4. Ahorcado (solo una letra suelta o palabra si tiene partida activa en ese chat)
  if (gamesState.hangman.has(chatId) && !rawLower.startsWith(ctx.prefix)) {
    const textOnly = (input.text || '').trim();
    if (/^[a-zñáéíóú]{1}$/i.test(textOnly)) {
      const handled = await handleHangmanInput(sock, msg, ctx, textOnly);
      if (handled) return true;
    }
  }

  void isGroup;
  return false;
}

export async function handleMessagesUpsert(sock, upsert, meta = { isSubbot: false, subbotId: null }) {
  if (upsert.type !== 'notify' && upsert.type !== 'append') return;

  for (const msg of upsert.messages || []) {
    try {
      if (!msg?.message) continue;
      const chatId = msg.key.remoteJid;
      if (!chatId || chatId === 'status@broadcast' || chatId.endsWith('@newsletter')) continue;

      const isGroup = chatId.endsWith('@g.us');
      const rawSenderJid = msg.key.fromMe ? (sock.user?.id || '') : getSenderJid(msg);
      const senderJid = msg.key.fromMe
        ? rawSenderJid
        : await resolveSenderPhoneJid(sock, msg, rawSenderJid);
      const senderId = normalizeId(senderJid);
      const rawSenderId = normalizeId(rawSenderJid);
      if (!senderId && !rawSenderId) continue;

      const selfMode = store.isSelfMode();
      // Evitar bucles: ignorar mensajes del propio bot excepto si se escribe en selfMode para probar
      if (msg.key.fromMe && !selfMode) continue;

      const ownerFlag = isOwner([senderId, rawSenderId], msg);
      if (selfMode && !ownerFlag) continue;

      // Ignorar usuarios baneados por el owner (los owners nunca quedan bloqueados)
      if (!ownerFlag && store.isBanned([senderId, rawSenderId])) continue;

      // Ignorar grupos silenciados para usuarios normales (el owner siempre puede reactivarlo)
      if (isGroup && !ownerFlag && store.getGroup(chatId).muteBot) continue;

      if (config.readMessages) {
        await sock.readMessages([msg.key]).catch(() => {});
      }

      const input = extractMessageInput(msg);
      const body = input.text || '';
      const prefixes = getPrefixes();
      const defaultPrefix = prefixes[0] || '.';

      // Antilink en grupos (ignora admins y dueños)
      if (isGroup && body && LINK_REGEX.test(body)) {
        const groupCfg = store.getGroup(chatId);
        if (groupCfg.antilink && !ownerFlag) {
          const { isAdmin, isBotAdmin } = await getGroupContext(sock, chatId, senderId);
          if (!isAdmin && isBotAdmin) {
            await sock.sendMessage(chatId, { delete: msg.key }).catch(() => {});
            await sock.sendMessage(chatId, {
              text: `Link de invitación eliminado. @${senderId} no envíes enlaces de grupos aquí.`,
              mentions: [rawSenderJid || senderJid]
            }).catch(() => {});
            continue;
          }
        }
      }

      const user = store.getUser(senderId);
      if (msg.pushName && msg.pushName !== user.name) {
        user.name = msg.pushName;
      }

      const ctx = {
        chatId,
        senderId,
        senderJid,
        rawSenderJid,
        pushName: msg.pushName || user.name || 'Usuario',
        isGroup,
        isOwner: ownerFlag,
        prefix: defaultPrefix,
        input,
        isSubbot: meta.isSubbot,
        subbotId: meta.subbotId
      };

      // Primero revisar botones o partidas activas (Akinator, Blackjack, PPT, Ahorcado)
      const gameHandled = await tryHandleInteractiveGames(sock, msg, ctx);
      if (gameHandled) continue;

      if (!body) continue;

      // Detectar prefijo y nombre del comando
      const matchedPrefix = prefixes.find((p) => body.startsWith(p));
      if (!matchedPrefix && !config.allowNoPrefix) continue;

      const withoutPrefix = matchedPrefix ? body.slice(matchedPrefix.length).trim() : body.trim();
      if (!withoutPrefix) continue;

      const parts = withoutPrefix.split(/\s+/);
      const cmdName = parts.shift().toLowerCase();
      const args = parts;
      const text = withoutPrefix.slice(cmdName.length).trim();

      const command = commandRegistry.get(cmdName);
      if (!command) continue;

      // Permisos
      if (command.ownerOnly && !ownerFlag) {
        await sock.sendMessage(chatId, { text: config.messages.ownerOnly }, { quoted: msg });
        continue;
      }
      if (command.groupOnly && !isGroup) {
        await sock.sendMessage(chatId, { text: config.messages.groupOnly }, { quoted: msg });
        continue;
      }
      if (command.privateOnly && isGroup) {
        await sock.sendMessage(chatId, { text: config.messages.privateOnly }, { quoted: msg });
        continue;
      }

      let groupMeta = null;
      if (isGroup && (command.adminOnly || command.botAdminOnly)) {
        const gCtx = await getGroupContext(sock, chatId, senderId);
        groupMeta = gCtx.meta;
        if (command.adminOnly && !gCtx.isAdmin && !ownerFlag) {
          await sock.sendMessage(chatId, { text: config.messages.adminOnly }, { quoted: msg });
          continue;
        }
        if (command.botAdminOnly && !gCtx.isBotAdmin) {
          await sock.sendMessage(chatId, { text: config.messages.botAdminOnly }, { quoted: msg });
          continue;
        }
      }

      if (config.autoTyping && command.typing) {
        await sock.sendPresenceUpdate('composing', chatId).catch(() => {});
      }

      user.commands = (user.commands || 0) + 1;
      store.saveUsers();

      await command.execute({
        sock,
        msg,
        args,
        text,
        cmdName,
        prefix: matchedPrefix || defaultPrefix,
        chatId,
        senderId,
        senderJid,
        rawSenderJid,
        pushName: ctx.pushName,
        isGroup,
        isOwner: ownerFlag,
        groupMeta,
        isSubbot: meta.isSubbot,
        subbotId: meta.subbotId,
        reply: (content) =>
          sock.sendMessage(
            chatId,
            typeof content === 'string' ? { text: content } : content,
            { quoted: msg }
          ),
        react: (emoji) =>
          sock.sendMessage(chatId, { react: { text: emoji, key: msg.key } }).catch(() => {})
      });
    } catch (err) {
      console.error('[handler] Error procesando mensaje:', err);
      const chatId = msg?.key?.remoteJid;
      if (chatId) {
        sock.sendMessage(chatId, { text: config.messages.error }, { quoted: msg }).catch(() => {});
      }
    }
  }
}
