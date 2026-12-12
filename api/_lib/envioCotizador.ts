// Cotizador de envíos de la tienda (panel admin). Sale siempre desde Ovalle (Región de Coquimbo).
// Starken y Blue Express no tienen API pública sin contrato, así que Rodrigo carga una tabla de
// tarifas por zona y tramo de peso (sacadas de sus cotizadores web) y aquí se calcula el costo,
// el promedio y el margen que queda después del envío. Sin dependencias: lo usan el servidor
// (validación) y el panel (cálculos).

export const ORIGEN_ENVIO = 'Ovalle, Región de Coquimbo';

export const TRANSPORTISTAS_COTIZA = [
  { id: 'starken', nombre: 'Starken' },
  { id: 'bluex', nombre: 'Blue Express' },
] as const;
export type TransportistaId = typeof TRANSPORTISTAS_COTIZA[number]['id'];

/** Zonas de destino desde Ovalle, de más cerca a más lejos. Códigos de región de dropiPlaces. */
export const ZONAS_ENVIO = [
  { id: 'coquimbo', nombre: 'Región de Coquimbo', regiones: ['CO'] },
  { id: 'norte_cercano', nombre: 'Atacama', regiones: ['AT'] },
  { id: 'norte_grande', nombre: 'Norte grande (Antofagasta a Arica)', regiones: ['AN', 'TA', 'AP'] },
  { id: 'centro', nombre: 'Centro (Valparaíso, RM, O’Higgins, Maule)', regiones: ['VS', 'RM', 'LI', 'ML'] },
  { id: 'sur', nombre: 'Sur (Ñuble, Biobío, Araucanía)', regiones: ['NB', 'BI', 'AR'] },
  { id: 'sur_lejano', nombre: 'Los Ríos y Los Lagos', regiones: ['LR', 'LL'] },
  { id: 'austral', nombre: 'Aysén y Magallanes', regiones: ['AI', 'MA'] },
] as const;
export type ZonaId = typeof ZONAS_ENVIO[number]['id'];

/** Tramos de peso del paquete (producto + embalaje). Un pedido de suplementos rara vez pasa de 3 kg. */
export const TRAMOS_PESO = [
  { id: 'kg1', nombre: 'Hasta 1 kg', maxGramos: 1000 },
  { id: 'kg3', nombre: 'Hasta 3 kg', maxGramos: 3000 },
] as const;
export type TramoId = typeof TRAMOS_PESO[number]['id'];

export const PESO_PRODUCTO_POR_DEFECTO = 300;   // gramos, si el producto no tiene peso cargado
export const EMBALAJE_POR_DEFECTO = 150;        // gramos de caja y relleno
const TARIFA_MAX = 200000;

export type TablaTarifas = Record<TransportistaId, Partial<Record<ZonaId, Partial<Record<TramoId, number>>>>>;
export interface TarifasEnvio { embalajeGramos: number; tabla: TablaTarifas }

export const tablaVacia = (): TablaTarifas => ({ starken: {}, bluex: {} });

/**
 * Valida y normaliza lo que llega del panel o de la base. Las celdas vacías se omiten (no cuentan
 * en los promedios). Devuelve error si un monto no es un entero razonable.
 */
export function limpiarTarifasEnvio(v: any): { ok: true; tarifas: TarifasEnvio } | { ok: false; error: string } {
  const tabla = tablaVacia();
  const emb = v?.embalajeGramos === undefined || v?.embalajeGramos === '' ? EMBALAJE_POR_DEFECTO : Math.round(Number(v.embalajeGramos));
  if (!Number.isFinite(emb) || emb < 0 || emb > 5000) return { ok: false, error: 'Peso del embalaje inválido' };
  for (const t of TRANSPORTISTAS_COTIZA) {
    for (const z of ZONAS_ENVIO) {
      for (const tr of TRAMOS_PESO) {
        const crudo = v?.tabla?.[t.id]?.[z.id]?.[tr.id];
        if (crudo === undefined || crudo === null || crudo === '') continue;
        const monto = Math.round(Number(crudo));
        if (!Number.isFinite(monto) || monto <= 0 || monto > TARIFA_MAX) {
          return { ok: false, error: `Tarifa inválida: ${t.nombre}, ${z.nombre}, ${tr.nombre}` };
        }
        (tabla[t.id][z.id] ||= {})[tr.id] = monto;
      }
    }
  }
  return { ok: true, tarifas: { embalajeGramos: emb, tabla } };
}

