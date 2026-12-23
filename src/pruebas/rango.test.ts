import { describe, expect, it } from 'vitest';
import { atajosRango, dentroDe, ordenarRango } from '../dominio/rango';

const fechas = ['2025-12-31', '2026-10-01', '2026-10-15', '2026-10-31', '2026-11-01'];
const entre = (desde: string, hasta: string) => fechas.filter(dentroDe({ desde, hasta }));

describe('movimientos entre fechas', () => {
  it('cuenta los dos días de las puntas y puede cruzar de mes', () => {
    expect(entre('2026-10-01', '2026-10-31')).toEqual(['2026-10-01', '2026-10-15', '2026-10-31']);
    expect(entre('2026-10-31', '2026-11-01')).toEqual(['2026-10-31', '2026-11-01']);
    expect(entre('2026-10-15', '2026-10-15')).toEqual(['2026-10-15']);
  });

  it('al revés vale lo mismo', () => {
    expect(ordenarRango({ desde: '2026-10-31', hasta: '2026-10-01' })).toEqual({ desde: '2026-10-01', hasta: '2026-10-31' });
    expect(entre('2026-10-31', '2026-10-01')).toHaveLength(3);
  });

  it('una punta vacía queda abierta', () => {
    expect(entre('2026-10-31', '')).toEqual(['2026-10-31', '2026-11-01']);
    expect(entre('', '2026-10-01')).toEqual(['2025-12-31', '2026-10-01']);
    expect(entre('', '')).toEqual(fechas);
  });

  it('los atajos terminan hoy y cuentan hoy', () => {
    expect(atajosRango('2026-03-02').map((a) => [a.nombre, a.rango.desde, a.rango.hasta])).toEqual([
      ['7 días', '2026-02-24', '2026-03-02'],
      ['30 días', '2026-02-01', '2026-03-02'],
      ['90 días', '2025-12-03', '2026-03-02'],
      ['Este año', '2026-01-01', '2026-03-02'],
    ]);
  });
});
