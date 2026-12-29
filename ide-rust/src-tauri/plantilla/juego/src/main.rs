// Sandbox de robos en tercera persona. La lógica vive aquí; el motor solo dibuja y simula.
use motor::{
    fisica::{Cuerpo, Mundo},
    isla::Isla,
    vec3, Juego, Malla, Mat4, Modelo, Quat, Vec3,
};

const BOTIN: u32 = 500;

fn main() {
    let isla = Isla::del_proyecto();
    let cajas = isla.cajas();
    let inicio = isla.inicio();

    let mut heroe = Modelo::cargar("personajes/heroe.glb");
    let mut auto = Modelo::cargar("autos/compacto.glb");
    let mut cuerpo = Cuerpo::nuevo(inicio + vec3(3.0, 0.0, 4.0), 0.4, 1.75);
    let mut cuerpo_auto = Cuerpo::nuevo(inicio, 1.3, 1.6);
    let mut rapidez = 0.0;
    let mut manejando = false;

    // Una bolsa de dinero frente a la puerta de cada edificio
    let mut bolsas: Vec<Vec3> = isla.edificios.iter().map(|e| e.centro + vec3(0.0, 0.0, e.tamano.z / 2.0 + 1.2)).map(|p| vec3(p.x, isla.altura(p.x, p.z) + 0.5, p.z)).collect();
    let total = bolsas.len();
    let mut dinero = 0;

    let (mut giro, mut inclinacion, mut distancia) = (0.0_f32, 0.35_f32, 7.0_f32);
    let mut capturado = false;

    Juego::nuevo("Mi juego", 1280, 720).correr(move |m| {
        // Cámara: clic para capturar el ratón, Esc para soltarlo
        if m.tecla_nueva("Clic") {
            capturado = true;
            m.capturar_raton(true);
        }
        if m.tecla_nueva("Esc") {
            capturado = false;
            m.capturar_raton(false);
        }
        if capturado {
            giro -= m.raton.0 * 0.003;
            inclinacion = (inclinacion + m.raton.1 * 0.003).clamp(-0.1, 1.3);
        }
        distancia = (distancia - m.rueda).clamp(3.0, 20.0);

        let eje = |a: &str, b: &str, c: &str, d: &str| (m.tecla(a) || m.tecla(b)) as i32 as f32 - (m.tecla(c) || m.tecla(d)) as i32 as f32;
        let (adelante, lado) = (eje("W", "Arriba", "S", "Abajo"), eje("D", "Derecha", "A", "Izquierda"));
        let altura = |x: f32, z: f32| isla.altura(x, z);
        let mundo = Mundo { suelo: &altura, cajas: &cajas };

        // E: subir o bajar del auto
        if m.tecla_nueva("E") {
            if manejando {
                manejando = false;
                let costado = Quat::from_rotation_y(auto.giro) * vec3(2.0, 0.0, 0.0);
                cuerpo = Cuerpo::nuevo(cuerpo_auto.posicion + costado, cuerpo.radio, cuerpo.alto);
            } else if cuerpo.posicion.distance(cuerpo_auto.posicion) < 4.0 {
                manejando = true;
            }
        }

        // Auto
        let gas = if manejando { adelante } else { 0.0 };
        rapidez += gas * 16.0 * m.dt;
        rapidez -= rapidez * (if gas == 0.0 { 1.4 } else { 0.5 }) * m.dt;
        if manejando {
            auto.giro -= lado * (rapidez * 0.25).clamp(-1.0, 1.0) * 1.8 * m.dt;
        }
        let frente = Quat::from_rotation_y(auto.giro) * Vec3::Z;
        cuerpo_auto.velocidad = (frente * rapidez).with_y(cuerpo_auto.velocidad.y);
        cuerpo_auto.mover(m.dt, &mundo);
        rapidez = cuerpo_auto.velocidad.dot(frente);
        auto.posicion = cuerpo_auto.posicion;
        auto.animar(if rapidez.abs() > 0.5 { "rodar" } else { "quieto" });

        // Personaje
        if !manejando {
            let rumbo = Quat::from_rotation_y(giro) * vec3(lado, 0.0, -adelante).normalize_or_zero();
            let paso = if m.tecla("Shift") { 9.0 } else { 4.0 };
            cuerpo.velocidad = (rumbo * paso).with_y(cuerpo.velocidad.y);
            if m.tecla("Espacio") {
                cuerpo.saltar(8.0);
            }
            cuerpo.mover(m.dt, &mundo);
            if rumbo != Vec3::ZERO {
                heroe.giro = rumbo.x.atan2(rumbo.z);
            }
            heroe.animar(match (cuerpo.en_suelo, rumbo != Vec3::ZERO, paso > 5.0) {
                (false, ..) => "saltar",
                (true, false, _) => "quieto",
                (true, true, false) => "caminar",
                (true, true, true) => "correr",
            });
            heroe.posicion = cuerpo.posicion;
            m.dibujar(&heroe);
        }

        // Robar las bolsas
        let yo = if manejando { cuerpo_auto.posicion } else { cuerpo.posicion };
        let antes = bolsas.len();
        bolsas.retain(|b| manejando || b.distance(yo + Vec3::Y * 0.5) > 1.3);
        dinero += (antes - bolsas.len()) as u32 * BOTIN;
        for b in &bolsas {
            let t = Mat4::from_scale_rotation_translation(Vec3::splat(0.5), Quat::from_rotation_y(m.tiempo * 2.0), *b + Vec3::Y * (m.tiempo * 3.0).sin() * 0.1);
            m.dibujar_malla(&Malla::cubo(), t, [0.35, 0.85, 0.4]);
        }

        isla.dibujar(m);
        m.dibujar(&auto);

        let centro = yo + Vec3::Y * 1.5;
        let lejos = if manejando { distancia + 4.0 } else { distancia };
        let atras = Quat::from_rotation_y(giro) * Quat::from_rotation_x(-inclinacion) * Vec3::Z;
        m.camara.objetivo = centro;
        m.camara.ojo = centro + atras * lejos;
        m.camara.ojo.y = m.camara.ojo.y.max(isla.altura(m.camara.ojo.x, m.camara.ojo.z).max(0.0) + 0.4);
        m.titulo(format!("Mi juego · ${dinero} · bolsas {}/{total} · WASD, Shift, Espacio, E: auto, clic: cámara", total - bolsas.len()));
    });
}
