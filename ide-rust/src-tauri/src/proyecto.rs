// Carpeta abierta: árbol, lectura, escritura y vigilancia de cambios.
use crate::procesos::{error, Res};
use ignore::WalkBuilder;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    path::{Component, Path, PathBuf},
    sync::{mpsc, Mutex, RwLock},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, State};

const MAX_TEXTO: u64 = 8 * 1024 * 1024;
const MAX_ARBOL: usize = 30_000;

#[derive(Default)]
pub struct Proyecto {
    raiz: RwLock<Option<PathBuf>>,
    vigia: Mutex<Option<RecommendedWatcher>>,
}

impl Proyecto {
    pub fn raiz(&self) -> Res<PathBuf> {
        self.raiz.read().unwrap().clone().ok_or_else(|| "No hay un proyecto abierto".into())
    }
    /// Convierte una ruta relativa del frontend en una ruta real, sin dejar salir de la carpeta.
    pub fn ruta(&self, relativa: &str) -> Res<PathBuf> {
        let rel = Path::new(relativa);
        if relativa.is_empty() || !rel.components().all(|c| matches!(c, Component::Normal(_))) {
            return Err(format!("Ruta no válida: {relativa}"));
        }
        Ok(self.raiz()?.join(rel))
    }
}

/// (ruta relativa, nivel, "d" si es carpeta)
type Nodo = (String, usize, &'static str);

#[derive(Serialize)]
pub struct Abierto {
    nombre: String,
    raiz: String,
    arbol: Vec<Nodo>,
}

fn ignorada(nombre: &str) -> bool {
    matches!(nombre, ".git" | "target" | "node_modules")
}

/// Recorrido común: respeta .gitignore y se salta target, .git y node_modules.
pub fn recorrer(raiz: &Path) -> WalkBuilder {
    let mut w = WalkBuilder::new(raiz);
    w.hidden(false).parents(false).require_git(false).filter_entry(|e| {
        e.depth() == 0 || !ignorada(&e.file_name().to_string_lossy())
    });
    w
}

pub fn relativa(raiz: &Path, ruta: &Path) -> Option<String> {
    Some(ruta.strip_prefix(raiz).ok()?.to_string_lossy().replace('\\', "/"))
}

fn arbol(raiz: &Path) -> Vec<Nodo> {
    let mut hijos: HashMap<String, Vec<(bool, String, String)>> = HashMap::new();
    for e in recorrer(raiz).build().flatten().filter(|e| e.depth() > 0).take(MAX_ARBOL) {
        let Some(rel) = relativa(raiz, e.path()) else { continue };
        let archivo = !e.file_type().is_some_and(|t| t.is_dir());
        let padre = rel.rsplit_once('/').map_or("", |p| p.0).to_string();
        hijos.entry(padre).or_default().push((archivo, rel.to_lowercase(), rel));
    }
    for lista in hijos.values_mut() {
        lista.sort_unstable();
    }
    fn bajar(padre: &str, nivel: usize, hijos: &HashMap<String, Vec<(bool, String, String)>>, out: &mut Vec<Nodo>) {
        for (archivo, _, rel) in hijos.get(padre).into_iter().flatten() {
            out.push((rel.clone(), nivel, if *archivo { "" } else { "d" }));
            if !archivo {
                bajar(rel, nivel + 1, hijos, out);
            }
        }
    }
    let mut out = vec![];
    bajar("", 0, &hijos, &mut out);
    out
}

/// "~/Proyectos" → "C:\Users\...\Proyectos"
pub fn expandir(ruta: &str) -> PathBuf {
    let ruta = ruta.trim();
    match (ruta.strip_prefix('~'), std::env::var_os("USERPROFILE")) {
        (Some(resto), Some(casa)) => PathBuf::from(casa).join(resto.trim_start_matches(['/', '\\'])),
        _ => PathBuf::from(ruta),
    }
}

#[tauri::command(async)]
pub fn carpeta_proyectos() -> String {
    expandir("~/Proyectos").to_string_lossy().into_owned()
}

#[tauri::command(async)]
pub fn abrir_proyecto(ruta: String, app: AppHandle, proyecto: State<Proyecto>) -> Res<Abierto> {
    let raiz = expandir(&ruta);
    if !raiz.is_dir() {
        return Err(format!("No existe la carpeta {}", raiz.display()));
    }
    *proyecto.vigia.lock().unwrap() = None;
    *proyecto.raiz.write().unwrap() = Some(raiz.clone());
    *proyecto.vigia.lock().unwrap() = vigilar(raiz.clone(), app).ok();
    Ok(Abierto {
        nombre: raiz.file_name().map_or_else(|| raiz.display().to_string(), |n| n.to_string_lossy().into_owned()),
        raiz: raiz.to_string_lossy().into_owned(),
        arbol: arbol(&raiz),
    })
}

#[tauri::command(async)]
pub fn leer_arbol(proyecto: State<Proyecto>) -> Res<Vec<Nodo>> {
    Ok(arbol(&proyecto.raiz()?))
}

/// Junta ráfagas de cambios y avisa al frontend una sola vez.
fn vigilar(raiz: PathBuf, app: AppHandle) -> notify::Result<RecommendedWatcher> {
    let (tx, rx) = mpsc::channel::<PathBuf>();
    let mut vigia = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        if let Ok(e) = e {
            if !e.kind.is_access() {
                e.paths.into_iter().for_each(|p| drop(tx.send(p)));
            }
        }
    })?;
    vigia.watch(&raiz, RecursiveMode::Recursive)?;
    std::thread::spawn(move || {
        while let Ok(primera) = rx.recv() {
            let mut rutas = BTreeSet::new();
            let mut anotar = |p: PathBuf| {
                let Some(rel) = relativa(&raiz, &p) else { return };
                let interna = rel.split('/').any(ignorada);
                let de_git = rel == ".git/HEAD" || rel == ".git/index" || rel.starts_with(".git/refs/heads");
                if (!interna || de_git) && !rel.ends_with(".lock") {
                    rutas.insert(rel);
                }
            };
            anotar(primera);
            let inicio = Instant::now();
            while inicio.elapsed() < Duration::from_millis(800) {
                match rx.recv_timeout(Duration::from_millis(120)) {
                    Ok(p) => anotar(p),
                    Err(_) => break,
                }
            }
            if !rutas.is_empty() {
                let _ = app.emit("cambio-disco", rutas);
            }
        }
    });
    Ok(vigia)
}

