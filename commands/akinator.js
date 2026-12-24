import config from '../config.js';
import { store } from '../src/store.js';
import { sendButtons } from '../src/buttons.js';
import { gamesState } from '../src/gamesState.js';
import {
  ANSWER_BUTTONS,
  createAkinatorSession,
  advanceAkinator,
  getCharacters,
  getQuestions,
  addCharacter
} from '../src/akinator.js';
import { cardHeader, footer } from '../src/style.js';

export default [
  {
    name: 'adivina',
    aliases: ['aki', 'akinator', 'personaje'],
    category: 'Juegos',
    description: 'Adivina el personaje con botones (Sí/No/Tal vez/No lo sé)',
    async execute({ sock, msg, chatId, senderId }) {
      const key = gamesState.key(chatId, senderId);
      const session = createAkinatorSession();
      const first = advanceAkinator(session);

      if (first.type !== 'question') {
        return sock.sendMessage(
          chatId,
          { text: 'No hay suficientes personajes cargados en data/characters.json.' },
          { quoted: msg }
        );
      }

      gamesState.akinator.set(key, session);

      await sendButtons(sock, chatId, {
        title: `Adivina el personaje · ${first.step}/${first.max}`,
        body:
          `Piensa en un personaje (anime, juego, película, fútbol, K-pop, etc.) y respóndeme:\n\n` +
          `*${first.question.text}*`,
        buttons: ANSWER_BUTTONS,
        quoted: msg
      });
    }
  },
  {
    name: 'rendirse',
    aliases: ['saliraki', 'stopaki'],
    category: 'Juegos',
    description: 'Cancela tu partida actual de adivina el personaje',
    async execute({ reply, chatId, senderId }) {
      const key = gamesState.key(chatId, senderId);
      if (!gamesState.akinator.has(key)) {
        return reply('No tienes ninguna partida activa de *Adivina el personaje*.');
      }
      gamesState.akinator.delete(key);
      return reply('Partida cancelada. Cuando quieras jugamos de nuevo.');
    }
  },
  {
    name: 'personajes',
    aliases: ['listapersonajes'],
    category: 'Juegos',
    description: 'Muestra cuántos personajes puede adivinar el bot',
    async execute({ reply }) {
      const list = getCharacters();
      const names = list.map((c) => `• ${c.name}`).slice(0, 45).join('\n');
      return reply(
        `${cardHeader(`PERSONAJES (${list.length})`)}\n\n` +
          `${names}\n\n` +
          `_Edítalos en data/characters.json_\n` +
          footer(store.getInstagram())
      );
    }
  },
  {
    name: 'addpersonaje',
    aliases: ['agregarpersonaje'],
    category: 'Owner',
    usage: '<Nombre> | <Pista> | <atributos>',
    description: 'Agrega un personaje nuevo al Akinator',
    ownerOnly: true,
    async execute({ reply, text, prefix }) {
      if (!config.akinator.allowAddCharacter) {
        return reply('Agregar personajes está desactivado en config.js.');
      }
      const parts = text.split('|').map((p) => p.trim());
      const [name, hint, rawTraits] = parts;
      if (!name) {
        const keys = getQuestions().map((q) => q.key).join(', ');
        return reply(
          `Uso:\n*${prefix}addpersonaje Nombre | Pista | real=0,anime=1,male=1*\n\n` +
            `Atributos disponibles:\n${keys}`
        );
      }

      const overrides = {};
      if (rawTraits) {
        for (const pair of rawTraits.split(',')) {
          const [k, v] = pair.split('=').map((x) => x.trim());
          if (!k) continue;
          const num = Number(v);
          if (num === 0 || num === 0.5 || num === 1) overrides[k] = num;
        }
      }

      const entry = addCharacter(name, hint, overrides);
      return reply(
        `Personaje guardado: *${entry.name}*\n` +
          `Pista: _${entry.hint}_\n` +
          `Total ahora: *${getCharacters().length}* personajes.`
      );
    }
  }
];
