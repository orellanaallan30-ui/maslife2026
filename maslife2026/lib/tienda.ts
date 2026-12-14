// Cliente de la tienda: catálogo (con caché), carrito local y pedido.
// El carrito guarda SOLO sku y cantidad: el precio que se cobra lo calcula el
// servidor (regla 3 de CLAUDE.md). localStorage/sessionStorage son solo una
// comodidad del navegador; todo funciona aunque estén bloqueados.

export interface ProductoTienda {
  sku: string; nombre: string; descripcion: string; imagenes: string[];
  categoria: 'salud' | 'suplementos' | 'rehabilitacion' | 'bienestar'; precio: number; agotado: boolean;
  registro: string | null;
}
export interface RegionTienda { codigo: string; nombre: string; envio: number; localidades: string[] }
export interface ContenidoBanner { titulo: string; destacado: string; bajada: string; boton: string }
export interface TemaTienda {
  colorPrimario: string; colorAcento: string; colorSuave: string; fuenteTitulos: string; fuenteTexto: string;
  radio: 'recto' | 'suave' | 'redondeado'; espaciado: 'compacto' | 'normal' | 'amplio'; ancho: 'normal' | 'amplio';
}
export interface ContenidoTienda {
  banner: ContenidoBanner; banner2: ContenidoBanner;
  marca: { logoUrl: string; logoAltura: number; mostrarNombre: boolean };
  imagenes: { banner: string; banner2: string };
  tema: TemaTienda;
  secciones: { categorias: boolean; banner2: boolean; beneficios: boolean; preguntas: boolean };
}
export interface Catalogo { activa: boolean; productos: ProductoTienda[]; regiones: RegionTienda[]; preview?: boolean; contenido?: Partial<ContenidoTienda> }

export const FUENTES = ['Fraunces', 'Manrope', 'Inter', 'Playfair Display', 'Lora', 'Montserrat', 'Poppins', 'DM Sans', 'Nunito', 'Cormorant Garamond'];

/** Diseño por defecto de la portada; el editor del panel lo reemplaza campo por campo. */
export const CONTENIDO_POR_DEFECTO: ContenidoTienda = {
  banner: { titulo: 'Suplementos originales', destacado: 'con envío gratis', bajada: 'Compra en minutos y recíbelo en tu casa.', boton: 'Comprar ahora' },
  banner2: { titulo: 'Arma tu pedido y', destacado: 'recíbelo en casa', bajada: 'Elige tus productos y te avisamos por correo cuando tu pedido salga.', boton: 'Comprar ahora' },
  marca: { logoUrl: '', logoAltura: 40, mostrarNombre: true },
  imagenes: { banner: '', banner2: '' },
  tema: { colorPrimario: '#0088A9', colorAcento: '#0088A9', colorSuave: '#E6F2F1', fuenteTitulos: 'Montserrat', fuenteTexto: 'Inter', radio: 'redondeado', espaciado: 'normal', ancho: 'normal' },
  secciones: { categorias: true, banner2: true, beneficios: true, preguntas: true },
};
export function contenidoConDefectos(c?: Partial<ContenidoTienda> | null): ContenidoTienda {
  const d = CONTENIDO_POR_DEFECTO;
  const mezclar = (base: ContenidoBanner, v?: Partial<ContenidoBanner>): ContenidoBanner =>
    ({ titulo: v?.titulo || base.titulo, destacado: v?.destacado || base.destacado, bajada: v?.bajada || base.bajada, boton: v?.boton || base.boton });
  return {
    banner: mezclar(d.banner, c?.banner), banner2: mezclar(d.banner2, c?.banner2),
    marca: { ...d.marca, ...(c?.marca || {}) },
    imagenes: { ...d.imagenes, ...(c?.imagenes || {}) },
    tema: { ...d.tema, ...(c?.tema || {}) },
    secciones: { ...d.secciones, ...(c?.secciones || {}) },
  };
}

// Borrador en vivo del editor (solo en vista previa): la cabecera y la portada lo leen.
let borradorEditor: ContenidoTienda | null = null;
export const borradorEnVivo = () => borradorEditor;
export function fijarBorrador(c: ContenidoTienda) {
  borradorEditor = c;
  try { window.dispatchEvent(new Event('tienda-contenido')); } catch { /* */ }
}
export const MENSAJE_EDITOR = 'maslife-tienda-contenido';
/** Token admin de esta pestaña (para el modo prueba del checkout). */
export const tokenAdminPestana = (): string => { try { return sessionStorage.getItem('maslife_admin_token') || ''; } catch { return ''; } };
export interface ItemCarrito { sku: string; cantidad: number }
export interface EstadoPedido {
  status: string; amount?: number; envio?: number;
  items?: Array<{ sku: string; nombre: string; cantidad: number; precio: number }>;
}

