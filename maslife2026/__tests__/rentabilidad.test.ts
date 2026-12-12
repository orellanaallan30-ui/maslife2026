import { describe, it, expect } from 'vitest';
import { analizarVenta, precioParaMargen, terminarEn990, costoDesdeFactura, veredicto, IVA } from '../../api/_lib/rentabilidad';

describe('rentabilidad', () => {
  it('venta normal sin IVA: precio − costo − envío − comisión', () => {
    const r = analizarVenta({ precio: 15990, costo: 8000, envio: 4000, comisionPct: 0.04, afectoIva: false });
    expect(r.ivaPorPagar).toBe(0);
    expect(r.ganancia).toBe(Math.round(15990 - 8000 - 4000 - 15990 * 0.04));
    expect(r.margen).toBeCloseTo(r.ganancia / 15990, 2);
  });

  it('empresa afecta: descuenta el IVA de la venta y el envío se cuenta neto', () => {
    const r = analizarVenta({ precio: 11900, costo: 5000, envio: 1190, comisionPct: 0, afectoIva: true });
    expect(r.ivaPorPagar).toBe(1900);
    expect(r.envio).toBe(1000);
    expect(r.ganancia).toBe(11900 - 1900 - 5000 - 1000);
  });

  it('2x1 cobra una unidad y entrega dos; 2ª al 50% cobra 1,5', () => {
    const base = { precio: 20000, costo: 6000, envio: 4000, comisionPct: 0, afectoIva: false };
    const dos = analizarVenta({ ...base, promo: '2x1' });
    expect(dos).toMatchObject({ lleva: 2, cobrado: 20000, costoProductos: 12000, ganancia: 4000 });
    expect(analizarVenta({ ...base, promo: '2da50' }).cobrado).toBe(30000);
    expect(analizarVenta({ ...base, promo: '3x2' })).toMatchObject({ lleva: 3, cobrado: 40000 });
  });

  it('precio para un margen: con ese precio el margen real llega al objetivo', () => {
    for (const afecto of [true, false]) {
      const p = precioParaMargen(7000, 4500, 0.0399, afecto, 0.25)!;
      expect(p % 1000).toBe(990);
      const r = analizarVenta({ precio: p, costo: 7000, envio: 4500, comisionPct: 0.0399, afectoIva: afecto });
      expect(r.margen).toBeGreaterThanOrEqual(0.25);
      // y 1.000 menos ya no alcanza
      const menos = analizarVenta({ precio: p - 1000, costo: 7000, envio: 4500, comisionPct: 0.0399, afectoIva: afecto });
      expect(menos.margen).toBeLessThan(0.25);
    }
    expect(precioParaMargen(7000, 0, 0.04, true, 0.85)).toBeNull();
    expect(precioParaMargen(7000, 4500, 0.04, false, 0)).toBeGreaterThan(7000 + 4500);
  });

  it('termina en 990', () => {
    expect(terminarEn990(12500)).toBe(12990);
    expect(terminarEn990(12990)).toBe(12990);
    expect(terminarEn990(12991)).toBe(13990);
    expect(terminarEn990(0)).toBe(990);
  });

  it('costo desde factura según IVA', () => {
    expect(costoDesdeFactura(1190, true, true)).toEqual({ neto: 1000, bruto: 1190, aGuardar: 1000 });
    expect(costoDesdeFactura(1000, false, false)).toEqual({ neto: 1000, bruto: Math.round(1000 * (1 + IVA)), aGuardar: 1190 });
  });

  it('semáforo', () => {
    const r = analizarVenta({ precio: 15990, costo: 6000, envio: 4000, comisionPct: 0.04, afectoIva: true });
    expect(veredicto(15990, 15990, r, 0.2)).toBe('sin_costo');
    expect(veredicto(15990, 6000, r, 0.2)).toBe(r.margen >= 0.2 ? 'conviene' : 'ajustar');
    const malo = analizarVenta({ precio: 9990, costo: 9000, envio: 4000, comisionPct: 0.04, afectoIva: true });
    expect(veredicto(9990, 9000, malo, 0.2)).toBe('pierde');
  });
});
