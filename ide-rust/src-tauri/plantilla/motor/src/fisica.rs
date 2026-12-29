//! Física sencilla: gravedad, suelo con altura y cajas sólidas.
use glam::{vec3, Vec3};

#[derive(Clone, Copy, Debug)]
pub struct Caja {
    pub min: Vec3,
    pub max: Vec3,
}

pub struct Mundo<'a> {
    pub suelo: &'a dyn Fn(f32, f32) -> f32,
    pub cajas: &'a [Caja],
}

#[derive(Clone, Copy)]
pub struct Cuerpo {
    /// Punto donde pisa
    pub posicion: Vec3,
    pub velocidad: Vec3,
    pub radio: f32,
    pub alto: f32,
    pub en_suelo: bool,
}

const GRAVEDAD: f32 = 22.0;
/// Escalón que se sube sin saltar
const ESCALON: f32 = 0.35;

impl Cuerpo {
    pub fn nuevo(posicion: Vec3, radio: f32, alto: f32) -> Self {
        Self { posicion, velocidad: Vec3::ZERO, radio, alto, en_suelo: false }
    }

    pub fn saltar(&mut self, impulso: f32) {
        if self.en_suelo {
            self.velocidad.y = impulso;
            self.en_suelo = false;
        }
    }

    pub fn mover(&mut self, dt: f32, mundo: &Mundo) {
        self.velocidad.y -= GRAVEDAD * dt;
        // Pasos cortos: un auto rápido no atraviesa paredes
        let pasos = (self.velocidad.length() * dt / (self.radio * 0.5)).ceil().clamp(1.0, 16.0);
        for _ in 0..pasos as u32 {
            self.paso(dt / pasos, mundo);
        }
    }

    fn paso(&mut self, dt: f32, mundo: &Mundo) {
        self.posicion += self.velocidad * dt;
        let mut piso = (mundo.suelo)(self.posicion.x, self.posicion.z);
        for c in mundo.cajas {
            let p = self.posicion;
            let cerca = vec3(p.x.clamp(c.min.x, c.max.x), 0.0, p.z.clamp(c.min.z, c.max.z));
            let fuera = vec3(p.x - cerca.x, 0.0, p.z - cerca.z);
            if fuera.length() >= self.radio || p.y >= c.max.y + 0.01 && p.y > c.max.y + ESCALON || p.y + self.alto <= c.min.y {
                continue;
            }
            if p.y >= c.max.y - ESCALON {
                piso = piso.max(c.max.y);
                continue;
            }
            let empuje = if fuera.length() > 1e-4 {
                fuera.normalize() * (self.radio - fuera.length())
            } else {
                // Quedó dentro: sale por la cara más cercana
                [
                    vec3(c.min.x - self.radio - p.x, 0.0, 0.0),
                    vec3(c.max.x + self.radio - p.x, 0.0, 0.0),
                    vec3(0.0, 0.0, c.min.z - self.radio - p.z),
                    vec3(0.0, 0.0, c.max.z + self.radio - p.z),
                ]
                .into_iter()
                .min_by(|a, b| a.length().total_cmp(&b.length()))
                .unwrap()
            };
            self.posicion += empuje;
            let normal = empuje.normalize_or_zero();
            self.velocidad -= normal * self.velocidad.dot(normal).min(0.0);
        }
        self.en_suelo = self.posicion.y <= piso + 0.02 && self.velocidad.y <= 0.0;
        if self.en_suelo {
            self.posicion.y = piso;
            self.velocidad.y = 0.0;
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn simular(c: &mut Cuerpo, cajas: &[Caja], segundos: f32) {
        let mundo = Mundo { suelo: &|_, _| 0.0, cajas };
        for _ in 0..(segundos * 60.0) as u32 {
            c.mover(1.0 / 60.0, &mundo);
        }
    }

    #[test]
    fn cae_y_se_queda_en_el_suelo() {
        let mut c = Cuerpo::nuevo(vec3(0.0, 10.0, 0.0), 0.4, 1.8);
        simular(&mut c, &[], 3.0);
        assert!(c.en_suelo && c.posicion.y == 0.0);
    }

    #[test]
    fn la_pared_detiene_aunque_vaya_rapido() {
        let pared = [Caja { min: vec3(5.0, 0.0, -5.0), max: vec3(5.5, 4.0, 5.0) }];
        let mut c = Cuerpo::nuevo(Vec3::ZERO, 0.4, 1.8);
        c.velocidad.x = 60.0;
        simular(&mut c, &pared, 1.0);
        assert!((c.posicion.x - 4.6).abs() < 0.05, "{}", c.posicion);
    }

    #[test]
    fn aterriza_sobre_una_caja() {
        let caja = [Caja { min: vec3(-1.0, 0.0, -1.0), max: vec3(1.0, 2.0, 1.0) }];
        let mut c = Cuerpo::nuevo(vec3(0.0, 6.0, 0.0), 0.4, 1.8);
        simular(&mut c, &caja, 2.0);
        assert!((c.posicion.y - 2.0).abs() < 0.05, "{}", c.posicion);
    }
}
