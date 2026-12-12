// IA del panel de la tienda: lee facturas o listas de precios del proveedor y comenta la
// rentabilidad. Los números siempre los calcula el código (rentabilidad.ts); la IA solo extrae
// datos de la factura (que Rodrigo revisa antes de guardar) y redacta recomendaciones.
// El SDK se carga de forma diferida: si faltara en el despliegue, solo falla esta función y no
// todo el panel admin.

import type Anthropic from '@anthropic-ai/sdk';

type Result<T> = { ok: true; data: T } | { ok: false; code: number; error: string };

const MODELO = 'claude-opus-5-5';
const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_BASE64 = 4_000_000; // ~3 MB de archivo: cabe en el límite de cuerpo de Vercel

async function cliente(): Promise<Anthropic | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk');
  // Una función de Vercel tiene 60 s: sin reintentos y con tope de 50 s por llamada.
  return new AnthropicSDK({ timeout: 50_000, maxRetries: 0 });
}

function errorDeIA(e: unknown, donde: string): { ok: false; code: number; error: string } {
  console.error(`[shopIA] ${donde}:`, (e as any)?.status ?? '', (e as any)?.message);
  const status = (e as any)?.status;
  if (status === 429) return { ok: false, code: 503, error: 'La IA está ocupada. Intenta en un minuto.' };
  if (status === 401) return { ok: false, code: 503, error: 'La clave de IA no es válida (ANTHROPIC_API_KEY).' };
  return { ok: false, code: 502, error: 'La IA no respondió a tiempo. Intenta de nuevo.' };
}

/** Texto de la respuesta, o null si la IA declinó. */
function textoDe(r: Anthropic.Beta.BetaMessage): string | null {
  if (r.stop_reason === 'refusal') return null;
  return r.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim();
}

export interface LineaFactura {
  descripcion: string; cantidad: number; precioUnitario: number; sku: string | null;
}
export interface FacturaLeida {
  proveedor: string; documento: string; fecha: string | null; preciosConIva: boolean; lineas: LineaFactura[];
}

const ESQUEMA_FACTURA = {
  type: 'object',
  additionalProperties: false,
  required: ['proveedor', 'documento', 'fecha', 'precios_con_iva', 'lineas'],
  properties: {
    proveedor: { type: 'string', description: 'Razón social o nombre del proveedor; "" si no aparece' },
    documento: { type: 'string', description: 'Tipo y folio, ej. "Factura 12345" o "Lista de precios"; "" si no aparece' },
    fecha: { type: ['string', 'null'], description: 'Fecha de emisión en formato AAAA-MM-DD, o null' },
    precios_con_iva: { type: 'boolean', description: 'true si los precios unitarios de las líneas ya incluyen IVA' },
    lineas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['descripcion', 'cantidad', 'precio_unitario', 'sku'],
        properties: {
          descripcion: { type: 'string' },
          cantidad: { type: 'number', description: 'Unidades; 1 si es una lista de precios sin cantidad' },
          precio_unitario: { type: 'number', description: 'Precio por unidad en pesos chilenos, después de descuentos de la línea' },
          sku: { type: ['string', 'null'], description: 'SKU de la tienda que corresponde a este producto, o null si no hay uno claro' },
        },
      },
    },
  },
} as const;

/**
 * Lee una factura, boleta o lista de precios (foto o PDF en base64) y devuelve sus líneas.
 * `productos` es el catálogo de la tienda, para sugerir a qué producto corresponde cada línea.
 */
