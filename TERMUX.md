# Guía paso a paso para correr Jisoo bot en Termux (Android)

> **Importante:** Instala **Termux** desde **F-Droid** (no desde Play Store, porque la versión de Play Store está vieja y da errores con `pkg`).

## 1. Preparar Termux
Abre Termux y ejecuta estos comandos:

```bash
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git
termux-setup-storage
```

*(Si quieres usar `.sticker`, instala también: `pkg install -y ffmpeg`)*

## 2. Pasar la carpeta del bot al celular
Guarda la carpeta `jisoo-bot` (o descomprime `jisoo-bot.zip` en tu carpeta **Descargas** usando ZArchiver o el gestor de archivos) y en Termux ejecuta:

```bash
cp -r ~/storage/downloads/jisoo-bot ~/jisoo-bot
cd ~/jisoo-bot
chmod +x install-termux.sh start.sh
npm install --no-audit --no-fund
cp .env.example .env
```

*(Si ya lo subiste a GitHub, solo haz `git clone <URL_DE_TU_REPO> && cd jisoo-bot && bash install-termux.sh`)*

## 3. Editar tu número y opciones (muy fácil)
Abre `config.js` con:

```bash
nano config.js
```

Cambia `ownerNumbers` por tu número con código de país (sin `+`, ni espacios):
```js
ownerNumbers: ['5215512345678'], // ejemplo México
```
Para guardar en `nano`: presiona `Ctrl + O`, luego `Enter`, luego `Ctrl + X`.

*(Tip: en Android también puedes instalar la app **Acode** para editar archivos con colores más cómodo).*

## 4. Activar la IA (`.ia`) — opcional y gratis
1. Entra a https://aistudio.google.com/apikey y crea una API key gratis de Gemini.
2. En Termux edita `.env`:
   ```bash
   nano .env
   ```
3. Pega tu clave en:
   ```env
   AI_PROVIDER=gemini
   AI_API_KEY=tu_clave_aqui
   AI_MODEL=gemini-2.5-flash
   ```
*(Si prefieres Groq, OpenRouter u OpenAI, cambia `AI_PROVIDER=openai`, `AI_BASE_URL` y `AI_MODEL` según los comentarios dentro de `.env`.)*

## 5. Vincular tu número de WhatsApp (EN EL MISMO CELULAR)
Como estás usando el bot en el mismo celular donde tienes WhatsApp, **no necesitas escanear QR**:

```bash
npm run code
```

1. Escribe tu número con código de país (sin `+`), por ejemplo `5215512345678`.
2. Te aparecerá un código de 8 dígitos tipo `ABCD-1234`.
3. Copia ese código y ve a WhatsApp:
   **Ajustes > Dispositivos vinculados > Vincular un dispositivo > Vincular con el número de teléfono**.
4. Pega el código y ¡listo!

*(Si tienes un segundo celular para escanear, también puedes usar `npm start` y escanear el QR.)*

## 6. Evitar que Android cierre el bot
Antes de minimizar Termux:
1. En ajustes de Android → Apps → Termux → Batería → pon **Sin restricciones**.
2. Ejecuta el bot usando:
   ```bash
   bash start.sh
   ```
   (Activa `termux-wake-lock` y reinicia solo si ocurre algún fallo.)

## 7. Crear Sub-bots desde WhatsApp
- **En celular (recomendado):** manda `.code 521XXXXXXXXXX` → te devuelve el código de 8 dígitos para vincular ese número.
- **Con QR:** manda `.serbot` → te manda el QR como imagen.
- **Ver activos:** `.subbots`
- **Detener:** `.stopbot` (o `.stopbot <numero>` si eres dueño)
- **Borrar sesión:** `.delbot`

> **Tip de rendimiento:** En celular te recomiendo dejar `maxSubbots` entre `3` y `6` en `config.js` para no saturar la RAM.

## 8. Editar cuando quieras sin reiniciar
- Puedes editar mensajes/personajes en `data/characters.json` y `data/fun.json`, o agregar comandos nuevos en `commands/`.
- Luego manda **`.recargar`** en WhatsApp y se actualiza al instante.
- También puedes cambiar en vivo: `.prefijo !`, `.setnombre ...`, `.setig ...`, `.modoia on/off`.

---
**IG: @01chrischr**
