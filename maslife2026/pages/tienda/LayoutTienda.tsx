import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useContenidoTienda, useEscucharEditor } from './useContenido';
import {
  leerCarrito, cambiarCantidad, vaciarCarrito, cargarCatalogo, depurarCarrito, quitarAgotados, catalogoEnCache, clp, MAX_UNIDADES, enVistaPrevia, salirDeVistaPrevia,
  CATEGORIAS, type Catalogo, type ItemCarrito,
} from '../../lib/tienda';

// Identidad de la clínica (la misma de la guía digital).
// Los colores y fuentes salen de variables CSS que fija el layout con el diseño que
// Rodrigo eligió en el editor del panel (Apariencia). Los valores de respaldo son
// la identidad Mas Life.
export const C = {
  petroleo: 'var(--t-primario, #0088A9)',
  petroleoClaro: 'color-mix(in srgb, var(--t-primario, #0088A9) 80%, white)',
  petroleoOscuro: 'color-mix(in srgb, var(--t-primario, #0088A9) 80%, black)',
  teal: '#00a89e',
  naranja: 'var(--t-acento, #0088A9)',
  menta: 'var(--t-suave, #E6F2F1)',
  mentaClara: 'color-mix(in srgb, var(--t-suave, #E6F2F1) 50%, white)',
  crema: '#F7F4EF', tinta: '#0F172A',
};
/** Plazo de entrega que se informa en ficha, carrito y checkout. */
export const PLAZO_ENTREGA = '3 a 6 días hábiles';

/** Medios de pago aceptados, junto al botón de pagar. */
export const MediosDePago: React.FC<{ className?: string }> = ({ className = 'mt-3' }) => (
  <div className={`${className} text-center`}>
    <p className="flex items-center justify-center gap-1 text-xs text-slate-500">
      <span aria-hidden="true" className="material-icons-round text-sm">lock</span>
      Pago seguro y cifrado. No guardamos los datos de tu tarjeta.
    </p>
    <ul className="mt-2 flex flex-wrap justify-center gap-1.5" aria-label="Medios de pago">
      {['Visa', 'Mastercard', 'American Express', 'Redcompra', 'Prepago'].map(m => (
        <li key={m} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600">{m}</li>
      ))}
    </ul>
  </div>
);

export const SANS = { fontFamily: "var(--t-texto, 'Inter'), system-ui, sans-serif" };
/** Fuente de títulos (Montserrat por defecto). Conserva el nombre SERIF por compatibilidad. */
export const SERIF = { fontFamily: "var(--t-titulos, 'Montserrat'), Arial, sans-serif", fontWeight: 800, letterSpacing: '-0.01em' } as const;

// Ajustes globales del diseño, limitados a la tienda (bordes, márgenes y ancho).
const ESTILOS_TEMA = `
@keyframes tienda-cinta { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.t-cinta { animation: tienda-cinta 28s linear infinite; }
@media (hover: hover) { .t-cinta-caja:hover .t-cinta { animation-play-state: paused; } }
.t-cinta span { color: inherit; }
@media (prefers-reduced-motion: reduce) { .t-cinta { animation: none; } }
.tienda-raiz[data-radio=suave] .rounded-3xl { border-radius: 1rem; }
.tienda-raiz[data-radio=recto] .rounded-3xl, .tienda-raiz[data-radio=recto] .rounded-2xl { border-radius: .375rem; }
.tienda-raiz[data-radio=recto] .rounded-full:not(.material-icons-round) { border-radius: .5rem; }
.tienda-raiz[data-espaciado=compacto] .t-sec { padding-top: 1.75rem; }
.tienda-raiz[data-espaciado=amplio] .t-sec { padding-top: 5rem; }
.tienda-raiz[data-ancho=amplio] .max-w-6xl { max-width: 80rem; }
`;
const FUENTES_CARGADAS = new Set(['Fraunces', 'Manrope', 'Inter', 'Montserrat']); // ya vienen en index.html

