// Calculadora de rentabilidad de la tienda (panel admin): cuánto queda de cada venta después del
// costo del proveedor, el IVA, la comisión de pago y el envío gratis, con o sin promoción.
// Sin dependencias: la usan el panel (cálculos) y el servidor (guardar costos de facturas).

export const IVA = 0.19;

/** Promociones que se pueden simular. `lleva` unidades por `pagaUnidades` precios de lista. */
export const PROMOS = [
  { id: 'normal', nombre: 'Precio normal', lleva: 1, pagaUnidades: 1 },
  { id: '2x1', nombre: '2x1', lleva: 2, pagaUnidades: 1 },
  { id: '2da50', nombre: '2ª unidad al 50%', lleva: 2, pagaUnidades: 1.5 },
  { id: '3x2', nombre: '3x2', lleva: 3, pagaUnidades: 2 },
] as const;
export type PromoId = typeof PROMOS[number]['id'];

export interface EntradaVenta {
  precio: number;        // precio de lista por unidad, IVA incluido (lo que ve el cliente)
  costo: number;         // costo por unidad: neto si la empresa es afecta a IVA, bruto si no
  envio: number;         // costo del envío del paquete completo, tal como lo cobra la empresa de envíos
  comisionPct: number;   // comisión de la pasarela sobre lo cobrado (0.0399 = 3,99 %)
  afectoIva: boolean;    // la empresa declara IVA: descuenta el débito y recupera el crédito
  promo?: PromoId;
}

export interface ResultadoVenta {
  lleva: number;
  cobrado: number;          // lo que paga el cliente (IVA incluido)
  ivaPorPagar: number;      // débito fiscal de la venta (0 si no es afecta)
  costoProductos: number;
  envio: number;            // neto de IVA si es afecta
  comision: number;
  ganancia: number;
  margen: number;           // ganancia / cobrado
  retornoCosto: number;     // ganancia / costo de los productos (cuánto rinde cada $ invertido)
}

const promoDe = (id?: PromoId) => PROMOS.find(p => p.id === id) ?? PROMOS[0];
const neto = (bruto: number, afecto: boolean) => (afecto ? bruto / (1 + IVA) : bruto);

/** Resultado de una venta (un pedido) con la promoción elegida. */
export function analizarVenta(e: EntradaVenta): ResultadoVenta {
  const promo = promoDe(e.promo);
  const cobrado = e.precio * promo.pagaUnidades;
  const ivaPorPagar = e.afectoIva ? cobrado - cobrado / (1 + IVA) : 0;
  const costoProductos = e.costo * promo.lleva;
  const envio = neto(e.envio, e.afectoIva);
  const comision = cobrado * e.comisionPct;
  const ganancia = cobrado - ivaPorPagar - costoProductos - envio - comision;
  return {
    lleva: promo.lleva,
    cobrado: Math.round(cobrado),
    ivaPorPagar: Math.round(ivaPorPagar),
    costoProductos: Math.round(costoProductos),
    envio: Math.round(envio),
    comision: Math.round(comision),
    ganancia: Math.round(ganancia),
    margen: cobrado > 0 ? ganancia / cobrado : 0,
    retornoCosto: costoProductos > 0 ? ganancia / costoProductos : 0,
  };
}

/** Sube al siguiente precio terminado en 990 (convención de la tienda). */
export function terminarEn990(n: number): number {
  if (!(n > 0)) return 990;
  return Math.ceil((n + 10) / 1000) * 1000 - 10;
}

/**
 * Precio de lista (IVA incluido, terminado en 990) para que una venta a precio normal deje el
 * margen pedido sobre lo cobrado. margen 0 = precio mínimo para no perder.
 * null si es imposible (comisión + margen ≥ lo que queda tras el IVA).
 */
export function precioParaMargen(costo: number, envio: number, comisionPct: number, afectoIva: boolean, margen: number): number | null {
  const factor = (afectoIva ? 1 / (1 + IVA) : 1) - comisionPct - margen;
  if (factor <= 0.01) return null;
  return terminarEn990((costo + neto(envio, afectoIva)) / factor);
}

/**
 * Costo por unidad a guardar desde una línea de factura. `precioConIva` dice si el precio unitario
 * de la factura incluye IVA. Si la empresa es afecta se guarda neto (el IVA se recupera); si no,
 * bruto (el IVA es un costo más).
 */
export function costoDesdeFactura(precioUnitario: number, precioConIva: boolean, afectoIva: boolean): { neto: number; bruto: number; aGuardar: number } {
  const n = precioConIva ? precioUnitario / (1 + IVA) : precioUnitario;
  const b = precioConIva ? precioUnitario : precioUnitario * (1 + IVA);
  return { neto: Math.round(n), bruto: Math.round(b), aGuardar: Math.round(afectoIva ? n : b) };
}

export type Veredicto = 'sin_costo' | 'pierde' | 'ajustar' | 'conviene';

/** Clasificación para el semáforo. Un costo igual o mayor al precio es el marcador de "sin cargar". */
export function veredicto(precio: number, costo: number, r: ResultadoVenta | null, margenObjetivo: number): Veredicto {
  if (!(costo > 0) || costo >= precio || !r) return 'sin_costo';
  if (r.ganancia <= 0) return 'pierde';
  return r.margen >= margenObjetivo ? 'conviene' : 'ajustar';
}
