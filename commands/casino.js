import config from '../config.js';
import { store, normalizeId } from '../src/store.js';
import { sendButtons } from '../src/buttons.js';
import { gamesState } from '../src/gamesState.js';
import { cardHeader, footer, formatNumber, formatCooldown } from '../src/style.js';

const CUR = () => `${config.economy.currencyName} ${config.economy.currencyEmoji}`;

function parseBet(raw, userBalance, allowAll = true) {
  if (!raw) return { error: 'Indica cuánto quieres apostar.' };
  const lower = String(raw).toLowerCase();
  let amount = allowAll && ['all', 'todo', 'max'].includes(lower) ? userBalance : Math.floor(Number(raw));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'La apuesta debe ser un número válido mayor a 0.' };
  }
  if (amount < config.economy.minBet) {
    return { error: `La apuesta mínima es *${formatNumber(config.economy.minBet)} ${CUR()}*.` };
  }
  if (amount > config.economy.maxBet) {
    return { error: `La apuesta máxima es *${formatNumber(config.economy.maxBet)} ${CUR()}*.` };
  }
  if (amount > userBalance) {
    return { error: `No te alcanzan las fichas. Tienes *${formatNumber(userBalance)} ${CUR()}*.` };
  }
  return { amount };
}

function createDeck() {
  const suits = ['♠', '♥', '♦', '♣'];
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const deck = [];
  for (const s of suits) {
    for (const r of ranks) deck.push({ rank: r, suit: s });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function handValue(hand) {
  let total = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (['J', 'Q', 'K'].includes(c.rank)) {
      total += 10;
    } else {
      total += Number(c.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function formatHand(hand, hideSecond = false) {
  if (hideSecond && hand.length >= 2) {
    return `[${hand[0].rank}${hand[0].suit}] [?]`;
  }
  return hand.map((c) => `[${c.rank}${c.suit}]`).join(' ');
}

export async function handleBlackjackAction(sock, msg, ctx, rawLower) {
  const key = gamesState.key(ctx.chatId, ctx.senderId);
  const game = gamesState.blackjack.get(key);
  if (!game) return false;

  const isHit = ['bj_hit', '1', 'pedir', 'otra', 'hit', 'carta'].includes(rawLower);
  const isStand = ['bj_stand', '2', 'plantarse', 'plantar', 'stand', 'quedar'].includes(rawLower);
  if (!isHit && !isStand) return false;

  const user = store.getUser(ctx.senderId);
  game.updatedAt = Date.now();

  if (isHit) {
    game.player.push(game.deck.pop());
    const pVal = handValue(game.player);

    if (pVal > 21) {
      gamesState.blackjack.delete(key);
      user.losses = (user.losses || 0) + 1;
      store.saveUsers();
      await sock.sendMessage(
        ctx.chatId,
        {
          text:
            `${cardHeader('BLACKJACK · TE PASASTE')}\n\n` +
            `Tu mano: ${formatHand(game.player)} (*${pVal}*)\n` +
            `Casa: ${formatHand(game.dealer)} (*${handValue(game.dealer)}*)\n\n` +
            `Perdiste *-${formatNumber(game.bet)} ${CUR()}*\n` +
            `Saldo: *${formatNumber(user.balance)}*`
        },
        { quoted: msg }
      );
      return true;
    }

    if (pVal === 21) {
      return finishBlackjack(sock, msg, ctx, key, game, user);
    }

    await sendButtons(sock, ctx.chatId, {
      title: `Blackjack 21 · Apuesta ${formatNumber(game.bet)}`,
      body:
        `Tu mano: ${formatHand(game.player)} (*${pVal}*)\n` +
        `Casa: ${formatHand(game.dealer, true)}\n\n` +
        `¿Pides otra carta o te plantas?`,
      buttons: [
        { id: 'bj_hit', text: 'Pedir carta' },
        { id: 'bj_stand', text: 'Plantarse' }
      ],
      quoted: msg
    });
    return true;
  }

  return finishBlackjack(sock, msg, ctx, key, game, user);
}

async function finishBlackjack(sock, msg, ctx, key, game, user) {
  while (handValue(game.dealer) < 17) {
    game.dealer.push(game.deck.pop());
  }
  const pVal = handValue(game.player);
  const dVal = handValue(game.dealer);
  gamesState.blackjack.delete(key);

  let outcome = '';
  if (dVal > 21 || pVal > dVal) {
    const payout = game.bet * 2;
    user.balance += payout;
    user.wins = (user.wins || 0) + 1;
    outcome = `¡Ganaste! *+${formatNumber(game.bet)} ${CUR()}*`;
  } else if (pVal === dVal) {
    user.balance += game.bet;
    outcome = `Empate. Recuperas tus *${formatNumber(game.bet)} ${CUR()}*`;
  } else {
    user.losses = (user.losses || 0) + 1;
    outcome = `La casa gana. *-${formatNumber(game.bet)} ${CUR()}*`;
  }

  store.saveUsers();
  await sock.sendMessage(
    ctx.chatId,
    {
      text:
        `${cardHeader('BLACKJACK · RESULTADO')}\n\n` +
        `Tu mano: ${formatHand(game.player)} (*${pVal}*)\n` +
        `Casa: ${formatHand(game.dealer)} (*${dVal}*)\n\n` +
        `${outcome}\n` +
        `Saldo: *${formatNumber(user.balance)} ${CUR()}*\n\n` +
        footer(store.getInstagram())
    },
    { quoted: msg }
  );
  return true;
}

export default [
  {
    name: 'balance',
    aliases: ['bal', 'cartera', 'saldo', 'fichas'],
    category: 'Casino',
    description: 'Mira tu saldo y estadísticas',
    async execute({ reply, senderId, pushName }) {
      const user = store.getUser(senderId);
      return reply(
        `${cardHeader('CARTERA')}\n\n` +
          `▸ Jugador: *${pushName}*\n` +
          `▸ Saldo: *${formatNumber(user.balance)} ${CUR()}*\n` +
          `▸ Victorias casino: *${user.wins || 0}*\n` +
          `▸ Derrotas casino: *${user.losses || 0}*\n` +
          `▸ Adivinanzas (Aki): *${user.akiWins || 0}*\n\n` +
          footer(store.getInstagram())
      );
    }
  },
  {
    name: 'daily',
    aliases: ['diario', 'recompensa'],
    category: 'Casino',
    description: 'Reclama tus fichas diarias',
    async execute({ reply, senderId }) {
      const user = store.getUser(senderId);
      const cooldown = config.economy.dailyCooldownHours * 3600 * 1000;
      const elapsed = Date.now() - (user.lastDaily || 0);
      if (elapsed < cooldown) {
        return reply(`Ya reclamaste tu recompensa diaria. Vuelve en *${formatCooldown(cooldown - elapsed)}*.`);
      }
      user.lastDaily = Date.now();
      user.balance += config.economy.dailyReward;
      store.saveUsers();
      return reply(
        `${cardHeader('RECOMPENSA DIARIA')}\n\n` +
          `Recibiste *+${formatNumber(config.economy.dailyReward)} ${CUR()}*\n` +
          `Saldo actual: *${formatNumber(user.balance)} ${CUR()}*`
      );
    }
  },
  {
    name: 'work',
    aliases: ['trabajar', 'chamba'],
    category: 'Casino',
    description: 'Gana fichas extra trabajando',
    async execute({ reply, senderId }) {
      const user = store.getUser(senderId);
      const cooldown = config.economy.workCooldownMinutes * 60 * 1000;
      const elapsed = Date.now() - (user.lastWork || 0);
      if (elapsed < cooldown) {
        return reply(`Descansa un poco. Podrás trabajar de nuevo en *${formatCooldown(cooldown - elapsed)}*.`);
      }
      const jobs = store.fun.workJobs || ['trabajaste duro'];
      const job = jobs[Math.floor(Math.random() * jobs.length)];
      const reward =
        config.economy.workMin +
        Math.floor(Math.random() * (config.economy.workMax - config.economy.workMin + 1));

      user.lastWork = Date.now();
      user.balance += reward;
      store.saveUsers();
      return reply(
        `Hoy *${job}* y ganaste *+${formatNumber(reward)} ${CUR()}*.\n` +
          `Saldo actual: *${formatNumber(user.balance)}*`
      );
    }
  },
  {
    name: 'slots',
    aliases: ['tragamonedas', 'slot'],
    category: 'Casino',
    usage: '<apuesta>',
    description: 'Juega a la tragamonedas',
    async execute({ reply, senderId, args, prefix }) {
      const user = store.getUser(senderId);
      const { amount, error } = parseBet(args[0], user.balance);
      if (error) return reply(`${error}\nUso: *${prefix}slots 100*`);

      const symbols = ['7️⃣', '💎', '♠️', '🍀', '🔥', '👑'];
      const pick = () => symbols[Math.floor(Math.random() * symbols.length)];
      const a = pick();
      const b = pick();
      const c = pick();

      let delta = -amount;
      let status = 'Sin suerte esta vez.';

      if (a === b && b === c) {
        const mult = a === '7️⃣' ? 8 : a === '💎' ? 6 : 4;
        delta = amount * mult;
        user.wins = (user.wins || 0) + 1;
        status = `JACKPOT x${mult}!`;
      } else if (a === b || b === c || a === c) {
        delta = Math.floor(amount * 0.6);
        user.wins = (user.wins || 0) + 1;
        status = '¡Par! Ganancia parcial.';
      } else {
        user.losses = (user.losses || 0) + 1;
      }

      user.balance += delta;
      store.saveUsers();

      return reply(
        `${cardHeader('SLOTS · CASINO')}\n\n` +
          `     [ ${a} | ${b} | ${c} ]\n\n` +
          `*${status}*\n` +
          `Resultado: *${delta >= 0 ? '+' : ''}${formatNumber(delta)} ${CUR()}*\n` +
          `Saldo: *${formatNumber(user.balance)}*\n\n` +
          footer(store.getInstagram())
      );
    }
  },
  {
    name: 'moneda',
    aliases: ['coin', 'flip', 'cf'],
    category: 'Casino',
    usage: '<cara|cruz> <apuesta>',
    description: 'Apuesta a cara o cruz',
    async execute({ reply, senderId, args, prefix }) {
      const choice = (args[0] || '').toLowerCase();
      if (!['cara', 'cruz'].includes(choice)) {
        return reply(`Uso: *${prefix}moneda cara 100*  o  *${prefix}moneda cruz 100*`);
      }
      const user = store.getUser(senderId);
      const { amount, error } = parseBet(args[1], user.balance);
      if (error) return reply(error);

      const landed = Math.random() < 0.5 ? 'cara' : 'cruz';
      const won = landed === choice;
      user.balance += won ? amount : -amount;
      if (won) user.wins = (user.wins || 0) + 1;
      else user.losses = (user.losses || 0) + 1;
      store.saveUsers();

      return reply(
        `Salió *${landed.toUpperCase()}*.\n` +
          (won
            ? `¡Ganaste *+${formatNumber(amount)} ${CUR()}*!`
            : `Perdiste *-${formatNumber(amount)} ${CUR()}*.`) +
          `\nSaldo: *${formatNumber(user.balance)}*`
      );
    }
  },
  {
    name: 'dado',
    aliases: ['dice'],
    category: 'Casino',
    usage: '<1-6|alto|bajo> <apuesta>',
    description: 'Apuesta al número o alto/bajo del dado',
    async execute({ reply, senderId, args, prefix }) {
      const pick = (args[0] || '').toLowerCase();
      const user = store.getUser(senderId);
      const { amount, error } = parseBet(args[1], user.balance);
      if (!['1', '2', '3', '4', '5', '6', 'alto', 'bajo'].includes(pick)) {
        return reply(`Uso: *${prefix}dado 6 100*  |  *${prefix}dado alto 100* (4-6)  |  *${prefix}dado bajo 100* (1-3)`);
      }
      if (error) return reply(error);

      const roll = Math.floor(Math.random() * 6) + 1;
      let delta = -amount;
      let won = false;

      if (pick === 'alto' && roll >= 4) {
        delta = amount;
        won = true;
      } else if (pick === 'bajo' && roll <= 3) {
        delta = amount;
        won = true;
      } else if (Number(pick) === roll) {
        delta = amount * 4;
        won = true;
      }

      user.balance += delta;
      if (won) user.wins = (user.wins || 0) + 1;
      else user.losses = (user.losses || 0) + 1;
      store.saveUsers();

      return reply(
        `El dado cayó en *${roll}*.\n` +
          (won
            ? `¡Acertaste! *+${formatNumber(delta)} ${CUR()}*`
            : `Perdiste *-${formatNumber(amount)} ${CUR()}*`) +
          `\nSaldo: *${formatNumber(user.balance)}*`
      );
    }
  },
  {
    name: 'ruleta',
    aliases: ['roulette', 'rl'],
    category: 'Casino',
    usage: '<rojo|negro|verde|par|impar|0-36> <apuesta>',
    description: 'Apuesta en la ruleta',
    async execute({ reply, senderId, args, prefix }) {
      const betType = (args[0] || '').toLowerCase();
      const user = store.getUser(senderId);
      const { amount, error } = parseBet(args[1], user.balance);

      const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
      const isNum = /^\d+$/.test(betType) && Number(betType) >= 0 && Number(betType) <= 36;
      const valid = ['rojo', 'negro', 'verde', 'par', 'impar'].includes(betType) || isNum;

      if (!valid) {
        return reply(`Uso: *${prefix}ruleta rojo 100* (opciones: rojo, negro, verde, par, impar o número 0-36)`);
      }
      if (error) return reply(error);

      const num = Math.floor(Math.random() * 37);
      const color = num === 0 ? 'verde' : reds.has(num) ? 'rojo' : 'negro';
      const colorIcon = color === 'verde' ? '🟢' : color === 'rojo' ? '🔴' : '⚫';

      let delta = -amount;
      let won = false;

      if (isNum && Number(betType) === num) {
        delta = amount * 15;
        won = true;
      } else if (betType === color) {
        delta = color === 'verde' ? amount * 14 : amount;
        won = true;
      } else if (betType === 'par' && num !== 0 && num % 2 === 0) {
        delta = amount;
        won = true;
      } else if (betType === 'impar' && num % 2 === 1) {
        delta = amount;
        won = true;
      }

      user.balance += delta;
      if (won) user.wins = (user.wins || 0) + 1;
      else user.losses = (user.losses || 0) + 1;
      store.saveUsers();

      return reply(
        `${cardHeader('RULETA')}\n\n` +
          `Cayó en: ${colorIcon} *${num} (${color.toUpperCase()})*\n` +
          (won
            ? `¡Ganaste *+${formatNumber(delta)} ${CUR()}*!`
            : `Perdiste *-${formatNumber(amount)} ${CUR()}*.`) +
          `\nSaldo: *${formatNumber(user.balance)}*`
      );
    }
  },
  {
    name: 'blackjack',
    aliases: ['21', 'bj'],
    category: 'Casino',
    usage: '<apuesta>',
    description: 'Juega Blackjack 21 con botones',
    async execute({ sock, msg, reply, senderId, chatId, args, prefix }) {
      const key = gamesState.key(chatId, senderId);
      if (gamesState.blackjack.has(key)) {
        return reply('Ya tienes una partida de Blackjack activa. Responde *Pedir carta* o *Plantarse*.');
      }
      const user = store.getUser(senderId);
      const { amount, error } = parseBet(args[0], user.balance);
      if (error) return reply(`${error}\nUso: *${prefix}blackjack 150*`);

      user.balance -= amount;
      store.saveUsers();

      const deck = createDeck();
      const player = [deck.pop(), deck.pop()];
      const dealer = [deck.pop(), deck.pop()];
      const game = {
        bet: amount,
        deck,
        player,
        dealer,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      const pVal = handValue(player);
      if (pVal === 21) {
        const bonus = Math.floor(amount * 2.5);
        user.balance += bonus;
        user.wins = (user.wins || 0) + 1;
        store.saveUsers();
        return reply(
          `${cardHeader('BLACKJACK NATURAL')}\n\n` +
            `Tu mano: ${formatHand(player)} (*21*)\n` +
            `Casa: ${formatHand(dealer)} (*${handValue(dealer)}*)\n\n` +
            `¡Ganaste *+${formatNumber(bonus - amount)} ${CUR()}*!\n` +
            `Saldo: *${formatNumber(user.balance)}*`
        );
      }

      gamesState.blackjack.set(key, game);
      await sendButtons(sock, chatId, {
        title: `Blackjack 21 · Apuesta ${formatNumber(amount)}`,
        body:
          `Tu mano: ${formatHand(player)} (*${pVal}*)\n` +
          `Casa: ${formatHand(dealer, true)}\n\n` +
          `Elige tu jugada:`,
        buttons: [
          { id: 'bj_hit', text: 'Pedir carta' },
          { id: 'bj_stand', text: 'Plantarse' }
        ],
        quoted: msg
      });
    }
  },
  {
    name: 'dar',
    aliases: ['pagar', 'transferir'],
    category: 'Casino',
    usage: '<@usuario|número> <cantidad>',
    description: 'Transfiere fichas a otra persona',
    async execute({ reply, msg, senderId, args, prefix }) {
      const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const quotedUser = msg.message?.extendedTextMessage?.contextInfo?.participant;
      const targetId = normalizeId(mentioned || quotedUser || args[0] || '');
      const amountRaw = mentioned || quotedUser ? args.find((a) => /^\d+$/.test(a)) : args[1];

      if (!targetId || !amountRaw) {
        return reply(`Uso: *${prefix}dar @usuario 100* (o responde a su mensaje)`);
      }
      if (targetId === senderId) return reply('No puedes transferirte fichas a ti mismo.');

      const sender = store.getUser(senderId);
      const amount = Math.floor(Number(amountRaw));
      if (!Number.isFinite(amount) || amount <= 0) return reply('Cantidad inválida.');
      if (amount > sender.balance) {
        return reply(`No tienes suficientes fichas. Saldo: *${formatNumber(sender.balance)}*.`);
      }

      const receiver = store.getUser(targetId);
      sender.balance -= amount;
      receiver.balance += amount;
      store.saveUsers();

      return reply(
        `Transferencia lista: *${formatNumber(amount)} ${CUR()}* → +${targetId}\n` +
          `Tu nuevo saldo: *${formatNumber(sender.balance)}*`
      );
    }
  },
  {
    name: 'top',
    aliases: ['ranking', 'lb'],
    category: 'Casino',
    description: 'Top jugadores con más fichas',
    async execute({ reply }) {
      const top = store.getTopUsers(10);
      if (top.length === 0) return reply('Aún no hay jugadores registrados.');
      const lines = top.map((u, i) => {
        const label = u.name || `+${u.id}`;
        return `${i + 1}. *${label}* — ${formatNumber(u.balance)} ${config.economy.currencyEmoji}`;
      });
      return reply(`${cardHeader('TOP CASINO')}\n\n${lines.join('\n')}\n\n${footer(store.getInstagram())}`);
    }
  }
];
