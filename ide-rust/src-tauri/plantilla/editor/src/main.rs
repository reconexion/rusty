// Visor de la isla en 3D: arrastra para girar, rueda para acercar, R para probar otra semilla.
use motor::{isla::Isla, vec3, Juego, Quat, Vec3};

fn main() {
    let mut isla = Isla::del_proyecto();
    let (mut giro, mut alto, mut distancia, mut cuantas) = (0.6_f32, 0.7_f32, 260.0_f32, 0);
    Juego::nuevo("Editor de isla", 1100, 700).correr(move |m| {
        if m.tecla("Clic") {
            giro -= m.raton.0 * 0.005;
            alto = (alto + m.raton.1 * 0.005).clamp(0.1, 1.5);
        }
        distancia = (distancia * (1.0 - m.rueda * 0.1)).clamp(20.0, 600.0);
        if m.tecla_nueva("R") {
            cuantas += 1;
            isla = Isla::desde_semilla(&format!("{}-{cuantas}", isla.semilla.split('-').next().unwrap_or("isla")));
        }
        isla.dibujar(m);
        m.camara.objetivo = vec3(0.0, 2.0, 0.0);
        m.camara.ojo = Quat::from_rotation_y(giro) * Quat::from_rotation_x(-alto) * Vec3::Z * distancia;
        m.titulo(format!("Editor de isla · semilla {} · R: otra", isla.semilla));
    });
}
