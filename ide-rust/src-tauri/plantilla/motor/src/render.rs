//! Dibujo con wgpu (DirectX 12 o Vulkan). Agrupa las piezas iguales en una sola llamada.
use crate::{
    malla::{Malla, Vertice},
    Camara,
};
use glam::{vec3, Mat4, Vec3};
use std::{collections::HashMap, sync::Arc};
use wgpu::util::DeviceExt;
use winit::window::Window;

pub struct Pieza {
    pub malla: Arc<Malla>,
    pub transformacion: Mat4,
    pub color: [f32; 4],
    pub agua: bool,
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Instancia {
    m: [[f32; 4]; 4],
    color: [f32; 4],
    extra: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Global {
    vista: [[f32; 4]; 4],
    sol_vista: [[f32; 4]; 4],
    ojo: [f32; 4],
    sol: [f32; 4],
}

struct MallaGpu {
    vertices: wgpu::Buffer,
    indices: wgpu::Buffer,
    cuantos: u32,
}

const PROFUNDIDAD: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
const SOMBRA: u32 = 2048;
const MUESTRAS: u32 = 4;

pub struct Render {
    superficie: wgpu::Surface<'static>,
    dispositivo: wgpu::Device,
    cola: wgpu::Queue,
    config: wgpu::SurfaceConfiguration,
    color: wgpu::TextureView,
    profundidad: wgpu::TextureView,
    sombra: wgpu::TextureView,
    global: wgpu::Buffer,
    grupo_global: wgpu::BindGroup,
    grupo_sombra: wgpu::BindGroup,
    solido: wgpu::RenderPipeline,
    agua: wgpu::RenderPipeline,
    solo_sombra: wgpu::RenderPipeline,
    cielo: wgpu::RenderPipeline,
    mallas: HashMap<u64, MallaGpu>,
    instancias: wgpu::Buffer,
}

fn textura(d: &wgpu::Device, ancho: u32, alto: u32, muestras: u32, formato: wgpu::TextureFormat, uso: wgpu::TextureUsages) -> wgpu::TextureView {
    d.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d { width: ancho, height: alto, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: muestras,
        dimension: wgpu::TextureDimension::D2,
        format: formato,
        usage: uso | wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    })
    .create_view(&Default::default())
}

fn buffer_instancias(d: &wgpu::Device, bytes: u64) -> wgpu::Buffer {
    d.create_buffer(&wgpu::BufferDescriptor {
        label: Some("instancias"),
        size: bytes,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Render {
    pub async fn nuevo(ventana: Arc<Window>) -> Self {
        let tam = ventana.inner_size();
        let instancia = wgpu::Instance::new(&wgpu::InstanceDescriptor { backends: wgpu::Backends::PRIMARY, ..Default::default() });
        let superficie = instancia.create_surface(ventana).expect("no se pudo preparar la ventana para dibujar");
        let adaptador = instancia
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: Some(&superficie),
                force_fallback_adapter: false,
            })
            .await
            .expect("no hay tarjeta gráfica compatible con DirectX 12 o Vulkan");
        let (dispositivo, cola) = adaptador.request_device(&wgpu::DeviceDescriptor::default()).await.expect("la tarjeta gráfica no respondió");
        let mut config = superficie.get_default_config(&adaptador, tam.width.max(1), tam.height.max(1)).expect("ventana no compatible");
        let formatos = superficie.get_capabilities(&adaptador).formats;
        // Los colores se eligen "a ojo" en sRGB, así que se dibuja sin conversión
        config.format = formatos.iter().copied().find(|f| !f.is_srgb()).unwrap_or(formatos[0]);
        config.present_mode = wgpu::PresentMode::AutoVsync;
        superficie.configure(&dispositivo, &config);

        let d = &dispositivo;
        let uniforme = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None },
                count: None,
            }],
        });
        let de_sombra = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Depth, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Comparison),
                    count: None,
                },
            ],
        });
        let global = d.create_buffer(&wgpu::BufferDescriptor {
            label: Some("global"),
            size: std::mem::size_of::<Global>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let grupo_global = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &uniforme,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: global.as_entire_binding() }],
        });
        let sombra = textura(d, SOMBRA, SOMBRA, 1, PROFUNDIDAD, wgpu::TextureUsages::TEXTURE_BINDING);
        let comparar = d.create_sampler(&wgpu::SamplerDescriptor {
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            compare: Some(wgpu::CompareFunction::LessEqual),
            ..Default::default()
        });
        let grupo_sombra = d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &de_sombra,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&sombra) },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&comparar) },
            ],
        });

        let shader = d.create_shader_module(wgpu::include_wgsl!("shader.wgsl"));
        let crear = |vertice: &str, fragmento: Option<&str>, con_mallas: bool, con_sombra: bool, transparente: bool| {
            let grupos: &[&wgpu::BindGroupLayout] = if con_sombra { &[&uniforme, &de_sombra] } else { &[&uniforme] };
            let disposicion = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: grupos, push_constant_ranges: &[] });
            let buffers = [
                wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<Vertice>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &wgpu::vertex_attr_array![0 => Float32x3, 1 => Float32x3, 2 => Float32x3],
                },
                wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<Instancia>() as u64,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &wgpu::vertex_attr_array![3 => Float32x4, 4 => Float32x4, 5 => Float32x4, 6 => Float32x4, 7 => Float32x4, 8 => Float32x4],
                },
            ];
            let blend = transparente.then_some(wgpu::BlendState::ALPHA_BLENDING);
            let destinos = [Some(wgpu::ColorTargetState { format: config.format, blend, write_mask: wgpu::ColorWrites::ALL })];
            d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(vertice),
                layout: Some(&disposicion),
                vertex: wgpu::VertexState { module: &shader, entry_point: Some(vertice), compilation_options: Default::default(), buffers: if con_mallas { &buffers } else { &[] } },
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: Some(wgpu::DepthStencilState {
                    format: PROFUNDIDAD,
                    depth_write_enabled: con_mallas && !transparente,
                    depth_compare: wgpu::CompareFunction::LessEqual,
                    stencil: Default::default(),
                    bias: if fragmento.is_none() { wgpu::DepthBiasState { constant: 2, slope_scale: 2.0, clamp: 0.0 } } else { Default::default() },
                }),
                multisample: wgpu::MultisampleState { count: if fragmento.is_some() { MUESTRAS } else { 1 }, ..Default::default() },
                fragment: fragmento.map(|f| wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some(f),
                    compilation_options: Default::default(),
                    targets: &destinos,
                }),
                multiview: None,
                cache: None,
            })
        };
        let solido = crear("vertice", Some("fragmento"), true, true, false);
        let agua = crear("vertice", Some("fragmento"), true, true, true);
        let solo_sombra = crear("vertice_sombra", None, true, false, false);
        let cielo = crear("vertice_cielo", Some("fragmento_cielo"), false, false, false);
        let instancias = buffer_instancias(d, 64 * 1024);
        let (color, profundidad) = Self::lienzos(d, &config);
        Self { superficie, color, profundidad, sombra, global, grupo_global, grupo_sombra, solido, agua, solo_sombra, cielo, mallas: HashMap::new(), instancias, config, cola, dispositivo }
    }

    fn lienzos(d: &wgpu::Device, c: &wgpu::SurfaceConfiguration) -> (wgpu::TextureView, wgpu::TextureView) {
        let nada = wgpu::TextureUsages::empty();
        (textura(d, c.width, c.height, MUESTRAS, c.format, nada), textura(d, c.width, c.height, MUESTRAS, PROFUNDIDAD, nada))
    }

    pub fn tamano(&mut self, ancho: u32, alto: u32) {
        if ancho == 0 || alto == 0 {
            return;
        }
        self.config.width = ancho;
        self.config.height = alto;
        self.superficie.configure(&self.dispositivo, &self.config);
        (self.color, self.profundidad) = Self::lienzos(&self.dispositivo, &self.config);
    }

    pub fn pintar(&mut self, piezas: &[Pieza], camara: &Camara, tiempo: f32) {
        let cuadro = match self.superficie.get_current_texture() {
            Ok(c) => c,
            Err(wgpu::SurfaceError::Timeout) => return,
            Err(_) => return self.superficie.configure(&self.dispositivo, &self.config),
        };
        // Cámara y sol
        let aspecto = self.config.width as f32 / self.config.height as f32;
        let vista = Mat4::perspective_rh(camara.apertura.to_radians(), aspecto, 0.1, 1500.0) * Mat4::look_at_rh(camara.ojo, camara.objetivo, Vec3::Y);
        let sol = vec3(-0.5, 0.75, -0.42).normalize();
        let centro = camara.objetivo;
        let sol_vista = Mat4::orthographic_rh(-60.0, 60.0, -60.0, 60.0, 0.1, 300.0) * Mat4::look_at_rh(centro + sol * 150.0, centro, Vec3::Y);
        let mirada = (camara.objetivo - camara.ojo).normalize_or(Vec3::NEG_Z);
        self.cola.write_buffer(
            &self.global,
            0,
            bytemuck::bytes_of(&Global {
                vista: vista.to_cols_array_2d(),
                sol_vista: sol_vista.to_cols_array_2d(),
                ojo: camara.ojo.extend(mirada.y).to_array(),
                sol: sol.extend(tiempo).to_array(),
            }),
        );

        // Piezas ordenadas por (agua, malla): cada grupo es una llamada
        let mut orden: Vec<&Pieza> = piezas.iter().filter(|p| !p.malla.indices.is_empty()).collect();
        orden.sort_by_key(|p| (p.agua, p.malla.id));
        let datos: Vec<Instancia> = orden
            .iter()
            .map(|p| Instancia { m: p.transformacion.to_cols_array_2d(), color: p.color, extra: [p.agua as u32 as f32, 0.0, 0.0, 0.0] })
            .collect();
        let bytes: &[u8] = bytemuck::cast_slice(&datos);
        if bytes.len() as u64 > self.instancias.size() {
            self.instancias = buffer_instancias(&self.dispositivo, (bytes.len() as u64).next_power_of_two());
        }
        self.cola.write_buffer(&self.instancias, 0, bytes);
        let mut grupos: Vec<(u64, bool, std::ops::Range<u32>)> = vec![];
        for (i, p) in orden.iter().enumerate() {
            let i = i as u32;
            match grupos.last_mut() {
                Some((id, agua, r)) if *id == p.malla.id && *agua == p.agua => r.end = i + 1,
                _ => grupos.push((p.malla.id, p.agua, i..i + 1)),
            }
            let d = &self.dispositivo;
            self.mallas.entry(p.malla.id).or_insert_with(|| MallaGpu {
                vertices: d.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(&p.malla.vertices), usage: wgpu::BufferUsages::VERTEX }),
                indices: d.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(&p.malla.indices), usage: wgpu::BufferUsages::INDEX }),
                cuantos: p.malla.indices.len() as u32,
            });
        }

        let mut lote = self.dispositivo.create_command_encoder(&Default::default());
        let profundidad = |vista| {
            Some(wgpu::RenderPassDepthStencilAttachment {
                view: vista,
                depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Store }),
                stencil_ops: None,
            })
        };
        let dibujar = |paso: &mut wgpu::RenderPass, agua: bool| {
            paso.set_vertex_buffer(1, self.instancias.slice(..));
            for (id, _, rango) in grupos.iter().filter(|g| g.1 == agua) {
                let m = &self.mallas[id];
                paso.set_vertex_buffer(0, m.vertices.slice(..));
                paso.set_index_buffer(m.indices.slice(..), wgpu::IndexFormat::Uint32);
                paso.draw_indexed(0..m.cuantos, 0, rango.clone());
            }
        };
        {
            let mut paso = lote.begin_render_pass(&wgpu::RenderPassDescriptor { depth_stencil_attachment: profundidad(&self.sombra), ..Default::default() });
            paso.set_pipeline(&self.solo_sombra);
            paso.set_bind_group(0, &self.grupo_global, &[]);
            dibujar(&mut paso, false);
        }
        {
            let destino = cuadro.texture.create_view(&Default::default());
            let mut paso = lote.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.color,
                    resolve_target: Some(&destino),
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Discard },
                })],
                depth_stencil_attachment: profundidad(&self.profundidad),
                ..Default::default()
            });
            paso.set_bind_group(0, &self.grupo_global, &[]);
            paso.set_pipeline(&self.cielo);
            paso.draw(0..3, 0..1);
            paso.set_bind_group(1, &self.grupo_sombra, &[]);
            paso.set_pipeline(&self.solido);
            dibujar(&mut paso, false);
            paso.set_pipeline(&self.agua);
            dibujar(&mut paso, true);
        }
        self.cola.submit([lote.finish()]);
        cuadro.present();
    }
}