export async function leerFactura(
  archivo: unknown, tipo: unknown, productos: Array<{ sku: string; nombre: string }>,
): Promise<Result<FacturaLeida>> {
  const data = String(archivo || '').replace(/^data:[^,]+,/, '');
  const mime = String(tipo || '');
  const esPdf = mime === 'application/pdf';
  if (!esPdf && !(TIPOS_IMAGEN as readonly string[]).includes(mime)) {
    return { ok: false, code: 400, error: 'Sube una foto (JPG, PNG o WEBP) o un PDF.' };
  }
  if (!data || data.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(data)) {
    return { ok: false, code: 400, error: 'El archivo está vacío o pesa más de 3 MB.' };
  }
  const client = await cliente();
  if (!client) return { ok: false, code: 503, error: 'La IA no está configurada (falta ANTHROPIC_API_KEY en Vercel).' };

  const catalogo = productos.map(p => `${p.sku}: ${p.nombre}`).join('\n');
  const adjunto: Anthropic.Beta.BetaContentBlockParam = esPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
    : { type: 'image', source: { type: 'base64', media_type: mime as typeof TIPOS_IMAGEN[number], data } };

  try {
    const r = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA_FACTURA as any } },
      system: [
        'Extraes datos de facturas, boletas, guías y listas de precios de proveedores chilenos de suplementos para la tienda de Clínica Mas Life.',
        'Copia solo lo que está escrito en el documento: nunca inventes productos, cantidades ni precios.',
        'Si una línea tiene descuento, el precio unitario es el que queda después del descuento.',
        'Si el documento muestra columnas Neto e IVA o dice "valores netos", los precios NO incluyen IVA. Una boleta o lista de precios al público normalmente sí lo incluye.',
        'Asigna un SKU de la tienda solo cuando el producto sea claramente el mismo (marca, nombre y presentación).',
      ].join('\n'),
      messages: [{
        role: 'user',
        content: [adjunto, { type: 'text', text: `Catálogo de la tienda (SKU: nombre):\n${catalogo || '(vacío)'}\n\nExtrae los datos del documento.` }],
      }],
    });
    const texto = textoDe(r);
    if (texto === null) return { ok: false, code: 422, error: 'La IA no pudo procesar este documento. Prueba con otra foto.' };
    let j: any;
    try { j = JSON.parse(texto); } catch { return { ok: false, code: 502, error: 'La lectura de la factura salió incompleta. Intenta de nuevo.' }; }
    const skus = new Set(productos.map(p => p.sku));
    const lineas: LineaFactura[] = (Array.isArray(j?.lineas) ? j.lineas : [])
      .map((l: any) => ({
        descripcion: String(l?.descripcion || '').slice(0, 200),
        cantidad: Number(l?.cantidad) > 0 ? Number(l.cantidad) : 1,
        precioUnitario: Math.round(Number(l?.precio_unitario) || 0),
        sku: skus.has(String(l?.sku)) ? String(l.sku) : null,
      }))
      .filter((l: LineaFactura) => l.descripcion && l.precioUnitario > 0)
      .slice(0, 100);
    if (!lineas.length) return { ok: false, code: 422, error: 'No encontré productos con precio en el documento.' };
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(j?.fecha)) ? String(j.fecha) : null;
    return {
      ok: true,
      data: {
        proveedor: String(j?.proveedor || '').slice(0, 120),
        documento: String(j?.documento || '').slice(0, 120),
        fecha, preciosConIva: j?.precios_con_iva === true, lineas,
      },
    };
  } catch (e) {
    return errorDeIA(e, 'leer factura');
  }
}

/**
 * Recomendaciones sobre la tabla de rentabilidad que ve Rodrigo en el panel (ya calculada por el
 * código). Devuelve texto plano breve en español.
 */
export async function asesorRentabilidad(contexto: unknown): Promise<Result<{ texto: string }>> {
  const datos = JSON.stringify(contexto ?? {});
  if (datos.length < 20 || datos.length > 60_000) return { ok: false, code: 400, error: 'No hay datos para analizar.' };
  const client = await cliente();
  if (!client) return { ok: false, code: 503, error: 'La IA no está configurada (falta ANTHROPIC_API_KEY en Vercel).' };
  try {
    const r = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 6000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [
        'Eres asesor comercial de la tienda online de suplementos de Clínica Mas Life (Ovalle, Chile). El envío es gratis para el cliente.',
        'Recibes una tabla ya calculada por el sistema: costo, precio, ganancia y margen por producto, con y sin promociones, más el margen objetivo y si la empresa es afecta a IVA.',
        'Usa solo esos números: no inventes costos, ventas ni datos de mercado. Si un producto no tiene costo cargado, dilo y no lo evalúes.',
        'Responde en español de Chile, directo y breve (máximo 12 líneas), en texto plano con guiones, en este orden:',
        '1) Qué productos conviene empujar y por qué (ganancia en pesos por venta).',
        '2) Qué precios subir o bajar, citando el precio sugerido de la tabla.',
        '3) Si alguna promoción (2x1, 2ª al 50%, 3x2) deja ganancia y en cuál producto; advierte las que pierden plata.',
        '4) Una acción concreta para esta semana.',
      ].join('\n'),
      messages: [{ role: 'user', content: `Datos de la tienda:\n${datos}` }],
    });
    const texto = textoDe(r);
    if (texto === null) return { ok: false, code: 422, error: 'La IA no pudo analizar estos datos.' };
    return { ok: true, data: { texto: texto.replace(/[<>]/g, '').slice(0, 4000) } };
  } catch (e) {
    return errorDeIA(e, 'asesor');
  }
}
