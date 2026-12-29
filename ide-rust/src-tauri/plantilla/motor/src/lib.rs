//! Motor de Rusty: ventana, entrada, dibujo 3D, física básica, isla y escenas.
pub mod escena;
pub mod fisica;
pub mod isla;
pub mod malla;
pub mod modelo;
mod render;

pub use glam::{vec3, Mat4, Quat, Vec3};
pub use malla::Malla;
pub use modelo::Modelo;

use render::{Pieza, Render};
use std::{collections::HashSet, path::PathBuf, sync::Arc, time::Instant};
use winit::{
    application::ApplicationHandler,
    event::{DeviceEvent, DeviceId, ElementState, MouseButton, WindowEvent},
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    keyboard::{Key, KeyCode, NamedKey, PhysicalKey},
    window::{CursorGrabMode, Window, WindowId},
};

/// Busca un archivo de `assets/` desde la carpeta actual o las de arriba.
pub fn asset(ruta: &str) -> Option<PathBuf> {
    let aqui = std::env::current_dir().ok()?;
    aqui.ancestors().map(|d| d.join("assets").join(ruta)).find(|p| p.is_file())
}

#[derive(Clone, Copy)]
pub struct Camara {
    pub ojo: Vec3,
    pub objetivo: Vec3,
    /// Apertura vertical en grados
    pub apertura: f32,
}

/// Lo que recibe tu función en cada cuadro.
pub struct Marco {
    /// Segundos desde el cuadro anterior
    pub dt: f32,
    /// Segundos desde que arrancó
    pub tiempo: f32,
    pub camara: Camara,
    /// Movimiento del ratón (o arrastre) desde el cuadro anterior
    pub raton: (f32, f32),
    pub rueda: f32,
    teclas: HashSet<String>,
    nuevas: HashSet<String>,
    piezas: Vec<Pieza>,
    titulo: Option<String>,
    capturar: Option<bool>,
    salir: bool,
}

impl Marco {
    /// ¿Está apretada? Letras ("W"), "Espacio", "Shift", "Enter", "Arriba", "Clic"…
    pub fn tecla(&self, nombre: &str) -> bool {
        self.teclas.contains(&nombre.to_uppercase())
    }
    /// ¿Se apretó justo en este cuadro?
    pub fn tecla_nueva(&self, nombre: &str) -> bool {
        self.nuevas.contains(&nombre.to_uppercase())
    }
    pub fn dibujar(&mut self, modelo: &Modelo) {
        modelo.piezas(self.tiempo, &mut self.piezas);
    }
    pub fn dibujar_malla(&mut self, malla: &Arc<Malla>, transformacion: Mat4, color: [f32; 3]) {
        self.piezas.push(Pieza { malla: malla.clone(), transformacion, color: [color[0], color[1], color[2], 1.0], agua: false });
    }
    pub fn dibujar_agua(&mut self, malla: &Arc<Malla>, transformacion: Mat4, color: [f32; 4]) {
        self.piezas.push(Pieza { malla: malla.clone(), transformacion, color, agua: true });
    }
    pub fn titulo(&mut self, texto: impl Into<String>) {
        self.titulo = Some(texto.into());
    }
    /// Oculta el cursor y lo deja dentro de la ventana
    pub fn capturar_raton(&mut self, si: bool) {
        self.capturar = Some(si);
    }
    pub fn salir(&mut self) {
        self.salir = true;
    }
}

pub struct Juego {
    titulo: String,
    ancho: u32,
    alto: u32,
}

impl Juego {
    pub fn nuevo(titulo: &str, ancho: u32, alto: u32) -> Self {
        Self { titulo: titulo.into(), ancho, alto }
    }

    /// Abre la ventana y llama a `cuadro` hasta que se cierre.
    pub fn correr(self, cuadro: impl FnMut(&mut Marco) + 'static) {
        let bucle = EventLoop::new().expect("no se pudo abrir la ventana");
        bucle.set_control_flow(ControlFlow::Poll);
        let mut app = App {
            juego: self,
            cuadro: Box::new(cuadro),
            ventana: None,
            inicio: Instant::now(),
            anterior: Instant::now(),
            marco: Marco {
                dt: 0.0,
                tiempo: 0.0,
                camara: Camara { ojo: vec3(0.0, 5.0, 10.0), objetivo: Vec3::ZERO, apertura: 60.0 },
                raton: (0.0, 0.0),
                rueda: 0.0,
                teclas: HashSet::new(),
                nuevas: HashSet::new(),
                piezas: vec![],
                titulo: None,
                capturar: None,
                salir: false,
            },
        };
        bucle.run_app(&mut app).expect("la ventana se cerró con un error");
    }
}

struct App {
    juego: Juego,
    cuadro: Box<dyn FnMut(&mut Marco)>,
    ventana: Option<(Arc<Window>, Render)>,
    inicio: Instant,
    anterior: Instant,
    marco: Marco,
}

