// Terminal real: cada pestaña es un PTY (ConPTY) con un shell vivo; los bytes viajan sin tocar.
use crate::procesos::{en_path, error, terminar_arbol, Res};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{
    ipc::{Channel, InvokeResponseBody},
    State,
};

#[derive(Clone)]
struct Sesion {
    maestro: Arc<Mutex<Option<Box<dyn MasterPty + Send>>>>,
    entrada: Arc<Mutex<Box<dyn Write + Send>>>,
    pid: Option<u32>,
}

#[derive(Default)]
pub struct Terminales {
    sesiones: Arc<Mutex<HashMap<u32, Sesion>>>,
    siguiente: Mutex<u32>,
}

impl Terminales {
    /// Copia de la sesión: así un programa que no lee su entrada no bloquea a las demás
    fn sesion(&self, id: u32) -> Option<Sesion> {
        self.sesiones.lock().unwrap().get(&id).cloned()
    }

    pub fn detener_todo(&self) {
        let pids: Vec<_> = self.sesiones.lock().unwrap().values().filter_map(|s| s.pid).collect();
        pids.into_iter().for_each(terminar_arbol);
    }
}

fn tamano(filas: u16, columnas: u16) -> PtySize {
    PtySize { rows: filas.max(1), cols: columnas.max(2), pixel_width: 0, pixel_height: 0 }
}

/// Sin comando: PowerShell interactivo, con el perfil del usuario. Con comando (Jugar): corre y termina.
fn preparar(comando: Option<&str>) -> CommandBuilder {
    match comando {
        Some(comando) => {
            let mut c = CommandBuilder::new("cmd.exe");
            c.args(["/D", "/C"]);
            c.args(comando.split_whitespace());
            c
        }
        None => {
            let mut c = CommandBuilder::new(if en_path("pwsh.exe") { "pwsh.exe" } else { "powershell.exe" });
            c.arg("-NoLogo");
            c
        }
    }
}

/// `salida` recibe los bytes del programa y, al final, su código de salida como número.
#[tauri::command(async)]
pub fn term_abrir(
    comando: Option<String>,
    carpeta: String,
    filas: u16,
    columnas: u16,
    salida: Channel<InvokeResponseBody>,
    terminales: State<Terminales>,
) -> Res<u32> {
    let par = native_pty_system().openpty(tamano(filas, columnas)).map_err(error)?;
    let mut orden = preparar(comando.as_deref());
    orden.cwd(carpeta);
    orden.env("TERM", "xterm-256color");
    orden.env("COLORTERM", "truecolor");
    let mut hijo = par.slave.spawn_command(orden).map_err(error)?;
    drop(par.slave);

    let mut lector = par.master.try_clone_reader().map_err(error)?;
    let entrada = Arc::new(Mutex::new(par.master.take_writer().map_err(error)?));
    let maestro = Arc::new(Mutex::new(Some(par.master)));
    let id = {
        let mut n = terminales.siguiente.lock().unwrap();
        *n += 1;
        *n
    };
    let sesiones = terminales.sesiones.clone();
    sesiones.lock().unwrap().insert(id, Sesion { maestro: maestro.clone(), entrada, pid: hijo.process_id() });

    let bytes = salida.clone();
    let lectura = std::thread::spawn(move || {
        let mut buf = vec![0u8; 64 * 1024];
        while let Ok(n) = lector.read(&mut buf) {
            if n == 0 || bytes.send(InvokeResponseBody::Raw(buf[..n].to_vec())).is_err() {
                break;
            }
        }
    });
    std::thread::spawn(move || {
        let codigo = hijo.wait().map_or(1, |s| s.exit_code());
        // ConPTY no cierra la lectura solo: se le da tiempo de vaciarse y se suelta
        std::thread::sleep(Duration::from_millis(60));
        sesiones.lock().unwrap().remove(&id);
        maestro.lock().unwrap().take();
        let _ = lectura.join();
        let _ = salida.send(InvokeResponseBody::Json(codigo.to_string()));
    });
    Ok(id)
}

#[tauri::command(async)]
pub fn term_escribir(id: u32, datos: String, terminales: State<Terminales>) -> Res<()> {
    let Some(s) = terminales.sesion(id) else { return Ok(()) };
    let mut entrada = s.entrada.lock().unwrap();
    entrada.write_all(datos.as_bytes()).and_then(|_| entrada.flush()).map_err(error)
}

#[tauri::command(async)]
pub fn term_tamano(id: u32, filas: u16, columnas: u16, terminales: State<Terminales>) -> Res<()> {
    let Some(s) = terminales.sesion(id) else { return Ok(()) };
    let maestro = s.maestro.lock().unwrap();
    maestro.as_ref().map_or(Ok(()), |m| m.resize(tamano(filas, columnas)).map_err(error))
}

#[tauri::command(async)]
pub fn term_detener(id: u32, terminales: State<Terminales>) {
    if let Some(pid) = terminales.sesion(id).and_then(|s| s.pid) {
        terminar_arbol(pid);
    }
}
