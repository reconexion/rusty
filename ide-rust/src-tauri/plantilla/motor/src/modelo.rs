//! Modelos .glb con animaciones por nodo. Si el archivo no existe se usa un modelo de bloques.
use crate::{
    asset,
    malla::{Malla, Vertice},
    render::Pieza,
};
use glam::{vec3, Mat4, Quat, Vec3, Vec4};
use std::sync::Arc;

#[derive(Clone)]
pub struct Modelo {
    pub posicion: Vec3,
    /// Giro alrededor del eje vertical, en radianes
    pub giro: f32,
    pub escala: f32,
    animacion: String,
    forma: Arc<Forma>,
}

enum Forma {
    Glb(Glb),
    Heroe,
    Auto,
}

struct Nodo {
    padre: Option<usize>,
    base: (Vec3, Quat, Vec3),
    mallas: Vec<Arc<Malla>>,
}

enum Valores {
    Mover(Vec<Vec3>),
    Rotar(Vec<Quat>),
    Escalar(Vec<Vec3>),
}

struct Canal {
    nodo: usize,
    tiempos: Vec<f32>,
    valores: Valores,
}

struct Animacion {
    nombre: String,
    duracion: f32,
    canales: Vec<Canal>,
}

struct Glb {
    /// Ordenados de padres a hijos
    nodos: Vec<Nodo>,
    animaciones: Vec<Animacion>,
}

impl Modelo {
    /// `Modelo::cargar("autos/compacto.glb")` busca en la carpeta `assets/`.
    pub fn cargar(ruta: &str) -> Self {
        let forma = match asset(ruta).map(|p| leer_glb(&p)) {
            Some(Ok(glb)) => Forma::Glb(glb),
            otro => {
                if let Some(Err(e)) = otro {
                    eprintln!("No se pudo leer {ruta}: {e}");
                }
                if ruta.contains("auto") { Forma::Auto } else { Forma::Heroe }
            }
        };
        Self { posicion: Vec3::ZERO, giro: 0.0, escala: 1.0, animacion: "quieto".into(), forma: Arc::new(forma) }
    }

    pub fn animar(&mut self, nombre: &str) {
        if self.animacion != nombre {
            self.animacion = nombre.into();
        }
    }

    pub(crate) fn piezas(&self, t: f32, salida: &mut Vec<Pieza>) {
        let raiz = Mat4::from_scale_rotation_translation(Vec3::splat(self.escala), Quat::from_rotation_y(self.giro), self.posicion);
        match &*self.forma {
            Forma::Glb(g) => g.piezas(raiz, &self.animacion, t, salida),
            Forma::Heroe => heroe(raiz, &self.animacion, t, salida),
            Forma::Auto => auto(raiz, &self.animacion, t, salida),
        }
    }
}

fn bloque(salida: &mut Vec<Pieza>, m: Mat4, tam: Vec3, color: u32) {
    let c = |s: u32| ((color >> s) & 255) as f32 / 255.0;
    salida.push(Pieza { malla: Malla::cubo(), transformacion: m * Mat4::from_scale(tam), color: [c(16), c(8), c(0), 1.0], agua: false });
}

/// Mide 1.75 m, con los pies en y = 0 y mirando hacia +Z
fn heroe(raiz: Mat4, accion: &str, t: f32, salida: &mut Vec<Pieza>) {
    let (rapidez, amplitud) = match accion {
        "correr" => (11.0, 1.0),
        "caminar" => (6.5, 0.55),
        _ => (0.0, 0.0),
    };
    let paso = (t * rapidez).sin() * amplitud;
    let respira = if accion == "quieto" { (t * 2.0).sin() * 0.012 } else { 0.0 };
    let m = raiz * Mat4::from_scale(Vec3::splat(0.61)) * Mat4::from_translation(vec3(0.0, 1.25 + respira, 0.0));
    let mut quieta = |p: Vec3, tam: Vec3, color| bloque(salida, m * Mat4::from_translation(p), tam, color);
    quieta(vec3(0.0, 1.25, 0.0), vec3(0.7, 0.7, 0.7), 0xc99470);
    quieta(vec3(0.0, 1.55, -0.03), vec3(0.74, 0.18, 0.74), 0x2b2b33);
    quieta(vec3(0.0, 0.35, 0.0), vec3(0.9, 1.0, 0.5), 0x6d7280);
    let saltando = accion == "saltar";
    for (lado, signo) in [(-1.0, 1.0), (1.0, -1.0)] {
        let brazo = if saltando { -2.4 } else if accion == "disparar" && lado > 0.0 { -1.57 + (t * 14.0).sin().max(0.0) * 0.18 } else { paso * signo };
        let pierna = if saltando { 0.5 * signo } else { -paso * signo };
        for (x, arriba, alto, ancho, angulo, color) in [(0.62, 0.85, 1.0, 0.3, brazo, 0x6d7280), (0.23, -0.15, 1.1, 0.38, pierna, 0x2f4263)] {
            let junta = m * Mat4::from_translation(vec3(x * lado, arriba, 0.0)) * Mat4::from_rotation_x(angulo);
            bloque(salida, junta * Mat4::from_translation(vec3(0.0, -alto / 2.0, 0.0)), vec3(ancho, alto, ancho), color);
        }
    }
}

