# Rusty, IDE para Rust

Lee `docs/IDE.md` antes de cambiar algo: describe todo el IDE.

- El IDE está enfocado en ser también un motor de videojuegos en Rust (crates `motor`, `editor` y `juego`).
- Frontend en React + Vite; backend en Rust con Tauri 2 (`src-tauri/`). App: `npm run app`. Instalador: `npm run instalador`.
- `src/services/backend.js` es la única capa que habla con el sistema. En el navegador usa `simulado.js`.
- No rediseñes la interfaz ni quites temas. El tema inicial es Metal.
- `public/logo.png` es el logo de la pantalla de carga.
- Responde en español y entrega archivos completos.