export const CATEGORIAS: Record<ProductoTienda['categoria'], string> = {
  salud: 'Salud', suplementos: 'Suplementos', rehabilitacion: 'Rehabilitación', bienestar: 'Bienestar',
};

export const clp = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

// ── Carrito ───────────────────────────────────────────────────────────────

const CLAVE = 'maslife_carrito_v1';
export const MAX_UNIDADES = 10;
/** El carrito se vacía solo si pasan estos días sin tocarlo (o si es de antes de esta regla). */
export const CARRITO_VIGENCIA_MS = 3 * 24 * 60 * 60 * 1000;
const CLAVE_T = 'maslife_carrito_t';
let carritoMemoria: ItemCarrito[] = [];

export function leerCarrito(): ItemCarrito[] {
  try {
    const t = Number(localStorage.getItem(CLAVE_T) || 0);
    if (localStorage.getItem(CLAVE) && (!t || Date.now() - t > CARRITO_VIGENCIA_MS)) {
      localStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE_T); carritoMemoria = [];
      return [];
    }
    const raw = JSON.parse(localStorage.getItem(CLAVE) || '[]');
    if (!Array.isArray(raw)) return carritoMemoria;
    return raw
      .filter((i: any) => typeof i?.sku === 'string' && Number.isInteger(i?.cantidad) && i.cantidad > 0)
      .map((i: any) => ({ sku: i.sku, cantidad: Math.min(i.cantidad, MAX_UNIDADES) }));
  } catch { return carritoMemoria; }
}

export function guardarCarrito(items: ItemCarrito[]): void {
  carritoMemoria = items;
  try {
    if (items.length) { localStorage.setItem(CLAVE, JSON.stringify(items)); localStorage.setItem(CLAVE_T, String(Date.now())); }
    else { localStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE_T); }
  } catch { /* modo privado: queda en memoria */ }
  try { window.dispatchEvent(new Event('carrito')); } catch { /* sin window (tests) */ }
}

export function agregarAlCarrito(sku: string, cantidad = 1): ItemCarrito[] {
  const items = leerCarrito();
  const it = items.find(i => i.sku === sku);
  if (it) it.cantidad = Math.min(it.cantidad + cantidad, MAX_UNIDADES);
  else items.push({ sku, cantidad: Math.min(cantidad, MAX_UNIDADES) });
  guardarCarrito(items);
  return items;
}

export function cambiarCantidad(sku: string, cantidad: number): ItemCarrito[] {
  const items = leerCarrito()
    .map(i => (i.sku === sku ? { ...i, cantidad: Math.min(Math.max(cantidad, 0), MAX_UNIDADES) } : i))
    .filter(i => i.cantidad > 0);
  guardarCarrito(items);
  return items;
}

/**
 * Quita del carrito lo que ya no está en el catálogo (despublicado, o un borrador
 * agregado en la vista previa). Sin esto el ícono contaba productos que el carrito
 * no mostraba y que no se podían quitar.
 */
export function depurarCarrito(c: Pick<Catalogo, 'productos'>): ItemCarrito[] {
  const validos = new Set((c.productos || []).map(p => p.sku));
  const items = leerCarrito();
  const limpios = items.filter(i => validos.has(i.sku));
  if (limpios.length !== items.length) guardarCarrito(limpios);
  return limpios;
}

/** SKUs del carrito que el catálogo vigente marca como agotados. */
export function skusAgotados(c: Pick<Catalogo, 'productos'> | null, items: ItemCarrito[]): Set<string> {
  const agotados = new Set((c?.productos || []).filter(p => p.agotado).map(p => p.sku));
  return new Set(items.filter(i => agotados.has(i.sku)).map(i => i.sku));
}

/** Saca del carrito los productos agotados (el cliente lo pide con "Quitar agotados"). */
export function quitarAgotados(c: Pick<Catalogo, 'productos'>): ItemCarrito[] {
  const items = leerCarrito();
  const fuera = skusAgotados(c, items);
  if (!fuera.size) return items;
  const limpios = items.filter(i => !fuera.has(i.sku));
  guardarCarrito(limpios);
  return limpios;
}

export const vaciarCarrito = (): ItemCarrito[] => { guardarCarrito([]); return []; };

/** Abre el carrito lateral desde cualquier parte de la tienda. */
export const abrirCarrito = () => { try { window.dispatchEvent(new Event('abrir-carrito')); } catch { /* */ } };

