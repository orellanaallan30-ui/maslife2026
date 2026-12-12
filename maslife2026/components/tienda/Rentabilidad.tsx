import React, { useMemo, useRef, useState } from 'react';
import {
  PROMOS, analizarVenta, precioParaMargen, costoDesdeFactura, veredicto, type PromoId, type Veredicto,
} from '../../../api/_lib/rentabilidad';
import { pesoPaquete, promedioMasBarato, type TarifasEnvio } from '../../../api/_lib/envioCotizador';

// Sección "Rentabilidad" de la tienda: costo real de cada producto (cargado a mano o leído de la
// factura del proveedor con IA), ganancia con envío gratis, IVA y promociones (2x1, 3x2…),
// precio mínimo y sugerido, y recomendaciones de la IA. Los números los calcula rentabilidad.ts.

type Llamar = (method: string, body: object | undefined, action: string) => Promise<any>;
interface Props {
  datos: {
    ajustes: { tarifasEnvio: TarifasEnvio; comisionPct: number; afectoIva: boolean };
    productos: any[]; costos?: any[];
  };
  llamar: Llamar;
  editar: (id: string, cambios: object, aprobar?: boolean, mensaje?: string) => Promise<void>;
  avisar: (tipo: 'ok' | 'error', texto: string) => void;
  recargar: () => Promise<void>;
  alCambiarAjustes: (c: { afectoIva: boolean }) => void;
}

const clp = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-CL')}`);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const caja = 'bg-white rounded-3xl border border-slate-200 shadow-sm p-5 lg:p-6';
const input = 'rounded-xl border-2 border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-500';
const boton = 'rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest disabled:opacity-50';
const SEMAFORO: Record<Veredicto, { texto: string; clase: string }> = {
  conviene: { texto: 'Conviene', clase: 'bg-emerald-50 text-emerald-700' },
  ajustar: { texto: 'Margen bajo', clase: 'bg-amber-50 text-amber-700' },
  pierde: { texto: 'Pierde plata', clase: 'bg-red-50 text-red-700' },
  sin_costo: { texto: 'Falta costo', clase: 'bg-slate-100 text-slate-600' },
};
const ORDEN: Record<Veredicto, number> = { conviene: 0, ajustar: 1, pierde: 2, sin_costo: 3 };

/** Achica una foto a JPEG de máx. 1800 px para que viaje rápido y quepa en el límite del servidor. */
async function prepararArchivo(f: File): Promise<{ archivo: string; tipo: string }> {
  const leer = (blob: Blob) => new Promise<string>((ok, mal) => {
    const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => mal(r.error); r.readAsDataURL(blob);
  });
  if (f.type === 'application/pdf') {
    if (f.size > 3 * 1024 * 1024) throw new Error('El PDF pesa más de 3 MB. Envía solo las páginas con precios.');
    return { archivo: await leer(f), tipo: f.type };
  }
  if (!f.type.startsWith('image/')) throw new Error('Sube una foto o un PDF.');
  const bmp = await createImageBitmap(f);
  const escala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('No se pudo leer la foto.');
  return { archivo: await leer(blob), tipo: 'image/jpeg' };
}

