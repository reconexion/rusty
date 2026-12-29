// Búsqueda en todo el proyecto, en paralelo con todos los núcleos.
use crate::{
    procesos::Res,
    proyecto::{recorrer, relativa, Proyecto},
};
use ignore::WalkState;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};
use tauri::State;

/// (ruta, línea desde 0, texto)
type Hallazgo = (String, usize, String);

fn barrer(proyecto: &Proyecto, maximo: usize, probar: impl Fn(&str) -> Option<String> + Sync) -> Res<Vec<Hallazgo>> {
    let raiz = proyecto.raiz()?;
    let (salida, cuenta) = (Mutex::new(vec![]), AtomicUsize::new(0));
    recorrer(&raiz).max_filesize(Some(1024 * 1024)).build_parallel().run(|| {
        Box::new(|entrada| {
            if cuenta.load(Ordering::Relaxed) >= maximo {
                return WalkState::Quit;
            }
            let Ok(e) = entrada else { return WalkState::Continue };
            if !e.file_type().is_some_and(|t| t.is_file()) {
                return WalkState::Continue;
            }
            let Some(texto) = std::fs::read(e.path()).ok().filter(|b| !b.contains(&0)).and_then(|b| String::from_utf8(b).ok()) else {
                return WalkState::Continue;
            };
            let hallados: Vec<_> = texto.lines().enumerate().filter_map(|(i, l)| Some((i, probar(l)?))).take(maximo).collect();
            if let (false, Some(rel)) = (hallados.is_empty(), relativa(&raiz, e.path())) {
                cuenta.fetch_add(hallados.len(), Ordering::Relaxed);
                salida.lock().unwrap().extend(hallados.into_iter().map(|(i, t)| (rel.clone(), i, t)));
            }
            WalkState::Continue
        })
    });
    let mut salida = salida.into_inner().unwrap();
    salida.sort_unstable();
    salida.truncate(maximo);
    Ok(salida)
}

#[tauri::command(async)]
pub fn buscar_texto(texto: String, proyecto: State<Proyecto>) -> Res<Vec<Hallazgo>> {
    let aguja = texto.to_lowercase();
    if aguja.is_empty() {
        return Ok(vec![]);
    }
    barrer(&proyecto, 100, |l| l.to_lowercase().contains(&aguja).then(|| l.trim().chars().take(200).collect()))
}

/// Texto después de `// TODO`, o None si la línea no tiene uno.
fn pendiente(linea: &str) -> Option<String> {
    linea.match_indices("//").find_map(|(i, _)| {
        let resto = linea[i..].trim_start_matches('/').trim_start();
        let (marca, nota) = (resto.get(..4)?, resto.get(4..)?);
        let suelta = !nota.starts_with(|c: char| c.is_alphanumeric() || c == '_');
        (marca.eq_ignore_ascii_case("todo") && suelta).then(|| nota.trim_start_matches(':').trim().to_string())
    })
}

#[tauri::command(async)]
pub fn buscar_pendientes(proyecto: State<Proyecto>) -> Res<Vec<Hallazgo>> {
    barrer(&proyecto, 500, pendiente)
}

#[cfg(test)]
mod pruebas {
    use super::pendiente;

    #[test]
    fn reconoce_pendientes() {
        assert_eq!(pendiente("let a = 1; // TODO: frenos"), Some("frenos".into()));
        assert_eq!(pendiente("//todo"), Some("".into()));
        assert_eq!(pendiente("// Todos los autos"), None);
        assert_eq!(pendiente("ver https://x.mx // TODO ñandú"), Some("ñandú".into()));
        assert_eq!(pendiente("// años"), None);
    }
}
