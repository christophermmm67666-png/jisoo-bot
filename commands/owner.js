import fs from 'node:fs';
import { downloadContentFromMessage, extractMessageContent, jidNormalizedUser } from '@whiskeysockets/baileys';
import config from '../config.js';
import {
  store,
  normalizeId,
  USERS_FILE,
  GROUPS_FILE,
  RUNTIME_FILE
} from '../src/store.js';
import { commandRegistry } from '../src/commandLoader.js';
import { reloadAkinatorData } from '../src/akinator.js';
import { subbotManager } from '../src/subbotManager.js';
import { cardHeader, footer, toBold, formatNumber } from '../src/style.js';

function getMessageContext(rawMessage) {
  const content = extractMessageContent(rawMessage);
  if (!content) return null;
  return (
    content.extendedTextMessage?.contextInfo ||
    content.imageMessage?.contextInfo ||
    content.videoMessage?.contextInfo ||
    content.documentMessage?.contextInfo ||
    null
  );
}

function getTargetId(msg, args) {
  const ctx = getMessageContext(msg?.message);
  const mentioned = ctx?.mentionedJid?.[0];
  const quoted = ctx?.participant;
  const candidate = mentioned || quoted || args[0] || '';
  return normalizeId(candidate);
}

function getTargetImage(msg) {
  const current = extractMessageContent(msg?.message);
  const ctx = getMessageContext(msg?.message);
  const quoted = ctx?.quotedMessage ? extractMessageContent(ctx.quotedMessage) : null;
  return quoted?.imageMessage || current?.imageMessage || null;
}

