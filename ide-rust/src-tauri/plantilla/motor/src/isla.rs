//! Isla a partir de una semilla. Usa los mismos números que el Editor de isla del IDE,
//! así que la forma, las calles y los edificios coinciden con el mapa que ves ahí.
use crate::{asset, fisica::Caja, malla::Malla, Marco};
use glam::{vec3, Mat4, Quat, Vec3};
use std::sync::Arc;

/// Metros por píxel del mapa de 640×420
const ESCALA: f32 = 0.7;
const LADO: f32 = 560.0;

pub struct Edificio {
    pub centro: Vec3,
    pub tamano: Vec3,
    pub color: [f32; 3],
}

pub struct Isla {
    pub semilla: String,
    pub edificios: Vec<Edificio>,
    radios: [f32; 18],
    suelo: Arc<Malla>,
    agua: Arc<Malla>,
}

struct Azar(u32);
impl Azar {
    fn nuevo(semilla: &str) -> Self {
        Self(semilla.encode_utf16().fold(2166136261, |n, c| (n ^ c as u32).wrapping_mul(16777619)))
    }
    fn numero(&mut self) -> f64 {
        self.0 = (self.0 ^ (self.0 >> 15)).wrapping_mul(2246822507).wrapping_add(1831565813);
        self.0 as f64 / 4294967296.0
    }
}

fn a_mapa(x: f32, z: f32) -> (f32, f32) {
    (x / ESCALA + 320.0, z / ESCALA + 210.0)
}

fn en_calle(mx: f32, my: f32) -> bool {
    let (a, b) = ((162.0..478.0).contains(&mx), (102.0..318.0).contains(&my));
    a && [150.0, 260.0].iter().any(|y| (my - y).abs() < 7.0) || b && [230.0, 410.0].iter().any(|x| (mx - x).abs() < 7.0)
}

fn altura(radios: &[f32; 18], x: f32, z: f32) -> f32 {
    let (dx, dz) = (x / ESCALA / 250.0, z / ESCALA / 165.0);
    let vuelta = dz.atan2(dx).rem_euclid(std::f32::consts::TAU) / std::f32::consts::TAU * 18.0;
    let (i, k) = (vuelta as usize % 18, vuelta.fract());
    let orilla = radios[i] * (1.0 - k) + radios[(i + 1) % 18] * k;
    let t = dx.hypot(dz) / orilla;
    // Meseta plana para la ciudad, playa y fondo del mar
    if t < 0.86 {
        2.0
    } else if t < 1.0 {
        let s = (1.0 - t) / 0.14;
        2.0 * s * s * (3.0 - 2.0 * s)
    } else {
        (-(t - 1.0) * 22.0).max(-7.0)
    }
}

impl Isla {
    pub fn desde_semilla(semilla: &str) -> Self {
        let mut azar = Azar::nuevo(semilla);
        let radios: [f32; 18] = std::array::from_fn(|_| (0.72 + azar.numero() * 0.38) as f32);
        let mut edificios = vec![];
        for _ in 0..34 {
            let (x, y) = (180.0 + azar.numero() * 265.0, 115.0 + azar.numero() * 180.0);
            let cerca = |a: f64, b: f64| (a - b).abs() < 22.0;
            if cerca(y, 150.0) || cerca(y, 260.0) || cerca(x, 230.0) || cerca(x, 410.0) {
                continue;
            }
            let s = 10.0 + azar.numero() * 14.0;
            let color = [[0.73, 0.75, 0.77], [0.56, 0.59, 0.62], [0.66, 0.44, 0.36], [0.44, 0.51, 0.6]][(azar.numero() * 4.0) as usize];
            let lado = s as f32 * ESCALA;
            let alto = 5.0 + ((x * 7.3 + y * 3.1) % 14.0) as f32;
            let (cx, cz) = ((x as f32 - 320.0) * ESCALA, (y as f32 - 210.0) * ESCALA);
            let piso = altura(&radios, cx, cz);
            edificios.push(Edificio { centro: vec3(cx, piso + alto / 2.0, cz), tamano: vec3(lado, alto, lado), color });
        }
        let suelo = Malla::terreno(400, |x, z| {
            let (x, z) = (x * LADO, z * LADO);
            let (mx, my) = a_mapa(x, z);
            let h = altura(&radios, x, z);
            let grano = ((x * 12.9898 + z * 78.233).sin() * 43758.547).fract().abs() * 0.05;
            let c = if h > 1.0 && en_calle(mx, my) {
                [0.23, 0.24, 0.26]
            } else if h > 1.3 {
                [0.32 + grano, 0.52 + grano, 0.29]
            } else {
                [0.82 + grano, 0.74 + grano, 0.52]
            };
            (h, c)
        });
        Self {
            semilla: semilla.into(),
            edificios,
            radios,
            suelo: Malla::con_normales(suelo, vec3(LADO, 1.0, LADO)),
            agua: Malla::terreno(120, |_, _| (0.0, [1.0; 3])),
        }
    }

