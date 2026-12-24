#!/data/data/com.termux/files/usr/bin/bash

if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock
  echo "[Termux] Wake-lock activado para evitar que Android cierre el bot."
fi

MODE=""
if [ "$1" = "--code" ]; then
  MODE="--code"
fi

while true; do
  node index.js $MODE
  EXIT_CODE=$?
  if [ $EXIT_CODE -eq 0 ]; then
    echo "[start] Bot detenido normalmente."
    break
  fi
  echo "[start] El bot se cerró (código $EXIT_CODE). Reiniciando en 5 segundos..."
  sleep 5
done