async function downloadImageBuffer(imageMsg) {
  const stream = await downloadContentFromMessage(imageMsg, 'image');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isProtectedOwner(id) {
  const clean = normalizeId(id);
  const baseOwners = (Array.isArray(config.ownerNumbers) ? config.ownerNumbers : [config.ownerNumbers])
    .map(normalizeId)
    .filter(Boolean);
  return baseOwners.some((o) => o === clean || (o.length >= 10 && clean.length >= 10 && o.slice(-10) === clean.slice(-10)));
}

export default [
  // ── Control del bot ─────────────────────────────────────────
  {
    name: 'recargar',
    aliases: ['reload', 'actualizar'],
    category: 'Owner',
    description: 'Recarga comandos y datos JSON sin reiniciar el bot',
    ownerOnly: true,
    async execute({ reply }) {
      const cmdRes = await commandRegistry.loadAll();
      store.reloadStaticData();
      const akiRes = reloadAkinatorData();
      return reply(
        `Recarga completada:\n` +
          `▸ Comandos: *${cmdRes.commands}* (${cmdRes.files} archivos)\n` +
          `▸ Personajes Akinator: *${akiRes.characters}*\n` +
          `▸ Preguntas Akinator: *${akiRes.questions}*`
      );
    }
  },
  {
    name: 'privado',
    aliases: ['self', 'modoprivado'],
    category: 'Owner',
    description: 'Activa modo privado (solo responden los owners)',
    ownerOnly: true,
    async execute({ reply }) {
      store.runtime.selfMode = true;
      store.saveRuntime();
      return reply('Modo *PRIVADO* activado. Ahora solo los owners pueden usar el bot.');
    }
  },
  {
    name: 'publico',
    aliases: ['modopublico', 'public'],
    category: 'Owner',
    description: 'Activa modo público (todos pueden usar el bot)',
    ownerOnly: true,
    async execute({ reply }) {
      store.runtime.selfMode = false;
      store.saveRuntime();
      return reply('Modo *PÚBLICO* activado. Todos pueden usar el bot nuevamente.');
    }
  },
  {
    name: 'reiniciar',
    aliases: ['restart'],
    category: 'Owner',
    description: 'Reinicia el bot (si corre con bash start.sh)',
    ownerOnly: true,
    async execute({ reply }) {
      await reply('Reiniciando *Jisoo bot*... Volveré en unos segundos.');
      store.flushAll();
      await subbotManager.stopAll();
      setTimeout(() => process.exit(1), 600);
    }
  },
  {
    name: 'apagar',
    aliases: ['shutdown', 'offbot'],
    category: 'Owner',
    description: 'Apaga el bot de forma segura',
    ownerOnly: true,
    async execute({ reply }) {
      await reply('Apagando *Jisoo bot*. Para encenderlo de nuevo usa `bash start.sh` en Termux.');
      store.flushAll();
      await subbotManager.stopAll();
      setTimeout(() => process.exit(0), 600);
    }
  },
  {
    name: 'ban',
    aliases: ['banear', 'bloquear'],
    category: 'Owner',
    usage: '<@usuario|número>',
    description: 'Bloquea a un usuario para que el bot lo ignore',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const targetId = getTargetId(msg, args);
      if (!targetId) return reply(`Menciona o escribe el número. Uso: *${prefix}ban @usuario*`);
      if (isProtectedOwner(targetId)) return reply('No puedes banear a un dueño del bot.');
      if (!store.runtime.bannedUsers.includes(targetId)) {
        store.runtime.bannedUsers.push(targetId);
        store.saveRuntime();
      }
      return reply(`Usuario *+${targetId}* baneado. El bot lo ignorará.`);
    }
  },
  {
    name: 'unban',
    aliases: ['desbanear', 'desbloquear'],
    category: 'Owner',
    usage: '<@usuario|número>',
    description: 'Quita el bloqueo a un usuario',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const targetId = getTargetId(msg, args);
      if (!targetId) return reply(`Uso: *${prefix}unban @usuario*`);
      const before = store.runtime.bannedUsers.length;
      store.runtime.bannedUsers = store.runtime.bannedUsers.filter((id) => {
        const clean = normalizeId(id);
        if (clean === targetId) return false;
        if (clean.length >= 10 && targetId.length >= 10 && clean.slice(-10) === targetId.slice(-10)) {
          return false;
        }
        return true;
      });
      store.saveRuntime();
      return reply(
        store.runtime.bannedUsers.length < before
          ? `Usuario *+${targetId}* desbaneado.`
          : `No encontré a *+${targetId}* en la lista de baneados.`
      );
    }
  },
  {
    name: 'banlist',
    aliases: ['baneados'],
    category: 'Owner',
    description: 'Lista los usuarios baneados',
    ownerOnly: true,
    async execute({ reply }) {
      const list = store.runtime.bannedUsers || [];
      if (list.length === 0) return reply('No hay usuarios baneados.');
      const lines = list.map((id, i) => `${i + 1}. +${id}`).join('\n');
      return reply(`${cardHeader(`BANEADOS (${list.length})`)}\n\n${lines}`);
    }
  },
  {
    name: 'silenciar',
    aliases: ['mutebot', 'mutechat'],
    category: 'Owner',
    description: 'Silencia el bot en este grupo (solo responde a owners)',
    ownerOnly: true,
    groupOnly: true,
    async execute({ reply, chatId, prefix }) {
      const g = store.getGroup(chatId);
      g.muteBot = true;
      store.saveGroups();
      return reply(`Bot silenciado en este grupo. Solo los owners podrán usarlo.\nUsa *${prefix}activar* para reactivarlo.`);
    }
  },
  {
    name: 'activar',
    aliases: ['unmutebot', 'unmutechat'],
    category: 'Owner',
    description: 'Reactiva el bot en este grupo',
    ownerOnly: true,
    groupOnly: true,
    async execute({ reply, chatId }) {
      const g = store.getGroup(chatId);
      g.muteBot = false;
      store.saveGroups();
      return reply('Bot reactivado en este grupo. Todos pueden volver a usarlo.');
    }
  },

  // ── Grupos y avisos ─────────────────────────────────────────
  {
    name: 'grupos',
    aliases: ['listgrupos', 'listgroups'],
    category: 'Owner',
    description: 'Lista todos los grupos donde está el bot',
    ownerOnly: true,
    async execute({ sock, reply }) {
      try {
        const participating = await sock.groupFetchAllParticipating();
        const groups = Object.values(participating || {});
        if (groups.length === 0) return reply('El bot no está en ningún grupo.');
        const lines = groups.slice(0, 40).map((g, i) => {
          const cfg = store.getGroup(g.id);
          const flags = [
            cfg.muteBot ? '🔇' : '',
            cfg.antilink ? '🛡' : '',
            cfg.welcome ? '👋' : ''
          ].filter(Boolean).join('');
          return `${i + 1}. *${g.subject}* (${g.participants?.length || 0} miembros) ${flags}`;
        });
        return reply(
          `${cardHeader(`GRUPOS (${groups.length})`)}\n\n${lines.join('\n')}\n\n` +
            `_🔇=silenciado  🛡=antilink  👋=bienvenida_\n` +
            footer(store.getInstagram())
        );
      } catch (err) {
        return reply(`No pude obtener la lista de grupos: ${err.message}`);
      }
    }
  },
  {
    name: 'bc',
    aliases: ['broadcast', 'anuncio'],
    category: 'Owner',
    usage: '<mensaje>',
    description: 'Envía un aviso a todos los grupos (con pausa anti-spam)',
    ownerOnly: true,
    async execute({ sock, reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}bc Mantenimiento breve hoy a las 10pm*`);
      let groups = [];
      try {
        const participating = await sock.groupFetchAllParticipating();
        groups = Object.values(participating || {});
      } catch (err) {
        return reply(`No pude obtener los grupos: ${err.message}`);
      }
      if (groups.length === 0) return reply('El bot no está en ningún grupo.');

      await reply(`Enviando anuncio a *${groups.length}* grupo(s) con pausa anti-spam...`);
      const payload =
        `${cardHeader('ANUNCIO OFICIAL')}\n\n` +
        `${text}\n\n` +
        footer(store.getInstagram());

      let sent = 0;
      let failed = 0;
      for (const g of groups) {
        try {
          await sock.sendMessage(g.id, { text: payload });
          sent += 1;
        } catch {
          failed += 1;
        }
        await sleep(1500);
      }
      return reply(`Anuncio terminado:\n▸ Enviados: *${sent}*\n▸ Fallidos: *${failed}*`);
    }
  },
  {
    name: 'salir',
    aliases: ['leave', 'salirgrupo'],
    category: 'Owner',
    usage: '[número de .grupos]',
    description: 'Saca al bot de este grupo (o de uno de .grupos)',
    ownerOnly: true,
    async execute({ sock, reply, chatId, isGroup, args }) {
      let targetJid = isGroup ? chatId : '';
      if (args[0] && /^\d+$/.test(args[0])) {
        const participating = await sock.groupFetchAllParticipating();
        const groups = Object.values(participating || {});
        const idx = Number(args[0]) - 1;
        if (!groups[idx]) return reply('Número de grupo inválido. Revisa *.grupos*.');
        targetJid = groups[idx].id;
      } else if (args[0]?.endsWith('@g.us')) {
        targetJid = args[0];
      }

      if (!targetJid) return reply('Usa este comando dentro de un grupo o indica el número de *.grupos*.');
      await sock.sendMessage(targetJid, { text: 'Me despido de este grupo. ¡Hasta pronto!' }).catch(() => {});
      await sock.groupLeave(targetJid);
      if (targetJid !== chatId) {
        return reply(`Listo, el bot salió del grupo.`);
      }
    }
  },
  {
    name: 'setbienvenida',
    aliases: ['setwelcome'],
    category: 'Owner',
    usage: '<texto|reset>',
    description: 'Personaliza el mensaje de bienvenida del grupo',
    ownerOnly: true,
    groupOnly: true,
    async execute({ reply, chatId, text, prefix }) {
      if (!text) {
        return reply(
          `Uso: *${prefix}setbienvenida ¡Hola @user! Bienvenido a {group}. Usa {prefix}menu.*\n` +
            `Variables: \`@user\`, \`{group}\`, \`{prefix}\`\n` +
            `Para volver al original: *${prefix}setbienvenida reset*`
        );
      }
      const g = store.getGroup(chatId);
      if (text.toLowerCase() === 'reset') {
        g.welcomeText = '';
        store.saveGroups();
        return reply('Mensaje de bienvenida restaurado al original.');
      }
      g.welcomeText = text;
      g.welcome = true;
      store.saveGroups();
      return reply(`Bienvenida personalizada y *ACTIVADA*:\n\n${text}`);
    }
  },

  // ── Sub-bots, owners, economía y respaldo ───────────────────
  {
    name: 'maxsubbots',
    aliases: ['limitesubbots'],
    category: 'Owner',
    usage: '<1-30>',
    description: 'Cambia el límite máximo de sub-bots en vivo',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      const n = Math.floor(Number(args[0]));
      if (!Number.isFinite(n) || n < 1 || n > 30) {
        return reply(`Uso: *${prefix}maxsubbots 5* (número entre 1 y 30)`);
      }
      store.runtime.maxSubbots = n;
      store.saveRuntime();
      return reply(`Límite de sub-bots actualizado a: *${n}*.`);
    }
  },
  {
    name: 'modosubbots',
    aliases: ['subbotsonoff'],
    category: 'Owner',
    usage: '<on|off>',
    description: 'Activa o desactiva la creación de sub-bots',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      const opt = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(opt)) {
        return reply(`Uso: *${prefix}modosubbots on* o *${prefix}modosubbots off*`);
      }
      store.runtime.subbotsEnabled = opt === 'on';
      store.saveRuntime();
      return reply(`Creación de sub-bots ${store.runtime.subbotsEnabled ? '*ACTIVADA*' : '*DESACTIVADA*'} (los owners siempre pueden).`);
    }
  },
  {
    name: 'owners',
    aliases: ['listaowners', 'duenos'],
    category: 'Owner',
    description: 'Lista todos los owners actuales',
    ownerOnly: true,
    async execute({ reply }) {
      const base = (Array.isArray(config.ownerNumbers) ? config.ownerNumbers : [config.ownerNumbers])
        .map(normalizeId)
        .filter(Boolean);
      const extra = (store.runtime.extraOwners || []).map(normalizeId).filter(Boolean);
      const lines = [
        ...base.map((n, i) => `${i + 1}. +${n} _(config)_`),
        ...extra.map((n, i) => `${base.length + i + 1}. +${n} _(agregado)_`)
      ];
      return reply(`${cardHeader(`OWNERS (${lines.length})`)}\n\n${lines.join('\n') || 'Sin owners configurados.'}`);
    }
  },
  {
    name: 'addowner',
    aliases: ['nuevoowner'],
    category: 'Owner',
    usage: '<@usuario|número>',
    description: 'Agrega otro owner desde WhatsApp',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const targetId = getTargetId(msg, args);
      if (!targetId) return reply(`Uso: *${prefix}addowner 5213312345678* (o menciona al usuario)`);
      if (!store.runtime.extraOwners.includes(targetId)) {
        store.runtime.extraOwners.push(targetId);
        store.saveRuntime();
      }
      return reply(`Se agregó a *+${targetId}* como owner.`);
    }
  },
  {
    name: 'delowner',
    aliases: ['quitarowner'],
    category: 'Owner',
    usage: '<@usuario|número>',
    description: 'Quita un owner agregado desde WhatsApp',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const targetId = getTargetId(msg, args);
      if (!targetId) return reply(`Uso: *${prefix}delowner 5213312345678*`);
      if (isProtectedOwner(targetId)) {
        return reply('Ese número está fijo en *config.js*; para quitarlo edita ese archivo.');
      }
      const before = store.runtime.extraOwners.length;
      store.runtime.extraOwners = store.runtime.extraOwners.filter((id) => normalizeId(id) !== targetId);
      store.saveRuntime();
      return reply(
        store.runtime.extraOwners.length < before
          ? `Se quitó a *+${targetId}* de la lista de owners.`
          : `No encontré a *+${targetId}* entre los owners agregados.`
      );
    }
  },
  {
    name: 'prefijo',
    aliases: ['setprefix'],
    category: 'Owner',
    usage: '<nuevo_prefijo>',
    description: 'Cambia el prefijo del bot al instante',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      const next = (args[0] || '').trim();
      if (!next || next.length > 3) {
        return reply(`Uso: *${prefix}prefijo !* (1 a 3 caracteres)`);
      }
      store.runtime.prefix = next;
      store.saveRuntime();
      return reply(`Prefijo actualizado a: *${next}*`);
    }
  },
  {
    name: 'setnombre',
    aliases: ['nombrebot'],
    category: 'Owner',
    usage: '<nuevo nombre>',
    description: 'Cambia el nombre visible en el menú',
    ownerOnly: true,
    async execute({ reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}setnombre Jisoo bot - by Chris*`);
      store.runtime.botName = text;
      store.runtime.styledName = toBold(text);
      store.saveRuntime();
      return reply(`Nombre actualizado a: *${store.runtime.styledName}*`);
    }
  },
  {
    name: 'setig',
    aliases: [],
    category: 'Owner',
    usage: '<usuario_ig>',
    description: 'Cambia el Instagram que sale al final del menú',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      const ig = (args[0] || '').replace(/^@/, '').trim();
      if (!ig) return reply(`Uso: *${prefix}setig 01chrischr*`);
      store.runtime.instagram = ig;
      store.saveRuntime();
      return reply(`Instagram del menú actualizado a: *@${ig}*`);
    }
  },
  {
    name: 'addfichas',
    aliases: ['darfichas'],
    category: 'Owner',
    usage: '<@usuario|número> <cantidad>',
    description: 'Agrega o resta fichas de casino a un usuario',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const ctx = getMessageContext(msg?.message);
      const mentioned = ctx?.mentionedJid?.[0];
      const quotedUser = ctx?.participant;
      const targetId = getTargetId(msg, args);
      const amountRaw = mentioned || quotedUser ? args.find((a) => /^-?\d+$/.test(a)) : args[1];
      const amount = Math.floor(Number(amountRaw));

      if (!targetId || !Number.isFinite(amount)) {
        return reply(`Uso: *${prefix}addfichas @usuario 1000*`);
      }

      const user = store.getUser(targetId);
      user.balance = Math.max(0, user.balance + amount);
      store.saveUsers();
      return reply(
        `Saldo ajustado para +${targetId}: *${amount >= 0 ? '+' : ''}${formatNumber(amount)}* → Total: *${formatNumber(user.balance)}*`
      );
    }
  },
  {
    name: 'setfichas',
    aliases: ['fijarfichas'],
    category: 'Owner',
    usage: '<@usuario|número> <cantidad>',
    description: 'Fija el saldo exacto de casino de un usuario',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const ctx = getMessageContext(msg?.message);
      const mentioned = ctx?.mentionedJid?.[0];
      const quotedUser = ctx?.participant;
      const targetId = getTargetId(msg, args);
      const amountRaw = mentioned || quotedUser ? args.find((a) => /^\d+$/.test(a)) : args[1];
      const amount = Math.floor(Number(amountRaw));

      if (!targetId || !Number.isFinite(amount) || amount < 0) {
        return reply(`Uso: *${prefix}setfichas @usuario 5000*`);
      }

      const user = store.getUser(targetId);
      user.balance = amount;
      store.saveUsers();
      return reply(`Saldo de +${targetId} fijado en: *${formatNumber(user.balance)} ${config.economy.currencyName}*`);
    }
  },
  {
    name: 'resetcasino',
    aliases: ['reseteco'],
    category: 'Owner',
    usage: 'confirmar',
    description: 'Reinicia fichas y ranking del casino para todos',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      if ((args[0] || '').toLowerCase() !== 'confirmar') {
        return reply(
          `Esto reiniciará las fichas y victorias de *todos* los jugadores a *${formatNumber(config.economy.startingBalance)}*.\n` +
            `Si estás seguro, manda: *${prefix}resetcasino confirmar*`
        );
      }
      const count = store.resetCasino();
      return reply(`Casino reiniciado para *${count}* usuario(s). Todos vuelven a *${formatNumber(config.economy.startingBalance)}* fichas.`);
    }
  },
  {
    name: 'respaldo',
    aliases: ['backup'],
    category: 'Owner',
    description: 'Te envía por privado una copia de los datos del bot',
    ownerOnly: true,
    async execute({ sock, reply, isGroup, rawSenderJid, senderJid }) {
      store.flushAll();
      const targetChat = isGroup ? (senderJid.endsWith('@lid') ? rawSenderJid : senderJid) : rawSenderJid || senderJid;
      const files = [
        { path: USERS_FILE, name: 'users.json' },
        { path: GROUPS_FILE, name: 'groups.json' },
        { path: RUNTIME_FILE, name: 'runtime.json' }
      ].filter((f) => fs.existsSync(f.path));

      for (const f of files) {
        const buffer = fs.readFileSync(f.path);
        await sock.sendMessage(targetChat, {
          document: buffer,
          mimetype: 'application/json',
          fileName: f.name,
          caption: `Respaldo de ${f.name} · ${new Date().toLocaleDateString('es-MX')}`
        });
      }

      if (isGroup) {
        return reply(`Te envié *${files.length}* archivos de respaldo a tu chat privado.`);
      }
      return reply(`Respaldo completado (*${files.length}* archivos).`);
    }
  },

  // ── Perfil de WhatsApp del bot ──────────────────────────────
  {
    name: 'setfotobot',
    aliases: ['setppbot', 'fotobot'],
    category: 'Owner',
    description: 'Cambia la foto de perfil de WhatsApp del bot',
    ownerOnly: true,
    async execute({ sock, msg, reply }) {
      const img = getTargetImage(msg);
      if (!img) return reply('Envía o responde a una *imagen* con *.setfotobot*.');
      const botJid = sock.user?.id ? jidNormalizedUser(sock.user.id) : '';
      if (!botJid) return reply('No pude obtener el JID del bot.');
      try {
        const buffer = await downloadImageBuffer(img);
        await sock.updateProfilePicture(botJid, buffer);
        return reply('Foto de perfil del bot actualizada.');
      } catch (err) {
        return reply(`No pude cambiar la foto del bot: ${err.message}`);
      }
    }
  },
  {
    name: 'setbiobot',
    aliases: ['setestadobot', 'biobot'],
    category: 'Owner',
    usage: '<texto>',
    description: 'Cambia la info/bio del perfil de WhatsApp del bot',
    ownerOnly: true,
    async execute({ sock, reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}setbiobot Jisoo bot - by Chris | IG: @01chrischr*`);
      try {
        await sock.updateProfileStatus(text.slice(0, 139));
        return reply(`Bio del bot actualizada a:\n_${text.slice(0, 139)}_`);
      } catch (err) {
        return reply(`No pude cambiar la bio del bot: ${err.message}`);
      }
    }
  }
];
