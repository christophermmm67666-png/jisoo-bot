/**
 * ╔══════════════════════════════════════════════╗
 * ║         JISOO BOT - BY CHRIS | CONFIG        ║
 * ║  Edita todo lo que quieras aquí fácilmente   ║
 * ╚══════════════════════════════════════════════╝
 */

const config = {
  // ── Identidad del bot ─────────────────────────
  botName: 'Jisoo bot - by Chris',
  styledName: '𝐉𝐢𝐬𝐨𝐨 𝐛𝐨𝐭 ━ ᵇʸ 𝐂𝐡𝐫𝐢𝐬',
  ownerName: 'Chris',
  instagram: '01chrischr',

  // Número(s) del dueño en formato internacional SIN "+", espacios ni guiones.
  // Ejemplo México: '5215512345678'  |  Argentina: '5491112345678'
  // Puedes poner varios: ['5215512345678', '5215598765432']
  ownerNumbers: [
    '5210000000000' // Se configura automáticamente en el paso de Termux (sin exponer tu número en GitHub)
  ],

  // ── Prefijo y comportamiento ──────────────────
  // Puedes usar uno solo ('.') o varios (['.', '!', '#'])
  prefix: '.',
  allowNoPrefix: false,        // Si true, responde aunque no pongas prefijo
  selfMode: false,             // Si true, solo responde a los números en ownerNumbers
  readMessages: false,         // Marcar mensajes como leídos automáticamente
  autoTyping: true,            // Mostrar "escribiendo..." al responder comandos largos (como IA)
  timezone: 'America/Mexico_City',

  // ── Botones interactivos ──────────────────────
  // 'auto'  -> envía botones reales de WhatsApp (replyButtons / quick_reply)
  //            y también acepta responder con 1, 2, 3, 4 o texto como respaldo.
  // 'text'  -> envía solo texto numerado (útil si tu WhatsApp no muestra botones).
  buttonMode: 'auto',

  // ── Sub-bots (Multi-sesión) ───────────────────
  subbots: {
    enabled: true,
    maxSubbots: 10,            // Límite de sub-bots activos (en celular/Termux conviene 3 a 8)
    allowAnyone: true,         // true = cualquiera puede crear sub-bot | false = solo owner
    autoReconnect: true,       // Reconectar sub-bots guardados al reiniciar el bot
    pairingMethodDefault: 'code' // 'code' (recomendado en celular) o 'qr'
  },

  // ── Casino / Economía ─────────────────────────
  economy: {
    currencyName: 'fichas',
    currencyEmoji: '◈',
    startingBalance: 500,      // Fichas iniciales para usuarios nuevos
    dailyReward: 350,          // Recompensa de .daily
    dailyCooldownHours: 24,
    workCooldownMinutes: 15,
    workMin: 60,
    workMax: 180,
    minBet: 10,
    maxBet: 100000
  },

  // ── Inteligencia Artificial (.ia) ─────────────
  // Configura tu API key en el archivo .env (o pégala aquí si solo lo usas tú).
  // Proveedores soportados:
  //   'gemini'  -> Gratis en https://aistudio.google.com/apikey
  //   'openai'  -> OpenAI, Groq, DeepSeek, OpenRouter, etc. (compatible con /chat/completions)
  ai: {
    provider: process.env.AI_PROVIDER || 'gemini',
    apiKey: process.env.AI_API_KEY || '',
    // Para Gemini: 'gemini-3.8-flash' (recomendado) o 'gemini-3.5-flash-lite' (más rápido)
    // Para Groq (openai): 'llama-3.3-70b-versatile'
    // Para OpenAI: 'gpt-4o-mini'
    model: process.env.AI_MODEL || 'gemini-3.8-flash',
    // Solo si usas provider: 'openai' con otro servicio (ej. Groq: https://api.groq.com/openai/v1)
    baseUrl: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
    maxHistory: 8,             // Mensajes que recuerda por chat/usuario
    temperature: 0.7,
    systemPrompt:
      'Eres Jisoo bot, un asistente creado por Chris (Instagram: 01chrischr). ' +
      'Hablas en español natural, directo, útil y buena onda, sin sonar robótico ni demasiado formal. ' +
      'Respuestas claras y no demasiado largas para leerse cómodo en WhatsApp.'
  },

  // ── Adivina el personaje (Akinator) ───────────
  akinator: {
    maxQuestions: 15,          // Máximo de preguntas antes de lanzar la mejor apuesta
    confidenceThreshold: 0.72, // Nivel de seguridad para adivinar antes
    rewardWin: 120,            // Fichas si el jugador responde y termina una partida
    allowAddCharacter: true    // Permitir usar .addpersonaje (solo owner por defecto)
  },

  // ── Grupos y moderación ───────────────────────
  groups: {
    defaultWelcome:
      'Bienvenido/a @user al grupo *{group}*.\nUsa *{prefix}menu* para ver los comandos disponibles.',
    defaultBye: 'Hasta pronto @user.'
  },

  // ── Mensajes personalizables ──────────────────
  messages: {
    ownerOnly: 'Este comando es solo para Chris (el dueño del bot).',
    adminOnly: 'Necesitas ser admin del grupo para usar este comando.',
    botAdminOnly: 'Necesito ser admin del grupo para hacer eso.',
    groupOnly: 'Este comando solo funciona dentro de grupos.',
    privateOnly: 'Este comando solo funciona en chat privado.',
    error: 'Algo falló al ejecutar el comando. Intenta de nuevo en un momento.'
  }
};

export default config;
