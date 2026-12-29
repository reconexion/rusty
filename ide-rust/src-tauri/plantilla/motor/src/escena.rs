//! Escenas hechas con el editor de escena del IDE ("Crear código Rust").
use crate::{malla::Malla, Marco};
use glam::{vec3, Mat4, Quat, Vec3};

pub struct Nodo {
    pub nombre: String,
    pub tipo: String,
    pub posicion: Vec3,
    /// Grados
    pub rotacion: f32,
    pub escala: Vec3,
    pub color: [f32; 3],
    pub visible: bool,
    pub padre: Option<String>,
    caida: f32,
}

impl Nodo {
    pub fn nuevo(nombre: &str, tipo: &str) -> Self {
        Self {
            nombre: nombre.into(),
            tipo: tipo.into(),
            posicion: Vec3::ZERO,
            rotacion: 0.0,
            escala: Vec3::ONE,
            color: [0.6, 0.64, 0.68],
            visible: true,
            padre: None,
            caida: 0.0,
        }
    }
    pub fn posicion(mut self, x: f32, y: f32, z: f32) -> Self {
        self.posicion = vec3(x, y, z);
        self
    }
    /// Píxeles del editor 2D: la Y crece hacia abajo
    pub fn posicion_2d(self, x: f32, y: f32) -> Self {
        self.posicion(x, y, 0.0)
    }
    pub fn rotacion(mut self, grados: f32) -> Self {
        self.rotacion = grados;
        self
    }
    pub fn escala(mut self, x: f32, y: f32, z: f32) -> Self {
        self.escala = vec3(x, y, z);
        self
    }
    pub fn color(mut self, hex: u32) -> Self {
        self.color = [16, 8, 0].map(|s| ((hex >> s) & 255) as f32 / 255.0);
        self
    }
    pub fn oculto(mut self) -> Self {
        self.visible = false;
        self
    }
    pub fn hijo_de(mut self, padre: &str) -> Self {
        self.padre = Some(padre.into());
        self
    }
}

#[derive(Default)]
pub struct Escena {
    pub nodos: Vec<Nodo>,
}

impl Escena {
    pub fn nueva() -> Self {
        Self::default()
    }
    pub fn agregar(&mut self, nodo: Nodo) {
        self.nodos.push(nodo);
    }
    pub fn nodo(&mut self, nombre: &str) -> Option<&mut Nodo> {
        self.nodos.iter_mut().find(|n| n.nombre == nombre)
    }

    /// Igual que en el editor: el hijo hereda la posición del padre
    pub fn posicion_global(&self, nodo: &Nodo) -> Vec3 {
        let (mut p, mut actual) = (nodo.posicion, nodo);
        for _ in 0..self.nodos.len() {
            let Some(padre) = actual.padre.as_ref().and_then(|n| self.nodos.iter().find(|x| x.nombre == *n)) else { break };
            p += padre.posicion;
            actual = padre;
        }
        p
    }

    /// Los RigidBody3D caen hasta tocar y = 0
    pub fn actualizar(&mut self, dt: f32) {
        for n in self.nodos.iter_mut().filter(|n| n.tipo == "RigidBody3D") {
            let piso = n.escala.y / 2.0;
            n.caida -= 9.8 * dt;
            n.posicion.y += n.caida * dt;
            if n.posicion.y <= piso {
                n.posicion.y = piso;
                n.caida = if n.caida < -1.0 { -n.caida * 0.35 } else { 0.0 };
            }
        }
    }

    pub fn dibujar(&self, m: &mut Marco) {
        for n in self.nodos.iter().filter(|n| n.visible) {
            let p = self.posicion_global(n);
            let malla = match n.tipo.as_str() {
                "Cubo" | "RigidBody3D" => Malla::cubo(),
                "Esfera" => Malla::esfera(),
                "Plano" => Malla::plano(),
                "CharacterBody3D" => Malla::capsula(),
                "Camera3D" => {
                    m.camara.ojo = p;
                    m.camara.objetivo = Vec3::ZERO;
                    continue;
                }
                // 2D: 56 píxeles del editor son 1 metro sobre el plano vertical
                "Sprite2D" | "Area2D" | "CollisionShape2D" => {
                    let t = Mat4::from_scale_rotation_translation(n.escala.with_z(0.05), Quat::from_rotation_z(-n.rotacion.to_radians()), vec3(p.x / 56.0, -p.y / 56.0, 0.0));
                    if n.tipo == "Sprite2D" {
                        m.dibujar_malla(&Malla::cubo(), t, n.color);
                    }
                    continue;
                }
                _ => continue,
            };
            let giro = Quat::from_rotation_y(-n.rotacion.to_radians());
            m.dibujar_malla(&malla, Mat4::from_scale_rotation_translation(n.escala, giro, p), n.color);
        }
    }
}
