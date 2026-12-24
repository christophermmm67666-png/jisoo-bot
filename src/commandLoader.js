import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMANDS_DIR = path.resolve(__dirname, '..', 'commands');

class CommandRegistry {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.files = [];
  }

  async loadAll() {
    const nextCommands = new Map();
    const nextAliases = new Map();
    const loadedFiles = [];

    if (!fs.existsSync(COMMANDS_DIR)) {
      fs.mkdirSync(COMMANDS_DIR, { recursive: true });
    }

    const files = fs
      .readdirSync(COMMANDS_DIR)
      .filter((f) => f.endsWith('.js'))
      .sort();

    const stamp = Date.now();
    for (const file of files) {
      const fullPath = path.join(COMMANDS_DIR, file);
      const url = `${pathToFileURL(fullPath).href}?v=${stamp}`;
      const mod = await import(url);
      const exported = mod.default || mod.commands || [];
      const list = Array.isArray(exported) ? exported : [exported];

      for (const cmd of list) {
        if (!cmd || !cmd.name || typeof cmd.execute !== 'function') continue;
        const mainName = cmd.name.toLowerCase();
        nextCommands.set(mainName, cmd);
        nextAliases.set(mainName, mainName);
        for (const alias of cmd.aliases || []) {
          nextAliases.set(String(alias).toLowerCase(), mainName);
        }
      }
      loadedFiles.push(file);
    }

    this.commands = nextCommands;
    this.aliases = nextAliases;
    this.files = loadedFiles;

    return {
      commands: this.commands.size,
      files: loadedFiles.length
    };
  }

  get(nameOrAlias) {
    const mainName = this.aliases.get(String(nameOrAlias || '').toLowerCase());
    if (!mainName) return null;
    return this.commands.get(mainName) || null;
  }

  listUnique() {
    return Array.from(this.commands.values());
  }

  byCategory() {
    const grouped = new Map();
    for (const cmd of this.commands.values()) {
      if (cmd.hidden) continue;
      const cat = cmd.category || 'Otros';
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push(cmd);
    }
    return grouped;
  }
}

export const commandRegistry = new CommandRegistry();
