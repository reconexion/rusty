// Proyecto nuevo: motor + editor + juego listos para compilar, o un proyecto vacío de Cargo.
use crate::{
    git::git,
    procesos::{comando, error, Res},
    proyecto::expandir,
};
use std::fs;

macro_rules! archivos {
    ($($r:literal),* $(,)?) => { &[$(($r, include_str!(concat!("../plantilla/", $r)))),*] };
}

// Los Cargo.toml se guardan como .txt para que Cargo no los tome como parte del IDE
const JUEGO: &[(&str, &str)] = archivos![
    "Cargo.toml.txt",
    "gitignore.txt",
    "motor/Cargo.toml.txt",
    "motor/src/lib.rs",
    "motor/src/malla.rs",
    "motor/src/render.rs",
    "motor/src/shader.wgsl",
    "motor/src/modelo.rs",
    "motor/src/isla.rs",
    "motor/src/fisica.rs",
    "motor/src/escena.rs",
    "juego/Cargo.toml.txt",
    "juego/src/main.rs",
    "editor/Cargo.toml.txt",
    "editor/src/main.rs",
    "assets/isla.txt",
];

#[tauri::command(async)]
pub fn nuevo_proyecto(carpeta: String, nombre: String, plantilla: String) -> Res<String> {
    let valido = nombre.starts_with(|c: char| c.is_ascii_alphabetic())
        && nombre.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !valido {
        return Err("El nombre debe empezar con una letra y llevar solo letras sin acento, números, - y _".into());
    }
    let base = expandir(&carpeta);
    let destino = base.join(&nombre);
    if destino.exists() {
        return Err(format!("Ya existe {}", destino.display()));
    }
    fs::create_dir_all(&base).map_err(error)?;
    if plantilla == "juego" {
        for (ruta, texto) in JUEGO {
            let ruta = if *ruta == "gitignore.txt" { ".gitignore" } else { ruta.strip_suffix(".toml.txt").map_or(*ruta, |_| &ruta[..ruta.len() - 4]) };
            let archivo = destino.join(ruta);
            fs::create_dir_all(archivo.parent().unwrap()).map_err(error)?;
            fs::write(archivo, texto.replace("\r\n", "\n")).map_err(error)?;
        }
    } else {
        let salida = comando("cargo").current_dir(&base).args(["new", "--vcs", "none", &nombre]).output().map_err(error)?;
        if !salida.status.success() {
            return Err(String::from_utf8_lossy(&salida.stderr).trim().to_string());
        }
        fs::write(destino.join(".gitignore"), "/target\n").map_err(error)?;
    }
    // Sin Git instalado el proyecto igual sirve
    let _ = git(&destino, &["init", "-b", "main"]);
    Ok(destino.to_string_lossy().into_owned())
}