fn nombre_tecla(fisica: PhysicalKey, logica: &Key) -> Option<String> {
    // Las letras van por posición física para que soltarlas con Shift también cuente
    if let PhysicalKey::Code(c) = fisica {
        let texto = format!("{c:?}");
        if let Some(x) = texto.strip_prefix("Key").or(texto.strip_prefix("Digit")) {
            return Some(x.to_string());
        }
        if matches!(c, KeyCode::Space) {
            return Some("ESPACIO".into());
        }
    }
    let nombre = match logica {
        Key::Named(NamedKey::Shift) => "SHIFT",
        Key::Named(NamedKey::Control) => "CTRL",
        Key::Named(NamedKey::Enter) => "ENTER",
        Key::Named(NamedKey::Escape) => "ESC",
        Key::Named(NamedKey::Tab) => "TAB",
        Key::Named(NamedKey::ArrowUp) => "ARRIBA",
        Key::Named(NamedKey::ArrowDown) => "ABAJO",
        Key::Named(NamedKey::ArrowLeft) => "IZQUIERDA",
        Key::Named(NamedKey::ArrowRight) => "DERECHA",
        Key::Character(c) => return Some(c.to_uppercase()),
        _ => return None,
    };
    Some(nombre.into())
}

impl App {
    fn pulsar(&mut self, nombre: String, abajo: bool) {
        if !abajo {
            self.marco.teclas.remove(&nombre);
        } else if self.marco.teclas.insert(nombre.clone()) {
            self.marco.nuevas.insert(nombre);
        }
    }

    fn pintar(&mut self, bucle: &ActiveEventLoop) {
        let Some((ventana, render)) = &mut self.ventana else { return };
        let ahora = Instant::now();
        let m = &mut self.marco;
        m.dt = (ahora - self.anterior).as_secs_f32().min(0.05);
        m.tiempo = (ahora - self.inicio).as_secs_f32();
        self.anterior = ahora;
        m.piezas.clear();
        (self.cuadro)(m);
        m.nuevas.clear();
        m.raton = (0.0, 0.0);
        m.rueda = 0.0;
        if let Some(t) = m.titulo.take() {
            ventana.set_title(&t);
        }
        if let Some(si) = m.capturar.take() {
            let modo = if si { CursorGrabMode::Confined } else { CursorGrabMode::None };
            let _ = ventana.set_cursor_grab(modo);
            ventana.set_cursor_visible(!si);
        }
        render.pintar(&m.piezas, &m.camara, m.tiempo);
        if m.salir {
            bucle.exit();
        }
        ventana.request_redraw();
    }
}

impl ApplicationHandler for App {
    fn resumed(&mut self, bucle: &ActiveEventLoop) {
        if self.ventana.is_some() {
            return;
        }
        let atributos = Window::default_attributes()
            .with_title(&self.juego.titulo)
            .with_inner_size(winit::dpi::LogicalSize::new(self.juego.ancho, self.juego.alto));
        let ventana = Arc::new(bucle.create_window(atributos).expect("no se pudo crear la ventana"));
        let render = pollster::block_on(Render::nuevo(ventana.clone()));
        ventana.request_redraw();
        self.anterior = Instant::now();
        self.ventana = Some((ventana, render));
    }

    fn window_event(&mut self, bucle: &ActiveEventLoop, _: WindowId, evento: WindowEvent) {
        match evento {
            WindowEvent::CloseRequested => bucle.exit(),
            WindowEvent::Resized(t) => {
                if let Some((_, r)) = &mut self.ventana {
                    r.tamano(t.width, t.height);
                }
            }
            WindowEvent::Focused(false) => self.marco.teclas.clear(),
            WindowEvent::KeyboardInput { event, .. } => {
                if let Some(n) = nombre_tecla(event.physical_key, &event.logical_key) {
                    self.pulsar(n, event.state == ElementState::Pressed);
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                let n = if button == MouseButton::Left { "CLIC" } else { "CLIC DERECHO" };
                self.pulsar(n.into(), state == ElementState::Pressed);
            }
            WindowEvent::MouseWheel { delta, .. } => {
                self.marco.rueda += match delta {
                    winit::event::MouseScrollDelta::LineDelta(_, y) => y,
                    winit::event::MouseScrollDelta::PixelDelta(p) => p.y as f32 / 40.0,
                };
            }
            WindowEvent::RedrawRequested => self.pintar(bucle),
            _ => {}
        }
    }

    fn device_event(&mut self, _: &ActiveEventLoop, _: DeviceId, evento: DeviceEvent) {
        if let DeviceEvent::MouseMotion { delta } = evento {
            self.marco.raton.0 += delta.0 as f32;
            self.marco.raton.1 += delta.1 as f32;
        }
    }
}