export const Rentabilidad: React.FC<Props> = ({ datos, llamar, editar, avisar, recargar, alCambiarAjustes }) => {
  const { tarifasEnvio, comisionPct } = datos.ajustes;
  const [afectoIva, setAfectoIva] = useState(datos.ajustes.afectoIva);
  const [objetivo, setObjetivo] = useState('25');
  const [promo, setPromo] = useState<PromoId>('normal');
  const [envioManual, setEnvioManual] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [factura, setFactura] = useState<any>(null);
  const [consejo, setConsejo] = useState('');
  const archivoRef = useRef<HTMLInputElement>(null);

  const margenObj = Math.min(0.8, Math.max(0, (Number(objetivo) || 0) / 100));
  const hayTarifas = Object.values(tarifasEnvio.tabla).some(t => Object.keys(t || {}).length > 0);
  const productos = useMemo(() => datos.productos.filter((p: any) => p.estado !== 'pausado'), [datos.productos]);

  const envioDe = (p: any, unidades: number) => {
    const g = pesoPaquete([{ pesoGramos: p.peso_gramos, cantidad: unidades }], tarifasEnvio.embalajeGramos);
    return promedioMasBarato(tarifasEnvio.tabla, g)?.promedio ?? (Number(envioManual) || 0);
  };

  const filas = useMemo(() => productos.map((p: any) => {
    const lleva = PROMOS.find(x => x.id === promo)!.lleva;
    const base = { precio: p.precio_venta, costo: p.costo, comisionPct, afectoIva };
    const r = analizarVenta({ ...base, envio: envioDe(p, lleva), promo });
    const envio1 = envioDe(p, 1);
    return {
      p, r,
      v: veredicto(p.precio_venta, p.costo, r, margenObj),
      minimo: precioParaMargen(p.costo, envio1, comisionPct, afectoIva, 0),
      sugerido: precioParaMargen(p.costo, envio1, comisionPct, afectoIva, margenObj),
    };
  }).sort((a, b) => ORDEN[a.v] - ORDEN[b.v] || b.r.ganancia - a.r.ganancia),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [productos, promo, afectoIva, margenObj, comisionPct, tarifasEnvio, envioManual]);

  const cuenta = (v: Veredicto) => filas.filter(f => f.v === v).length;

  const cambiarIva = async (v: boolean) => {
    setAfectoIva(v);
    try { await llamar('POST', { afectoIva: v }, 'shop-settings'); alCambiarAjustes({ afectoIva: v }); avisar('ok', v ? 'Calculando con IVA (empresa afecta).' : 'Calculando sin IVA.'); }
    catch (e: any) { setAfectoIva(!v); avisar('error', e?.message || 'No se pudo guardar'); }
  };

  const guardarCosto = (p: any, valor: string) => {
    const costo = Math.round(Number(valor));
    if (!(costo > 0) || costo === p.costo) return;
    // El precio público no cambia al corregir el costo.
    editar(p.id, { costo, precio_manual: p.precio_manual ?? p.precio_venta }, false, `Costo de ${p.nombre} guardado.`);
  };

  const usarPrecio = (p: any, precio: number) => {
    if (!window.confirm(`¿Cambiar el precio de "${p.nombre}" en la tienda de ${clp(p.precio_venta)} a ${clp(precio)}?`)) return;
    editar(p.id, { precio_manual: precio }, false, `Nuevo precio de ${p.nombre}: ${clp(precio)}.`);
  };

  const subirFactura = async (f: File | undefined) => {
    if (!f) return;
    setOcupado('factura'); setFactura(null);
    try {
      const archivo = await prepararArchivo(f);
      const j = await llamar('POST', archivo, 'shop-invoice-read');
      const porSku = new Map(datos.productos.map((p: any) => [p.sku, p.id]));
      setFactura({ ...j, lineas: j.lineas.map((l: any) => ({ ...l, productId: l.sku ? porSku.get(l.sku) || '' : '' })) });
    } catch (e: any) { avisar('error', e?.message || 'No se pudo leer la factura'); }
    setOcupado('');
    if (archivoRef.current) archivoRef.current.value = '';
  };

  const setLinea = (i: number, c: object) => setFactura((f: any) => ({ ...f, lineas: f.lineas.map((l: any, k: number) => (k === i ? { ...l, ...c } : l)) }));

  const guardarFactura = async () => {
    setOcupado('guardar');
    try {
      const j = await llamar('POST', {
        proveedor: factura.proveedor, documento: factura.documento, fecha: factura.fecha, preciosConIva: factura.preciosConIva,
        lineas: factura.lineas.map((l: any) => ({ descripcion: l.descripcion, cantidad: Number(l.cantidad), precioUnitario: Number(l.precioUnitario), productId: l.productId || null })),
      }, 'shop-costs-save');
      avisar('ok', `Guardadas ${j.guardadas} líneas · ${j.actualizados} costos actualizados. Los precios de la tienda no cambiaron.`);
      setFactura(null);
      await recargar();
    } catch (e: any) { avisar('error', e?.message || 'No se pudo guardar'); }
    setOcupado('');
  };

  const analizar = async () => {
    setOcupado('ia'); setConsejo('');
    const contexto = {
      afectoIva, margenObjetivo: pct(margenObj), comisionPago: pct(comisionPct), envioGratis: true,
      tarifasDeEnvioCargadas: hayTarifas,
      productos: productos.map((p: any) => {
        const e1 = envioDe(p, 1);
        return {
          nombre: p.nombre, costo: p.costo, precio: p.precio_venta, stock: p.stock,
          costoCargado: p.costo > 0 && p.costo < p.precio_venta,
          precioMinimoSinPerder: precioParaMargen(p.costo, e1, comisionPct, afectoIva, 0),
          precioSugerido: precioParaMargen(p.costo, e1, comisionPct, afectoIva, margenObj),
          promociones: Object.fromEntries(PROMOS.map(pr => {
            const r = analizarVenta({ precio: p.precio_venta, costo: p.costo, comisionPct, afectoIva, envio: envioDe(p, pr.lleva), promo: pr.id });
            return [pr.nombre, { cobra: r.cobrado, gananciaPorPedido: r.ganancia, margen: pct(r.margen) }];
          })),
        };
      }),
    };
    try { const j = await llamar('POST', { contexto }, 'shop-profit-advice'); setConsejo(j.texto); }
    catch (e: any) { avisar('error', e?.message || 'La IA no respondió'); }
    setOcupado('');
  };

  const promoActual = PROMOS.find(x => x.id === promo)!;
  const nombreProd = (id: string | null) => datos.productos.find((p: any) => p.id === id)?.nombre || '—';

  return (
    <div className="space-y-5">
      {/* Controles */}
      <section className={caja}>
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-black text-slate-800">Rentabilidad por producto</h3>
            <p className="mt-1 text-xs text-slate-500">
              Ganancia = lo que paga el cliente − IVA − costo del proveedor − envío gratis − comisión de pago ({pct(comisionPct)}).
            </p>
          </div>
          <button onClick={analizar} disabled={ocupado === 'ia' || !productos.length} className={`${boton} flex shrink-0 items-center justify-center gap-1.5 bg-indigo-600 text-white`}>
            <span aria-hidden="true" className={`material-icons-round text-base ${ocupado === 'ia' ? 'animate-spin' : ''}`}>{ocupado === 'ia' ? 'sync' : 'auto_awesome'}</span>
            {ocupado === 'ia' ? 'Analizando…' : 'Analizar con IA'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-3">
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 text-xs font-bold text-slate-700">
            <span>Empresa afecta a IVA<span className="block font-normal text-slate-500">Costos netos y venta sin IVA</span></span>
            <input type="checkbox" className="h-5 w-5 accent-teal-500" checked={afectoIva} onChange={e => cambiarIva(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3 text-xs font-bold text-slate-700">
            Margen que quieres ganar (%)
            <input type="number" min={0} max={80} className={`${input} w-20`} value={objetivo} onChange={e => setObjetivo(e.target.value)} />
          </label>
          {!hayTarifas && (
            <label className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
              <span>Envío promedio (CLP)<span className="block font-normal">Sin tabla de tarifas en Envíos</span></span>
              <input type="number" min={0} className={`${input} w-24`} placeholder="0" value={envioManual} onChange={e => setEnvioManual(e.target.value)} />
            </label>
          )}
        </div>

        <div className="mt-4 -mx-1 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1" role="tablist" aria-label="Promoción a simular">
          {PROMOS.map(pr => (
            <button key={pr.id} role="tab" aria-selected={promo === pr.id} onClick={() => setPromo(pr.id)}
              className={`shrink-0 flex-1 rounded-xl px-3 py-2 text-xs font-black ${promo === pr.id ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}>
              {pr.nombre}
            </button>
          ))}
        </div>
        {promo !== 'normal' && (
          <p className="mt-2 text-xs text-slate-500">El cliente lleva {promoActual.lleva} unidades y paga {String(promoActual.pagaUnidades).replace('.', ',')} precio(s). El envío se calcula con el peso de las {promoActual.lleva} unidades.</p>
        )}

        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {(['conviene', 'ajustar', 'pierde', 'sin_costo'] as Veredicto[]).map(v => (
            <div key={v} className={`rounded-2xl p-3 ${SEMAFORO[v].clase}`}>
              <p className="text-xl font-black">{cuenta(v)}</p><p className="text-[11px] font-black uppercase tracking-widest">{SEMAFORO[v].texto}</p>
            </div>
          ))}
        </div>

        {consejo && (
          <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
            <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-indigo-700"><span aria-hidden="true" className="material-icons-round text-base">auto_awesome</span>Recomendación de la IA</p>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{consejo}</p>
            <p className="mt-2 text-[11px] text-slate-500">Basada solo en los números de esta tabla. Revísala antes de cambiar precios.</p>
          </div>
        )}
      </section>

      {/* Productos: tarjetas en móvil, tabla en escritorio */}
      <section className={caja}>
        <h3 className="font-black text-slate-800">{promo === 'normal' ? 'Ganancia por venta' : `Ganancia por pedido · ${promoActual.nombre}`}</h3>
        <p className="mt-1 text-xs text-slate-500">Escribe el costo real por unidad (sin IVA si eres afecto). El precio de la tienda solo cambia si tocas “Usar”.</p>

        <div className="mt-3 space-y-3 lg:hidden">
          {filas.map(({ p, r, v, minimo, sugerido }) => (
            <article key={p.id} className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-bold text-slate-800">{p.nombre}</p>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest ${SEMAFORO[v].clase}`}>{SEMAFORO[v].texto}</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div><dt className="text-slate-500">Costo unidad</dt><dd>
                  <input type="number" min={1} inputMode="numeric" className={`${input} mt-0.5 w-full`} defaultValue={p.costo >= p.precio_venta ? '' : p.costo}
                    placeholder="Sin cargar" key={`c-${p.id}-${p.costo}`} aria-label={`Costo de ${p.nombre}`} onBlur={e => guardarCosto(p, e.target.value)} />
                </dd></div>
                <div><dt className="text-slate-500">Cliente paga</dt><dd className="mt-2 font-bold text-slate-800">{clp(r.cobrado)}</dd></div>
                <div><dt className="text-slate-500">Ganancia</dt><dd className={`text-base font-black ${v === 'sin_costo' ? 'text-slate-400' : r.ganancia > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{v === 'sin_costo' ? '—' : clp(r.ganancia)}</dd></div>
                <div><dt className="text-slate-500">Margen</dt><dd className="text-base font-black text-slate-800">{v === 'sin_costo' ? '—' : pct(r.margen)}</dd></div>
              </dl>
              {v !== 'sin_costo' && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-500">Mínimo {clp(minimo)} · sugerido <b className="text-slate-800">{clp(sugerido)}</b></span>
                  {sugerido && sugerido !== p.precio_venta && (
                    <button onClick={() => usarPrecio(p, sugerido)} className={`${boton} ml-auto bg-teal-500 px-3 py-1.5 text-white`}>Usar</button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>

        <table className="mt-3 hidden w-full text-sm lg:table">
          <thead>
            <tr className="text-left text-[11px] font-black uppercase tracking-widest text-slate-500">
              <th className="py-2 pr-3">Producto</th><th className="py-2 pr-3">Costo unidad</th><th className="py-2 pr-3">Cliente paga</th>
              <th className="py-2 pr-3">Envío</th><th className="py-2 pr-3">Ganancia</th><th className="py-2 pr-3">Margen</th>
              <th className="py-2 pr-3">Precio mínimo</th><th className="py-2">Precio sugerido</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ p, r, v, minimo, sugerido }) => (
              <tr key={p.id} className="border-t border-slate-100 align-middle">
                <td className="py-2 pr-3">
                  <p className="font-bold text-slate-800">{p.nombre}</p>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-widest ${SEMAFORO[v].clase}`}>{SEMAFORO[v].texto}</span>
                </td>
                <td className="py-2 pr-3">
                  <input type="number" min={1} className={`${input} w-28`} defaultValue={p.costo >= p.precio_venta ? '' : p.costo} placeholder="Sin cargar"
                    key={`ct-${p.id}-${p.costo}`} aria-label={`Costo de ${p.nombre}`} onBlur={e => guardarCosto(p, e.target.value)} />
                </td>
                <td className="py-2 pr-3">{clp(r.cobrado)}{r.lleva > 1 && <span className="block text-[11px] text-slate-400">{r.lleva} unidades</span>}</td>
                <td className="py-2 pr-3 text-slate-600">{clp(r.envio)}</td>
                <td className={`py-2 pr-3 font-black ${v === 'sin_costo' ? 'text-slate-400' : r.ganancia > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{v === 'sin_costo' ? '—' : clp(r.ganancia)}</td>
                <td className="py-2 pr-3 font-bold">{v === 'sin_costo' ? '—' : pct(r.margen)}</td>
                <td className="py-2 pr-3 text-slate-600">{v === 'sin_costo' ? '—' : clp(minimo)}</td>
                <td className="py-2">
                  {v === 'sin_costo' || !sugerido ? '—' : (
                    <span className="flex items-center gap-2">
                      <b>{clp(sugerido)}</b>
                      {sugerido !== p.precio_venta && <button onClick={() => usarPrecio(p, sugerido)} className={`${boton} bg-teal-500 px-3 py-1 text-white`}>Usar</button>}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Facturas del proveedor */}
      <section className={caja}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-slate-800">Cargar factura o lista de precios del proveedor</h3>
            <p className="mt-1 text-xs text-slate-500">Foto o PDF. La IA lee productos y precios; tú revisas y asignas cada línea antes de guardar.</p>
          </div>
          <label className={`${boton} flex shrink-0 cursor-pointer items-center justify-center gap-1.5 bg-slate-800 text-white ${ocupado === 'factura' ? 'pointer-events-none opacity-60' : ''}`}>
            <span aria-hidden="true" className={`material-icons-round text-base ${ocupado === 'factura' ? 'animate-spin' : ''}`}>{ocupado === 'factura' ? 'sync' : 'upload_file'}</span>
            {ocupado === 'factura' ? 'Leyendo… (hasta 30 s)' : 'Subir factura'}
            <input ref={archivoRef} type="file" accept="image/*,application/pdf" className="sr-only" onChange={e => subirFactura(e.target.files?.[0])} />
          </label>
        </div>

        {factura && (
          <div className="mt-4 rounded-2xl border-2 border-teal-200 p-4">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 text-xs font-bold text-slate-600">
              <label className="flex flex-col gap-1">Proveedor<input className={input} value={factura.proveedor} onChange={e => setFactura({ ...factura, proveedor: e.target.value })} /></label>
              <label className="flex flex-col gap-1">Documento<input className={input} value={factura.documento} onChange={e => setFactura({ ...factura, documento: e.target.value })} /></label>
              <label className="flex flex-col gap-1">Fecha<input type="date" className={input} value={factura.fecha || ''} onChange={e => setFactura({ ...factura, fecha: e.target.value })} /></label>
              <label className="flex items-center gap-2 self-end rounded-xl bg-slate-50 p-2.5">
                <input type="checkbox" className="h-4 w-4 accent-teal-500" checked={factura.preciosConIva} onChange={e => setFactura({ ...factura, preciosConIva: e.target.checked })} />
                Los precios incluyen IVA
              </label>
            </div>
            <div className="mt-4 space-y-2">
              {factura.lineas.map((l: any, i: number) => {
                const c = costoDesdeFactura(Number(l.precioUnitario) || 0, factura.preciosConIva, afectoIva);
                return (
                  <div key={i} className="grid grid-cols-2 lg:grid-cols-[2fr_80px_120px_2fr_110px] items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <p className="col-span-2 lg:col-span-1 font-bold text-slate-800">{l.descripcion}</p>
                    <label className="flex flex-col gap-0.5 text-slate-500">Cantidad<input type="number" min={1} className={`${input} py-1.5`} value={l.cantidad} onChange={e => setLinea(i, { cantidad: e.target.value })} /></label>
                    <label className="flex flex-col gap-0.5 text-slate-500">Precio unidad<input type="number" min={1} className={`${input} py-1.5`} value={l.precioUnitario} onChange={e => setLinea(i, { precioUnitario: e.target.value })} /></label>
                    <select className={`${input} col-span-2 lg:col-span-1 py-1.5`} value={l.productId} onChange={e => setLinea(i, { productId: e.target.value })} aria-label="Producto de la tienda">
                      <option value="">No está en la tienda (solo historial)</option>
                      {datos.productos.map((p: any) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </select>
                    <p className="col-span-2 lg:col-span-1 text-slate-500">Costo a guardar <b className="block text-sm text-slate-900">{clp(c.aGuardar)}</b></p>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={guardarFactura} disabled={ocupado === 'guardar'} className={`${boton} bg-teal-500 text-white`}>{ocupado === 'guardar' ? 'Guardando…' : 'Guardar costos'}</button>
              <button onClick={() => setFactura(null)} className={`${boton} bg-slate-100 text-slate-700`}>Descartar</button>
            </div>
          </div>
        )}

        {!!datos.costos?.length && (
          <details className="mt-4 group">
            <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-slate-500">Historial de costos ({datos.costos.length})</summary>
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {datos.costos.map((c: any) => (
                <li key={c.id} className="flex flex-col lg:flex-row lg:items-center gap-1 lg:gap-4 py-2">
                  <span className="text-slate-500 lg:w-24">{c.fecha ? new Date(`${c.fecha}T12:00:00`).toLocaleDateString('es-CL') : new Date(c.created_at).toLocaleDateString('es-CL')}</span>
                  <span className="min-w-0 flex-1 font-bold text-slate-700">{c.descripcion}<span className="font-normal text-slate-500"> · {c.proveedor || 'sin proveedor'} · {nombreProd(c.product_id)}</span></span>
                  <span>{Number(c.cantidad)} u. · neto <b>{clp(c.costo_unitario_neto)}</b> · con IVA {clp(c.costo_unitario_bruto)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
};
