import config from '../config.js';
import { store, normalizeId } from '../src/store.js';
import { subbotManager } from '../src/subbotManager.js';
import { cardHeader, footer, formatUptime } from '../src/style.js';

function checkSubbotAccess(isOwner, reply) {
  if (!store.areSubbotsEnabled() && !isOwner) {
    reply('Los sub-bots están desactivados en este momento.');
    return false;
  }
  if (!config.subbots.allowAnyone && !isOwner) {
    reply('Solo el dueño puede crear sub-bots en este momento.');
    return false;
  }
  return true;
}

export default [
  {
    name: 'code',
    aliases: ['subbotcode', 'jadibotcode'],
    category: 'Sub-bots',
    usage: '[número con código de país]',
    description: 'Vincula un sub-bot con código de 8 dígitos (ideal celular)',
    async execute({ sock, msg, reply, args, senderId, senderJid, chatId, isOwner, prefix }) {
      if (!checkSubbotAccess(isOwner, reply)) return;
      if (!args[0] && String(senderJid || '').endsWith('@lid')) {
        return reply(
          `Escribe el número con código de país (sin + ni espacios):\n` +
            `*${prefix}code 5213312345678*`
        );
      }
      const phone = normalizeId(args[0] || senderId);
      if (!phone || phone.length < 8) {
        return reply(`Uso: *${prefix}code 5215512345678* (con código de país, sin +)`);
      }

      await reply(`Preparando código de vinculación para *+${phone}*... Espera un momento.`);
      try {
        await subbotManager.startSubbot({
          id: phone,
          phoneNumber: phone,
          method: 'code',
          notifySock: sock,
          notifyJid: chatId,
          quoted: msg
        });
      } catch (err) {
        await reply(`Error creando sub-bot: ${err.message}`);
      }
    }
  },
  {
    name: 'serbot',
    aliases: ['jadibot', 'qrbot'],
    category: 'Sub-bots',
    usage: '[número o ID]',
    description: 'Vincula un sub-bot enviando un código QR',
    async execute({ sock, msg, reply, args, senderId, chatId, isOwner, prefix }) {
      if (!checkSubbotAccess(isOwner, reply)) return;
      const id = normalizeId(args[0] || senderId);
      if (!id) return reply(`Uso: *${prefix}serbot* (o *${prefix}code <numero>* si estás en el mismo cel).`);

      await reply(`Generando QR para sub-bot *${id}*...`);
      try {
        await subbotManager.startSubbot({
          id,
          method: 'qr',
          notifySock: sock,
          notifyJid: chatId,
          quoted: msg
        });
      } catch (err) {
        await reply(`Error creando sub-bot: ${err.message}`);
      }
    }
  },
  {
    name: 'subbots',
    aliases: ['listbots', 'bots'],
    category: 'Sub-bots',
    description: 'Lista los sub-bots activos',
    async execute({ reply }) {
      const list = subbotManager.list();
      if (list.length === 0) {
        return reply(`No hay sub-bots activos ahora mismo.\nLímite máximo: *${store.getMaxSubbots()}*.`);
      }
      const lines = list.map((s, i) => {
        const up = s.connectedAt ? formatUptime(Date.now() - s.connectedAt) : 'conectando...';
        return `${i + 1}. *+${s.id}* — estado: *${s.status}* (${up})`;
      });
      return reply(
        `${cardHeader(`SUB-BOTS (${list.length}/${store.getMaxSubbots()})`)}\n\n` +
          lines.join('\n') +
          `\n\n${footer(store.getInstagram())}`
      );
    }
  },
  {
    name: 'stopbot',
    aliases: ['detenerbot'],
    category: 'Sub-bots',
    usage: '[número]',
    description: 'Detiene tu sub-bot (o uno por número si eres dueño)',
    async execute({ reply, args, senderId, isOwner }) {
      const target = args[0] ? normalizeId(args[0]) : senderId;
      if (target !== senderId && !isOwner) {
        return reply('Solo puedes detener tu propio sub-bot.');
      }
      const stopped = await subbotManager.stopSubbot(target);
      return reply(stopped ? `Sub-bot *+${target}* detenido.` : `No encontré el sub-bot *+${target}* activo.`);
    }
  },
  {
    name: 'delbot',
    aliases: ['borrarbot'],
    category: 'Sub-bots',
    usage: '[número]',
    description: 'Detiene y borra la sesión de un sub-bot',
    async execute({ reply, args, senderId, isOwner }) {
      const target = args[0] ? normalizeId(args[0]) : senderId;
      if (target !== senderId && !isOwner) {
        return reply('Solo puedes borrar tu propio sub-bot.');
      }
      await subbotManager.deleteSubbot(target);
      return reply(`Sesión del sub-bot *+${target}* eliminada.`);
    }
  }
];
