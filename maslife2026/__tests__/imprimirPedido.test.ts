import { describe, it, expect } from 'vitest';
import { htmlImpresionPedido, datosParaBlue } from '../components/tienda/imprimirPedido';

const pedido = {
  id: 'abcd1234-0000-4000-8000-000000000000', created_at: '2026-11-22T15:00:00Z',
  buyer_name: 'Ana <img src=x onerror=alert(1)>', buyer_email: 'ana@mail.cl', telefono: '+56912345678',
  direccion: 'Av. Siempre Viva 123', comuna: 'PROVIDENCIA', region: 'RM', amount: 1000, envio_monto: 0, es_prueba: true,
  items: [{ nombre: 'Melena de león', cantidad: 1, precio_unitario: 1000 }],
};

describe('impresión del pedido', () => {
  it('la etiqueta y la lista de empaque no muestran precios ni totales', () => {
    const html = htmlImpresionPedido({ ...pedido, amount: 24990, items: [{ nombre: 'Pack Enfoque', cantidad: 1, precio_unitario: 24990 }] });
    expect(html).not.toMatch(/[$]\s?\d/);
    expect(html).not.toContain('24.990');
    expect(html).toContain('Lista de empaque');
    expect(html).toContain('Pack Enfoque');
  });

  it('copia los datos del destinatario para Blue Express', () => {
    const t = datosParaBlue(pedido);
    expect(t).toContain('Teléfono: +56912345678');
    expect(t).toContain('Comuna: PROVIDENCIA');
    expect(t).toContain('Referencia: Pedido ABCD1234');
    expect(datosParaBlue({ ...pedido, referencia: 'Casa verde' })).toContain('Referencia: Casa verde · Pedido ABCD1234');
    expect(t).not.toContain('1000');
  });

  it('arma etiqueta y lista de empaque con los datos del cliente escapados', () => {
    const html = htmlImpresionPedido(pedido);
    expect(html).toContain('Pedido ABCD1234');
    expect(html).toContain('Destinatario');
    expect(html).toContain('PROVIDENCIA, RM');
    expect(html).toContain('+56912345678');
    expect(html).toContain('Melena de león');
    expect(html).toContain('PEDIDO DE PRUEBA');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
