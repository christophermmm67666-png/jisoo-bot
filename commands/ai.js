import { askAI, clearMemory, isAiConfigured } from '../src/ai.js';
import { store } from '../src/store.js';
import { footer } from '../src/style.js';

export default [
  {
    name: 'ia',
    aliases: ['ai', 'ask', 'preguntar', 'jisoo'],
    category: 'IA',
    usage: '<tu pregunta>',
    description: 'Pídele ayuda a la IA con lo que necesites',
    typing: true,
    async execute({ reply, text, chatId, senderId, prefix }) {
      if (!text) {
        return reply(
          `Uso: *${prefix}ia explícame cómo hacer un arroz fácil*\n` +
            `Estado: *${isAiConfigured() ? 'Conectada' : 'Sin API key (edita .env)'}*`
        );
      }

      try {
        const sessionKey = `${chatId}::${senderId}`;
        const answer = await askAI(sessionKey, text);
        return reply(`${answer}\n\n${footer(store.getInstagram())}`);
      } catch (err) {
        return reply(`No pude conectar con la IA en este momento.\nDetalle: ${err.message}`);
      }
    }
  },
  {
    name: 'resetia',
    aliases: ['limpiaria', 'olvidaria'],
    category: 'IA',
    description: 'Borra tu memoria de conversación con la IA',
    async execute({ reply, chatId, senderId }) {
      clearMemory(`${chatId}::${senderId}`);
      return reply('Memoria de IA reiniciada para ti.');
    }
  },
  {
    name: 'modoia',
    aliases: [],
    category: 'Owner',
    usage: '<on|off>',
    description: 'Activa o desactiva la IA globalmente',
    ownerOnly: true,
    async execute({ reply, args, prefix }) {
      const opt = (args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(opt)) {
        return reply(`Uso: *${prefix}modoia on* o *${prefix}modoia off*`);
      }
      store.runtime.aiEnabled = opt === 'on';
      store.saveRuntime();
      return reply(`IA ${store.runtime.aiEnabled ? '*ACTIVADA*' : '*DESACTIVADA*'}.`);
    }
  }
];
