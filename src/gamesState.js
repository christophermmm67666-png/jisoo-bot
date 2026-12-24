/**
 * Almacena partidas activas en RAM con expiración automática
 * para mantener el uso de memoria bajo en Termux.
 */

const TTL_MS = 10 * 60 * 1000; // 10 minutos

class GamesState {
  constructor() {
    this.akinator = new Map();
    this.blackjack = new Map();
    this.hangman = new Map();
    this.cleanupTimer = setInterval(() => this.cleanup(), 2 * 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') this.cleanupTimer.unref();
  }

  key(chatId, userId) {
    return `${chatId}::${userId}`;
  }

  cleanup() {
    const now = Date.now();
    for (const map of [this.akinator, this.blackjack, this.hangman]) {
      for (const [k, v] of map.entries()) {
        if (!v || now - (v.updatedAt || v.createdAt || 0) > TTL_MS) {
          map.delete(k);
        }
      }
    }
  }
}

export const gamesState = new GamesState();