/** Clave de un intento de pago: el servidor no crea dos pedidos con la misma. */
export function nuevaClaveCheckout(): string {
  try { return crypto.randomUUID(); } catch {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
}

// ── Vista previa (solo con sesión de admin) ──────────────────────────────
// /tienda?vista=previa muestra la tienda con los productos en borrador aunque esté
// cerrada. Usa el token admin de esta pestaña; el servidor lo verifica. Sin token,
// la tienda se ve como la ve cualquier cliente.

const CLAVE_PREVIA = 'maslife_tienda_previa';
const tokenAdmin = (): string => { try { return sessionStorage.getItem('maslife_admin_token') || ''; } catch { return ''; } };

export function enVistaPrevia(): boolean {
  if (!tokenAdmin()) return false;
  try {
    if (new URLSearchParams(window.location.search).get('vista') === 'previa') sessionStorage.setItem(CLAVE_PREVIA, '1');
    return sessionStorage.getItem(CLAVE_PREVIA) === '1';
  } catch { return false; }
}

export function salirDeVistaPrevia(): void {
  try { sessionStorage.removeItem(CLAVE_PREVIA); sessionStorage.removeItem('maslife_catalogo_v1'); } catch { /* */ }
  enMemoria = null;
}

// ── Catálogo con caché (memoria + sessionStorage) ────────────────────────
// El servidor lo entrega por GET cacheado en la CDN; aquí además se recuerda
// durante la visita para que ficha y checkout se pinten al instante.

const CLAVE_CATALOGO = 'maslife_catalogo_v1';
const VIGENCIA_MS = 60_000;
let enMemoria: { t: number; c: Catalogo } | null = null;
let enCurso: Promise<Catalogo> | null = null;

// El último diseño publicado se recuerda en el navegador: así la tienda se pinta con
// sus colores desde el primer instante y no con los de respaldo mientras llega el catálogo.
const CLAVE_CONTENIDO = 'maslife_tienda_contenido_v1';
function recordarContenido(c?: Partial<ContenidoTienda>) {
  if (!c) return;
  try { localStorage.setItem(CLAVE_CONTENIDO, JSON.stringify(c)); } catch { /* */ }
}
/** Diseño para pintar ya: el del catálogo en caché o, si no hay, el último que se vio. */
export function contenidoInicial(): Partial<ContenidoTienda> | null {
  const c = catalogoEnCache();
  if (c) return c.contenido || null;
  if (enVistaPrevia()) return null;
  try { const raw = JSON.parse(localStorage.getItem(CLAVE_CONTENIDO) || 'null'); return raw && typeof raw === 'object' ? raw : null; } catch { return null; }
}

/** Catálogo guardado en esta visita (puede estar algo viejo); null si no hay. */
export function catalogoEnCache(): Catalogo | null {
  const previa = enVistaPrevia();
  const valido = (c: Catalogo) => !!c.preview === previa; // no mezclar vista previa con la pública
  if (enMemoria && valido(enMemoria.c)) return enMemoria.c;
  try {
    const raw = JSON.parse(sessionStorage.getItem(CLAVE_CATALOGO) || 'null');
    if (raw?.c?.productos && valido(raw.c)) { enMemoria = raw; return raw.c; }
  } catch { /* sin sessionStorage */ }
  return null;
}

export async function cargarCatalogo(forzar = false): Promise<Catalogo> {
  const previa = enVistaPrevia();
  if (!forzar && enMemoria && !!enMemoria.c.preview === previa && Date.now() - enMemoria.t < VIGENCIA_MS) return enMemoria.c;
  if (enCurso) return enCurso;
  enCurso = (async () => {
    const r = previa
      ? await fetch('/api/admin-auth?action=shop-preview', { headers: { Authorization: `Bearer ${tokenAdmin()}` } })
      : await fetch('/api/book-appointment?shop=catalog');
    const j = await r.json().catch(() => ({}));
    if (previa && r.status === 401) { salirDeVistaPrevia(); throw new Error('Tu sesión de admin venció. Vuelve a entrar al panel.'); }
    if (!r.ok) throw new Error(j.error || 'No pudimos cargar la tienda');
    enMemoria = { t: Date.now(), c: j as Catalogo };
    try { sessionStorage.setItem(CLAVE_CATALOGO, JSON.stringify(enMemoria)); } catch { /* */ }
    if (!previa) recordarContenido((j as Catalogo).contenido);
    if (Array.isArray((j as Catalogo).productos)) depurarCarrito(j as Catalogo);
    return j as Catalogo;
  })();
  try { return await enCurso; } finally { enCurso = null; }
}

export async function cargarProducto(sku: string): Promise<ProductoTienda> {
  if (enVistaPrevia()) {
    const p = (await cargarCatalogo()).productos.find(x => x.sku === sku);
    if (!p) throw new Error('Producto no encontrado');
    return p;
  }
  const r = await fetch(`/api/book-appointment?shop=product&sku=${encodeURIComponent(sku)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Producto no encontrado');
  return j.producto as ProductoTienda;
}

export async function estadoPedido(orderId: string, paymentId?: string): Promise<EstadoPedido> {
  const r = await fetch('/api/book-appointment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'shop-order-status', orderId, paymentId }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'No pudimos verificar tu compra');
  return j as EstadoPedido;
}
