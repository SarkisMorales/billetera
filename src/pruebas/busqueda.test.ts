import { describe, expect, it } from 'vitest';
import { crearBuscador } from '../dominio/busqueda';
import type { Categoria, Cuenta, Movimiento } from '../dominio/tipos';

const porId = <T,>(filas: { id: string; nombre: string; moneda?: string }[]) => new Map(filas.map((f) => [f.id, f as T]));
const cuentas = porId<Cuenta>([
  { id: 'ef', nombre: 'Efectivo', moneda: 'ARS' },
  { id: 'mp', nombre: 'Mercado Pago', moneda: 'ARS' },
  { id: 'usd', nombre: 'Dólares', moneda: 'USD' },
]);
const categorias = porId<Categoria>([
  { id: 'sup', nombre: 'Súper' },
  { id: 'com', nombre: 'Comida afuera' },
]);

const base = { tipo: 'gasto', cuentaId: 'ef', categoriaId: null, cuentaDestinoId: null, montoDestino: null, nota: '' };
const movimientos = [
  { ...base, id: 'coto', monto: 2_500_00, categoriaId: 'sup', nota: 'Coto' },
  { ...base, id: 'coto-mp', monto: 18_300_75, categoriaId: 'sup', cuentaId: 'mp', nota: 'Coto grande' },
  { ...base, id: 'cafe', monto: 3_200_00, categoriaId: 'com', nota: 'Café con Ana' },
  { ...base, id: 'dolares', tipo: 'transferencia', monto: 150_000_00, cuentaDestinoId: 'usd', montoDestino: 100_00 },
] as Movimiento[];

const buscar = (texto: string) => movimientos.filter(crearBuscador(texto, cuentas, categorias)).map((m) => m.id);

describe('buscador de movimientos', () => {
  it('por nota, categoría o cuenta, sin acentos ni mayúsculas y con una parte alcanza', () => {
    expect(buscar('COTO')).toEqual(['coto', 'coto-mp']);
    expect(buscar('caf')).toEqual(['cafe']);
    expect(buscar('super')).toEqual(['coto', 'coto-mp']);
    expect(buscar('mercado')).toEqual(['coto-mp']);
  });

  it('varias palabras: tienen que estar todas, en cualquier orden y en distintos datos', () => {
    expect(buscar('super efectivo')).toEqual(['coto']);
    expect(buscar('mercado coto')).toEqual(['coto-mp']);
    expect(buscar('ana cafe')).toEqual(['cafe']);
    expect(buscar('coto 2500')).toEqual(['coto']);
    expect(buscar('coto farmacia')).toEqual([]);
  });

  it('por monto, escrito de cualquier forma', () => {
    for (const t of ['2500', '2.500', '$ 2.500', '$2500', '2500,00']) expect(buscar(t)).toEqual(['coto']);
    // Sin centavos encuentra el que los tiene; con centavos, tiene que ser exacto.
    expect(buscar('18300')).toEqual(['coto-mp']);
    expect(buscar('18.300,75')).toEqual(['coto-mp']);
    expect(buscar('18.300,00')).toEqual([]);
    // No confunde 250 con 2.500.
    expect(buscar('250')).toEqual([]);
  });

  it('una compra de dólares se encuentra por la cuenta de destino y por los dólares', () => {
    expect(buscar('dolares')).toEqual(['dolares']);
    expect(buscar('US$ 100')).toEqual(['dolares']);
    expect(buscar('100 usd')).toEqual(['dolares']);
    // La moneda, sólo escrita entera: "ar" no trae todo lo que está en pesos.
    expect(buscar('ar')).toEqual(['dolares']);
  });

  it('vacío o sólo símbolos no encuentra nada', () => {
    expect(buscar('   ')).toEqual([]);
    expect(buscar('$')).toEqual([]);
  });
});
