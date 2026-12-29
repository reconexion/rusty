# Rusty, IDE para Rust: documento completo


## Qué es y estado actual

Es un IDE propio de escritorio para Windows, enfocado en ser también un motor de videojuegos en Rust. El frontend es React y el backend es Rust con Tauri 2 (`src-tauri/`). Abierto en el navegador (`npm run dev`) usa un backend simulado, útil para trabajar la interfaz.

> ℹ️ Para Claude Code: la única capa que habla con el sistema debe ser `src/services/backend.js`. No rediseñes la interfaz.

- Idioma de la interfaz: español.
- Estilo base: menú de consola en grises, botones redondos y brillantes, animaciones y caritas de texto.
- Tema favorito: **Metal** (marco plateado, editor oscuro y tres puntos de ventana).
- El código se entrega en archivos completos, listos para copiar y pegar.

## Motor de videojuegos en Rust

El IDE y el motor son un solo proyecto: se programa, se prueba y se ven los modelos en el mismo programa. El primer juego es un sandbox 3D de robos para un jugador, en tercera persona.

| Parte | Qué debe permitir |
| --- | --- |
| `motor` | Render 3D, físicas, ragdoll, agua, entrada de teclado y ratón, audio |
| Mundo | Isla procedural a partir de una semilla, con carreteras, edificios e interiores |
| `editor` | Editar la isla, ver modelos `.glb` y sus animaciones, probar sin salir del IDE |
| `juego` | La lógica del sandbox, separada del motor |
| Mods | Soporte para mods y Steam Workshop |

Cada proyecto nuevo de tipo juego trae una primera versión de las tres crates (`src-tauri/plantilla/`): render con wgpu, luz, sombras, agua, física simple, carga de `.glb` y la isla de la misma semilla que el editor (`assets/isla.txt`). Faltan ragdoll, audio, interiores, animación de `.glb` con esqueleto, mods y Steam Workshop.

## Editor de escena 2D y 3D

Es un editor al estilo Godot. Se abre desde la barra lateral o desde el menú Ver, y vive en `src/views/SceneView.jsx` y `src/lib/scene.js`.

| Parte | Qué hace |
| --- | --- |
| Árbol de escena | Nodos con hijos; mostrar, ocultar y seleccionar |
| Vista 2D | Cuadrícula, mover el fondo y zoom |
| Vista 3D | Girar la cámara, zoom, rejilla y ejes |
| Herramientas | Mover, Rotar y Escalar arrastrando; Shift sube o baja en 3D |
| Inspector | Nombre, posición, rotación, escala y color; duplicar y borrar |
| Nodos 2D | Node2D, Sprite2D, CollisionShape2D, Area2D, Camera2D, Label |
| Nodos 3D | Node3D, Cubo, Esfera, Plano, CharacterBody3D, RigidBody3D, Camera3D, DirectionalLight3D |
| Crear código Rust | Genera `juego/src/escena.rs` con los nodos |

La escena se guarda en el navegador. Un hijo hereda la posición del padre, pero todavía no su rotación ni su escala.

El código generado usa `motor::escena`. Faltan scripts por nodo y sprites reales.

## Consola del IDE

Está en Ajustes (`src/views/IdeConsole.jsx`). Controla el propio IDE y es distinta de la terminal del proyecto; no ejecuta cargo ni comandos del sistema.

| Comando | Qué hace |
| --- | --- |
| ayuda, info | Lista de comandos y datos del IDE |
| temas, tema | Ver y cambiar el tema |
| fuente, fuentecodigo, tam | Fuentes y tamaño del código |
| animaciones, arbol, terminal | Activar o desactivar con on u off |
| abrir, archivos | Abrir vistas o archivos y listarlos |
| enfoque, guardar, restablecer, limpiar | Modo enfoque, guardar todo, personalización de fábrica y vaciar la consola |

## Pantallas y funciones

### Arranque e inicio

- **Pantalla de carga:** el logo a todo color sobre fondo casi negro, con un reflejo plateado que lo recorre. Dura unos 2.9 s. El archivo es `public/logo.png`.
- **Logo en el programa:** en la barra superior y la bienvenida sale en dos tonos del color del tema (`src/components/LogoDuo.jsx`).
- **Bienvenida** (estilo JetBrains): secciones Proyectos y Personalizar, buscador, lista de recientes y botones Nuevo proyecto, Abrir y Clonar.