/// Auto de 4 m que mira hacia +Z
fn auto(raiz: Mat4, accion: &str, t: f32, salida: &mut Vec<Pieza>) {
    let rueda = if accion == "rodar" { t * 14.0 } else { 0.0 };
    let tiembla = if accion == "rodar" { (t * 18.0).sin() * 0.012 } else { 0.0 };
    let mut caja = |p: Vec3, tam: Vec3, color| bloque(salida, raiz * Mat4::from_translation(p + vec3(0.0, tiembla, 0.0)), tam, color);
    caja(vec3(0.0, 0.75, 0.0), vec3(1.8, 0.6, 4.0), 0xc0504d);
    caja(vec3(0.0, 1.3, -0.25), vec3(1.6, 0.55, 2.0), 0x8fb8de);
    caja(vec3(0.0, 1.6, -0.25), vec3(1.62, 0.08, 1.9), 0xc0504d);
    for x in [-0.6, 0.6] {
        caja(vec3(x, 0.8, 2.0), vec3(0.35, 0.18, 0.06), 0xfff3c4);
        caja(vec3(x, 0.8, -2.0), vec3(0.35, 0.16, 0.06), 0x8a1010);
    }
    for (x, z) in [(-0.9, 1.25), (0.9, 1.25), (-0.9, -1.25), (0.9, -1.25)] {
        let m = raiz * Mat4::from_translation(vec3(x, 0.36, z)) * Mat4::from_rotation_x(rueda);
        bloque(salida, m, vec3(0.28, 0.62, 0.62), 0x222222);
        bloque(salida, m, vec3(0.3, 0.42, 0.12), 0xb9bec5);
    }
}

impl Glb {
    fn piezas(&self, raiz: Mat4, accion: &str, t: f32, salida: &mut Vec<Pieza>) {
        let anim = self.animaciones.iter().find(|a| a.nombre.eq_ignore_ascii_case(accion));
        let mut pose: Vec<_> = self.nodos.iter().map(|n| n.base).collect();
        if let Some(a) = anim {
            let t = if a.duracion > 0.0 { t % a.duracion } else { 0.0 };
            for c in &a.canales {
                let i = c.tiempos.partition_point(|x| *x <= t);
                let (a, b) = (i.saturating_sub(1), i.min(c.tiempos.len() - 1));
                let largo = c.tiempos[b] - c.tiempos[a];
                let k = if largo > 0.0 { ((t - c.tiempos[a]) / largo).clamp(0.0, 1.0) } else { 0.0 };
                let p = &mut pose[c.nodo];
                match &c.valores {
                    Valores::Mover(v) => p.0 = v[a].lerp(v[b], k),
                    Valores::Rotar(v) => p.1 = v[a].slerp(v[b], k),
                    Valores::Escalar(v) => p.2 = v[a].lerp(v[b], k),
                }
            }
        }
        let mut mundo: Vec<Mat4> = Vec::with_capacity(pose.len());
        for (n, (mover, rotar, escalar)) in self.nodos.iter().zip(pose) {
            let m = n.padre.map_or(raiz, |p| mundo[p]) * Mat4::from_scale_rotation_translation(escalar, rotar, mover);
            mundo.push(m);
            salida.extend(n.mallas.iter().map(|malla| Pieza { malla: malla.clone(), transformacion: m, color: [1.0; 4], agua: false }));
        }
    }
}

