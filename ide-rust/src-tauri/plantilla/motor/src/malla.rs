//! Mallas: vértices con normal y color. Las formas básicas miden 1 metro.
use glam::{vec3, Vec3};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, OnceLock,
};

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Vertice {
    pub posicion: [f32; 3],
    pub normal: [f32; 3],
    pub color: [f32; 3],
}

pub struct Malla {
    pub(crate) id: u64,
    pub vertices: Vec<Vertice>,
    pub indices: Vec<u32>,
}

impl Malla {
    pub fn nueva(vertices: Vec<Vertice>, indices: Vec<u32>) -> Arc<Self> {
        static SIGUIENTE: AtomicU64 = AtomicU64::new(0);
        Arc::new(Self { id: SIGUIENTE.fetch_add(1, Ordering::Relaxed), vertices, indices })
    }

    pub fn cubo() -> Arc<Self> {
        static M: OnceLock<Arc<Malla>> = OnceLock::new();
        M.get_or_init(|| {
            let (mut v, mut i) = (vec![], vec![]);
            for n in [Vec3::X, Vec3::NEG_X, Vec3::Y, Vec3::NEG_Y, Vec3::Z, Vec3::NEG_Z] {
                let u = if n.y.abs() > 0.5 { Vec3::X } else { Vec3::Y };
                let w = n.cross(u);
                let b = v.len() as u32;
                for (a, c) in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)] {
                    v.push(Vertice { posicion: (n * 0.5 + u * a + w * c).to_array(), normal: n.to_array(), color: [1.0; 3] });
                }
                i.extend([b, b + 1, b + 2, b, b + 2, b + 3]);
            }
            Self::nueva(v, i)
        })
        .clone()
    }

    /// Gira un perfil (radio, altura) alrededor del eje Y
    fn torno(perfil: &[(f32, f32)], lados: u32) -> Arc<Self> {
        let (mut v, mut i) = (vec![], vec![]);
        for (k, &(r, y)) in perfil.iter().enumerate() {
            let (a, b) = (perfil[k.saturating_sub(1)], perfil[(k + 1).min(perfil.len() - 1)]);
            let (dr, dy) = (b.0 - a.0, b.1 - a.1);
            for l in 0..=lados {
                let (s, c) = (l as f32 / lados as f32 * std::f32::consts::TAU).sin_cos();
                let normal = vec3(c * dy, -dr, s * dy).normalize_or(Vec3::Y);
                v.push(Vertice { posicion: [c * r, y, s * r], normal: normal.to_array(), color: [1.0; 3] });
            }
        }
        for k in 0..perfil.len() as u32 - 1 {
            for l in 0..lados {
                let a = k * (lados + 1) + l;
                let b = a + lados + 1;
                i.extend([a, b, a + 1, a + 1, b, b + 1]);
            }
        }
        Self::nueva(v, i)
    }

    pub fn esfera() -> Arc<Self> {
        static M: OnceLock<Arc<Malla>> = OnceLock::new();
        M.get_or_init(|| {
            let perfil: Vec<_> = (0..=16).map(|k| (k as f32 / 16.0 * std::f32::consts::PI).sin_cos()).map(|(s, c)| (s * 0.5, -c * 0.5)).collect();
            Self::torno(&perfil, 24)
        })
        .clone()
    }

    /// Radio 0.35 y alto 1.6, como el personaje del editor de escena
    pub fn capsula() -> Arc<Self> {
        static M: OnceLock<Arc<Malla>> = OnceLock::new();
        M.get_or_init(|| {
            let arco = |k: i32| (k as f32 / 8.0 * std::f32::consts::FRAC_PI_2).sin_cos();
            let abajo = (0..=8).map(|k| (arco(k).0 * 0.35, -0.45 - arco(k).1 * 0.35));
            let arriba = (0..=8).rev().map(|k| (arco(k).0 * 0.35, 0.45 + arco(k).1 * 0.35));
            Self::torno(&abajo.chain(arriba).collect::<Vec<_>>(), 20)
        })
        .clone()
    }

    /// Cuadrícula plana de 1×1 con `n` divisiones; `f(x, z)` da altura y color de cada punto.
    pub fn terreno(n: u32, f: impl Fn(f32, f32) -> (f32, [f32; 3])) -> Arc<Self> {
        let paso = 1.0 / n as f32;
        let (mut v, mut i) = (Vec::with_capacity(((n + 1) * (n + 1)) as usize), vec![]);
        for z in 0..=n {
            for x in 0..=n {
                let (px, pz) = (x as f32 * paso - 0.5, z as f32 * paso - 0.5);
                let (y, color) = f(px, pz);
                v.push(Vertice { posicion: [px, y, pz], normal: [0.0, 1.0, 0.0], color });
            }
        }
        for z in 0..n {
            for x in 0..n {
                let a = z * (n + 1) + x;
                let b = a + n + 1;
                i.extend([a, b, a + 1, a + 1, b, b + 1]);
            }
        }
        Self::nueva(v, i)
    }

    /// Recalcula las normales a partir de los triángulos, con una escala aplicada
    pub fn con_normales(malla: Arc<Self>, escala: Vec3) -> Arc<Self> {
        let mut v = malla.vertices.clone();
        let mut suma = vec![Vec3::ZERO; v.len()];
        for t in malla.indices.chunks_exact(3) {
            let p = |k: usize| Vec3::from(v[t[k] as usize].posicion) * escala;
            let n = (p(1) - p(0)).cross(p(2) - p(0));
            t.iter().for_each(|&k| suma[k as usize] += n);
        }
        for (vertice, n) in v.iter_mut().zip(suma) {
            // El dibujo vuelve a aplicar la inversa de la escala
            vertice.normal = (n * escala).normalize_or(Vec3::Y).to_array();
        }
        Self::nueva(v, malla.indices.clone())
    }

    pub fn plano() -> Arc<Self> {
        static M: OnceLock<Arc<Malla>> = OnceLock::new();
        M.get_or_init(|| Self::terreno(1, |_, _| (0.0, [1.0; 3]))).clone()
    }
}
