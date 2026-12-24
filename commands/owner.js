import { store, normalizeId } from '../src/store.js';
import { commandRegistry } from '../src/commandLoader.js';
import { reloadAkinatorData } from '../src/akinator.js';
import { toBold, formatNumber } from '../src/style.js';

export default [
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
    description: 'Agrega fichas de casino a un usuario',
    ownerOnly: true,
    async execute({ reply, msg, args, prefix }) {
      const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const quotedUser = msg.message?.extendedTextMessage?.contextInfo?.participant;
      const targetId = normalizeId(mentioned || quotedUser || args[0] || '');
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
  }
];
