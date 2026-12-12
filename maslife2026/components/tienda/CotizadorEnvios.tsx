import React, { useMemo, useState } from 'react';
import {
  ORIGEN_ENVIO, TRANSPORTISTAS_COTIZA, ZONAS_ENVIO, TRAMOS_PESO, PESO_PRODUCTO_POR_DEFECTO,
  zonaDeRegion, pesoPaquete, costoEnvio, promedioEnvio, promedioMasBarato, pedidosPorZona, margenTrasEnvio,
  type TarifasEnvio, type TransportistaId,
} from '../../../api/_lib/envioCotizador';

// Sección "Envíos" de la tienda en el panel admin: tabla de tarifas Starken / Blue Express desde
// Ovalle, cotización rápida y costo promedio de envío por producto con el margen que queda.

type Llamar = (method: string, body: object | undefined, action: string) => Promise<any>;
interface Props {
  datos: { ajustes: { tarifasEnvio: TarifasEnvio; comisionPct: number }; productos: any[]; pedidos: any[]; regiones: Array<{ codigo: string; nombre: string }> };
  llamar: Llamar;
  alGuardar: () => Promise<void>;
  editar: (id: string, cambios: object, aprobar?: boolean, mensaje?: string) => Promise<void>;
  avisar: (tipo: 'ok' | 'error', texto: string) => void;
}

