import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');

export const USERS_FILE = path.join(DATA_DIR, 'users.json');
export const GROUPS_FILE = path.join(DATA_DIR, 'groups.json');
export const RUNTIME_FILE = path.join(DATA_DIR, 'runtime.json');
const FUN_FILE = path.join(DATA_DIR, 'fun.json');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return structuredClone(fallback);
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return structuredClone(fallback);
  }
}

export function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

class Store {
  constructor() {
    ensureDir(DATA_DIR);
    this.users = readJson(USERS_FILE, {});
    this.groups = readJson(GROUPS_FILE, {});
    this.runtime = readJson(RUNTIME_FILE, {
      prefix: config.prefix,
      botName: config.botName,
      styledName: config.styledName,
      instagram: config.instagram,
      aiEnabled: true,
      selfMode: config.selfMode,
      subbotsEnabled: config.subbots.enabled,
      maxSubbots: config.subbots.maxSubbots,
      bannedUsers: [],
      extraOwners: [],
      ownerLids: []
    });
    if (!Array.isArray(this.runtime.bannedUsers)) this.runtime.bannedUsers = [];
    if (!Array.isArray(this.runtime.extraOwners)) this.runtime.extraOwners = [];
    if (!Array.isArray(this.runtime.ownerLids)) this.runtime.ownerLids = [];
    this.fun = readJson(FUN_FILE, {
      eightBall: ['Sí.', 'No.', 'Tal vez.'],
      truths: ['¿Cuál es tu canción favorita?'],
      dares: ['Manda un emoji al azar.'],
      workJobs: ['trabajaste en un proyecto'],
      hangmanWords: [{ word: 'TERMUX', hint: 'Terminal en Android' }]
    });
    this._saveTimers = new Map();
  }

  reloadStaticData() {
    this.fun = readJson(FUN_FILE, this.fun);
  }

  _scheduleSave(key, filePath, dataRef) {
    if (this._saveTimers.has(key)) return;
    const timer = setTimeout(() => {
      this._saveTimers.delete(key);
      try {
        writeJsonAtomic(filePath, dataRef());
      } catch (err) {
        console.error(`[store] Error guardando ${key}:`, err.message);
      }
    }, 350);
    if (typeof timer.unref === 'function') timer.unref();
    this._saveTimers.set(key, timer);
  }

  flushAll() {
    for (const timer of this._saveTimers.values()) clearTimeout(timer);
    this._saveTimers.clear();
    writeJsonAtomic(USERS_FILE, this.users);
    writeJsonAtomic(GROUPS_FILE, this.groups);
    writeJsonAtomic(RUNTIME_FILE, this.runtime);
  }

  getUser(jid) {
    const id = normalizeId(jid);
    if (!this.users[id]) {
      this.users[id] = {
        id,
        name: '',
        balance: config.economy.startingBalance,
        lastDaily: 0,
        lastWork: 0,
        wins: 0,
        losses: 0,
        akiWins: 0,
        commands: 0
      };
      this.saveUsers();
    }
    return this.users[id];
  }

  saveUsers() {
    this._scheduleSave('users', USERS_FILE, () => this.users);
  }

  getGroup(jid) {
    if (!this.groups[jid]) {
      this.groups[jid] = {
        welcome: false,
        welcomeText: '',
        antilink: false,
        muteBot: false
      };
      this.saveGroups();
    }
    return this.groups[jid];
  }

  saveGroups() {
    this._scheduleSave('groups', GROUPS_FILE, () => this.groups);
  }

  saveRuntime() {
    writeJsonAtomic(RUNTIME_FILE, this.runtime);
  }

  getPrefix() {
    return this.runtime.prefix ?? config.prefix;
  }

  getBotName() {
    return this.runtime.botName ?? config.botName;
  }

  getStyledName() {
    return this.runtime.styledName ?? config.styledName;
  }

  getInstagram() {
    return this.runtime.instagram ?? config.instagram;
  }

  isSelfMode() {
    return Boolean(this.runtime.selfMode ?? config.selfMode);
  }

  areSubbotsEnabled() {
    return Boolean(this.runtime.subbotsEnabled ?? config.subbots.enabled);
  }

  getMaxSubbots() {
    const n = Number(this.runtime.maxSubbots ?? config.subbots.maxSubbots);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : config.subbots.maxSubbots;
  }

  isBanned(ids) {
    const banned = Array.isArray(this.runtime.bannedUsers) ? this.runtime.bannedUsers.map(normalizeId) : [];
    const list = Array.isArray(ids) ? ids : [ids];
    return list.some((id) => {
      const clean = normalizeId(id);
      if (!clean) return false;
      if (banned.includes(clean)) return true;
      if (clean.length >= 10) {
        const tail = clean.slice(-10);
        return banned.some((b) => b.length >= 10 && b.slice(-10) === tail);
      }
      return false;
    });
  }

  resetCasino() {
    let count = 0;
    for (const user of Object.values(this.users)) {
      user.balance = config.economy.startingBalance;
      user.wins = 0;
      user.losses = 0;
      user.lastDaily = 0;
      user.lastWork = 0;
      count += 1;
    }
    this.saveUsers();
    return count;
  }

  getTopUsers(limit = 10) {
    return Object.values(this.users)
      .sort((a, b) => (b.balance || 0) - (a.balance || 0))
      .slice(0, limit);
  }
}

export function normalizeId(jid = '') {
  return String(jid).split(':')[0].split('@')[0].replace(/[^\d]/g, '');
}

export const store = new Store();
