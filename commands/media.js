import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { downloadContentFromMessage } from '@whiskeysockets/baileys';

const execFileAsync = promisify(execFile);

async function hasFfmpeg() {
  try {
    await execFileAsync('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

async function downloadStream(mediaMsg, type) {
  const stream = await downloadContentFromMessage(mediaMsg, type);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export default [
  {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    category: 'Utilidades',
    description: 'Convierte una imagen o video corto en sticker',
    async execute({ sock, msg, chatId, reply }) {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const targetMsg = quoted || msg.message;
      const isImage = Boolean(targetMsg?.imageMessage);
      const isVideo = Boolean(targetMsg?.videoMessage);

      if (!isImage && !isVideo) {
        return reply('Envía o responde a una *imagen* o *video corto (máx 7s)* con *.sticker*.');
      }

      if (!(await hasFfmpeg())) {
        return reply(
          'Para crear stickers en Termux necesitas instalar *ffmpeg* (una sola vez):\n\n' +
            '`pkg install ffmpeg -y`\n\n' +
            'Luego vuelve a usar *.sticker*.'
        );
      }

      const tmpDir = os.tmpdir();
      const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const inFile = path.join(tmpDir, `jisoo-in-${stamp}.${isImage ? 'jpg' : 'mp4'}`);
      const outFile = path.join(tmpDir, `jisoo-out-${stamp}.webp`);

      try {
        const buffer = await downloadStream(
          isImage ? targetMsg.imageMessage : targetMsg.videoMessage,
          isImage ? 'image' : 'video'
        );
        fs.writeFileSync(inFile, buffer);

        const args = isImage
          ? [
              '-y', '-i', inFile,
              '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000',
              '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '75', '-an', outFile
            ]
          : [
              '-y', '-i', inFile, '-t', '7',
              '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000',
              '-vcodec', 'libwebp', '-loop', '0', '-q:v', '60', '-an', outFile
            ];

        await execFileAsync('ffmpeg', args, { timeout: 25000 });
        const webp = fs.readFileSync(outFile);
        await sock.sendMessage(chatId, { sticker: webp }, { quoted: msg });
      } catch (err) {
        await reply(`No pude convertir el sticker: ${err.message}`);
      } finally {
        for (const f of [inFile, outFile]) {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        }
      }
    }
  }
];
