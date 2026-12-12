import { describe, it, expect } from 'vitest';
import {
  limpiarTarifasEnvio, leerTarifasEnvio, zonaDeRegion, tramoDePeso, pesoPaquete, costoEnvio,
  promedioEnvio, promedioMasBarato, pedidosPorZona, margenTrasEnvio, ZONAS_ENVIO, EMBALAJE_POR_DEFECTO, tablaVacia,
} from '../../api/_lib/envioCotizador';
import { REGIONES_DROPI } from '../../api/_lib/dropiPlaces';

const tabla = () => {
  const t = tablaVacia();
  t.starken = { coquimbo: { kg1: 3000, kg3: 4000 }, centro: { kg1: 5000, kg3: 6500 } };
  t.bluex = { coquimbo: { kg1: 2800 }, centro: { kg1: 5400 } };
  return t;
};

describe('cotizador de envíos', () => {
  it('cada región de Chile cae en exactamente una zona', () => {
    for (const r of REGIONES_DROPI) {
      expect(ZONAS_ENVIO.filter(z => (z.regiones as readonly string[]).includes(r.codigo))).toHaveLength(1);
    }
    expect(zonaDeRegion('CO')).toBe('coquimbo');
    expect(zonaDeRegion('RM')).toBe('centro');
    expect(zonaDeRegion('XX')).toBeNull();
  });

  it('valida la tabla: omite vacíos y rechaza montos inválidos', () => {
    const ok = limpiarTarifasEnvio({ tabla: { starken: { coquimbo: { kg1: '3490', kg3: '' } }, otra: { x: 1 } } });
    expect(ok.ok && ok.tarifas.tabla.starken.coquimbo).toEqual({ kg1: 3490 });
    expect(ok.ok && ok.tarifas.embalajeGramos).toBe(EMBALAJE_POR_DEFECTO);
    expect(limpiarTarifasEnvio({ tabla: { bluex: { sur: { kg3: -5 } } } }).ok).toBe(false);
    expect(limpiarTarifasEnvio({ tabla: { bluex: { sur: { kg3: 'abc' } } } }).ok).toBe(false);
    expect(limpiarTarifasEnvio({ embalajeGramos: 99999 }).ok).toBe(false);
  });

  it('al leer de la base descarta lo inválido sin fallar', () => {
    const t = leerTarifasEnvio({ embalajeGramos: 200, tabla: { starken: { centro: { kg1: 5000, kg3: -1 } } } });
    expect(t.tabla.starken.centro).toEqual({ kg1: 5000 });
    expect(t.embalajeGramos).toBe(200);
    expect(leerTarifasEnvio(null).tabla).toEqual(tablaVacia());
  });

  it('peso del paquete y tramo', () => {
    expect(pesoPaquete([{ pesoGramos: 250, cantidad: 2 }, { cantidad: 1 }], 150)).toBe(250 * 2 + 300 + 150);
    expect(tramoDePeso(1000)).toBe('kg1');
    expect(tramoDePeso(1001)).toBe('kg3');
    expect(tramoDePeso(3500)).toBeNull();
  });

  it('costo y promedio simple usan solo las zonas con tarifa', () => {
    const t = tabla();
    expect(costoEnvio(t, 'starken', 'centro', 900)).toBe(5000);
    expect(costoEnvio(t, 'bluex', 'centro', 1500)).toBeNull();
    expect(promedioEnvio(t, 'starken', 900)).toEqual({ promedio: 4000, zonas: 2 });
    expect(promedioEnvio(t, 'bluex', 2000)).toBeNull();
  });

  it('el envío estimado usa la empresa más barata de cada zona', () => {
    const t = tabla();
    t.starken.sur = { kg1: 9000 }; // Blue no tiene sur: no debe parecer más barato por eso
    // coquimbo: min(3000, 2800)=2800 · centro: min(5000, 5400)=5000 · sur: 9000
    expect(promedioMasBarato(t, 900)).toEqual({ promedio: Math.round((2800 + 5000 + 9000) / 3), zonas: 3 });
    expect(promedioMasBarato(t, 900, { centro: 1 })?.promedio).toBe(5000);
    expect(promedioMasBarato(tablaVacia(), 900)).toBeNull();
  });

  it('promedio ponderado por los pedidos reales', () => {
    const pesos = pedidosPorZona([
      { region: 'RM', status: 'pagado' }, { region: 'VS', status: 'pagado' }, { region: 'CO', status: 'pagado' },
      { region: 'RM', status: 'pagado', es_prueba: true }, { region: 'RM', status: 'pendiente' },
    ]);
    expect(pesos).toEqual({ centro: 2, coquimbo: 1 });
    expect(promedioEnvio(tabla(), 'starken', 900, pesos)?.promedio).toBe(Math.round((5000 * 2 + 3000) / 3));
  });

  it('margen tras envío y comisión', () => {
    expect(margenTrasEnvio(15990, 8000, 0.0399, 4000)).toEqual({ ganancia: Math.round(15990 - 8000 - 15990 * 0.0399 - 4000), pct: expect.any(Number) });
  });
});
