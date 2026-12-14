import { describe, it, expect, beforeEach } from 'vitest';
import { guardarCarrito, leerCarrito, depurarCarrito, skusAgotados, quitarAgotados, vaciarCarrito, CARRITO_VIGENCIA_MS, CONTENIDO_POR_DEFECTO } from '../lib/tienda';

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

  it('detecta y quita los productos agotados, dejando el resto', () => {
    const cat = { productos: [{ sku: 'ML-001', agotado: false }, { sku: 'PACK-1', agotado: true }] as any };
    guardarCarrito([{ sku: 'ML-001', cantidad: 1 }, { sku: 'PACK-1', cantidad: 2 }]);
    expect([...skusAgotados(cat, leerCarrito())]).toEqual(['PACK-1']);
    expect(quitarAgotados(cat)).toEqual([{ sku: 'ML-001', cantidad: 1 }]);
    expect(leerCarrito()).toEqual([{ sku: 'ML-001', cantidad: 1 }]);
    expect(skusAgotados(cat, leerCarrito()).size).toBe(0);
  });

  it('vacía un carrito que lleva más de 3 días sin tocarse', () => {
    guardarCarrito([{ sku: 'ML-001', cantidad: 1 }]);
    localStorage.setItem('maslife_carrito_t', String(Date.now() - CARRITO_VIGENCIA_MS - 1000));
    expect(leerCarrito()).toEqual([]);
    expect(localStorage.getItem('maslife_carrito_v1')).toBeNull();
  });

  it('vacía un carrito antiguo guardado sin fecha', () => {
    localStorage.setItem('maslife_carrito_v1', JSON.stringify([{ sku: 'ML-001', cantidad: 3 }]));
    localStorage.removeItem('maslife_carrito_t');
    expect(leerCarrito()).toEqual([]);
  });

  it('mantiene un carrito reciente y lo vacía a pedido', () => {
    guardarCarrito([{ sku: 'ML-001', cantidad: 2 }]);
    expect(leerCarrito()).toEqual([{ sku: 'ML-001', cantidad: 2 }]);
    expect(vaciarCarrito()).toEqual([]);
    expect(leerCarrito()).toEqual([]);
  });

  it('los colores de respaldo son los de la marca (sin naranjo)', () => {
    expect(CONTENIDO_POR_DEFECTO.tema.colorPrimario).toBe('#0088A9');
    expect(CONTENIDO_POR_DEFECTO.tema.colorAcento).toBe('#0088A9');
  });
});
