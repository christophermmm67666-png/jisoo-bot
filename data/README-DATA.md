# Cómo editar los datos del bot

Todos los archivos de esta carpeta son **JSON simples** que puedes editar en cualquier momento con `nano` en Termux o con la app **Acode** / **QuickEdit**.

- `characters.json` → Personajes del juego **Adivina el personaje** (`.adivina`).
  - Cada atributo vale:
    - `1` = Sí
    - `0` = No
    - `0.5` = Tal vez / Parcialmente
  - También puedes usar el comando `.addpersonaje` desde WhatsApp o editar este archivo y usar `.recargar`.
- `questions.json` → Preguntas que hace el bot (cada `key` debe coincidir con los `traits` de `characters.json`).
- `fun.json` → Preguntas de `.verdad`, retos de `.reto`, respuestas de `.8ball`, trabajos de `.work` y palabras de `.ahorcado`.

> Nota: Los archivos `users.json` y `groups.json` se crean solos cuando el bot empieza a usarse.
