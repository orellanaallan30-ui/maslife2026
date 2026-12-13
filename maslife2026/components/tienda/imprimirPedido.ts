// Impresión de un pedido de la tienda: hoja 1 = etiqueta de despacho (solo destinatario
// y remitente, sin productos ni valores), hoja 2 = lista de empaque (productos y
// cantidades, sin precios: se puede meter en la caja). La etiqueta con código de barras
// la emite Blue Express; esta es de respaldo. Todo dato del cliente se escapa.

export interface PedidoImpresion {
  id: string; created_at: string; buyer_name: string; buyer_email: string; telefono?: string | null;
  direccion?: string | null; comuna?: string | null; region?: string | null; referencia?: string | null;
  amount: number; envio_monto?: number | null; es_prueba?: boolean;
  items?: Array<{ nombre: string; cantidad: number; precio_unitario: number }>;
}

const esc = (v: unknown) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function htmlImpresionPedido(o: PedidoImpresion): string {
  const numero = o.id.slice(0, 8).toUpperCase();
  const fecha = new Date(o.created_at).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' });
  const items = o.items || [];
  const prueba = o.es_prueba ? '<p class="prueba">PEDIDO DE PRUEBA</p>' : '';
  const filas = items.map(i => `<tr><td class="chk">☐</td><td>${esc(i.cantidad)}</td><td>${esc(i.nombre)}</td></tr>`).join('');
  const unidades = items.reduce((a, i) => a + i.cantidad, 0);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Pedido ${numero}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; }
  .hoja { page-break-after: always; }
  .hoja:last-child { page-break-after: auto; }
  .etiqueta { border: 3px solid #0f172a; border-radius: 10px; padding: 18px 22px; max-width: 150mm; }
  .tit { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #475569; margin: 0 0 4px; }
  .dest { font-size: 26px; font-weight: 700; margin: 0 0 8px; }
  .dir { font-size: 20px; margin: 0 0 4px; }
  .tel { font-size: 18px; margin: 8px 0 0; }
  .rem { border-top: 1px dashed #94a3b8; margin-top: 16px; padding-top: 10px; font-size: 13px; }
  .num { font-size: 16px; font-weight: 700; margin-top: 10px; }
  .prueba { display: inline-block; background: #fde68a; padding: 4px 10px; font-weight: 700; border-radius: 6px; }
  h1 { font-size: 22px; margin: 0 0 4px; } .meta { color: #475569; font-size: 13px; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid #e2e8f0; } .n { text-align: right; }
  .tot td { font-weight: 700; font-size: 16px; border-bottom: 0; }
  .cli { margin-top: 18px; font-size: 13px; color: #334155; }
  .chk { width: 28px; font-size: 18px; }
  .gracias { margin-top: 28px; font-size: 13px; color: #475569; }
</style></head><body>
<section class="hoja">
  ${prueba}
  <div class="etiqueta">
    <p class="tit">Destinatario</p>
    <p class="dest">${esc(o.buyer_name)}</p>
    <p class="dir">${esc(o.direccion)}</p>
    <p class="dir">${esc(o.comuna)}, ${esc(o.region)}</p>
    ${o.referencia ? `<p class="tel">Ref: ${esc(o.referencia)}</p>` : ''}
    <p class="tel">Tel: ${esc(o.telefono || '—')}</p>
    <p class="num">Pedido ${numero}</p>
    <div class="rem"><strong>Remitente:</strong> Tienda Mas Life · maslife@clinicamaslife.cl</div>
  </div>
</section>
<section class="hoja">
  ${prueba}
  <h1>Lista de empaque · Pedido ${numero}</h1>
  <p class="meta">${esc(fecha)} · ${esc(unidades)} unidad(es)</p>
  <table>
    <thead><tr><th class="chk">✓</th><th>Cant.</th><th>Producto</th></tr></thead>
    <tbody>${filas}</tbody>
  </table>
  <div class="cli">
    <strong>Para:</strong> ${esc(o.buyer_name)} · ${esc(o.comuna)}, ${esc(o.region)}
  </div>
  <p class="gracias">Gracias por comprar en Tienda Mas Life. ¿Dudas? Escríbenos a maslife@clinicamaslife.cl indicando el pedido ${numero}.</p>
</section>
<script>window.onload = function () { window.print(); };</script>
</body></html>`;
}

/** Datos del destinatario en el orden en que los pide el formulario de Blue Express. */
export function datosParaBlue(o: PedidoImpresion): string {
  return [
    `Nombre: ${o.buyer_name}`,
    `Teléfono: ${o.telefono || ''}`,
    `Correo: ${o.buyer_email}`,
    `Dirección: ${o.direccion || ''}`,
    `Comuna: ${o.comuna || ''}`,
    `Región: ${o.region || ''}`,
    `Referencia: ${o.referencia ? `${o.referencia} · ` : ''}Pedido ${o.id.slice(0, 8).toUpperCase()}`,
  ].join('\n');
}

/** Abre la ventana de impresión con la etiqueta y la lista de empaque. */
export function imprimirPedido(o: PedidoImpresion): boolean {
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) return false; // el navegador bloqueó la ventana emergente
  w.document.open();
  w.document.write(htmlImpresionPedido(o));
  w.document.close();
  return true;
}