const clp = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-CL')}`);
const caja = 'bg-white rounded-3xl border border-slate-200 shadow-sm p-5 lg:p-6';
const input = 'rounded-xl border-2 border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-500';
const boton = 'rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest disabled:opacity-50';
const titulo = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export const CotizadorEnvios: React.FC<Props> = ({ datos, llamar, alGuardar, editar, avisar }) => {
  const inicial = datos.ajustes.tarifasEnvio;
  const [tabla, setTabla] = useState<Record<string, Record<string, Record<string, string>>>>(() => {
    const t: Record<string, Record<string, Record<string, string>>> = {};
    for (const tr of TRANSPORTISTAS_COTIZA) {
      t[tr.id] = {};
      for (const z of ZONAS_ENVIO) {
        t[tr.id][z.id] = {};
        for (const p of TRAMOS_PESO) {
          const v = inicial.tabla[tr.id]?.[z.id]?.[p.id];
          t[tr.id][z.id][p.id] = v ? String(v) : '';
        }
      }
    }
    return t;
  });
  const [embalaje, setEmbalaje] = useState(String(inicial.embalajeGramos));
  const [guardando, setGuardando] = useState(false);
  const [modo, setModo] = useState<'zonas' | 'pedidos'>('zonas');
  const [cotiza, setCotiza] = useState({ region: 'RM', productoId: '', cantidad: '1' });

  // Los cálculos usan lo guardado, para que coincidan con lo que ve cualquier admin.
  const guardada = inicial.tabla;
  const emb = inicial.embalajeGramos;
  const pesosPedidos = useMemo(() => pedidosPorZona(datos.pedidos), [datos.pedidos]);
  const totalPedidos = ZONAS_ENVIO.reduce((s, z) => s + (pesosPedidos[z.id] || 0), 0);
  const pesos = modo === 'pedidos' && totalPedidos > 0 ? pesosPedidos : undefined;
  const hayTarifas = TRANSPORTISTAS_COTIZA.some(t => Object.keys(guardada[t.id] || {}).length > 0);
  const productos = datos.productos.filter((p: any) => p.estado !== 'pausado');

  const guardar = async () => {
    setGuardando(true);
    try {
      await llamar('POST', { tarifasEnvio: { embalajeGramos: embalaje, tabla } }, 'shop-settings');
      avisar('ok', 'Tarifas de envío guardadas.');
      await alGuardar();
    } catch (e: any) { avisar('error', e?.message || 'No se pudieron guardar las tarifas'); }
    setGuardando(false);
  };

  // Cotización rápida
  const prodCotiza = datos.productos.find((p: any) => p.id === cotiza.productoId);
  const gramosCotiza = pesoPaquete([{ pesoGramos: prodCotiza?.peso_gramos, cantidad: Math.max(1, Number(cotiza.cantidad) || 1) }], emb);
  const zonaCotiza = zonaDeRegion(cotiza.region);
  const resultados = TRANSPORTISTAS_COTIZA.map(t => ({ ...t, costo: zonaCotiza ? costoEnvio(guardada, t.id, zonaCotiza, gramosCotiza) : null }));
  const minimo = Math.min(...resultados.map(r => r.costo ?? Infinity));

  // Costo de envío y ganancia por producto (1 unidad por paquete).
  const filas = productos.map((p: any) => {
    const g = pesoPaquete([{ pesoGramos: p.peso_gramos, cantidad: 1 }], emb);
    const porEmpresa = TRANSPORTISTAS_COTIZA.map(t => ({ ...t, prom: promedioEnvio(guardada, t.id, g, pesos) }));
    const est = promedioMasBarato(guardada, g, pesos);
    const sinCosto = !(p.costo > 0) || p.costo >= p.precio_venta;
    const m = est ? margenTrasEnvio(p.precio_venta, p.costo, datos.ajustes.comisionPct, est.promedio) : null;
    return { p, porEmpresa, envio: est?.promedio ?? null, zonasTotal: est?.zonas ?? 0, sinCosto, m };
  });
  type Fila = typeof filas[number];
  const ganancia = (f: Fila) => f.m === null ? <span className="text-slate-400">—</span>
    : f.sinCosto ? <span className="text-xs font-bold text-amber-700">Carga el costo real del producto</span>
    : <span className={`font-black ${f.m.ganancia > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{clp(f.m.ganancia)} <span className="text-xs font-bold">({Math.round(f.m.pct * 100)}%)</span></span>;
  const campoPeso = (p: any) => (
    <input type="number" min={1} max={30000} className={`${input} w-24`} placeholder={String(PESO_PRODUCTO_POR_DEFECTO)}
      defaultValue={p.peso_gramos ?? ''} key={`pg-${p.id}-${p.peso_gramos}`} aria-label={`Peso de ${p.nombre} en gramos`}
      onBlur={e => { const v = e.target.value ? Number(e.target.value) : null; if (v !== (p.peso_gramos ?? null)) editar(p.id, { peso_gramos: v }, false, 'Peso guardado.'); }} />
  );

  const setCelda = (t: TransportistaId, z: string, p: string, v: string) =>
    setTabla(prev => ({ ...prev, [t]: { ...prev[t], [z]: { ...prev[t][z], [p]: v } } }));

  return (
    <div className="space-y-5">
      <section className={caja}>
        <h3 className="font-black text-slate-800">Cotizador de envíos</h3>
        <p className="mt-1 text-sm text-slate-600">
          Sale desde <b>{ORIGEN_ENVIO}</b>. Starken y Blue Express solo dan su sistema de cotización con contrato de empresa,
          así que los precios salen de la tabla de abajo: cópialos una vez desde el cotizador de{' '}
          <a href="https://www.starken.cl" target="_blank" rel="noopener noreferrer" className="font-bold text-teal-700 underline">starken.cl</a> y{' '}
          <a href="https://www.blue.cl" target="_blank" rel="noopener noreferrer" className="font-bold text-teal-700 underline">blue.cl</a>{' '}
          (envío desde Ovalle a una ciudad de cada zona) y actualízalos cuando cambien.
        </p>
        {!hayTarifas && <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm font-bold text-amber-800">Aún no hay tarifas guardadas. Llena la tabla de abajo para ver los costos.</p>}

        <h4 className="mt-5 text-sm font-black text-slate-700">Cotizar un envío</h4>
        <div className="mt-2 grid grid-cols-1 lg:grid-cols-4 gap-3">
          <select className={input} value={cotiza.region} onChange={e => setCotiza({ ...cotiza, region: e.target.value })} aria-label="Región de destino">
            {datos.regiones.map(r => <option key={r.codigo} value={r.codigo}>{titulo(r.nombre)}</option>)}
          </select>
          <select className={`${input} lg:col-span-2`} value={cotiza.productoId} onChange={e => setCotiza({ ...cotiza, productoId: e.target.value })} aria-label="Producto">
            <option value="">Producto (peso por defecto {PESO_PRODUCTO_POR_DEFECTO} g)</option>
            {productos.map((p: any) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">Unidades
            <input type="number" min={1} max={20} className={`${input} w-20`} value={cotiza.cantidad} onChange={e => setCotiza({ ...cotiza, cantidad: e.target.value })} />
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Paquete de {(gramosCotiza / 1000).toLocaleString('es-CL', { maximumFractionDigits: 2 })} kg (incluye {emb} g de embalaje)
          {zonaCotiza && ` · zona ${ZONAS_ENVIO.find(z => z.id === zonaCotiza)?.nombre}`}
        </p>
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
          {resultados.map(r => (
            <div key={r.id} className={`rounded-2xl p-4 ${r.costo !== null && r.costo === minimo ? 'bg-emerald-50 ring-2 ring-emerald-400' : 'bg-slate-50'}`}>
              <p className="text-xs font-black uppercase tracking-widest text-slate-500">{r.nombre}</p>
              <p className="text-2xl font-black text-slate-900">{clp(r.costo)}</p>
              <p className="text-xs text-slate-500">
                {r.costo === null ? (gramosCotiza > 3000 ? 'Pasa de 3 kg: cotízalo en su web.' : 'Falta esta tarifa en la tabla.') : r.costo === minimo ? 'Más barato' : `${clp(r.costo - minimo)} más caro`}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className={caja}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="font-black text-slate-800">Costo promedio de envío por producto</h3>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-black">
            <button onClick={() => setModo('zonas')} className={`rounded-lg px-3 py-1.5 ${modo === 'zonas' ? 'bg-white shadow' : 'text-slate-500'}`}>Todas las zonas iguales</button>
            <button onClick={() => setModo('pedidos')} disabled={totalPedidos === 0} className={`rounded-lg px-3 py-1.5 disabled:opacity-40 ${modo === 'pedidos' ? 'bg-white shadow' : 'text-slate-500'}`}>
              Según mis pedidos ({totalPedidos})
            </button>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          1 unidad por paquete. <b>Envío estimado</b> = en cada zona la empresa más barata, promediado entre zonas.
          Ganancia = precio − costo − comisión de pago − envío estimado (el envío es gratis para el cliente).
          {totalPedidos === 0 && ' El promedio según tus pedidos se activa con la primera venta pagada.'}
        </p>
        {filas.length === 0 && <p className="mt-3 text-sm text-slate-500">No hay productos activos.</p>}

        {/* Móvil: tarjetas */}
        <div className="mt-3 space-y-3 lg:hidden">
          {filas.map(f => (
            <div key={f.p.id} className="rounded-2xl border border-slate-200 p-4 text-sm">
              <p className="font-bold text-slate-800">{f.p.nombre}</p>
              <div className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-600">Peso unidad (g) {campoPeso(f.p)}</div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                {f.porEmpresa.map(e => (
                  <div key={e.id}><dt className="text-slate-500">{e.nombre}</dt><dd className="font-bold text-slate-700">{clp(e.prom?.promedio)}{e.prom && e.prom.zonas < f.zonasTotal && <span className="font-normal text-slate-400"> · {e.prom.zonas} zonas</span>}</dd></div>
                ))}
                <div><dt className="text-slate-500">Envío estimado</dt><dd className="font-black text-slate-900">{clp(f.envio)}</dd></div>
                <div><dt className="text-slate-500">Ganancia por unidad</dt><dd>{ganancia(f)}</dd></div>
              </dl>
            </div>
          ))}
        </div>

        {/* Escritorio: tabla */}
        <table className="mt-3 hidden w-full text-sm lg:table">
          <thead>
            <tr className="text-left text-xs font-black uppercase tracking-widest text-slate-500">
              <th className="py-2 pr-3">Producto</th><th className="py-2 pr-3">Peso unidad (g)</th>
              {TRANSPORTISTAS_COTIZA.map(t => <th key={t.id} className="py-2 pr-3">{t.nombre}</th>)}
              <th className="py-2 pr-3">Envío estimado</th><th className="py-2 pr-3">Precio</th><th className="py-2">Ganancia por unidad</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.p.id} className="border-t border-slate-100">
                <td className="py-2 pr-3 font-bold text-slate-800">{f.p.nombre}</td>
                <td className="py-2 pr-3">{campoPeso(f.p)}</td>
                {f.porEmpresa.map(e => (
                  <td key={e.id} className="py-2 pr-3 text-slate-600">
                    {clp(e.prom?.promedio)}{e.prom && e.prom.zonas < f.zonasTotal && <span className="block text-[11px] text-slate-400">solo {e.prom.zonas} de {f.zonasTotal} zonas</span>}
                  </td>
                ))}
                <td className="py-2 pr-3 font-black text-slate-900">{clp(f.envio)}</td>
                <td className="py-2 pr-3">{clp(f.p.precio_venta)}</td>
                <td className="py-2">{ganancia(f)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={caja}>
        <h3 className="font-black text-slate-800">Tarifas desde Ovalle (CLP)</h3>
        <p className="mt-1 text-xs text-slate-500">
          Precio de enviar un paquete pequeño (tipo caja de zapatos o menor) de hasta 1 kg y de hasta 3 kg a cada zona. Usa una ciudad
          representativa: Santiago para el centro, Concepción o Temuco para el sur, Antofagasta para el norte grande. Deja vacío lo que no sepas.
        </p>
        <label className="mt-3 flex w-fit items-center gap-2 text-xs font-bold text-slate-600">Peso del embalaje (g)
          <input type="number" min={0} max={5000} className={`${input} w-24`} value={embalaje} onChange={e => setEmbalaje(e.target.value)} />
        </label>
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {TRANSPORTISTAS_COTIZA.map(t => (
            <div key={t.id} className="min-w-0">
              <p className="text-sm font-black text-slate-700">{t.nombre}</p>
              <div className="mt-2 grid grid-cols-[1fr_auto_auto] items-center gap-2 text-xs">
                <span />
                {TRAMOS_PESO.map(p => <span key={p.id} className="w-24 font-black uppercase tracking-widest text-slate-500">{p.nombre}</span>)}
                {ZONAS_ENVIO.map(z => (
                  <React.Fragment key={z.id}>
                    <span className="font-bold text-slate-600">{z.nombre}</span>
                    {TRAMOS_PESO.map(p => (
                      <input key={p.id} type="number" min={1} step={10} className={`${input} w-24`} placeholder="—"
                        aria-label={`${t.nombre}, ${z.nombre}, ${p.nombre}`}
                        value={tabla[t.id][z.id][p.id]} onChange={e => setCelda(t.id, z.id, p.id, e.target.value)} />
                    ))}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button onClick={guardar} disabled={guardando} className={`${boton} mt-4 bg-teal-500 text-white`}>{guardando ? 'Guardando…' : 'Guardar tarifas'}</button>
      </section>
    </div>
  );
};
