# 𝐉𝐢𝐬𝐨𝐨 𝐛𝐨𝐭 ━ ᵇʸ 𝐂𝐡𝐫𝐢𝐬

Bot modular de WhatsApp creado para funcionar **ligero y rápido en Termux (Android)**, sin dependencias pesadas (`sharp`, `canvas`, `sqlite3`).

- **Creador:** Chris
- **Instagram:** `@01chrischr`
- **Versión Baileys:** `7.3.0` (con botones interactivos nativos `replyButtons` + respaldo por texto/números)

## Qué incluye
- **Multi Sub-bots:** `.code <numero>` (código de 8 dígitos, ideal en celular), `.serbot` (QR como imagen), `.subbots`, `.stopbot`, `.delbot`.
- **Adivina el personaje (Akinator):** `.adivina` con botones **Sí**, **No**, **Tal vez**, **No lo sé** (y respaldo `1-4` o texto). Incluye 38 personajes editables en `data/characters.json`.
- **Casino y economía:** `.balance`, `.daily`, `.work`, `.slots`, `.ruleta`, `.dado`, `.moneda`, `.blackjack` (21 con botones!), `.dar`, `.top`.
- **IA integrada:** `.ia <pregunta>` compatible con **Gemini** (gratis en Google AI Studio), **OpenAI**, **Groq**, **OpenRouter** o **DeepSeek**, con memoria por usuario (`.resetia`).
- **Extras divertidos:** `.ppt` (con botones), `.ahorcado`, `.8ball`, `.ship`, `.verdad`, `.reto`.
- **Utilidades y grupos:** `.menu`, `.ping`, `.info`, `.owner`, `.clima`, `.calc`, `.sticker` (si instalas `ffmpeg`), `.todos`, `.abrir`, `.cerrar`, `.antilink`, `.bienvenida`, `.kick`, `.promote`, `.demote`.
- **Fácil de editar:** casi todo está en `config.js`, `data/*.json` y un archivo por categoría en `commands/`. Con `.recargar` aplicas cambios sin reiniciar todo el bot.

## Guía completa en celular
Revisa [TERMUX.md](./TERMUX.md) para los pasos exactos en Android.
