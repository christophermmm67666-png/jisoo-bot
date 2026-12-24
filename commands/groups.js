import { store, normalizeId } from '../src/store.js';
import { cardHeader, footer } from '../src/style.js';

function getTargetJid(msg, args) {
  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.participant;
  if (mentioned) return mentioned;
  if (quoted) return quoted;
  const num = normalizeId(args[0] || '');
  return num ? `${num}@s.whatsapp.net` : null;
}

export default [
  {
    name: 'todos',
    aliases: ['tagall', 'invocar', 'mencionar'],
    category: 'Grupos',
    usage: '[mensaje]',
    description: 'Menciona a todos los miembros del grupo',
    groupOnly: true,
    adminOnly: true,
    async execute({ sock, chatId, groupMeta, text, msg }) {
      const meta = groupMeta || (await sock.groupMetadata(chatId));
      const mentions = meta.participants.map((p) => p.id);
      const list = meta.participants.map((p) => `▸ @${normalizeId(p.id)}`).join('\n');
      const header = text ? `*${text}*\n\n` : `${cardHeader('ATENCIÓN GRUPO')}\n\n`;
      await sock.sendMessage(
        chatId,
        { text: `${header}${list}\n\n${footer(store.getInstagram())}`, mentions },
        { quoted: msg }
      );
    }
  },
  {
    name: 'abrir',
    aliases: ['open'],
    category: 'Grupos',
    description: 'Abre el grupo para que todos escriban',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute({ sock, chatId, reply }) {
      await sock.groupSettingUpdate(chatId, 'not_announcement');
      return reply('Grupo abierto. Todos pueden escribir.');
    }
  },
  {
    name: 'cerrar',
    aliases: ['close'],
    category: 'Grupos',
    description: 'Cierra el grupo (solo admins escriben)',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute({ sock, chatId, reply }) {
      await sock.groupSettingUpdate(chatId, 'announcement');
      return reply('Grupo cerrado. Solo los admins pueden escribir.');
    }
  },
  {
    name: 'antilink',
    aliases: [],
    category: 'Grupos',
    usage: '<on|off>',
    description: 'Elimina links de invitación de otros grupos',
    groupOnly: true,
    adminOnly: true,
    async execute({ chatId, args, reply, prefix }) {
      const opt = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(opt)) {
        return reply(`Uso: *${prefix}antilink on* o *${prefix}antilink off*`);
      }
      const g = store.getGroup(chatId);
      g.antilink = opt === 'on';
      store.saveGroups();
      return reply(`Antilink ${g.antilink ? '*ACTIVADO*' : '*DESACTIVADO*'}.`);
    }
  },
  {
    name: 'bienvenida',
    aliases: ['welcome'],
    category: 'Grupos',
    usage: '<on|off>',
    description: 'Activa o desactiva mensajes de bienvenida',
    groupOnly: true,
    adminOnly: true,
    async execute({ chatId, args, reply, prefix }) {
      const opt = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(opt)) {
        return reply(`Uso: *${prefix}bienvenida on* o *${prefix}bienvenida off*`);
      }
      const g = store.getGroup(chatId);
      g.welcome = opt === 'on';
      store.saveGroups();
      return reply(`Bienvenida ${g.welcome ? '*ACTIVADA*' : '*DESACTIVADA*'}.`);
    }
  },
  {
    name: 'kick',
    aliases: ['expulsar', 'sacar'],
    category: 'Grupos',
    usage: '<@usuario>',
    description: 'Expulsa a un miembro del grupo',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute({ sock, chatId, msg, args, reply, prefix }) {
      const target = getTargetJid(msg, args);
      if (!target) return reply(`Menciona o responde a alguien. Uso: *${prefix}kick @usuario*`);
      await sock.groupParticipantsUpdate(chatId, [target], 'remove');
      return sock.sendMessage(
        chatId,
        { text: `Usuario @${normalizeId(target)} expulsado.`, mentions: [target] },
        { quoted: msg }
      );
    }
  },
  {
    name: 'promote',
    aliases: ['admin'],
    category: 'Grupos',
    usage: '<@usuario>',
    description: 'Da admin a un miembro',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute({ sock, chatId, msg, args, reply }) {
      const target = getTargetJid(msg, args);
      if (!target) return reply('Menciona o responde al usuario.');
      await sock.groupParticipantsUpdate(chatId, [target], 'promote');
      return sock.sendMessage(
        chatId,
        { text: `Ahora @${normalizeId(target)} es admin.`, mentions: [target] },
        { quoted: msg }
      );
    }
  },
  {
    name: 'demote',
    aliases: ['quitaradmin'],
    category: 'Grupos',
    usage: '<@usuario>',
    description: 'Quita admin a un miembro',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    async execute({ sock, chatId, msg, args, reply }) {
      const target = getTargetJid(msg, args);
      if (!target) return reply('Menciona o responde al usuario.');
      await sock.groupParticipantsUpdate(chatId, [target], 'demote');
      return sock.sendMessage(
        chatId,
        { text: `Se quitó admin a @${normalizeId(target)}.`, mentions: [target] },
        { quoted: msg }
      );
    }
  },
  {
    name: 'grupoinfo',
    aliases: ['ginfo'],
    category: 'Grupos',
    description: 'Información y ajustes del grupo',
    groupOnly: true,
    async execute({ sock, chatId, reply }) {
      const meta = await sock.groupMetadata(chatId);
      const g = store.getGroup(chatId);
      const admins = meta.participants.filter((p) => p.admin).length;
      return reply(
        `${cardHeader('INFO DEL GRUPO')}\n\n` +
          `▸ Nombre: *${meta.subject}*\n` +
          `▸ Miembros: *${meta.participants.length}* (Admins: *${admins}*)\n` +
          `▸ Antilink: *${g.antilink ? 'ON' : 'OFF'}*\n` +
          `▸ Bienvenida: *${g.welcome ? 'ON' : 'OFF'}*`
      );
    }
  }
];
