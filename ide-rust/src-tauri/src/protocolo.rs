// rust-analyzer (LSP) y depurador (DAP): los dos hablan JSON con cabecera Content-Length.
use crate::{
    procesos::{carpeta_de, comando, en_path, error, terminar_arbol, Res},
    proyecto::Proyecto,
};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::Path,
    process::{ChildStdin, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{
    ipc::{Channel, InvokeResponseBody},
    State,
};

struct Servidor {
    entrada: ChildStdin,
    pid: u32,
}

#[derive(Default)]
pub struct Servidores {
    activos: Arc<Mutex<HashMap<u32, Servidor>>>,
}

impl Servidores {
    pub fn cerrar_todo(&self) {
        let activos = std::mem::take(&mut *self.activos.lock().unwrap());
        activos.into_values().for_each(|s| terminar_arbol(s.pid));
    }
}

fn leer_mensaje(r: &mut impl BufRead) -> Option<String> {
    let mut largo = None;
    loop {
        let mut linea = String::new();
        if r.read_line(&mut linea).ok()? == 0 {
            return None;
        }
        let linea = linea.trim();
        if linea.is_empty() {
            if largo.is_some() {
                break;
            }
        } else if let Some((clave, valor)) = linea.split_once(':') {
            if clave.eq_ignore_ascii_case("content-length") {
                largo = valor.trim().parse::<usize>().ok();
            }
        }
    }
    let mut cuerpo = vec![0; largo?];
    r.read_exact(&mut cuerpo).ok()?;
    String::from_utf8(cuerpo).ok()
}

/// Carpeta de rustc con los formatos para depuradores, según el toolchain del proyecto
fn formatos_rust(raiz: &Path) -> Option<String> {
    let salida = comando("rustc").args(["--print", "sysroot"]).current_dir(raiz).output().ok()?;
    let etc = Path::new(String::from_utf8(salida.stdout).ok()?.trim()).join("lib/rustlib/etc");
    etc.is_dir().then(|| etc.to_string_lossy().replace('\\', "/"))
}

#[tauri::command(async)]
pub fn servidor_iniciar(
    tipo: String,
    mensajes: Channel<InvokeResponseBody>,
    proyecto: State<Proyecto>,
    servidores: State<Servidores>,
) -> Res<u32> {
    let mut orden = match tipo.as_str() {
        "lsp" => comando("rust-analyzer"),
        "dap" if en_path("gdb.exe") => {
            let mut c = comando("gdb");
            // Consola aparte: lo que imprima el programa no se mezcla con el protocolo
            c.args(["-q", "-iex", "set new-console on"]);
            // Formatos de Rust para gdb: String, Vec, Option… se leen como texto y listas (igual que rust-gdb)
            if let Some(etc) = formatos_rust(&proyecto.raiz()?) {
                // En Windows el .exe no lleva la marca que los carga solos
                c.arg("-iex").arg(format!("source {etc}/gdb_load_rust_pretty_printers.py")).env("PYTHONPATH", &etc);
            }
            c.args(["-i", "dap"]);
            // El Python que trae gdb en WinLibs no encuentra solo sus módulos
            if let Some(casa) = carpeta_de("gdb.exe").and_then(|d| Some(d.parent()?.to_path_buf())) {
                let con_python = std::fs::read_dir(casa.join("lib")).into_iter().flatten().flatten().any(|e| e.file_name().to_string_lossy().starts_with("python3"));
                if con_python {
                    c.env("PYTHONHOME", casa);
                }
            }
            c
        }
        "dap" => return Err("Falta gdb para depurar (viene con MinGW / WinLibs)".into()),
        _ => return Err("Servidor desconocido".into()),
    };
    let mut hijo = orden
        .current_dir(proyecto.raiz()?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("No se pudo iniciar el servidor {tipo}: {e}"))?;
    let id = hijo.id();
    let (entrada, salida) = (hijo.stdin.take().unwrap(), hijo.stdout.take().unwrap());
    servidores.activos.lock().unwrap().insert(id, Servidor { entrada, pid: id });
    let activos = servidores.activos.clone();
    std::thread::spawn(move || {
        let mut r = BufReader::with_capacity(64 * 1024, salida);
        while let Some(m) = leer_mensaje(&mut r) {
            if mensajes.send(InvokeResponseBody::Json(m)).is_err() {
                break;
            }
        }
        activos.lock().unwrap().remove(&id);
        let _ = hijo.kill();
        let _ = hijo.wait();
        let _ = mensajes.send(InvokeResponseBody::Json("null".into())); // aviso de cierre
    });
    Ok(id)
}

#[tauri::command(async)]
pub fn servidor_enviar(id: u32, mensaje: String, servidores: State<Servidores>) -> Res<()> {
    let mut activos = servidores.activos.lock().unwrap();
    let s = activos.get_mut(&id).ok_or("El servidor ya se cerró")?;
    write!(s.entrada, "Content-Length: {}\r\n\r\n{}", mensaje.len(), mensaje).and_then(|_| s.entrada.flush()).map_err(error)
}

#[tauri::command(async)]
pub fn servidor_cerrar(id: u32, servidores: State<Servidores>) {
    let quitado = servidores.activos.lock().unwrap().remove(&id);
    if let Some(s) = quitado {
        terminar_arbol(s.pid);
    }
}

/// Compila y devuelve la ruta del ejecutable; el progreso de cargo va por `avance`.
#[tauri::command(async)]
pub fn compilar_para_depurar(paquete: Option<String>, avance: Channel<String>, proyecto: State<Proyecto>) -> Res<String> {
    let mut orden = comando("cargo");
    orden.args(["build", "--message-format=json-render-diagnostics"]);
    if let Some(p) = &paquete {
        orden.args(["-p", p]);
    }
    let mut hijo = orden
        .current_dir(proyecto.raiz()?)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("No se pudo ejecutar cargo: {e}"))?;
    let errores = BufReader::new(hijo.stderr.take().unwrap());
    let hilo = std::thread::spawn(move || errores.lines().map_while(Result::ok).for_each(|l| drop(avance.send(l))));
    let mut ejecutable = None;
    for l in BufReader::new(hijo.stdout.take().unwrap()).lines().map_while(Result::ok) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&l) {
            if let Some(e) = v["executable"].as_str() {
                ejecutable = Some(e.to_string());
            }
        }
    }
    let _ = hilo.join();
    if !hijo.wait().map_err(error)?.success() {
        return Err("No compiló: corrige los errores antes de depurar".into());
    }
    ejecutable.ok_or_else(|| "El proyecto no tiene un programa ejecutable".into())
}

#[cfg(test)]
mod pruebas {
    use super::leer_mensaje;

    #[test]
    fn separa_mensajes() {
        let mut r = "Content-Length: 4\r\n\r\n\"ñ\"content-length:2\r\nX: y\r\n\r\n{}".as_bytes();
        assert_eq!(leer_mensaje(&mut r).as_deref(), Some("\"ñ\""));
        assert_eq!(leer_mensaje(&mut r).as_deref(), Some("{}"));
        assert_eq!(leer_mensaje(&mut r), None);
    }
}
