import os from 'node:os';
import config from '../config.js';
import { store } from '../src/store.js';
import { commandRegistry } from '../src/commandLoader.js';
import { subbotManager } from '../src/subbotManager.js';
import { cardHeader, section, footer, formatUptime, formatNumber } from '../src/style.js';

function safeCalculate(expression) {
  const cleaned = String(expression || '')
    .replace(/x/gi, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/().%^]+$/.test(cleaned)) {
    throw new Error('Solo se permiten números y operadores (+, -, *, /, %, ^, paréntesis).');
  }

  const jsExpr = cleaned.replace(/\^/g, '**');
  // Evaluador aritmético aislado tras validar estrictamente caracteres permitidos
  const result = Function(`"use strict"; return (${jsExpr});`)();
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Resultado inválido.');
  }
  return Math.round(result * 1e8) / 1e8;
}

export default [
  {
    name: 'ping',
    aliases: ['p', 'latencia'],
    category: 'Utilidades',
    description: 'Revisa velocidad y estado del bot',
    async execute({ reply }) {
      const start = Date.now();
      const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const elapsed = Date.now() - start;
      return reply(
        `${cardHeader('ESTADO DEL SISTEMA')}\n\n` +
          `▸ Respuesta: *${elapsed} ms*\n` +
          `▸ RAM usada: *${memMb} MB*\n` +
          `▸ Activo hace: *${formatUptime(process.uptime() * 1000)}*\n` +
          `▸ Sub-bots: *${subbotManager.countActive()}/${config.subbots.maxSubbots}*\n\n` +
          footer(store.getInstagram())
      );
    }
  },
  {
    name: 'info',
    aliases: ['estado', 'bot'],
    category: 'Utilidades',
    description: 'Información general del bot',
    async execute({ reply, isSubbot, subbotId }) {
      const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
      const totalUsers = Object.keys(store.users).length;
      const body = [
        cardHeader(store.getStyledName()),
        '',
        section('Detalles', [
          `Creador: *${config.ownerName}*`,
          `Instagram: *@${store.getInstagram()}*`,
          `Instancia: *${isSubbot ? `Sub-bot ${subbotId}` : 'Bot Principal'}*`,
          `Comandos: *${commandRegistry.commands.size}*`,
          `Usuarios registrados: *${formatNumber(totalUsers)}*`,
          `Sub-bots activos: *${subbotManager.countActive()}/${config.subbots.maxSubbots}*`,
          `Memoria: *${memMb} MB*  |  Node: *${process.version}*`,
          `Sistema: *${os.platform()} (${os.arch()})*`,
          `Tiempo activo: *${formatUptime(process.uptime() * 1000)}*`
        ]),
        '',
        footer(store.getInstagram())
      ].join('\n');
      return reply(body);
    }
  },
  {
    name: 'owner',
    aliases: ['creador', 'ig', 'instagram'],
    category: 'Utilidades',
    description: 'Contacto del creador',
    async execute({ reply }) {
      const ig = store.getInstagram();
      return reply(
        `${cardHeader('CREADOR')}\n\n` +
          `▸ Bot: *${store.getBotName()}*\n` +
          `▸ By: *${config.ownerName}*\n` +
          `▸ Instagram: *https://instagram.com/${ig}*\n` +
          `▸ User: *@${ig}*`
      );
    }
  },
  {
    name: 'miid',
    aliases: ['id', 'whoami', 'soyowner'],
    category: 'Utilidades',
    description: 'Muestra tu ID/número detectado y si eres owner',
    async execute({ reply, senderId, senderJid, rawSenderJid, isOwner }) {
      return reply(
        `${cardHeader('TU ID EN WHATSAPP')}\n\n` +
          `▸ Número/ID: \`${senderId}\`\n` +
          `▸ JID resuelto: \`${senderJid}\`\n` +
          `▸ JID original: \`${rawSenderJid || senderJid}\`\n` +
          `▸ ¿Owner?: *${isOwner ? 'SÍ' : 'NO'}*`
      );
    }
  },
  {
    name: 'calc',
    aliases: ['calcular', 'math'],
    category: 'Utilidades',
    usage: '<operación>',
    description: 'Calculadora rápida',
    async execute({ reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}calc 25 * 4 + 10*`);
      try {
        const res = safeCalculate(text);
        return reply(`▸ Operación: \`${text}\`\n▸ Resultado: *${res}*`);
      } catch (err) {
        return reply(`Error: ${err.message}`);
      }
    }
  },
  {
    name: 'clima',
    aliases: ['weather'],
    category: 'Utilidades',
    usage: '<ciudad>',
    description: 'Consulta el clima actual',
    typing: true,
    async execute({ reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}clima Ciudad de México*`);
      try {
        const url = `https://wttr.in/${encodeURIComponent(text)}?format=j1&lang=es`;
        const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const cur = data?.current_condition?.[0];
        const area = data?.nearest_area?.[0];
        if (!cur) throw new Error('Sin datos');
        const place = [area?.areaName?.[0]?.value, area?.country?.[0]?.value].filter(Boolean).join(', ') || text;
        const desc = cur?.lang_es?.[0]?.value || cur?.weatherDesc?.[0]?.value || 'Desconocido';
        return reply(
          `${cardHeader('CLIMA ACTUAL')}\n\n` +
            `▸ Lugar: *${place}*\n` +
            `▸ Condición: *${desc}*\n` +
            `▸ Temp: *${cur.temp_C}°C* (sensación *${cur.FeelsLikeC}°C*)\n` +
            `▸ Humedad: *${cur.humidity}%*\n` +
            `▸ Viento: *${cur.windspeedKmph} km/h*\n\n` +
            footer(store.getInstagram())
        );
      } catch {
        return reply(`No pude obtener el clima para *${text}*. Intenta con otro nombre de ciudad.`);
      }
    }
  },
  {
    name: 'decir',
    aliases: ['say', 'repetir'],
    category: 'Utilidades',
    usage: '<texto>',
    description: 'Hace que el bot repita un mensaje',
    async execute({ reply, text, prefix }) {
      if (!text) return reply(`Uso: *${prefix}decir Hola a todos*`);
      return reply(text);
    }
  }
];
