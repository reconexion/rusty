export const sampleFiles = {
 "juego/src/main.rs": "use motor::{Juego, Modelo};\n\n// Carga los modelos al arrancar\nfn main() {\n    let mut juego = Juego::nuevo(\"Mi juego\", 1280, 720);\n    let auto = Modelo::cargar(\"autos/compacto.glb\");\n    let heroe = Modelo::cargar(\"personajes/heroe.glb\");\n\n    let mut escala_tiempo = 1.0;\n    juego.correr(move |m| {\n        if m.tecla(\"Q\") {\n            escala_tiempo = 0.3;\n        }\n        m.dibujar(&auto);\n        m.dibujar(&heroe);\n    });\n}\n\nfn caminar(heroe: &mut Modelo) {\n    heroe.animar(\"caminar\");\n}\n\nfn correr(heroe: &mut Modelo) {\n    heroe.animar(\"correr\");\n}\n\nfn saltar(heroe: &mut Modelo) {\n    heroe.animar(\"saltar\");\n}\n\nfn disparar(heroe: &mut Modelo) {\n    heroe.animar(\"disparar\");\n}\n\nfn acelerar(auto: &mut Modelo) {\n    auto.animar(\"rodar\");\n}",
 "motor/src/lib.rs": "pub struct Juego {\n    titulo: String,\n    ancho: u32,\n    alto: u32,\n}\n\nimpl Juego {\n    pub fn nuevo(titulo: &str, ancho: u32, alto: u32) -> Self {\n        Self { titulo: titulo.into(), ancho, alto }\n    }\n}",
 "Cargo.toml": "[workspace]\nresolver = \"2\"\nmembers = [\"motor\", \"editor\", \"juego\"]",
 ".gitignore": "/target"
};

// [ruta, nivel, "d" si es carpeta]
export const sampleTree = [["motor",0,"d"],["motor/src/lib.rs",1,""],["editor",0,"d"],["juego",0,"d"],["juego/src/main.rs",1,""],["assets",0,"d"],["assets/skin.png",1,""],["assets/autos/compacto.glb",1,""],["assets/personajes/heroe.glb",1,""],[".gitignore",0,""],["Cargo.toml",0,""]];
