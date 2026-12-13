import { describe, it, expect, beforeEach } from 'vitest';
import { guardarCarrito, leerCarrito, depurarCarrito } from '../lib/tienda';

describe('carrito de la tienda', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* */ } guardarCarrito([]); });

  it('quita los productos que ya no están en el catálogo', () => {
    guardarCarrito([{ sku: 'ML-001', cantidad: 2 }, { sku: 'BORRADOR-1', cantidad: 1 }]);
    const limpio = depurarCarrito({ productos: [{ sku: 'ML-001' }] as any });
    expect(limpio).toEqual([{ sku: 'ML-001', cantidad: 2 }]);
    expect(leerCarrito()).toEqual([{ sku: 'ML-001', cantidad: 2 }]);
  });

  it('no toca el carrito si todo sigue disponible', () => {
    guardarCarrito([{ sku: 'ML-001', cantidad: 1 }]);
    expect(depurarCarrito({ productos: [{ sku: 'ML-001' }, { sku: 'ML-002' }] as any })).toEqual([{ sku: 'ML-001', cantidad: 1 }]);
  });
});
