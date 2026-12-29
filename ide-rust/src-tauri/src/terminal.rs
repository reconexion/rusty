// Terminal real: cada comando corre en un PTY (ConPTY) y su salida viaja en bytes crudos.
use crate::{
    procesos::{error, terminar_arbol, Res},
    proyecto::{expandir, Proyecto},
};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::{
    collections::HashMap,
    io::{Read, Write},
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{
    ipc::{Channel, InvokeResponseBody},
    State,
};

type Maestro = Arc<Mutex<Option<Box<dyn MasterPty + Send>>>>;

struct Sesion {
    maestro: Maestro,
    entrada: Box<dyn Write + Send>,
    pid: Option<u32>,
}

#[derive(Default)]
pub struct Terminales {
    sesiones: Arc<Mutex<HashMap<u32, Sesion>>>,
    siguiente: Mutex<u32>,
}

impl Terminales {
    pub fn detener_todo(&self) {
        let pids: Vec<_> = self.sesiones.lock().unwrap().values().filter_map(|s| s.pid).collect();
        pids.into_iter().for_each(terminar_arbol);
    }
}

fn tamano(filas: u16, columnas: u16) -> PtySize {
    PtySize { rows: filas.max(2), cols: columnas.max(20), pixel_width: 0, pixel_height: 0 }
}

/// cargo y git arrancan directo con cmd (más rápido); lo demás pasa por PowerShell.
fn preparar(comando: &str) -> CommandBuilder {
    let primera = comando.split_whitespace().next().unwrap_or("");
    let simple = !comando.contains(['$', ';', '|', '`', '\'', '"', '%', '^', '\n']);
    if simple && matches!(primera, "cargo" | "git" | "rustc" | "rustup" | "npm" | "node" | "python") {
        let mut c = CommandBuilder::new("cmd.exe");
        c.args(["/D", "/C"]);
        c.args(comando.split_whitespace());
        return c;
    }
    let mut c = CommandBuilder::new("powershell.exe");
    c.args(["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comando]);
    c
}

#[tauri::command(async)]
pub fn term_ejecutar(
    comando: String,
    carpeta: String,
    filas: u16,
    columnas: u16,
    salida: Channel<InvokeResponseBody>,
    fin: Channel<u32>,
    terminales: State<Terminales>,
) -> Res<u32> {
    let par = native_pty_system().openpty(tamano(filas, columnas)).map_err(error)?;
    let mut orden = preparar(&comando);
    orden.cwd(carpeta);
    orden.env("TERM", "xterm-256color");
    let mut hijo = par.slave.spawn_command(orden).map_err(error)?;
    drop(par.slave);

    let mut lector = par.master.try_clone_reader().map_err(error)?;
    let entrada = par.master.take_writer().map_err(error)?;
    let maestro: Maestro = Arc::new(Mutex::new(Some(par.master)));
    let id = {
        let mut n = terminales.siguiente.lock().unwrap();
        *n += 1;
        *n
    };
    let sesiones = terminales.sesiones.clone();
    sesiones.lock().unwrap().insert(id, Sesion { maestro: maestro.clone(), entrada, pid: hijo.process_id() });

    let lectura = std::thread::spawn(move || {
        let mut buf = vec![0u8; 64 * 1024];
        while let Ok(n) = lector.read(&mut buf) {
            if n == 0 || salida.send(InvokeResponseBody::Raw(buf[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    std::thread::spawn(move || {
        let codigo = hijo.wait().map_or(1, |s| s.exit_code());
        // ConPTY no cierra la lectura solo: se le da tiempo de vaciarse y se suelta
        std::thread::sleep(Duration::from_millis(60));
        maestro.lock().unwrap().take();
        sesiones.lock().unwrap().remove(&id);
        let _ = lectura.join();
        let _ = fin.send(codigo);
    });
    Ok(id)
}

#[tauri::command(async)]
pub fn term_escribir(id: u32, datos: String, terminales: State<Terminales>) -> Res<()> {
    match terminales.sesiones.lock().unwrap().get_mut(&id) {
        Some(s) => s.entrada.write_all(datos.as_bytes()).and_then(|_| s.entrada.flush()).map_err(error),
        None => Ok(()),
    }
}

#[tauri::command(async)]
pub fn term_tamano(id: u32, filas: u16, columnas: u16, terminales: State<Terminales>) -> Res<()> {
    if let Some(s) = terminales.sesiones.lock().unwrap().get(&id) {
        if let Some(m) = &*s.maestro.lock().unwrap() {
            m.resize(tamano(filas, columnas)).map_err(error)?;
        }
    }
    Ok(())
}

#[tauri::command(async)]
pub fn term_detener(id: u32, terminales: State<Terminales>) {
    let pid = terminales.sesiones.lock().unwrap().get(&id).and_then(|s| s.pid);
    if let Some(pid) = pid {
        terminar_arbol(pid);
    }
}

/// `cd`: devuelve (ruta completa, cómo mostrarla); "" es la raíz del proyecto.
#[tauri::command(async)]
pub fn term_carpeta(desde: String, destino: String, proyecto: State<Proyecto>) -> Res<(String, String)> {
    cambiar_carpeta(&proyecto.raiz()?, Path::new(&desde), &destino)
}

fn cambiar_carpeta(raiz: &Path, desde: &Path, destino: &str) -> Res<(String, String)> {
    let destino = destino.trim().trim_matches(['"', '\'']);
    let nueva = if destino.is_empty() { raiz.to_path_buf() } else { desde.join(expandir(destino)) };
    let nueva = nueva.canonicalize().map_err(|_| format!("No existe la carpeta {destino}"))?;
    if !nueva.is_dir() {
        return Err(format!("{destino} no es una carpeta"));
    }
    // canonicalize agrega \\?\ y varios programas no lo entienden
    let limpia = nueva.to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let mostrar = match nueva.strip_prefix(raiz.canonicalize().map_err(error)?) {
        Ok(rel) => rel.to_string_lossy().replace('\\', "/"),
        Err(_) => limpia.clone(),
    };
    Ok((limpia, mostrar))
}

/// Tab: carpetas y archivos que empiezan como lo escrito. Las carpetas terminan en "/".
#[tauri::command(async)]
pub fn term_completar(desde: String, parcial: String, solo_carpetas: bool) -> Vec<String> {
    completar(Path::new(&desde), &parcial, solo_carpetas)
}

fn completar(desde: &Path, parcial: &str, solo_carpetas: bool) -> Vec<String> {
    let parcial = parcial.replace('\\', "/");
    let (dentro, inicio) = parcial.rfind('/').map_or(("", parcial.as_str()), |i| parcial.split_at(i + 1));
    let inicio = inicio.to_lowercase();
    let mut lista: Vec<String> = std::fs::read_dir(desde.join(expandir(dentro)))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let nombre = e.file_name().to_string_lossy().into_owned();
            let carpeta = e.path().is_dir();
            let sirve = nombre.to_lowercase().starts_with(&inicio) && (carpeta || !solo_carpetas) && (!nombre.starts_with('.') || inicio.starts_with('.'));
            sirve.then(|| format!("{dentro}{nombre}{}", if carpeta { "/" } else { "" }))
        })
        .collect();
    lista.sort_by_key(|n| n.to_lowercase());
    lista.truncate(60);
    lista
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn cd_y_tab() {
        let raiz = std::env::temp_dir().join(format!("rusty-term-{}", std::process::id()));
        std::fs::create_dir_all(raiz.join("juego/src")).unwrap();
        std::fs::write(raiz.join("juego/jugador.rs"), "").unwrap();
        let (src, mostrar) = cambiar_carpeta(&raiz, &raiz, "juego/src").unwrap();
        assert_eq!(mostrar, "juego/src");
        assert_eq!(cambiar_carpeta(&raiz, Path::new(&src), "..").unwrap().1, "juego");
        assert_eq!(cambiar_carpeta(&raiz, Path::new(&src), "").unwrap().1, "");
        assert!(cambiar_carpeta(&raiz, &raiz, "nada").is_err());
        assert_eq!(completar(&raiz, "JU", false), ["juego/"]);
        assert_eq!(completar(&raiz, "juego/", false), ["juego/jugador.rs", "juego/src/"]);
        assert_eq!(completar(&raiz, "juego\\", true), ["juego/src/"]);
        std::fs::remove_dir_all(&raiz).unwrap();
    }
}
