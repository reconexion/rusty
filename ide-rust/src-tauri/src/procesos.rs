// Utilidades para lanzar programas sin abrir ventanas de consola.
use std::{env, ffi::OsStr, path::PathBuf, process::Command};

pub type Res<T> = Result<T, String>;

pub fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

pub fn comando(programa: impl AsRef<OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(programa);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

/// Carpeta del PATH donde está un programa
pub fn carpeta_de(programa: &str) -> Option<PathBuf> {
    env::split_paths(&env::var_os("PATH")?).find(|d| d.join(programa).is_file())
}

pub fn en_path(programa: &str) -> bool {
    carpeta_de(programa).is_some()
}

/// Agrega Cargo y MinGW al PATH del IDE aunque Windows todavía no haya refrescado el entorno.
pub fn preparar_path() {
    let mut extra: Vec<PathBuf> = vec![];
    if let Some(casa) = env::var_os("USERPROFILE").map(PathBuf::from) {
        if !en_path("cargo.exe") {
            extra.push(casa.join(".cargo").join("bin"));
        }
    }
    if !en_path("gcc.exe") {
        if let Some(local) = env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            let paquetes = local.join("Microsoft").join("WinGet").join("Packages");
            for p in std::fs::read_dir(paquetes).into_iter().flatten().flatten() {
                if p.file_name().to_string_lossy().starts_with("BrechtSanders.WinLibs") {
                    extra.push(p.path().join("mingw64").join("bin"));
                }
            }
        }
    }
    if extra.is_empty() {
        return;
    }
    if let Some(actual) = env::var_os("PATH") {
        extra.extend(env::split_paths(&actual));
    }
    if let Ok(nuevo) = env::join_paths(extra) {
        env::set_var("PATH", nuevo);
    }
}

/// "Ignorar Ctrl+C" se hereda de quien abrió el IDE y pasaría a todo lo que corra en la terminal: se quita.
pub fn permitir_ctrl_c() {
    #[cfg(windows)]
    {
        #[link(name = "kernel32")]
        extern "system" {
            fn SetConsoleCtrlHandler(rutina: *const std::ffi::c_void, agregar: i32) -> i32;
        }
        // SAFETY: rutina nula con 0 solo restablece el manejo normal de Ctrl+C del proceso
        unsafe { SetConsoleCtrlHandler(std::ptr::null(), 0) };
    }
}

/// Termina un proceso y todos sus hijos (cargo run → juego).
pub fn terminar_arbol(pid: u32) {
    let _ = comando("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).output();
}
