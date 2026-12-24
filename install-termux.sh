#!/data/data/com.termux/files/usr/bin/bash
set -e

echo "┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓"
echo "┃   Instalador Termux · Jisoo bot       ┃"
echo "┃   by Chris · IG: @01chrischr          ┃"
echo "┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛"

pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git

echo ""
echo "¿Quieres instalar ffmpeg para crear stickers (.sticker)? [s/N]"
read -r INSTALL_FFMPEG
if [ "$INSTALL_FFMPEG" = "s" ] || [ "$INSTALL_FFMPEG" = "S" ]; then
  pkg install -y ffmpeg
fi

echo ""
echo "Instalando dependencias de Node.js..."
npm install --no-audit --no-fund

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Se creó .env desde .env.example (puedes poner tu API key de Gemini ahí)."
fi

echo ""
echo "¡Listo! Para iniciar en el MISMO celular (código de 8 dígitos):"
echo "  npm run code"
echo ""
echo "Para iniciar con código QR (si usas otro celular para escanear):"
echo "  npm start"
