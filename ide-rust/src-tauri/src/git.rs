// Git del sistema. Todo se limita a la carpeta del proyecto (`-- .`), aunque el repositorio sea más grande.
use crate::{
    procesos::{comando, error, Res},
    proyecto::{expandir, texto_de, Proyecto},
};
use serde::Serialize;
use std::path::Path;
use tauri::State;

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EstadoGit {
    es_repo: bool,
    rama: String,
    /// (ruta, "nuevo" | "modificado" | "borrado")
    cambios: Vec<(String, &'static str)>,
    /// (mensaje, hash corto)
    commits: Vec<(String, String)>,
}

pub fn git(carpeta: &Path, args: &[&str]) -> Res<String> {
    let salida = comando("git")
        .current_dir(carpeta)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .args(["-c", "core.quotepath=off"])
        .args(args)
        .output()
        .map_err(|e| format!("No se pudo ejecutar git: {e}"))?;
    if salida.status.success() {
        Ok(String::from_utf8_lossy(&salida.stdout).into_owned())
    } else {
        let (err, out) = (String::from_utf8_lossy(&salida.stderr), String::from_utf8_lossy(&salida.stdout));
        Err(if err.trim().is_empty() { out } else { err }.trim().to_string())
    }
}

fn leer_estado(porcelana: &str, prefijo: &str) -> Vec<(String, &'static str)> {
    porcelana
        .split('\0')
        .filter_map(|e| {
            let (marca, ruta) = (e.get(..2)?, e.get(3..)?);
            let tipo = if marca == "??" || marca.contains('A') {
                "nuevo"
            } else if marca.contains('D') {
                "borrado"
            } else {
                "modificado"
            };
            Some((ruta.strip_prefix(prefijo)?.to_string(), tipo))
        })
        .collect()
}

#[tauri::command(async)]
pub fn git_estado(proyecto: State<Proyecto>) -> Res<EstadoGit> {
    let raiz = proyecto.raiz()?;
    let Ok(prefijo) = git(&raiz, &["rev-parse", "--show-prefix"]) else {
        return Ok(EstadoGit::default());
    };
    // Tres consultas independientes, a la vez
    let (rama, estado, historial) = std::thread::scope(|s| {
        let rama = s.spawn(|| git(&raiz, &["symbolic-ref", "--short", "HEAD"]).or_else(|_| git(&raiz, &["rev-parse", "--short", "HEAD"])));
        let estado = s.spawn(|| git(&raiz, &["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", "."]));
        let historial = s.spawn(|| git(&raiz, &["log", "-n", "100", "--pretty=%h%x1f%s", "--", "."]));
        (rama.join().unwrap(), estado.join().unwrap(), historial.join().unwrap())
    });
    Ok(EstadoGit {
        es_repo: true,
        rama: rama.unwrap_or_default().trim().to_string(),
        cambios: leer_estado(&estado?, prefijo.trim()),
        // Un repositorio sin commits todavía no tiene historial
        commits: historial.unwrap_or_default().lines().filter_map(|l| l.split_once('\x1f')).map(|(h, m)| (m.into(), h.into())).collect(),
    })
}

/// Líneas ("add" | "del" | "", texto) de un archivo contra el último commit.
#[tauri::command(async)]
pub fn git_diff(ruta: String, proyecto: State<Proyecto>) -> Res<Vec<(&'static str, String)>> {
    let (raiz, archivo) = (proyecto.raiz()?, proyecto.ruta(&ruta)?);
    let seguido = git(&raiz, &["ls-files", "--error-unmatch", "--", &ruta]).is_ok();
    let con_commits = git(&raiz, &["rev-parse", "--verify", "HEAD"]).is_ok();
    if !con_commits || (!seguido && archivo.exists()) {
        return Ok(texto_de(&archivo)?.lines().take(2000).map(|l| ("add", format!("+ {l}"))).collect());
    }
    let diff = git(&raiz, &["diff", "--no-color", "--no-ext-diff", "--unified=2", "HEAD", "--", &ruta])?;
    Ok(diff
        .lines()
        .skip_while(|l| !l.starts_with("@@") && !l.starts_with("Binary"))
        .take(4000)
        .map(|l| match l.chars().next() {
            Some('+') => ("add", format!("+ {}", &l[1..])),
            Some('-') => ("del", format!("- {}", &l[1..])),
            Some(' ') => ("", format!("  {}", &l[1..])),
            _ => ("", l.to_string()),
        })
        .collect())
}

#[tauri::command(async)]
pub fn git_commit(mensaje: String, proyecto: State<Proyecto>) -> Res<()> {
    let raiz = proyecto.raiz()?;
    if git(&raiz, &["rev-parse", "--git-dir"]).is_err() {
        git(&raiz, &["init", "-b", "main"])?;
    }
    git(&raiz, &["add", "-A", "--", "."])?;
    git(&raiz, &["commit", "-m", &mensaje, "--", "."]).map(drop)
}

#[tauri::command(async)]
pub fn git_clonar(url: String, carpeta: String, nombre: String) -> Res<String> {
    if nombre.is_empty() || nombre.contains(['/', '\\', ':']) || nombre.starts_with('.') {
        return Err("No pude sacar el nombre del repositorio de esa URL".into());
    }
    let base = expandir(&carpeta);
    std::fs::create_dir_all(&base).map_err(error)?;
    let destino = base.join(&nombre);
    if destino.exists() {
        return Err(format!("Ya existe {}", destino.display()));
    }
    git(&base, &["clone", "--", &url, &nombre])?;
    Ok(destino.to_string_lossy().into_owned())
}

#[cfg(test)]
mod pruebas {
    use super::leer_estado;

    #[test]
    fn interpreta_el_estado() {
        let z = " M juego/src/main.rs\0?? juego/ñ nuevo.rs\0 D juego/x.rs\0A  juego/y.rs\0";
        let esperado = [("src/main.rs", "modificado"), ("ñ nuevo.rs", "nuevo"), ("x.rs", "borrado"), ("y.rs", "nuevo")];
        let obtenido = leer_estado(z, "juego/");
        assert_eq!(obtenido.iter().map(|(a, b)| (a.as_str(), *b)).collect::<Vec<_>>(), esperado);
    }
}