fn leer_glb(ruta: &std::path::Path) -> Result<Glb, String> {
    let (doc, buffers, imagenes) = gltf::import(ruta).map_err(|e| e.to_string())?;
    let escena = doc.default_scene().or(doc.scenes().next()).ok_or("no tiene escenas")?;
    let mut nodos = vec![];
    let mut lugar = vec![None; doc.nodes().count()];
    let mut pendientes: Vec<_> = escena.nodes().map(|n| (n, None)).collect();
    while let Some((n, padre)) = pendientes.pop() {
        let (mover, rotar, escalar) = n.transform().decomposed();
        let mallas = n.mesh().into_iter().flat_map(|m| m.primitives().collect::<Vec<_>>()).filter_map(|p| leer_malla(&p, &buffers, &imagenes)).collect();
        lugar[n.index()] = Some(nodos.len());
        pendientes.extend(n.children().map(|h| (h, Some(nodos.len()))));
        nodos.push(Nodo { padre, base: (mover.into(), Quat::from_array(rotar), escalar.into()), mallas });
    }
    let mut animaciones = vec![];
    for a in doc.animations() {
        let mut canales = vec![];
        for c in a.channels() {
            use gltf::animation::{util::ReadOutputs, Interpolation};
            let lector = c.reader(|b| buffers.get(b.index()).map(|d| &d.0[..]));
            let (Some(tiempos), Some(datos), Some(nodo)) = (lector.read_inputs(), lector.read_outputs(), lugar[c.target().node().index()]) else { continue };
            let tiempos: Vec<f32> = tiempos.collect();
            // En CUBICSPLINE cada punto trae tangente, valor y tangente: se usa el valor
            let (salto, desde) = if c.sampler().interpolation() == Interpolation::CubicSpline { (3, 1) } else { (1, 0) };
            let valores = match datos {
                ReadOutputs::Translations(v) => Valores::Mover(v.skip(desde).step_by(salto).map(Vec3::from).collect()),
                ReadOutputs::Rotations(v) => Valores::Rotar(v.into_f32().skip(desde).step_by(salto).map(Quat::from_array).collect()),
                ReadOutputs::Scales(v) => Valores::Escalar(v.skip(desde).step_by(salto).map(Vec3::from).collect()),
                ReadOutputs::MorphTargetWeights(_) => continue,
            };
            let cuantos = match &valores {
                Valores::Mover(v) | Valores::Escalar(v) => v.len(),
                Valores::Rotar(v) => v.len(),
            };
            if !tiempos.is_empty() && cuantos >= tiempos.len() {
                canales.push(Canal { nodo, tiempos, valores });
            }
        }
        let duracion = canales.iter().filter_map(|c| c.tiempos.last().copied()).fold(0.0, f32::max);
        animaciones.push(Animacion { nombre: a.name().unwrap_or("").to_string(), duracion, canales });
    }
    Ok(Glb { nodos, animaciones })
}

/// Color de la textura en un punto (se guarda por vértice: ideal para modelos low poly)
fn color_en(img: &gltf::image::Data, uv: [f32; 2]) -> Vec3 {
    use gltf::image::Format::*;
    let canales = match img.format {
        R8 => 1,
        R8G8 => 2,
        R8G8B8 => 3,
        R8G8B8A8 => 4,
        _ => return Vec3::ONE,
    };
    let pixel = |v: f32, n: u32| ((v.rem_euclid(1.0) * n as f32) as u32).min(n - 1);
    let i = ((pixel(uv[1], img.height) * img.width + pixel(uv[0], img.width)) * canales) as usize;
    let c = |k: usize| img.pixels[i + k.min(canales as usize - 1)] as f32 / 255.0;
    vec3(c(0), c(1), c(2))
}

fn leer_malla(p: &gltf::Primitive, buffers: &[gltf::buffer::Data], imagenes: &[gltf::image::Data]) -> Option<Arc<Malla>> {
    if p.mode() != gltf::mesh::Mode::Triangles {
        return None;
    }
    let lector = p.reader(|b| buffers.get(b.index()).map(|d| &d.0[..]));
    let posiciones: Vec<[f32; 3]> = lector.read_positions()?.collect();
    let indices: Vec<u32> = match lector.read_indices() {
        Some(i) => i.into_u32().collect(),
        None => (0..posiciones.len() as u32).collect(),
    };
    let material = p.material().pbr_metallic_roughness();
    // El color base viene en espacio lineal; el motor dibuja en sRGB
    let base = Vec4::from(material.base_color_factor()).truncate().powf(1.0 / 2.2);
    let normales: Option<Vec<_>> = lector.read_normals().map(|n| n.collect());
    let imagen = material.base_color_texture().map(|t| (&imagenes[t.texture().source().index()], t.tex_coord()));
    let uvs: Option<Vec<_>> = imagen.as_ref().and_then(|(_, canal)| lector.read_tex_coords(*canal)).map(|u| u.into_f32().collect());
    let vertices = posiciones
        .iter()
        .enumerate()
        .map(|(i, pos)| {
            let tex = match (&imagen, &uvs) {
                (Some((img, _)), Some(uv)) => uv.get(i).map_or(Vec3::ONE, |uv| color_en(img, *uv)),
                _ => Vec3::ONE,
            };
            let normal = normales.as_ref().and_then(|n| n.get(i)).copied().unwrap_or([0.0, 1.0, 0.0]);
            Vertice { posicion: *pos, normal, color: (base * tex).to_array() }
        })
        .collect();
    let malla = Malla::nueva(vertices, indices);
    Some(if normales.is_some() { malla } else { Malla::con_normales(malla, Vec3::ONE) })
}