/** Carga desde Google Fonts las fuentes elegidas que aún no están en la página. */
function cargarFuentes(fuentes: string[]) {
  const faltan = fuentes.filter(f => f && !FUENTES_CARGADAS.has(f));
  if (!faltan.length) return;
  try {
    const href = `https://fonts.googleapis.com/css2?${faltan.map(f => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;600;700;800`).join('&')}&display=swap`;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href;
    document.head.appendChild(link);
    faltan.forEach(f => FUENTES_CARGADAS.add(f));
  } catch { /* sin document */ }
}

const WHATSAPP = 'https://wa.me/56965329974';
const REDES = [
  { nombre: 'Instagram', href: 'https://www.instagram.com/clinicamaslife/' },
  { nombre: 'Facebook', href: 'https://www.facebook.com/106841074135065' },
  { nombre: 'WhatsApp', href: WHATSAPP },
];

/** Logotipo en texto: evita cargar el PNG del logo (2 MB) en cada visita a la tienda. */
/** Usa el símbolo oficial como ícono de pestaña mientras se navega la tienda. */
function useIconoTienda(): void {
  useEffect(() => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"], link[rel="apple-touch-icon"]'));
    const antes = links.map(l => l.href);
    links.forEach(l => { l.href = l.rel === 'apple-touch-icon' ? '/tienda/icono-180.png' : (l.sizes?.value === '192x192' ? '/tienda/icono-192.png' : '/tienda/icono-32.png'); });
    return () => { links.forEach((l, i) => { l.href = antes[i]; }); };
  }, []);
}

/** Franja superior: si solo se despacha a una región y gratis, lo dice; si no, mensaje general. */
export function useTextoEnvio(): string {
  const [regiones, setRegiones] = useState<Array<{ nombre: string; envio: number }>>(() => (catalogoEnCache()?.regiones as any) || []);
  useEffect(() => { cargarCatalogo().then(c => setRegiones((c?.regiones as any) || [])).catch(() => { /* mensaje general */ }); }, []);
  const titulo = (t: string) => t.toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
  if (regiones.length >= 16 && regiones.every(r => Number(r.envio) === 0)) return 'Envío gratis a todo Chile';
  if (regiones.length === 1 && Number(regiones[0].envio) === 0) return `Envío gratis en la Región de ${titulo(regiones[0].nombre)}`;
  if (regiones.length > 0 && regiones.every(r => Number(r.envio) === 0)) return 'Envío gratis a domicilio';
  if (regiones.length === 0) return 'Envío gratis a todo Chile'; // aún sin datos: tarifas actuales $0 en las 16 regiones
  return 'Despacho a domicilio';
}

const Logotipo: React.FC<{ claro?: boolean }> = ({ claro = false }) => {
  const { marca } = useContenidoTienda();
  if (marca.logoUrl) {
    return (
      <Link to="/tienda" className="flex items-center gap-2" aria-label="Tienda Mas Life, inicio">
        <img src={marca.logoUrl} alt="Mas Life" style={{ height: marca.logoAltura, width: 'auto', maxWidth: 200 }} className="object-contain" />
        {marca.mostrarNombre && <span className={`text-[10px] font-extrabold uppercase tracking-[0.18em] ${claro ? 'text-white/60' : 'text-slate-500'}`}>Tienda</span>}
      </Link>
    );
  }
  return (
    <Link to="/tienda" className="flex items-center" aria-label="Tienda Mas Life, inicio">
      {/* Logo oficial (fondo blanco): en el pie oscuro va sobre una placa blanca. */}
      <span className={claro ? 'rounded-2xl bg-white px-3 py-2' : ''}>
        <img src="/tienda/logo-tienda.webp" alt="Tienda Mas Life" width={397} height={160} decoding="async"
          className="block w-auto" style={{ height: claro ? 52 : 54 }} />
      </span>
    </Link>
  );
};

/** Buscador y selector de categorías: llevan a /tienda?q=… o /tienda?cat=…, donde se filtra. */
const Buscador: React.FC<{ className?: string; autoFocus?: boolean }> = ({ className = '', autoFocus = false }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  useEffect(() => { setQ(params.get('q') || ''); }, [params]);
  return (
    <form role="search" className={`flex min-w-0 items-center gap-2 ${className}`}
      onSubmit={e => { e.preventDefault(); navigate(q.trim() ? `/tienda?q=${encodeURIComponent(q.trim())}` : '/tienda'); }}>
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 focus-within:border-slate-400">
        <span aria-hidden="true" className="material-icons-round text-lg text-slate-400">search</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar productos…" aria-label="Buscar productos"
          autoFocus={autoFocus} className="min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-sm text-slate-900 shadow-none outline-none ring-0 placeholder:text-slate-400 focus:border-0 focus:outline-none focus:ring-0" />
      </label>
    </form>
  );
};

const useUnidades = () => {
  const contar = () => leerCarrito().reduce((a, i) => a + i.cantidad, 0);
  const [n, setN] = useState(contar);
  useEffect(() => {
    const act = () => setN(contar());
    window.addEventListener('carrito', act);
    window.addEventListener('storage', act);
    return () => { window.removeEventListener('carrito', act); window.removeEventListener('storage', act); };
  }, []);
  return n;
};

/** Carrito lateral: se abre al agregar un producto, sin salir de la página. */
const CarritoLateral: React.FC<{ abierto: boolean; cerrar: () => void }> = ({ abierto, cerrar }) => {
  const navigate = useNavigate();
  const textoEnvio = useTextoEnvio();
  const [items, setItems] = useState<ItemCarrito[]>(leerCarrito);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(catalogoEnCache);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const act = () => setItems(leerCarrito());
    window.addEventListener('carrito', act);
    return () => window.removeEventListener('carrito', act);
  }, []);

  useEffect(() => {
    if (!abierto) return;
    setItems(leerCarrito());
    cargarCatalogo().then(setCatalogo).catch(() => { /* se muestra lo que haya en caché */ });
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [abierto, cerrar]);

  const porSku = new Map((catalogo?.productos || []).map(p => [p.sku, p]));
  const lineas = items.map(i => ({ ...i, p: porSku.get(i.sku) })).filter(l => l.p);
  const agotados = lineas.filter(l => l.p!.agotado);
  // El subtotal solo cuenta lo que se puede comprar; con agotados en el carrito no se avanza al pago.
  const subtotal = lineas.reduce((a, l) => a + (l.p!.agotado ? 0 : l.p!.precio * l.cantidad), 0);

  return (
    // Cerrado queda invisible (no solo fuera de pantalla): sin sombra en el borde y fuera del orden de tabulación.
    <div className={`fixed inset-0 z-50 overflow-hidden transition-[visibility] duration-200 ${abierto ? 'visible' : 'invisible pointer-events-none'}`} aria-hidden={!abierto}>
      <div onClick={cerrar} className={`absolute inset-0 bg-slate-900/40 transition-opacity duration-200 ${abierto ? 'opacity-100' : 'opacity-0'}`} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Tu carrito"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white outline-none transition-transform duration-200 ${abierto ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}`}
        style={SANS}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <p className="text-lg font-extrabold text-slate-900">Tu carrito</p>
          <button onClick={cerrar} aria-label="Cerrar carrito" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
            <span aria-hidden="true" className="material-icons-round">close</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5">
          {lineas.length === 0 && items.length > 0 && !catalogo && (
            <p className="py-16 text-center text-slate-500">Cargando tu carrito…</p>
          )}
          {lineas.length === 0 && (items.length === 0 || !!catalogo) && (
            <div className="py-16 text-center">
              <span className="material-icons-round text-5xl text-slate-300">shopping_bag</span>
              <p className="mt-2 text-slate-500">Tu carrito está vacío.</p>
            </div>
          )}
          {lineas.map(l => {
            const agotado = l.p!.agotado;
            return (
            <div key={l.sku} className="flex gap-3 border-b border-slate-100 py-4 last:border-0">
              <div className={`h-20 w-20 flex-none overflow-hidden rounded-xl bg-slate-100 ${agotado ? 'opacity-50 grayscale' : ''}`}>
                {l.p!.imagenes[0] && <img src={l.p!.imagenes[0]} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-bold ${agotado ? 'text-slate-500' : 'text-slate-900'}`}>{l.p!.nombre}</p>
                {agotado
                  ? <p className="mt-1 inline-flex rounded-full bg-red-50 px-2 py-0.5 text-xs font-extrabold text-red-700">Agotado</p>
                  : <p className="text-sm text-slate-500">{clp(l.p!.precio)}</p>}
                <div className="mt-2 flex items-center gap-2">
                  {!agotado && (
                    <div className="flex items-center rounded-full border border-slate-200">
                      <button aria-label="Quitar uno" onClick={() => setItems(cambiarCantidad(l.sku, l.cantidad - 1))} className="h-8 w-8 text-lg font-bold text-slate-600">−</button>
                      <span className="w-6 text-center text-sm font-bold" aria-live="polite">{l.cantidad}</span>
                      <button aria-label="Agregar uno" disabled={l.cantidad >= MAX_UNIDADES} onClick={() => setItems(cambiarCantidad(l.sku, l.cantidad + 1))} className="h-8 w-8 text-lg font-bold text-slate-600 disabled:opacity-30">+</button>
                    </div>
                  )}
                  <button onClick={() => setItems(cambiarCantidad(l.sku, 0))} className={`text-xs font-bold underline ${agotado ? 'text-red-700' : 'text-slate-400'}`}>Quitar</button>
                </div>
              </div>
              <p className={`text-sm font-extrabold ${agotado ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{clp(l.p!.precio * l.cantidad)}</p>
            </div>
            );
          })}
        </div>
        {lineas.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-4">
            <div className="flex justify-between text-base"><span className="text-slate-600">Subtotal</span><span className="font-extrabold text-slate-900">{clp(subtotal)}</span></div>
            <p className="mt-1 text-xs text-slate-500">{textoEnvio.startsWith('Envío gratis') ? `${textoEnvio}. Llega en ${PLAZO_ENTREGA}.` : 'El envío se calcula según tu región en el siguiente paso.'}</p>
            {agotados.length > 0 && (
              <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">
                {agotados.length === 1 ? 'Un producto de tu carrito se agotó.' : `${agotados.length} productos de tu carrito se agotaron.`} Quítalos para poder pagar.
                <button onClick={() => catalogo && setItems(quitarAgotados(catalogo))} className="mt-2 block font-extrabold underline">Quitar agotados</button>
              </div>
            )}
            <button onClick={() => { cerrar(); navigate('/tienda/checkout'); }} disabled={agotados.length > 0}
              className="mt-4 w-full rounded-full px-6 py-4 text-base font-extrabold text-white disabled:opacity-50" style={{ background: C.petroleo }}>
              {agotados.length > 0 ? 'Quita los agotados para pagar' : 'Ir a pagar'}
            </button>
            <div className="mt-2 flex items-center justify-between">
              <button onClick={cerrar} className="py-2 text-sm font-bold text-slate-500">Seguir comprando</button>
              <button onClick={() => setItems(vaciarCarrito())} className="py-2 text-sm font-bold text-slate-400 underline">Vaciar carrito</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/** Estructura común de la tienda: cabecera, carrito lateral y pie. */
export const LayoutTienda: React.FC<{ children: React.ReactNode; fondo?: string }> = ({ children, fondo = '#fff' }) => {
  const unidades = useUnidades();
  const [abierto, setAbierto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const { pathname, search } = useLocation();
  useEffect(() => { setBuscando(false); }, [pathname, search]);
  useEscucharEditor();
  const textoEnvio = useTextoEnvio();
  useIconoTienda();
  const { tema } = useContenidoTienda();
  useEffect(() => { cargarFuentes([tema.fuenteTitulos, tema.fuenteTexto]); }, [tema.fuenteTitulos, tema.fuenteTexto]);
  const variables = {
    '--t-primario': tema.colorPrimario, '--t-acento': tema.colorAcento, '--t-suave': tema.colorSuave,
    '--t-titulos': `'${tema.fuenteTitulos}'`, '--t-texto': `'${tema.fuenteTexto}'`,
  } as React.CSSProperties;

  // Cada página de la tienda parte arriba (al abrir un producto desde la lista, por ejemplo).
  useEffect(() => {
    try { window.scrollTo(0, 0); document.querySelector('main')?.closest('[class*="overflow-y-auto"]')?.scrollTo(0, 0); } catch { /* */ }
  }, [pathname]);
  const cerrar = React.useCallback(() => setAbierto(false), []);

  // Al entrar a cualquier página de la tienda, el carrito se cruza con el catálogo vigente.
  useEffect(() => { cargarCatalogo().then(depurarCarrito).catch(() => { /* sin catálogo no se toca el carrito */ }); }, []);

  useEffect(() => {
    const abrir = () => setAbierto(true);
    window.addEventListener('abrir-carrito', abrir);
    return () => window.removeEventListener('abrir-carrito', abrir);
  }, []);

  return (
    <div className="tienda-raiz flex min-h-full w-full flex-col" data-radio={tema.radio} data-espaciado={tema.espaciado} data-ancho={tema.ancho}
      style={{ ...variables, ...SANS, background: fondo, color: C.tinta }}>
      <style>{ESTILOS_TEMA}</style>
      {enVistaPrevia() && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-amber-400 px-4 py-2 text-center text-sm font-extrabold text-amber-950" role="status">
          <span>Vista previa: solo tú ves esto. La tienda está cerrada al público.</span>
          <span className="flex gap-3">
            <Link to="/admin/management" className="underline">Volver al panel</Link>
            <button onClick={() => { salirDeVistaPrevia(); window.location.assign('/tienda'); }} className="underline">Salir de la vista previa</button>
          </span>
        </div>
      )}
      {/* Cinta superior en movimiento (dos copias iguales para que el giro no tenga cortes). */}
      <div className="t-cinta-caja shrink-0 overflow-hidden py-2 text-sm font-extrabold uppercase tracking-wide text-white" style={{ background: C.naranja }} role="note" aria-label={textoEnvio}>
        <div className="t-cinta flex w-max">
          {[0, 1].map(copia => (
            <div key={copia} className="flex shrink-0 items-center" aria-hidden={copia === 1}>
              {Array.from({ length: 4 }).flatMap((_, k) => [
                <span key={`e${k}`} className="px-6">{textoEnvio}</span>,
                <span key={`s${k}`} aria-hidden="true" className="opacity-70">✦</span>,
                <span key={`o${k}`} className="px-6">Productos originales</span>,
                <span key={`t${k}`} aria-hidden="true" className="opacity-70">✦</span>,
              ])}
            </div>
          ))}
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logotipo />
          <Buscador className="mx-6 hidden flex-1 lg:flex" />
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => setBuscando(b => !b)} aria-label="Buscar productos" className="flex h-11 w-11 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100 lg:hidden">
              <span aria-hidden="true" className="material-icons-round text-2xl">{buscando ? 'close' : 'search'}</span>
            </button>
            <button onClick={() => setAbierto(true)} aria-label={`Abrir carrito, ${unidades} productos`}
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100">
              <span aria-hidden="true" className="material-icons-round text-2xl">shopping_bag</span>
              {unidades > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-black text-white" style={{ background: C.naranja }}>{unidades}</span>
              )}
            </button>
          </div>
        </div>
        {buscando && <div className="px-4 pb-3 lg:hidden"><Buscador autoFocus /></div>}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-auto px-2 pb-2 lg:px-4 lg:pb-4">
        <div className="mx-auto max-w-6xl rounded-3xl px-6 py-10 text-sm text-white/80 lg:px-10" style={{ background: C.petroleo }}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div>
              <Logotipo claro />
              <p className="mt-4 max-w-xs text-white/80">Bienestar para todos los días, con despacho a tu casa.</p>
            </div>
            <div>
              <p className="font-extrabold text-white">Ayuda</p>
              <ul className="mt-3 space-y-2">
                <li><Link to="/tienda/terminos" className="hover:underline">Términos, despacho y devoluciones</Link></li>
                <li><Link to="/privacidad" className="hover:underline">Privacidad</Link></li>
                <li><a href="mailto:maslife@clinicamaslife.cl" className="hover:underline">maslife@clinicamaslife.cl</a></li>
              </ul>
            </div>
            <div>
              <p className="font-extrabold text-white">¿Dudas antes de comprar?</p>
              <a href={WHATSAPP} target="_blank" rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-bold" style={{ color: C.petroleo }}>
                <span aria-hidden="true" className="material-icons-round text-base">chat</span> Escríbenos por WhatsApp
              </a>
              <ul className="mt-4 flex flex-wrap gap-4">
                {REDES.map(r => <li key={r.nombre}><a href={r.href} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.nombre}</a></li>)}
              </ul>
            </div>
          </div>
          <p className="mt-10 border-t border-white/15 pt-6 text-xs text-white/60">© {new Date().getFullYear()} Tienda Mas Life · Todos los derechos reservados.</p>
        </div>
      </footer>

      <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp"
        className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full shadow-lg shadow-slate-900/20" style={{ background: '#25D366' }}>
        <svg viewBox="0 0 24 24" width="30" height="30" fill="#fff" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.04c-.25.69-1.44 1.32-1.98 1.4-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.68-.62-2.96-1.28-4.9-4.27-5.04-4.47-.15-.2-1.2-1.6-1.2-3.05 0-1.45.76-2.16 1.03-2.46.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.25.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.49-.15.17-.31.39-.44.52-.15.15-.3.31-.13.6.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.38 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.39-.25.66-.15.27.1 1.72.81 2.01.96.3.15.49.22.57.34.07.12.07.71-.18 1.4Z"/></svg>
      </a>
      <CarritoLateral abierto={abierto} cerrar={cerrar} />
    </div>
  );
};

/** Bloque gris animado mientras carga (en vez de "Cargando…"). */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse rounded-2xl bg-slate-200/70 ${className}`} />
);