    /// Lee la semilla de `assets/isla.txt`, el archivo que guarda el Editor de isla.
    pub fn del_proyecto() -> Self {
        let semilla = asset("isla.txt").and_then(|p| std::fs::read_to_string(p).ok());
        Self::desde_semilla(semilla.as_deref().map(str::trim).filter(|s| !s.is_empty()).unwrap_or("gael-2012"))
    }

    pub fn altura(&self, x: f32, z: f32) -> f32 {
        altura(&self.radios, x, z)
    }

    /// Cajas sólidas de los edificios, para la física
    pub fn cajas(&self) -> Vec<Caja> {
        self.edificios.iter().map(|e| Caja { min: e.centro - e.tamano / 2.0, max: e.centro + e.tamano / 2.0 }).collect()
    }

    /// Cruce de calles donde conviene empezar
    pub fn inicio(&self) -> Vec3 {
        let (x, z) = ((230.0 - 320.0) * ESCALA, (260.0 - 210.0) * ESCALA);
        vec3(x, self.altura(x, z), z)
    }

    pub fn dibujar(&self, m: &mut Marco) {
        m.dibujar_malla(&self.suelo, Mat4::from_scale(vec3(LADO, 1.0, LADO)), [1.0; 3]);
        let cubo = Malla::cubo();
        for e in &self.edificios {
            m.dibujar_malla(&cubo, Mat4::from_scale_rotation_translation(e.tamano, Quat::IDENTITY, e.centro), e.color);
            // Cornisa, puerta y ventanas
            let techo = e.centro + Vec3::Y * (e.tamano.y / 2.0 + 0.15);
            m.dibujar_malla(&cubo, Mat4::from_scale_rotation_translation(vec3(e.tamano.x + 0.5, 0.3, e.tamano.z + 0.5), Quat::IDENTITY, techo), e.color.map(|c| c * 0.75));
            let base = e.centro.y - e.tamano.y / 2.0;
            m.dibujar_malla(&cubo, Mat4::from_scale_rotation_translation(vec3(1.2, 2.2, 0.1), Quat::IDENTITY, vec3(e.centro.x, base + 1.1, e.centro.z + e.tamano.z / 2.0)), [0.25, 0.16, 0.1]);
            let mut y = base + 4.0;
            while y < base + e.tamano.y - 1.0 {
                m.dibujar_malla(&cubo, Mat4::from_scale_rotation_translation(vec3(e.tamano.x * 0.8, 1.1, e.tamano.z + 0.06), Quat::IDENTITY, vec3(e.centro.x, y, e.centro.z)), [0.32, 0.45, 0.56]);
                m.dibujar_malla(&cubo, Mat4::from_scale_rotation_translation(vec3(e.tamano.x + 0.06, 1.1, e.tamano.z * 0.8), Quat::IDENTITY, vec3(e.centro.x, y, e.centro.z)), [0.32, 0.45, 0.56]);
                y += 3.0;
            }
        }
        m.dibujar_agua(&self.agua, Mat4::from_scale(vec3(1600.0, 1.0, 1600.0)), [0.1, 0.36, 0.5, 0.82]);
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn misma_semilla_misma_isla() {
        let (a, b) = (Isla::desde_semilla("gael-2012"), Isla::desde_semilla("gael-2012"));
        assert!(!a.edificios.is_empty());
        assert_eq!(a.edificios.len(), b.edificios.len());
        assert_eq!(a.radios, b.radios);
        assert_ne!(a.radios, Isla::desde_semilla("otra").radios);
        assert!(a.inicio().y > 1.0);
        assert!(a.altura(270.0, 0.0) < 0.0);
    }
}