### Ventana principal

| Zona | Qué contiene |
| --- | --- |
| Barra superior | Logo, nombre del proyecto (vuelve al inicio), rama, menús, Jugar y Detener (el tema se cambia en Ajustes) |
| Menú Archivo | Nuevo, Guardar, Guardar todo, Renombrar, Borrar, Cerrar proyecto |
| Menú Editar | Buscar y reemplazar, Buscar en todo, Snippets |
| Menú Ver | Árbol, Terminal, Editor de isla, Modo enfoque, Pendientes, Cápsula del tiempo, ¿Dónde me quedé?, Ajustes |
| Menús Ejecutar, Git y Ayuda | Jugar, Depurar, Detener · Cambios y commit · Atajos |
| Barra lateral | Inicio, árbol, Git, isla, vista del juego, snippets, ajustes y terminal, con etiquetas flotantes |
| Árbol | Carpetas y archivos; crear, renombrar y borrar; color según nuevo o modificado |
| Centro | Pestañas con marca de cambios sin guardar y la vista del archivo abierto |
| Panel inferior | Varias terminales en pestañas y Problemas; se arrastra el borde para cambiar el alto |
| Barra de estado | Ruta, línea y columna, Enfoque, Nota, Pendientes, Historial, reloj de sesión, estado, UTF-8, Rust |

### Editor de código

- Resaltado de sintaxis de Rust, números de línea y puntos de interrupción.
- Autocompletado con las palabras del proyecto, sangría automática y Tab de 4 espacios.
- Buscar y reemplazar con contador de resultados.
- Icono 3D en las líneas con `cargar`, `dibujar` o `animar`: abre una ventana flotante con el modelo.
- Deslizar números: con el cursor sobre un número aparece una barra para ajustarlo.
- Modo enfoque: oscurece todo menos las líneas cercanas.

### Otras vistas

- **Modelos 3D** (`.glb`): se abren en la pestaña principal. Héroe: quieto, caminar, correr, saltar, disparar. Auto: quieto, rodar, saltar. Se puede pausar, girar y arrastrar.
- **Imágenes** (`.png`): acercar, alejar, 1:1 y cuadrícula.
- **Editor de isla:** genera la isla a partir de una semilla; botones Otra isla y Probar.
- **Vista del juego:** auto sobre la isla, con WASD, flechas o clic en el mapa.
- **Git:** cambios, diferencias, mensaje, commit e historial.
- **Depurador:** se detiene en los puntos marcados, muestra variables (las estructuras y listas se despliegan) y permite Continuar, Paso y Terminar.
- **Snippets:** crear, editar, borrar e insertar al final del último `.rs`.
- **Pendientes:** junta los comentarios `// TODO` del proyecto.
- **Cápsula del tiempo:** cada guardado conserva la versión anterior (hasta 30) y se puede recuperar.
- **¿Dónde me quedé?:** nota por proyecto que aparece al volver.
- **Buscar en todo:** archivos, acciones y texto.

## Temas y personalización

Hay 32 temas, definidos en `src/data/themes.js` y en `src/styles/base.css`.

| Grupo | Temas |
| --- | --- |
| Grises y color | Gris, Azul, Verde, Morado, Rojo, Ámbar, Cian, Rosa, Índigo, Turquesa, Lima, Atardecer, Vino, Café, Océano, Uva |
| Claros y metálicos | Blanco, Claro, Aqua, Metal |
| Consola | Xbox clásico, Xbox gris, Xbox verde y gris, Xbox naranja, Xbox azul |
| Neón | Rosa neón, Verde neón, Ámbar neón, Cian neón |
| Especiales | Frutiger Aero (pecera), Frutiger Aero Negro, Slither (hexágonos) |

- **Pecera:** peces dibujados por código, burbujas, algas, arena y rayos de luz. Acepta hasta 8 peces PNG propios, transparentes y mirando a la derecha.
- **Fuentes de interfaz:** Fredoka, Nunito, Comfortaa, Rajdhani, Orbitron.
- **Fuentes de código:** JetBrains Mono, Fira Code, Source Code Pro, Space Mono, VT323. Tamaño de 11 a 22 px.
- **Animaciones:** interruptor general, entrada de paneles, fondo, brillo, flotado, botones y giro 3D; velocidad de interfaz y de 3D.
- **A fondo:** colores propios, redondez, ancho del árbol, alto de la terminal, barra a la derecha, caritas, números de línea, árbol compacto, aviso de descanso, imagen de fondo y configuración copiable en JSON.