pub fn texto_de(ruta: &Path) -> Res<String> {
    if fs::metadata(ruta).map_err(error)?.len() > MAX_TEXTO {
        return Err("El archivo es demasiado grande para el editor".into());
    }
    let texto = String::from_utf8(fs::read(ruta).map_err(error)?).map_err(|_| "No es un archivo de texto UTF-8")?;
    if texto.contains('\0') {
        return Err("Es un archivo binario".into());
    }
    Ok(texto)
}

#[tauri::command(async)]
pub fn leer_texto(ruta: String, proyecto: State<Proyecto>) -> Res<String> {
    Ok(texto_de(&proyecto.ruta(&ruta)?)?.replace("\r\n", "\n"))
}

#[tauri::command(async)]
pub fn leer_binario(ruta: String, proyecto: State<Proyecto>) -> Res<tauri::ipc::Response> {
    fs::read(proyecto.ruta(&ruta)?).map(tauri::ipc::Response::new).map_err(error)
}

/// Conserva los saltos de línea de Windows si el archivo ya los usaba.
#[tauri::command(async)]
pub fn guardar_texto(ruta: String, texto: String, proyecto: State<Proyecto>) -> Res<()> {
    let destino = proyecto.ruta(&ruta)?;
    if let Some(padre) = destino.parent() {
        fs::create_dir_all(padre).map_err(error)?;
    }
    let crlf = fs::read(&destino).is_ok_and(|b| b.windows(2).any(|w| w == b"\r\n"));
    let texto = if crlf { texto.replace('\n', "\r\n") } else { texto };
    // Se escribe aparte y se reemplaza: un corte de luz no deja el archivo a medias
    let mut temporal = destino.clone().into_os_string();
    temporal.push(".rusty.lock");
    fs::write(&temporal, texto).map_err(error)?;
    fs::rename(&temporal, &destino).map_err(|e| {
        let _ = fs::remove_file(&temporal);
        error(e)
    })
}

#[tauri::command(async)]
pub fn crear_archivo(ruta: String, proyecto: State<Proyecto>) -> Res<()> {
    let destino = proyecto.ruta(&ruta)?;
    if let Some(padre) = destino.parent() {
        fs::create_dir_all(padre).map_err(error)?;
    }
    fs::File::create_new(destino).map(drop).map_err(error)
}

#[tauri::command(async)]
pub fn renombrar_archivo(de: String, a: String, proyecto: State<Proyecto>) -> Res<()> {
    let (de, a) = (proyecto.ruta(&de)?, proyecto.ruta(&a)?);
    // En Windows cambiar solo mayúsculas apunta al mismo archivo, y eso sí se permite
    if a.exists() && a.to_string_lossy().to_lowercase() != de.to_string_lossy().to_lowercase() {
        return Err("Ya existe un archivo con ese nombre".into());
    }
    fs::rename(de, a).map_err(error)
}

#[tauri::command(async)]
pub fn borrar_archivo(ruta: String, proyecto: State<Proyecto>) -> Res<()> {
    fs::remove_file(proyecto.ruta(&ruta)?).map_err(error)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn no_deja_salir_del_proyecto() {
        let p = Proyecto::default();
        *p.raiz.write().unwrap() = Some(PathBuf::from("C:\\juego"));
        assert!(p.ruta("src/main.rs").is_ok());
        for mala in ["", "../otro", "src/../../x", "C:\\Windows\\a", "/etc/x", "\\\\pc\\x"] {
            assert!(p.ruta(mala).is_err(), "{mala}");
        }
    }

    #[test]
    fn arbol_ordena_carpetas_primero_y_respeta_gitignore() {
        let raiz = std::env::temp_dir().join(format!("rusty-arbol-{}", std::process::id()));
        fs::create_dir_all(raiz.join("juego/src")).unwrap();
        fs::create_dir_all(raiz.join("target/debug")).unwrap();
        fs::write(raiz.join(".gitignore"), "secreto.txt").unwrap();
        for f in ["Cargo.toml", "secreto.txt", "juego/src/main.rs", "juego/Cargo.toml"] {
            fs::write(raiz.join(f), "").unwrap();
        }
        let nombres: Vec<_> = arbol(&raiz).into_iter().map(|n| n.0).collect();
        fs::remove_dir_all(&raiz).unwrap();
        assert_eq!(nombres, ["juego", "juego/src", "juego/src/main.rs", "juego/Cargo.toml", ".gitignore", "Cargo.toml"]);
    }
}
