/**
 * Tipografía limpia y estilizada (minimal, no demasiado femenina)
 * para "Jisoo bot - by Chris".
 */

const BOLD_MAP = {
  A: '𝐀', B: '𝐁', C: '𝐂', D: '𝐃', E: '𝐄', F: '𝐅', G: '𝐆', H: '𝐇', I: '𝐈',
  J: '𝐉', K: '𝐊', L: '𝐋', M: '𝐌', N: '𝐍', O: '𝐎', P: '𝐏', Q: '𝐐', R: '𝐑',
  S: '𝐒', T: '𝐓', U: '𝐔', V: '𝐕', W: '𝐖', X: '𝐗', Y: '𝐘', Z: '𝐙',
  a: '𝐚', b: '𝐛', c: '𝐜', d: '𝐝', e: '𝐞', f: '𝐟', g: '𝐠', h: '𝐡', i: '𝐢',
  j: '𝐣', k: '𝐤', l: '𝐥', m: '𝐦', n: '𝐧', o: '𝐨', p: '𝐩', q: '𝐪', r: '𝐫',
  s: '𝐬', t: '𝐭', u: '𝐮', v: '𝐯', w: '𝐰', x: '𝐱', y: '𝐲', z: '𝐳',
  0: '𝟎', 1: '𝟏', 2: '𝟐', 3: '𝟑', 4: '𝟒', 5: '𝟓', 6: '𝟔', 7: '𝟕', 8: '𝟖', 9: '𝟗'
};

export function toBold(text = '') {
  return String(text)
    .split('')
    .map((ch) => BOLD_MAP[ch] ?? ch)
    .join('');
}

export function cardHeader(title) {
  return [
    '┏━━━━━━━━━━━━━━━━━━━━━',
    `┃  ${toBold(title)}`,
    '┗━━━━━━━━━━━━━━━━━━━━━'
  ].join('\n');
}

export function section(title, lines = []) {
  const body = lines.map((line) => `│ ${line}`).join('\n');
  return [
    `┌─ ${toBold(title)}`,
    body,
    '└─────────────────────'
  ].join('\n');
}

export function divider() {
  return '━━━━━━━━━━━━━━━━━━━━━━';
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('es-MX');
}

export function formatUptime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

export function formatCooldown(ms) {
  const sec = Math.ceil(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return remSec ? `${min}m ${remSec}s` : `${min}m`;
  const hrs = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

export function footer(ig) {
  return `▸ 𝐈𝐆: @${ig}`;
}
