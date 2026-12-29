struct Global {
    vista: mat4x4<f32>,
    sol_vista: mat4x4<f32>,
    ojo: vec4<f32>,
    sol: vec4<f32>, // xyz: hacia el sol, w: tiempo
};
@group(0) @binding(0) var<uniform> g: Global;
@group(1) @binding(0) var sombras: texture_depth_2d;
@group(1) @binding(1) var comparar: sampler_comparison;

struct Entrada {
    @location(0) posicion: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec3<f32>,
    @location(3) m0: vec4<f32>,
    @location(4) m1: vec4<f32>,
    @location(5) m2: vec4<f32>,
    @location(6) m3: vec4<f32>,
    @location(7) tinte: vec4<f32>,
    @location(8) extra: vec4<f32>, // x: agua
};
struct Salida {
    @builtin(position) clip: vec4<f32>,
    @location(0) mundo: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) color: vec4<f32>,
    @location(3) agua: f32,
};

fn a_mundo(e: Entrada) -> vec4<f32> {
    return mat4x4<f32>(e.m0, e.m1, e.m2, e.m3) * vec4<f32>(e.posicion, 1.0);
}

@vertex
fn vertice(e: Entrada) -> Salida {
    var s: Salida;
    var p = a_mundo(e).xyz;
    // Normal con escala no uniforme: se divide entre el cuadrado de cada eje
    let n = e.normal / vec3<f32>(max(dot(e.m0, e.m0), 1e-6), max(dot(e.m1, e.m1), 1e-6), max(dot(e.m2, e.m2), 1e-6));
    s.normal = normalize(mat3x3<f32>(e.m0.xyz, e.m1.xyz, e.m2.xyz) * n);
    if (e.extra.x > 0.5) {
        let t = g.sol.w;
        p.y += sin(p.x * 0.12 + t * 1.1) * 0.12 + sin(p.z * 0.17 + t * 0.8) * 0.1;
    }
    s.mundo = p;
    s.color = vec4<f32>(e.color * e.tinte.rgb, e.tinte.a);
    s.agua = e.extra.x;
    s.clip = g.vista * vec4<f32>(p, 1.0);
    return s;
}

@vertex
fn vertice_sombra(e: Entrada) -> @builtin(position) vec4<f32> {
    return g.sol_vista * a_mundo(e);
}

fn luz_directa(mundo: vec3<f32>, normal: vec3<f32>) -> f32 {
    let q = g.sol_vista * vec4<f32>(mundo + normal * 0.12, 1.0);
    let uv = q.xy * vec2<f32>(0.5, -0.5) + 0.5;
    if (any(uv < vec2<f32>(0.0)) || any(uv > vec2<f32>(1.0)) || q.z > 1.0) { return 1.0; }
    var suma = 0.0;
    for (var x = -1; x <= 1; x++) {
        for (var y = -1; y <= 1; y++) {
            suma += textureSampleCompareLevel(sombras, comparar, uv + vec2<f32>(f32(x), f32(y)) / 2048.0, q.z - 0.0008);
        }
    }
    return suma / 9.0;
}

fn cielo(d: vec3<f32>) -> vec3<f32> {
    return mix(vec3<f32>(0.62, 0.74, 0.84), vec3<f32>(0.16, 0.36, 0.66), clamp(d.y * 1.6, 0.0, 1.0));
}

@fragment
fn fragmento(s: Salida) -> @location(0) vec4<f32> {
    let hacia_ojo = g.ojo.xyz - s.mundo;
    let distancia = length(hacia_ojo);
    let v = hacia_ojo / distancia;
    var n = normalize(s.normal);
    var color = s.color.rgb;
    var alfa = s.color.a;
    if (s.agua > 0.5) {
        let t = g.sol.w;
        let p = s.mundo.xz;
        n = normalize(vec3<f32>(cos(p.x * 0.9 + t * 1.6) * 0.06 + cos(p.x * 0.31 + p.y * 0.4 + t) * 0.07, 1.0, cos(p.y * 0.8 + t * 1.3) * 0.06 + sin(p.y * 0.37 - p.x * 0.3 + t) * 0.07));
        let fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        color = mix(color, cielo(reflect(-v, n)), clamp(fresnel, 0.05, 0.85));
        alfa = mix(alfa, 1.0, fresnel);
    }
    let sol = g.sol.xyz;
    let directa = max(dot(n, sol), 0.0) * luz_directa(s.mundo, n);
    let ambiente = mix(vec3<f32>(0.24, 0.22, 0.2), vec3<f32>(0.42, 0.5, 0.6), n.y * 0.5 + 0.5);
    var salida = color * (ambiente + vec3<f32>(1.0, 0.93, 0.8) * directa);
    if (s.agua > 0.5) {
        salida += vec3<f32>(1.0, 0.95, 0.85) * pow(max(dot(reflect(-sol, n), v), 0.0), 180.0) * 0.8;
    }
    let niebla = 1.0 - exp(-pow(distancia * 0.0032, 2.0));
    return vec4<f32>(mix(salida, cielo(vec3<f32>(0.0, 0.05, 0.0)), niebla), mix(alfa, 1.0, niebla));
}

struct Fondo {
    @builtin(position) clip: vec4<f32>,
    @location(0) alto: f32,
};
@vertex
fn vertice_cielo(@builtin(vertex_index) i: u32) -> Fondo {
    var f: Fondo;
    let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
    f.clip = vec4<f32>(p, 1.0, 1.0);
    f.alto = p.y * 0.45 + g.ojo.w;
    return f;
}
@fragment
fn fragmento_cielo(f: Fondo) -> @location(0) vec4<f32> {
    return vec4<f32>(cielo(vec3<f32>(0.0, max(f.alto, 0.05), 0.0)), 1.0);
}