## Atajos y terminal

| Atajo | Acción |
| --- | --- |
| Ctrl+S | Guardar |
| Ctrl+F | Buscar y reemplazar |
| Ctrl+J | Mostrar u ocultar la terminal |
| F5 | Jugar |
| Shift dos veces | Buscar en todo |
| Tab o Enter | Aceptar sugerencia |
| Esc | Cerrar diálogo o sugerencias |
| Clic en número de línea | Punto de interrupción |

La terminal es una sesión normal de PowerShell, como la de cualquier editor: carga el perfil del usuario y el prompt, el historial, Tab, `cd` y Ctrl+C son los del propio shell. Usa PowerShell 7 (`pwsh`) si está instalado. `src/lib/terminal.js` solo dibuja con xterm y manda las teclas.

- Cada pestaña es un shell independiente que empieza en la raíz del proyecto; `exit` la cierra.
- **Ctrl+C** copia si hay texto seleccionado; si no, interrumpe. **Ctrl+V** pega.
- El IDE solo se queda con **Ctrl+J** y **F5**; lo demás llega al shell.
- Un clic en `src/main.rs:12:5` abre esa línea.
- Jugar corre en su propia pestaña y los mensajes del IDE van a la pestaña Salida.

## Arquitectura del proyecto y cómo ejecutarlo

Se necesita Node.js 20.19 o más nuevo y Rust. Con el toolchain `stable-x86_64-pc-windows-gnu` hace falta MinGW (WinLibs) en el PATH; su `gdb` es el que usa el depurador. Dentro de la carpeta `ide-rust`:

```bash
npm install
npm run app          # la app de escritorio
npm run instalador   # genera el instalador de Windows
npm run dev          # solo la interfaz, simulada, en el navegador
```

La compilación pesa varios GB. Si la carpeta está en OneDrive, conviene definir `CARGO_TARGET_DIR` en una ruta de fuera.

| Ruta | Para qué sirve |
| --- | --- |
| `src/App.jsx` | Estado global, atajos y distribución |
| `src/context.js` | `useIde()`, el estado compartido |
| `src/useFileActions.js` | Crear, renombrar y borrar |
| `src/useAppearance.js` | Temas, fuentes, animaciones y personalización |
| `src/services/backend.js` | Única capa del sistema: elige Tauri o `simulado.js` |
| `src-tauri/src/` | Backend: proyecto, búsqueda, Git, terminal, LSP y DAP |
| `src-tauri/plantilla/` | Motor, editor y juego de los proyectos nuevos |
| `src/components/` | Barra, árbol, pestañas, editor, terminal, diálogos, carga, pecera, visor 3D |
| `src/views/` | Git, isla y juego, snippets, ajustes, imagen, pendientes, cápsula |
| `src/lib/` | Resaltado, isla, pecera, 3D, guardado local |
| `src/data/` | Temas, iconos Lucide y proyecto de ejemplo |
| `src/styles/base.css` | Todos los estilos y temas |

Las preferencias se guardan en `localStorage`; los proyectos, en el disco.

## Qué hay detrás de cada función

| Función | Cómo funciona |
| --- | --- |
| Archivos y carpetas | Disco real, limitado a la carpeta del proyecto; detecta cambios externos |
| Abrir, nuevo, clonar | Diálogo nativo, plantilla propia, `git clone` |
| Terminal | Un PowerShell vivo por pestaña, en ConPTY, dibujado con xterm |
| Jugar y Detener | `cargo run`; Detener cierra todo el árbol de procesos |
| Problemas y autocompletado | rust-analyzer (LSP) |
| Editor | CodeMirror 6 |
| Git | El Git del sistema |
| Depurador | `gdb -i dap`; `protocolo.rs` le da `PYTHONHOME`, sin eso el gdb de WinLibs no arranca |
| Visor 3D e imágenes | Archivos reales; `.glb` con three.js |
| Vista del juego | Demostración; el juego real se abre con Jugar |

### Detalles para Windows

- La pantalla de carga puede ser una ventana de Tauri sin bordes y transparente.
- Los tres puntos de ventana son decorativos. Falta decidir si se usan botones estilo Windows.
