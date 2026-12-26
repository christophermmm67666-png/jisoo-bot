import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { downloadContentFromMessage, extractMessageContent } from '@whiskeysockets/baileys';
import { ROOT_DIR } from '../src/store.js';

const execFileAsync = promisify(execFile);
const TMP_DIR = path.join(ROOT_DIR, 'data', 'tmp');
const MAX_STICKER_BYTES = 950 * 1024; // WhatsApp rechaza stickers animados >= 1 MB

async function checkFfmpeg() {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 8000 });
    return { installed: true };
  } catch {
    return { installed: false };
  }
}

async function downloadStream(mediaMsg, type) {
  const stream = await downloadContentFromMessage(mediaMsg, type);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function getQuotedMessage(rawMessage) {
  const content = extractMessageContent(rawMessage);
  if (!content) return null;
  const ctx =
    content.extendedTextMessage?.contextInfo ||
    content.imageMessage?.contextInfo ||
    content.videoMessage?.contextInfo ||
    content.documentMessage?.contextInfo ||
    content.stickerMessage?.contextInfo;
  return ctx?.quotedMessage ? extractMessageContent(ctx.quotedMessage) : null;
}

function resolveMediaTarget(msg) {
  const current = extractMessageContent(msg?.message);
  const quoted = getQuotedMessage(msg?.message);
  const candidate = quoted || current;
  if (!candidate) return null;

  if (candidate.imageMessage) {
    return { kind: 'image', media: candidate.imageMessage, ext: 'jpg' };
  }
  if (candidate.videoMessage) {
    return { kind: 'video', media: candidate.videoMessage, ext: 'mp4' };
  }
  if (candidate.stickerMessage) {
    return { kind: 'sticker', media: candidate.stickerMessage, ext: 'webp' };
  }
  if (candidate.documentMessage) {
    const mime = String(candidate.documentMessage.mimetype || '').toLowerCase();
    if (mime.startsWith('image/')) {
      return { kind: 'document', mediaType: 'image', media: candidate.documentMessage, ext: 'img' };
    }
    if (mime.startsWith('video/')) {
      return { kind: 'document', mediaType: 'video', media: candidate.documentMessage, ext: 'mp4' };
    }
  }
  return null;
}

function buildFfmpegArgs(inFile, outFile, isVideo, compact = false) {
  if (!isVideo) {
    return [
      '-y', '-i', inFile,
      '-frames:v', '1',
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
      '-vcodec', 'libwebp',
      '-lossless', '0',
      '-q:v', '75',
      '-compression_level', '4',
      '-preset', 'default',
      '-an',
      outFile
    ];
  }

  const fps = compact ? 7 : 10;
  const duration = compact ? '4' : '6';
  const quality = compact ? '35' : '50';
  const size = compact ? '384' : '512';

  return [
    '-y', '-i', inFile,
    '-t', duration,
    '-vf', `fps=${fps},scale=${size}:${size}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
    '-vcodec', 'libwebp',
    '-loop', '0',
    '-q:v', quality,
    '-compression_level', '6',
    '-preset', 'default',
    '-an',
    outFile
  ];
}

export default [
  {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    category: 'Utilidades',
    description: 'Convierte una imagen o video corto en sticker',
    async execute({ sock, msg, chatId, reply, react }) {
      const target = resolveMediaTarget(msg);

      if (!target) {
        return reply(
          'Envía o responde a una *imagen*, *GIF* o *video corto (máx 6s)* con *.sticker*.'
        );
      }

      // Si respondieron a un sticker existente, lo reenvía limpio sin depender de ffmpeg
      if (target.kind === 'sticker') {
        try {
          const webp = await downloadStream(target.media, 'sticker');
          return await sock.sendMessage(chatId, { sticker: webp }, { quoted: msg });
        } catch (err) {
          return reply(`No pude reenviar el sticker: ${err.message}`);
        }
      }

      const ff = await checkFfmpeg();
      if (!ff.installed) {
        return reply(
          'Para crear stickers en Termux necesitas instalar *ffmpeg* (una sola vez):\n\n' +
            '```pkg install ffmpeg -y```\n\n' +
            'Luego vuelve a encender el bot y usa *.sticker*.'
        );
      }

      fs.mkdirSync(TMP_DIR, { recursive: true });
      const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const inFile = path.join(TMP_DIR, `in-${stamp}.${target.ext}`);
      const outFile = path.join(TMP_DIR, `out-${stamp}.webp`);
      const isVideo = target.kind === 'video' || target.mediaType === 'video';
      const downloadType = target.kind === 'document' ? 'document' : target.kind;

      await react('⏳');

      try {
        const buffer = await downloadStream(target.media, downloadType);
        if (!buffer?.length) throw new Error('El archivo descargado está vacío.');
        fs.writeFileSync(inFile, buffer);

        await execFileAsync('ffmpeg', buildFfmpegArgs(inFile, outFile, isVideo, false), {
          timeout: 35000
        });

        let webp = fs.readFileSync(outFile);
        // Si el sticker animado supera ~950 KB, recomprimir más ligero para que WhatsApp lo acepte
        if (isVideo && webp.length > MAX_STICKER_BYTES) {
          await execFileAsync('ffmpeg', buildFfmpegArgs(inFile, outFile, true, true), {
            timeout: 35000
          });
          webp = fs.readFileSync(outFile);
        }

        if (webp.length > 1024 * 1024) {
          throw new Error('El video es muy pesado para sticker. Recórtalo a 3-5 segundos e intenta de nuevo.');
        }

        await sock.sendMessage(
          chatId,
          { sticker: webp, ...(isVideo ? { isAnimated: true } : {}) },
          { quoted: msg }
        );
        await react('✅');
      } catch (err) {
        const detail = err?.stderr
          ? String(err.stderr).trim().split('\n').slice(-2).join(' ')
          : err.message;
        await react('❌');
        await reply(`No pude convertir el sticker:\n${detail.slice(0, 260)}`);
      } finally {
        for (const f of [inFile, outFile]) {
          if (fs.existsSync(f)) {
            try {
              fs.unlinkSync(f);
            } catch {
              // ignorar
            }
          }
        }
      }
    }
  }
];
