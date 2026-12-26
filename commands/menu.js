import config from '../config.js';
import { store } from '../src/store.js';
import { commandRegistry } from '../src/commandLoader.js';
import { subbotManager } from '../src/subbotManager.js';
import { cardHeader, section, footer, formatNumber, formatUptime, divider } from '../src/style.js';

const CATEGORY_ORDER = [
  'Casino',
  'Juegos',
  'IA',
  'Sub-bots',
  'Utilidades',
  'Grupos',
  'Owner'
];

export default [
  {
    name: 'menu',
    aliases: ['ayuda', 'help', 'comandos'],
    category: 'Utilidades',
    description: 'Muestra el menú principal del bot',
    async execute({ reply, prefix, senderId, pushName, args, isSubbot, subbotId }) {
      const user = store.getUser(senderId);
      const grouped = commandRegistry.byCategory();
      const filter = args.join(' ').trim().toLowerCase();

      const header = [
        cardHeader(store.getStyledName()),
        `▸ Usuario: *${pushName}*`,
        `▸ Saldo: *${formatNumber(user.balance)} ${config.economy.currencyName}* ${config.economy.currencyEmoji}`,
        `▸ Prefijo: *${prefix}*  |  Modo: *${isSubbot ? `Sub-bot (${subbotId})` : store.isSelfMode() ? 'Privado' : 'Principal'}*`,
        `▸ Sub-bots activos: *${subbotManager.countActive()}/${store.getMaxSubbots()}*`,
        `▸ Activo hace: *${formatUptime(process.uptime() * 1000)}*`,
        divider()
      ].join('\n');

      const sections = [];
      const sortedCats = Array.from(grouped.keys()).sort((a, b) => {
        const ia = CATEGORY_ORDER.indexOf(a);
        const ib = CATEGORY_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      for (const cat of sortedCats) {
        if (filter && !cat.toLowerCase().includes(filter)) continue;
        const cmds = grouped.get(cat) || [];
        const lines = cmds.map((c) => `*${prefix}${c.name}*${c.usage ? ` ${c.usage}` : ''} — ${c.description}`);
        sections.push(section(cat, lines));
      }

      if (sections.length === 0) {
        return reply(
          `No encontré la categoría *${filter}*.\nUsa *${prefix}menu* para ver todo el menú.`
        );
      }

      const menuText = [
        header,
        '',
        sections.join('\n\n'),
        '',
        divider(),
        `▸ Tip: Usa *${prefix}menu casino* o *${prefix}menu juegos* para filtrar.`,
        footer(store.getInstagram())
      ].join('\n');

      return reply(menuText);
    }
  }
];
