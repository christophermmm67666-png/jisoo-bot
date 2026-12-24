import { store } from '../src/store.js';
import { sendButtons } from '../src/buttons.js';
import { gamesState } from '../src/gamesState.js';
import { cardHeader, footer } from '../src/style.js';

const RPS_MAP = {
  ppt_piedra: 'piedra',
  ppt_papel: 'papel',
  ppt_tijera: 'tijera',
  piedra: 'piedra',
  papel: 'papel',
  tijera: 'tijera'
};

export async function handleRpsChoice(sock, msg, ctx, buttonId) {
  const userPick = RPS_MAP[buttonId];
  if (!userPick) return false;
  const options = ['piedra', 'papel', 'tijera'];
  const botPick = options[Math.floor(Math.random() * options.length)];
  const icons = { piedra: '🪨', papel: '📄', tijera: '✂️' };

  let result = 'Empate.';
  if (
    (userPick === 'piedra' && botPick === 'tijera') ||
    (userPick === 'papel' && botPick === 'piedra') ||
    (userPick === 'tijera' && botPick === 'papel')
  ) {
    result = '¡Ganaste!';
  } else if (userPick !== botPick) {
    result = 'Gané yo.';
  }

  await sock.sendMessage(
    ctx.chatId,
    {
      text:
        `Tú: ${icons[userPick]} *${userPick}*\n` +
        `Bot: ${icons[botPick]} *${botPick}*\n\n` +
        `*${result}*`
    },
    { quoted: msg }
  );
  return true;
}

function renderHangman(game) {
  const display = game.word
    .split('')
    .map((ch) => (game.guessed.includes(ch) ? ch : '_'))
    .join(' ');
  const triesLeft = game.maxErrors - game.errors;
  return [
    cardHeader('AHORCADO'),
    '',
    `Palabra: *${display}*`,
    `Pista: _${game.hint}_`,
    `Intentos restantes: *${triesLeft}/${game.maxErrors}*`,
    `Letras usadas: ${game.used.join(', ') || 'ninguna'}`,
    '',
    '_Envía una sola letra en el chat para adivinar._'
  ].join('\n');
}

export async function handleHangmanInput(sock, msg, ctx, letterRaw) {
  const game = gamesState.hangman.get(ctx.chatId);
  if (!game) return false;

  const letter = letterRaw
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (game.used.includes(letter)) {
    await sock.sendMessage(ctx.chatId, { text: `La letra *${letter}* ya fue usada.` }, { quoted: msg });
    return true;
  }

  game.used.push(letter);
  game.updatedAt = Date.now();

  if (game.word.includes(letter)) {
    game.guessed.push(letter);
    const won = game.word.split('').every((ch) => game.guessed.includes(ch));
    if (won) {
      gamesState.hangman.delete(ctx.chatId);
      const user = store.getUser(ctx.senderId);
      user.balance += 80;
      store.saveUsers();
      await sock.sendMessage(
        ctx.chatId,
        {
          text:
            `¡Ganaste! La palabra era *${game.word}*.\n` +
            `Recompensa: *+80 fichas*\n` +
            footer(store.getInstagram())
        },
        { quoted: msg }
      );
      return true;
    }
  } else {
    game.errors += 1;
    if (game.errors >= game.maxErrors) {
      gamesState.hangman.delete(ctx.chatId);
      await sock.sendMessage(
        ctx.chatId,
        { text: `Se acabaron los intentos. La palabra era *${game.word}*.` },
        { quoted: msg }
      );
      return true;
    }
  }

  await sock.sendMessage(ctx.chatId, { text: renderHangman(game) }, { quoted: msg });
  return true;
}

export default [
  {
    name: '8ball',
    aliases: ['bola8', 'pregunta'],
    category: 'Juegos',
    usage: '<pregunta>',
    description: 'Pregúntale a la bola 8',
    async execute({ reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}8ball ¿Hoy voy a ganar en el casino?*`);
      const list = store.fun.eightBall || ['Sí.', 'No.'];
      const ans = list[Math.floor(Math.random() * list.length)];
      return reply(`▸ Pregunta: _${text}_\n▸ Respuesta: *${ans}*`);
    }
  },
  {
    name: 'ship',
    aliases: ['amor', 'compatibilidad'],
    category: 'Juegos',
    usage: '<nombre1> | <nombre2>',
    description: 'Calcula compatibilidad entre dos personas',
    async execute({ reply, text, pushName, prefix }) {
      const parts = text.includes('|') ? text.split('|') : text.split(/\s+y\s+/i);
      const a = (parts[0] || pushName).trim();
      const b = (parts[1] || '').trim();
      if (!b) return reply(`Uso: *${prefix}ship Ana | Carlos*`);

      const seed = `${a.toLowerCase()}:${b.toLowerCase()}`;
      let hash = 0;
      for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 101;
      const filled = Math.round(hash / 10);
      const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);

      return reply(
        `${cardHeader('COMPATIBILIDAD')}\n\n` +
          `*${a}*  ×  *${b}*\n` +
          `[${bar}] *${hash}%*`
      );
    }
  },
  {
    name: 'verdad',
    aliases: ['truth'],
    category: 'Juegos',
    description: 'Una pregunta de verdad',
    async execute({ reply }) {
      const list = store.fun.truths || ['¿Cuál es tu secreto?'];
      return reply(`*VERDAD:*\n${list[Math.floor(Math.random() * list.length)]}`);
    }
  },
  {
    name: 'reto',
    aliases: ['dare'],
    category: 'Juegos',
    description: 'Un reto aleatorio',
    async execute({ reply }) {
      const list = store.fun.dares || ['Manda un sticker.'];
      return reply(`*RETO:*\n${list[Math.floor(Math.random() * list.length)]}`);
    }
  },
  {
    name: 'ppt',
    aliases: ['rps'],
    category: 'Juegos',
    description: 'Piedra, papel o tijera con botones',
    async execute({ sock, msg, chatId, args, senderId, pushName, isGroup, isOwner, prefix }) {
      const direct = RPS_MAP[(args[0] || '').toLowerCase()];
      if (direct) {
        return handleRpsChoice(
          sock,
          msg,
          { chatId, senderId, pushName, isGroup, isOwner, prefix },
          direct
        );
      }

      await sendButtons(sock, chatId, {
        title: 'Piedra, Papel o Tijera',
        body: 'Elige tu jugada:',
        buttons: [
          { id: 'ppt_piedra', text: 'Piedra' },
          { id: 'ppt_papel', text: 'Papel' },
          { id: 'ppt_tijera', text: 'Tijera' }
        ],
        quoted: msg
      });
    }
  },
  {
    name: 'ahorcado',
    aliases: ['hangman'],
    category: 'Juegos',
    description: 'Inicia una partida de ahorcado en el chat',
    async execute({ reply, chatId }) {
      const words = store.fun.hangmanWords || [{ word: 'TERMUX', hint: 'Terminal Android' }];
      const chosen = words[Math.floor(Math.random() * words.length)];
      const normalized = chosen.word
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const game = {
        word: normalized,
        hint: chosen.hint,
        guessed: [],
        used: [],
        errors: 0,
        maxErrors: 6,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      gamesState.hangman.set(chatId, game);
      return reply(renderHangman(game));
    }
  }
];