/** Igual que limpiarTarifasEnvio, pero para leer de la base: nunca falla (descarta lo inválido). */
export function leerTarifasEnvio(v: any): TarifasEnvio {
  const r = limpiarTarifasEnvio(v);
  if (r.ok) return r.tarifas;
  const tabla = tablaVacia();
  for (const t of TRANSPORTISTAS_COTIZA) for (const z of ZONAS_ENVIO) for (const tr of TRAMOS_PESO) {
    const m = Math.round(Number(v?.tabla?.[t.id]?.[z.id]?.[tr.id]));
    if (Number.isFinite(m) && m > 0 && m <= TARIFA_MAX) (tabla[t.id][z.id] ||= {})[tr.id] = m;
  }
  const emb = Math.round(Number(v?.embalajeGramos));
  return { embalajeGramos: Number.isFinite(emb) && emb >= 0 && emb <= 5000 ? emb : EMBALAJE_POR_DEFECTO, tabla };
}

export const zonaDeRegion = (codigo: string): ZonaId | null =>
  ZONAS_ENVIO.find(z => (z.regiones as readonly string[]).includes(codigo))?.id ?? null;

/** Tramo que corresponde a un peso. null si pasa del último tramo (hay que cotizarlo aparte). */
export function tramoDePeso(gramos: number): TramoId | null {
  return TRAMOS_PESO.find(t => gramos <= t.maxGramos)?.id ?? null;
}

/** Peso del paquete: unidades × peso del producto + embalaje. */
export function pesoPaquete(items: Array<{ pesoGramos?: number | null; cantidad: number }>, embalajeGramos: number): number {
  const neto = items.reduce((s, i) => s + (i.pesoGramos && i.pesoGramos > 0 ? i.pesoGramos : PESO_PRODUCTO_POR_DEFECTO) * Math.max(0, i.cantidad), 0);
  return neto + embalajeGramos;
}

/** Costo de un envío. null si falta la tarifa en la tabla o el paquete pasa de 3 kg. */
export function costoEnvio(tabla: TablaTarifas, transportista: TransportistaId, zona: ZonaId, gramos: number): number | null {
  const tramo = tramoDePeso(gramos);
  if (!tramo) return null;
  const v = tabla[transportista]?.[zona]?.[tramo];
  return typeof v === 'number' && v > 0 ? v : null;
}

/**
 * Promedio del costo de un paquete en todas las zonas con tarifa. Con `pesos` (zona → n.º de
 * pedidos) es un promedio ponderado por dónde vende la tienda; sin pesos, cada zona vale igual.
 * Devuelve null si no hay ninguna zona con tarifa para ese peso.
 */
export function promedioEnvio(
  tabla: TablaTarifas, transportista: TransportistaId, gramos: number, pesos?: Partial<Record<ZonaId, number>>,
): { promedio: number; zonas: number } | null {
  let suma = 0, total = 0, zonas = 0;
  for (const z of ZONAS_ENVIO) {
    const c = costoEnvio(tabla, transportista, z.id, gramos);
    if (c === null) continue;
    const w = pesos ? (pesos[z.id] || 0) : 1;
    if (w <= 0) continue;
    suma += c * w; total += w; zonas++;
  }
  return total > 0 ? { promedio: Math.round(suma / total), zonas } : null;
}

/**
 * Costo estimado de enviar el paquete: en cada zona se toma la empresa más barata que tenga tarifa
 * y luego se promedia entre zonas (igual o ponderado). Así una empresa con zonas sin cargar no
 * parece más barata solo porque le faltan las zonas caras.
 */
export function promedioMasBarato(
  tabla: TablaTarifas, gramos: number, pesos?: Partial<Record<ZonaId, number>>,
): { promedio: number; zonas: number } | null {
  let suma = 0, total = 0, zonas = 0;
  for (const z of ZONAS_ENVIO) {
    const costos = TRANSPORTISTAS_COTIZA.map(t => costoEnvio(tabla, t.id, z.id, gramos)).filter((c): c is number => c !== null);
    if (!costos.length) continue;
    const w = pesos ? (pesos[z.id] || 0) : 1;
    if (w <= 0) continue;
    suma += Math.min(...costos) * w; total += w; zonas++;
  }
  return total > 0 ? { promedio: Math.round(suma / total), zonas } : null;
}

/** Cuántos pedidos pagados (no de prueba) hubo por zona. Sirve para el promedio ponderado. */
export function pedidosPorZona(pedidos: Array<{ region?: string | null; status?: string; es_prueba?: boolean }>): Partial<Record<ZonaId, number>> {
  const r: Partial<Record<ZonaId, number>> = {};
  for (const p of pedidos) {
    if (p.status !== 'pagado' || p.es_prueba) continue;
    const z = zonaDeRegion(String(p.region || ''));
    if (z) r[z] = (r[z] || 0) + 1;
  }
  return r;
}

/** Ganancia por unidad después del envío y la comisión de la pasarela (envío gratis al cliente). */
export function margenTrasEnvio(precio: number, costo: number, comisionPct: number, envio: number) {
  const ganancia = Math.round(precio - costo - precio * comisionPct - envio);
  return { ganancia, pct: precio > 0 ? ganancia / precio : 0 };
}
