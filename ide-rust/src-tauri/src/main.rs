// Rusty: todo lo que toca el sistema (disco, Git, procesos) vive aquí, en Rust.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod buscar;
mod git;
mod plantilla;
mod procesos;
mod proyecto;
mod protocolo;
mod terminal;

fn main() {
    procesos::preparar_path();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(proyecto::Proyecto::default())
        .manage(terminal::Terminales::default())
        .manage(protocolo::Servidores::default())
        .invoke_handler(tauri::generate_handler![
            proyecto::abrir_proyecto,
            proyecto::leer_arbol,
            proyecto::leer_texto,
            proyecto::leer_binario,
            proyecto::guardar_texto,
            proyecto::crear_archivo,
            proyecto::renombrar_archivo,
            proyecto::borrar_archivo,
            proyecto::carpeta_proyectos,
            plantilla::nuevo_proyecto,
            buscar::buscar_texto,
            buscar::buscar_pendientes,
            git::git_estado,
            git::git_diff,
            git::git_commit,
            git::git_clonar,
            terminal::term_ejecutar,
            terminal::term_escribir,
            terminal::term_tamano,
            terminal::term_detener,
            terminal::term_carpeta,
            terminal::term_completar,
            protocolo::servidor_iniciar,
            protocolo::servidor_enviar,
            protocolo::servidor_cerrar,
            protocolo::compilar_para_depurar,
        ])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar Rusty")
        .run(|app, evento| {
            // Al salir no deben quedar juegos, terminales ni rust-analyzer vivos
            if let tauri::RunEvent::Exit = evento {
                use tauri::Manager;
                app.state::<terminal::Terminales>().detener_todo();
                app.state::<protocolo::Servidores>().cerrar_todo();
            }
        });
}
