import React, { Suspense, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { ImportarShopify } from './ImportarShopify';
import { imprimirPedido, datosParaBlue } from './tienda/imprimirPedido';
// Las secciones pesadas se cargan solo al abrirlas: el panel abre más rápido en el celular.
const EditorTienda = React.lazy(() => import('./tienda/EditorTienda').then(m => ({ default: m.EditorTienda })));
const CotizadorEnvios = React.lazy(() => import('./tienda/CotizadorEnvios').then(m => ({ default: m.CotizadorEnvios })));
const Rentabilidad = React.lazy(() => import('./tienda/Rentabilidad').then(m => ({ default: m.Rentabilidad })));
const Cargando = () => (
  <div className="space-y-3" aria-busy="true" aria-label="Cargando">
    {[0, 1].map(i => <div key={i} className="h-40 animate-pulse rounded-3xl bg-slate-100" />)}
  </div>
);

// Dropi queda pausado: la tienda trabaja con productos propios. Se reactiva con true.
const DROPI_ACTIVO = false;

// Pestaña "Tienda" del panel admin: ajustes, búsqueda e importación desde Dropi,
// aprobación de productos y pedidos. Todo pasa por /api/admin-auth?action=shop-*.

type AdminFetch = (method: string, body?: object, action?: string) => Promise<Response>;

const CATEGORIAS = [
  { id: 'rehabilitacion', label: 'Rehabilitación' },
  { id: 'salud', label: 'Salud' },
  { id: 'bienestar', label: 'Bienestar' },
  { id: 'suplementos', label: 'Suplementos' },
];
const ESTADO_COLOR: Record<string, string> = {
  borrador: 'bg-slate-100 text-slate-600', publicado: 'bg-emerald-50 text-emerald-700',
  agotado: 'bg-amber-50 text-amber-700', pausado: 'bg-slate-200 text-slate-700',
};
const clp = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-CL')}`);
const caja = 'bg-white rounded-3xl border border-slate-200 shadow-sm p-5 lg:p-6';
const input = 'rounded-xl border-2 border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-500';
const boton = 'rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest disabled:opacity-50';
const TRANSPORTISTAS = ['Blue Express', 'Starken', 'Chilexpress', 'Correos de Chile', 'Urbano', 'Otro'];
const PROPIO_VACIO = { nombre: '', categoria: 'suplementos', costo: '', stock: '', precio_manual: '', resolucion_sanitaria: '', descripcion: '', consumible: true, imagenes: [] as string[] };
export type TiendaSeccion = Seccion;
type Seccion = 'resumen' | 'pedidos' | 'productos' | 'rentabilidad' | 'envios' | 'apariencia' | 'ajustes';
const SECCIONES: Array<{ id: Seccion; label: string; icono: string }> = [
  { id: 'resumen', label: 'Resumen', icono: 'dashboard' },
  { id: 'pedidos', label: 'Pedidos', icono: 'receipt_long' },
  { id: 'productos', label: 'Productos', icono: 'inventory_2' },
  { id: 'rentabilidad', label: 'Rentabilidad', icono: 'insights' },
  { id: 'envios', label: 'Envíos', icono: 'local_shipping' },
  { id: 'apariencia', label: 'Apariencia', icono: 'palette' },
  { id: 'ajustes', label: 'Ajustes', icono: 'tune' },
];

/** Con `seccion` controlada (menú lateral del panel admin) se oculta la barra interna. */
export const TiendaAdmin: React.FC<{
  adminFetch: AdminFetch;
  seccion?: Seccion;
  onSeccion?: (s: Seccion) => void;
  alCargar?: (datos: any) => void;
}> = ({ adminFetch, seccion: seccionControlada, onSeccion, alCargar }) => {
  const [datos, setDatos] = useState<any>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [ajustes, setAjustes] = useState<any>(null);
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<any[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [importar, setImportar] = useState<Record<number, { categoria: string; variacion: string }>>({});
  const [ocupado, setOcupado] = useState('');
  const [propio, setPropio] = useState(PROPIO_VACIO);
  const [envio, setEnvio] = useState<Record<string, { transportista: string; tracking: string; url: string }>>({});
  const [seccionLocal, setSeccionLocal] = useState<Seccion>('resumen');
  const seccion = seccionControlada ?? seccionLocal;
  const setSeccion = (s: Seccion) => { setSeccionLocal(s); onSeccion?.(s); };

  const llamar = async (method: string, body: object | undefined, action: string) => {
    const r = await adminFetch(method, body, action);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  };

  const cargar = async () => {
    try {
      const j = await llamar('GET', undefined, 'shop-admin');
      setDatos(j);
      alCargar?.(j);
      setAjustes({
        tiendaActiva: j.ajustes.tiendaActiva, margen: Math.round(j.ajustes.margen * 10000) / 100, comisionPct: Math.round(j.ajustes.comisionPct * 10000) / 100,
        umbralStock: j.ajustes.umbralStock, tarifasRegion: { ...j.ajustes.tarifasRegion },
      });
    } catch (e: any) { setAviso({ tipo: 'error', texto: e.message }); }
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const ok = (texto: string) => setAviso({ tipo: 'ok', texto });
  const fallo = (e: any) => setAviso({ tipo: 'error', texto: e?.message || 'Error' });

  const guardarAjustes = async () => {
    setOcupado('ajustes');
    try {
      const j = await llamar('POST', {
        tiendaActiva: ajustes.tiendaActiva, margen: Number(ajustes.margen) / 100, comisionPct: Number(ajustes.comisionPct) / 100,
        umbralStock: Number(ajustes.umbralStock), tarifasRegion: ajustes.tarifasRegion,
      }, 'shop-settings');
      ok(`Ajustes guardados${j.actualizados ? ` · ${j.actualizados} precios recalculados` : ''}.`);
      await cargar();
    } catch (e) { fallo(e); }
    setOcupado('');
  };

  const buscar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuscando(true); setResultados(null);
    try {
      const j = await llamar('GET', undefined, `shop-dropi-search&q=${encodeURIComponent(busqueda)}`);
      setResultados(j.productos || []);
    } catch (err) { fallo(err); }
    setBuscando(false);
  };

  const importarProducto = async (p: any) => {
    const sel = importar[p.dropiId] || { categoria: '', variacion: '' };
    if (!sel.categoria) { setAviso({ tipo: 'error', texto: 'Elige la categoría antes de importar.' }); return; }
    setOcupado(`imp-${p.dropiId}`);
    try {
      const j = await llamar('POST', { dropiId: p.dropiId, variationId: sel.variacion || null, categoria: sel.categoria }, 'shop-import');
      ok(`Importado como borrador: ${j.sku}. Revísalo abajo y apruébalo para publicarlo.`);
      await cargar();
    } catch (e) { fallo(e); }
    setOcupado('');
  };

  const editar = async (id: string, cambios: object, aprobar = false, mensaje = 'Producto actualizado.') => {
    setOcupado(id);
    try {
      // Actualiza solo ese producto en pantalla: sin volver a descargar todo el panel.
      const j = await llamar('POST', { id, cambios, aprobar }, 'shop-product');
      setDatos((d: any) => ({ ...d, productos: d.productos.map((p: any) => (p.id === id ? { ...p, ...j.producto } : p)) }));
      ok(mensaje);
    } catch (e) { fallo(e); }
    setOcupado('');
  };

  /** Sube una foto al bucket público de la tienda con una URL firmada del servidor. */
  const subirFoto = async (file: File): Promise<string | null> => {
    if (file.size > 5 * 1024 * 1024) { setAviso({ tipo: 'error', texto: 'La foto pesa más de 5 MB.' }); return null; }
    try {
      const j = await llamar('POST', { tipo: file.type }, 'shop-image-upload-url');
      const { error } = await supabase.storage.from('shop-images').uploadToSignedUrl(j.path, j.token, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      return j.publicUrl as string;
    } catch (e) { fallo(e); return null; }
  };

  const crearPropio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (propio.categoria === 'suplementos' && !propio.resolucion_sanitaria.trim()) {
      setAviso({ tipo: 'error', texto: 'Copia el número de registro sanitario que aparece en la etiqueta.' });
      return;
    }
    setOcupado('propio');
    try {
      const j = await llamar('POST', { ...propio, costo: Number(propio.costo), stock: Number(propio.stock), precio_manual: propio.precio_manual ? Number(propio.precio_manual) : null }, 'shop-own-product');
      ok(`Producto creado como borrador (${j.sku}). Revísalo abajo y apruébalo para publicarlo.`);
      setPropio(PROPIO_VACIO);
      await cargar();
    } catch (err) { fallo(err); }
    setOcupado('');
  };

  const marcarEnviado = async (orderId: string) => {
    const d = envio[orderId] || { transportista: '', tracking: '', url: '' };
    setOcupado(`env-${orderId}`);
    try {
      const j = await llamar('POST', { orderId, ...d }, 'shop-shipped');
      ok(j.avisado ? 'Pedido marcado como enviado. Le avisamos al cliente por correo.' : 'Pedido marcado como enviado, pero el correo al cliente no salió.');
      await cargar();
    } catch (e) { fallo(e); }
    setOcupado('');
  };

  const sincronizar = async () => {
    setOcupado('sync');
    try {
      const j = await llamar('POST', {}, 'shop-sync');
      ok(`Stock sincronizado: ${j.revisados} revisados, ${j.cambios} con cambios, ${j.errores} errores.`);
      await cargar();
    } catch (e) { fallo(e); }
    setOcupado('');
  };

  if (!datos || !ajustes) {
    return aviso ? <p className="rounded-2xl bg-red-50 p-4 text-red-700">{aviso.texto}</p>
      : <span className="material-icons-round text-slate-300 animate-spin">sync</span>;
  }

  const porDespachar = datos.pedidos.filter((o: any) => o.despacho_estado === 'por_despachar').length;

  return (
    <div className="min-w-0 space-y-5">
      {aviso && (
        <div className={`rounded-2xl p-4 text-sm font-bold ${aviso.tipo === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
          {aviso.texto}
          <button onClick={() => setAviso(null)} className="ml-3 underline">cerrar</button>
        </div>
      )}

      {/* Sub-pestañas de la tienda (se desplazan en móvil); el panel admin usa su menú lateral */}
      {seccionControlada === undefined && <nav className="sticky top-0 z-20 -mx-1 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100/95 p-1 shadow-sm backdrop-blur" aria-label="Secciones de la tienda">
        {SECCIONES.map(t => (
          <button key={t.id} onClick={() => setSeccion(t.id)} aria-current={seccion === t.id ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black uppercase tracking-widest ${seccion === t.id ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}>
            <span aria-hidden="true" className="material-icons-round text-base">{t.icono}</span>{t.label}
            {t.id === 'pedidos' && porDespachar > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[10px] text-white">{porDespachar}</span>}
          </button>
        ))}
      </nav>}

      {seccion === 'resumen' && (
        <section className={caja}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-black text-slate-800">Resumen de la tienda</h3>
            <span className={`rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest ${datos.ajustes.tiendaActiva ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
              {datos.ajustes.tiendaActiva ? 'Abierta al público' : 'Cerrada al público'}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { n: porDespachar, t: 'Por despachar', s: 'pedidos' as Seccion },
              { n: datos.productos.filter((p: any) => p.estado === 'publicado').length, t: 'Publicados', s: 'productos' as Seccion },
              { n: datos.productos.filter((p: any) => p.estado === 'borrador').length, t: 'En borrador', s: 'productos' as Seccion },
              { n: datos.productos.filter((p: any) => p.estado === 'agotado').length, t: 'Agotados', s: 'productos' as Seccion },
            ].map(k => (
              <button key={k.t} onClick={() => setSeccion(k.s)} className="rounded-2xl bg-slate-50 p-4 text-left hover:bg-slate-100">
                <p className="text-2xl font-black text-slate-900">{k.n}</p><p className="text-xs font-bold text-slate-500">{k.t}</p>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/tienda?vista=previa" className={`${boton} bg-slate-800 text-white`}>Ver tienda como cliente</a>
            <a href="/tienda?vista=previa" className={`${boton} bg-amber-400 text-amber-950`}>Compra de prueba</a>
            <button onClick={() => setSeccion('apariencia')} className={`${boton} bg-slate-100 text-slate-700`}>Editar portada</button>
          </div>
          <p className="mt-3 text-xs text-slate-500">La compra de prueba usa la vista previa: agrega un producto y paga con MercadoPago. Es un pago real; el pedido queda marcado como PRUEBA.</p>
        </section>
      )}

      <Suspense fallback={<Cargando />}>
        {seccion === 'rentabilidad' && (
          <Rentabilidad datos={datos} llamar={llamar} editar={editar} recargar={cargar}
            alCambiarAjustes={c => setDatos((d: any) => ({ ...d, ajustes: { ...d.ajustes, ...c } }))}
            avisar={(tipo, texto) => setAviso({ tipo, texto })} />
        )}
        {seccion === 'envios' && (
          <CotizadorEnvios datos={datos} llamar={llamar} alGuardar={cargar} editar={editar}
            avisar={(tipo, texto) => setAviso({ tipo, texto })} />
        )}
        {seccion === 'apariencia' && <EditorTienda adminFetch={adminFetch} inicial={datos.ajustes.contenido} alGuardar={cargar} />}
      </Suspense>

      {seccion === 'ajustes' && (
      <section className={caja}>
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <h3 className="font-black text-slate-800">Ajustes de la tienda</h3>
          {/* Misma pestaña: la sesión admin vive en sessionStorage, que es por pestaña. */}
          <a href="/tienda?vista=previa" className={`${boton} bg-slate-800 text-white text-center lg:ml-auto`}>Ver tienda como cliente</a>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={ajustes.tiendaActiva} onChange={e => setAjustes({ ...ajustes, tiendaActiva: e.target.checked })} className="h-4 w-4 accent-teal-500" />
            Tienda abierta al público (/tienda)
          </label>
        </div>
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-4 text-sm">
          <label className="flex flex-col gap-1 font-bold text-slate-600">Margen (%)
            <input type="number" min={0} max={80} step={1} className={input} value={ajustes.margen} onChange={e => setAjustes({ ...ajustes, margen: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Comisión pasarela (%)
            <input type="number" min={0} max={15} step={0.01} className={input} value={ajustes.comisionPct} onChange={e => setAjustes({ ...ajustes, comisionPct: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 font-bold text-slate-600">Agotado bajo (unidades)
            <input type="number" min={0} max={100} className={input} value={ajustes.umbralStock} onChange={e => setAjustes({ ...ajustes, umbralStock: e.target.value })} />
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-500">Precio = tu costo por unidad ÷ (1 − margen − comisión), terminado en 990. Al cambiar margen o comisión se recalculan todos los precios.</p>

        <h4 className="mt-6 font-black text-slate-700 text-sm">Envío por región (CLP) — vacío = sin despacho a esa región</h4>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {datos.regiones.map((r: any) => (
            <label key={r.codigo} className="flex flex-col gap-1 text-xs font-bold text-slate-600">
              {r.nombre}
              <input type="number" min={0} step={10} className={input} placeholder="sin despacho"
                value={ajustes.tarifasRegion[r.codigo] ?? ''}
                onChange={e => setAjustes({ ...ajustes, tarifasRegion: { ...ajustes.tarifasRegion, [r.codigo]: e.target.value } })} />
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 items-center">
          <button onClick={guardarAjustes} disabled={ocupado === 'ajustes'} className={`${boton} bg-teal-500 text-white`}>Guardar ajustes</button>
        </div>
      </section>

      )}

      {seccion === 'productos' && (<>
      {/* Importar productos desde el CSV de Shopify */}
      <ImportarShopify adminFetch={adminFetch} alTerminar={cargar} />

      {/* Producto con stock propio */}
      <section className={caja}>
        <h3 className="font-black text-slate-800">Agregar producto de tu stock</h3>
        <p className="mt-1 text-xs text-slate-500">Para lo que tienes en la clínica y despachas tú. El precio sale de la fórmula con el costo por unidad; el stock baja solo con cada venta pagada.</p>
        <form onSubmit={crearPropio} className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-3 text-sm">
          <input className={`${input} lg:col-span-2`} placeholder="Nombre (ej: Magnesio 120 cápsulas)" required value={propio.nombre} onChange={e => setPropio({ ...propio, nombre: e.target.value })} />
          <select className={input} value={propio.categoria} onChange={e => setPropio({ ...propio, categoria: e.target.value })} aria-label="Categoría">
            {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <input className={input} type="number" min={1} placeholder="Costo por unidad (CLP)" required value={propio.costo} onChange={e => setPropio({ ...propio, costo: e.target.value })} />
          <input className={input} type="number" min={0} placeholder="Unidades en stock" required value={propio.stock} onChange={e => setPropio({ ...propio, stock: e.target.value })} />
          <input className={input} type="number" min={1} placeholder="Precio fijo (opcional, reemplaza la fórmula)" value={propio.precio_manual} onChange={e => setPropio({ ...propio, precio_manual: e.target.value })} />
          <input className={input} placeholder={propio.categoria === 'suplementos' ? 'Registro sanitario (de la etiqueta)' : 'Registro sanitario (si aplica)'}
            value={propio.resolucion_sanitaria} onChange={e => setPropio({ ...propio, resolucion_sanitaria: e.target.value })} />
          <textarea className={`${input} lg:col-span-3`} rows={3} placeholder="Descripción para la tienda (sin prometer curas ni efectos terapéuticos)"
            value={propio.descripcion} onChange={e => setPropio({ ...propio, descripcion: e.target.value })} />
          <div className="lg:col-span-3 flex flex-wrap items-center gap-3">
            <label className={`${boton} cursor-pointer bg-slate-100 text-slate-700`}>
              Subir foto
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const url = await subirFoto(f); if (url) setPropio(prev => ({ ...prev, imagenes: [...prev.imagenes, url].slice(0, 8) })); }} />
            </label>
            {propio.imagenes.map(u => (
              <span key={u} className="relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200">
                <img src={u} alt="" className="h-full w-full object-cover" />
                <button type="button" aria-label="Quitar foto" onClick={() => setPropio(prev => ({ ...prev, imagenes: prev.imagenes.filter(x => x !== u) }))}
                  className="absolute right-0 top-0 rounded-bl-lg bg-white/90 px-1 text-xs font-black text-slate-600">×</button>
              </span>
            ))}
            <label className="flex items-center gap-1 text-xs font-bold text-slate-600">
              <input type="checkbox" checked={propio.consumible} onChange={e => setPropio({ ...propio, consumible: e.target.checked })} className="accent-teal-500" /> Consumible (recompra)
            </label>
            <button disabled={ocupado === 'propio'} className={`${boton} bg-teal-500 text-white lg:ml-auto`}>Crear como borrador</button>
          </div>
        </form>
      </section>

      {/* Buscar en Dropi (pausado: por ahora solo productos propios) */}
      {DROPI_ACTIVO && <section className={caja}>
        <h3 className="font-black text-slate-800">Agregar productos desde Dropi</h3>
        <form onSubmit={buscar} className="mt-3 flex flex-col sm:flex-row gap-3">
          <input className={`${input} flex-1`} placeholder="Ej: rodillera, banda elástica, masajeador" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          <button disabled={buscando} className={`${boton} bg-slate-800 text-white`}>{buscando ? 'Buscando…' : 'Buscar'}</button>
        </form>
        {resultados && resultados.length === 0 && <p className="mt-3 text-sm text-slate-500">Sin resultados.</p>}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
          {(resultados || []).map(p => {
            const sel = importar[p.dropiId] || { categoria: '', variacion: '' };
            const setSel = (c: Partial<typeof sel>) => setImportar({ ...importar, [p.dropiId]: { ...sel, ...c } });
            return (
              <div key={p.dropiId} className="flex gap-3 rounded-2xl border border-slate-200 p-3">
                <div className="h-20 w-20 flex-none overflow-hidden rounded-xl bg-slate-100">{p.imagenes[0] && <img src={p.imagenes[0]} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-bold text-slate-800">{p.nombre}</p>
                  <p className="text-xs text-slate-500">Costo {clp(p.costo)} · venta sugerida {clp(p.precioSugerido)} · stock {p.stock}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select className={input} value={sel.categoria} onChange={e => setSel({ categoria: e.target.value })} aria-label="Categoría">
                      <option value="">Categoría</option>
                      {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    {p.tipo === 'VARIABLE' && (
                      <select className={input} value={sel.variacion} onChange={e => setSel({ variacion: e.target.value })} aria-label="Variación">
                        <option value="">Variación</option>
                        {p.variaciones.map((v: any) => <option key={v.id} value={v.id}>{v.atributos || v.sku} · stock {v.stock}</option>)}
                      </select>
                    )}
                    <button onClick={() => importarProducto(p)} disabled={ocupado === `imp-${p.dropiId}`} className={`${boton} bg-teal-500 text-white`}>Importar</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>}

      {/* Productos */}
      <section className={caja}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="font-black text-slate-800">Productos ({datos.productos.length})</h3>
          {DROPI_ACTIVO && <button onClick={sincronizar} disabled={ocupado === 'sync'} className={`${boton} bg-slate-100 text-slate-700`}>Sincronizar stock ahora</button>}
        </div>
        {datos.productos.length === 0 && <p className="mt-3 text-sm text-slate-500">Aún no hay productos. Créalos arriba.</p>}
        <div className="mt-4 space-y-3">
          {datos.productos.map((p: any) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-800">
                    {p.nombre}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-widest ${p.origen === 'propio' ? 'bg-indigo-50 text-indigo-700' : 'bg-orange-50 text-orange-700'}`}>{p.origen === 'propio' ? 'Stock propio' : 'Dropi'}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.sku} · costo {clp(p.costo)} · venta <b>{clp(p.precio_venta)}</b> · stock {p.stock}
                    {p.aprobado_at ? ` · aprobado ${new Date(p.aprobado_at).toLocaleDateString('es-CL')}` : ' · sin aprobar'}
                  </p>
                </div>
                <span className={`w-fit rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest ${ESTADO_COLOR[p.estado] || ''}`}>{p.estado}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 items-center">
                <select className={input} value={p.categoria} onChange={e => editar(p.id, { categoria: e.target.value })} aria-label="Categoría">
                  {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs font-bold text-slate-600">Precio fijo
                  <input type="number" min={1} className={`${input} w-24`} placeholder="fórmula" defaultValue={p.precio_manual ?? ''} key={`pm-${p.id}-${p.precio_manual}`}
                    onBlur={e => { const v = e.target.value ? Number(e.target.value) : null; if (v !== (p.precio_manual ?? null)) editar(p.id, { precio_manual: v }, false, v ? 'Precio fijo guardado.' : 'Volvió al precio por fórmula.'); }} />
                </label>
                {p.categoria === 'suplementos' && (
                  <input className={input} placeholder="Resolución sanitaria (SEREMI)" defaultValue={p.resolucion_sanitaria || ''}
                    onBlur={e => e.target.value !== (p.resolucion_sanitaria || '') && editar(p.id, { resolucion_sanitaria: e.target.value || null })} />
                )}
                <label className="flex items-center gap-1 text-xs font-bold text-slate-600">
                  <input type="checkbox" checked={p.consumible} onChange={e => editar(p.id, { consumible: e.target.checked })} className="accent-teal-500" /> Consumible (recompra)
                </label>
                {p.origen === 'propio' && (<>
                  <label className="flex items-center gap-1 text-xs font-bold text-slate-600">Stock
                    <input type="number" min={0} className={`${input} w-20`} defaultValue={p.stock} key={`st-${p.id}-${p.stock}`}
                      onBlur={e => Number(e.target.value) !== p.stock && editar(p.id, { stock: Number(e.target.value) }, false, 'Stock actualizado.')} />
                  </label>
                  <label className="flex items-center gap-1 text-xs font-bold text-slate-600">Costo
                    <input type="number" min={1} className={`${input} w-24`} defaultValue={p.costo} key={`co-${p.id}-${p.costo}`}
                      onBlur={e => Number(e.target.value) !== p.costo && editar(p.id, { costo: Number(e.target.value) }, false, 'Costo y precio actualizados.')} />
                  </label>
                </>)}
                {p.estado === 'borrador' || p.estado === 'pausado' ? (
                  <button disabled={ocupado === p.id} onClick={() => editar(p.id, { estado: 'publicado' }, !p.aprobado_at, 'Producto publicado.')}
                    className={`${boton} bg-teal-500 text-white`}>{p.aprobado_at ? 'Publicar' : 'Aprobar y publicar'}</button>
                ) : (
                  <button disabled={ocupado === p.id} onClick={() => editar(p.id, { estado: 'pausado' }, false, 'Producto pausado.')}
                    className={`${boton} bg-slate-100 text-slate-700`}>Pausar</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      </>)}

      {/* Pedidos */}
      {seccion === 'pedidos' && (
      <section className={caja}>
        <h3 className="font-black text-slate-800">Pedidos de la tienda ({datos.pedidos.length})</h3>
        {datos.pedidos.length === 0 && <p className="mt-3 text-sm text-slate-500">Todavía no hay pedidos.</p>}
        <div className="mt-3 space-y-2">
          {datos.pedidos.map((o: any) => {
            const d = envio[o.id] || { transportista: '', tracking: '', url: '' };
            const setD = (c: Partial<typeof d>) => setEnvio({ ...envio, [o.id]: { ...d, ...c } });
            return (
              <div key={o.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                <div className="flex flex-col lg:flex-row lg:items-center gap-1 lg:gap-4">
                  <span className="text-slate-500">{new Date(o.created_at).toLocaleString('es-CL')}</span>
                  <span className="min-w-0 flex-1 font-bold text-slate-800">{o.es_prueba && <span className="mr-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-amber-900">PRUEBA</span>}{o.buyer_name} · {o.comuna}</span>
                  <span>{clp(o.amount)} <span className="text-xs text-slate-500">(envío {clp(o.envio_monto)})</span></span>
                  <span className={`w-fit rounded-full px-3 py-1 text-[11px] font-black uppercase ${o.status === 'pagado' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{o.status}</span>
                  {o.despacho_estado && (
                    <span className={`w-fit rounded-full px-3 py-1 text-[11px] font-black uppercase ${o.despacho_estado === 'por_despachar' ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700'}`}>
                      {o.despacho_estado === 'por_despachar' ? 'Por despachar' : o.despacho_estado}
                    </span>
                  )}
                </div>
                {o.status === 'pagado' && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button onClick={() => {
                      navigator.clipboard.writeText(datosParaBlue(o))
                        .then(() => setAviso({ tipo: 'ok', texto: 'Datos copiados. Pégalos en el envío de Blue Express.' }))
                        .catch(() => setAviso({ tipo: 'error', texto: 'No se pudieron copiar los datos. Cópialos a mano desde el pedido.' }));
                    }}
                      className={`${boton} inline-flex items-center gap-1 bg-sky-700 text-white`}>
                      <span aria-hidden="true" className="material-icons-round text-sm">content_copy</span> Copiar datos para Blue Express
                    </button>
                    <button onClick={() => { if (!imprimirPedido(o)) setAviso({ tipo: 'error', texto: 'El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para este sitio.' }); }}
                      className={`${boton} inline-flex items-center gap-1 bg-slate-800 text-white`}>
                      <span aria-hidden="true" className="material-icons-round text-sm">print</span> Imprimir etiqueta y lista de empaque
                    </button>
                  </div>
                )}
                {o.status === 'pagado' && (
                  <div className="mt-2 text-xs text-slate-600 space-y-1 break-words">
                    <p>{(o.items || []).map((i: any) => `${i.cantidad} × ${i.nombre}`).join(' · ')}</p>
                    <p>{o.direccion}, {o.comuna}, {o.region} · {o.telefono || 'sin teléfono'} · {o.buyer_email}</p>
                    {o.comuna_manual && <p className="font-bold text-amber-700">Comuna escrita por el cliente: revísala antes de despachar.</p>}
                    {o.referencia && <p><span className="font-bold">Referencia:</span> {o.referencia}</p>}
                    {o.lat != null && o.lng != null && (
                      <a href={`https://www.google.com/maps?q=${o.lat},${o.lng}`} target="_blank" rel="noopener noreferrer" className="font-bold underline">Ver ubicación en el mapa</a>
                    )}
                    {o.tracking && <p>Enviado por {o.transportista} · seguimiento <b>{o.tracking}</b></p>}
                  </div>
                )}
                {o.despacho_estado === 'por_despachar' && (
                  <div className="mt-3 flex flex-wrap gap-2 items-center">
                    <select className={input} value={d.transportista} onChange={e => setD({ transportista: e.target.value })} aria-label="Transportista">
                      <option value="">Transportista</option>
                      {TRANSPORTISTAS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input className={input} placeholder="N° de seguimiento" value={d.tracking} onChange={e => setD({ tracking: e.target.value })} />
                    <input className={`${input} flex-1 min-w-48`} placeholder="Enlace de seguimiento (https://…, opcional)" value={d.url} onChange={e => setD({ url: e.target.value })} />
                    <button disabled={ocupado === `env-${o.id}` || !d.transportista || !d.tracking} onClick={() => marcarEnviado(o.id)}
                      className={`${boton} bg-teal-500 text-white`}>Marcar enviado y avisar</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
};
