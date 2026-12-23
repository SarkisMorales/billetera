import { afterEach, describe, expect, it } from 'vitest';
import { completarCotizaciones } from '../datos/cotizacion';
import { borrarTodo, contenidoLocal, estaVacia, exportar, fotoParaDeshacer } from '../datos/respaldo';
import { diaDe } from '../dominio/fechas';
import type { Cotizacion } from '../dominio/tipos';
import { faltaPagarEsteMes } from '../fijos/calculos';
import { RepositorioFijos } from '../fijos/repositorio';
import { RepositorioProyectos } from '../proyectos/repositorio';
import { patrimonioMensual } from '../reportes/calculos';
import { mov, preparar } from './ayudas';

/* Errores encontrados en la revisión de diciembre de 2026: que no vuelvan. */

async function base() {
  const ctx = preparar();
  const { repo, db, reloj } = ctx;
  const pesos = await repo.crearCuenta({ nombre: 'MP', moneda: 'ARS', tipo: 'virtual', saldoInicial: 0 });
  const usd = await repo.crearCuenta({ nombre: 'Dólares', moneda: 'USD', tipo: 'efectivo', saldoInicial: 0 });
  const casa = await repo.crearCategoria({ nombre: 'Casa', tipo: 'gasto', emoji: '🏠', presupuesto: null });
  return { ...ctx, pesos, usd, casa, fijos: new RepositorioFijos(db, reloj), proyectos: new RepositorioProyectos(db, reloj) };
}
const cot = (casa: Cotizacion['casa'], venta: number): Cotizacion => ({ casa, compra: venta, venta, fechaActualizacion: '' });

describe('ajustes y cotización', () => {
  it('dos cambios a la vez no se pisan', async () => {
    const { repo } = await base();
    await Promise.all([repo.guardarAjustes({ tema: 'oscuro' }), repo.guardarAjustes({ casa: 'blue' })]);
    expect(await repo.ajustes()).toMatchObject({ tema: 'oscuro', casa: 'blue' });
  });

  it('si la fuente no trae el MEP, queda el último', () => {
    expect(completarCotizaciones([cot('blue', 1600)], [cot('bolsa', 1500), cot('blue', 1550)])).toEqual([
      cot('blue', 1600),
      cot('bolsa', 1500),
    ]);
  });

  it('corregir el monto de un gasto en dólares conserva la cotización del día que se cargó', async () => {
    const { repo, usd, pesos, casa } = await base();
    await repo.guardarAjustes({ cotizacionManual: 1000 });
    const datos = mov({ cuentaId: usd.id, categoriaId: casa.id, monto: 10_00 });
    const m = await repo.crearMovimiento(datos);
    await repo.guardarAjustes({ cotizacionManual: 2000 });
    expect((await repo.editarMovimiento(m.id, { ...datos, monto: 12_00 })).cotizacion).toBe(1000);
    // Pasado a una cuenta en pesos, no lleva cotización.
    expect((await repo.editarMovimiento(m.id, { ...datos, cuentaId: pesos.id })).cotizacion).toBeNull();
  });
});

describe('borrar todo y reemplazar', () => {
  it('se deshace: vuelve exactamente lo que había', async () => {
    const { repo, db, fijos, proyectos, pesos, casa } = await base();
    await repo.crearMovimiento(mov({ cuentaId: pesos.id, categoriaId: casa.id }));
    await fijos.crearFijo({ tipo: 'gasto', nota: 'Luz', monto: 1_00, cuentaId: pesos.id, categoriaId: casa.id, dia: 1, cadaMeses: 1, proxima: '2026-11-01' });
    await proyectos.crearNota({ texto: 'Nota' });
    await repo.guardarAjustes({ tema: 'oscuro' });
    const { exportadoEn: _a, ...antes } = await exportar(db);

    const deshacer = await fotoParaDeshacer(db);
    await borrarTodo(db);
    await repo.sembrarSiVacia();
    await deshacer();

    const { exportadoEn: _b, ...despues } = await exportar(db);
    expect(despues).toEqual(antes);
  });

  it('con un gasto fijo o un saldo puesto, la billetera ya no está vacía', async () => {
    const { repo, db, fijos, pesos, casa } = await base();
    expect(estaVacia(await contenidoLocal(db))).toBe(true);
    await repo.editarCuenta(pesos.id, { saldoInicial: 500_00 });
    expect(estaVacia(await contenidoLocal(db))).toBe(false);
    await repo.editarCuenta(pesos.id, { saldoInicial: 0 });
    await fijos.crearFijo({ tipo: 'gasto', nota: 'Luz', monto: 1_00, cuentaId: pesos.id, categoriaId: casa.id, dia: 1, cadaMeses: 1, proxima: '2026-11-01' });
    expect(estaVacia(await contenidoLocal(db))).toBe(false);
  });
});

describe('gastos fijos', () => {
  const luz = { tipo: 'gasto' as const, nota: 'Luz', monto: 10_000_00, dia: 10, cadaMeses: 1 };

  it('si se deben varios meses, "faltan" los suma todos', async () => {
    const { db, fijos, pesos, casa } = await base();
    await fijos.crearFijo({ ...luz, cuentaId: pesos.id, categoriaId: casa.id, proxima: '2026-10-10' });
    expect(faltaPagarEsteMes(await db.fijos.toArray(), [pesos], '2026-12-23', null)).toEqual({ total: 30_000_00, cuantos: 3 });
  });

  it('pagado con una cuenta en otra moneda, no toma ese monto como referencia', async () => {
    const { db, fijos, pesos, usd, casa } = await base();
    const f = await fijos.crearFijo({ ...luz, cuentaId: pesos.id, categoriaId: casa.id, proxima: '2026-10-10' });
    await fijos.confirmar(f.id, 9_00, { cuentaId: usd.id, categoriaId: casa.id });
    expect(await db.fijos.get(f.id)).toMatchObject({ monto: 10_000_00, cuentaId: pesos.id, proxima: '2026-11-10' });
    await fijos.confirmar(f.id, 11_000_00, { cuentaId: pesos.id, categoriaId: casa.id });
    expect(await db.fijos.get(f.id)).toMatchObject({ monto: 11_000_00 });
  });

  it('si su cuenta ya no existe, se queda con la del pago', async () => {
    const { db, fijos, pesos, usd, casa } = await base();
    const f = await fijos.crearFijo({ ...luz, cuentaId: usd.id, categoriaId: casa.id, proxima: '2026-10-10' });
    await db.cuentas.delete(usd.id);
    await fijos.confirmar(f.id, 11_000_00, { cuentaId: pesos.id, categoriaId: casa.id });
    expect(await db.fijos.get(f.id)).toMatchObject({ monto: 11_000_00, cuentaId: pesos.id });
  });
});

describe('proyectos', () => {
  it('deshacer el borrado no revive lo que ya se había borrado antes', async () => {
    const { db, proyectos } = await base();
    const p = await proyectos.crearProyecto({ nombre: 'Autos', emoji: '🚗', moneda: 'ARS', presupuesto: null });
    const vieja = await proyectos.crearNota({ texto: 'Vieja', proyectoId: p.id });
    const viva = await proyectos.crearNota({ texto: 'Viva', proyectoId: p.id });
    await proyectos.borrarNota(vieja.id);
    await proyectos.borrarProyecto(p.id);
    await proyectos.borrarProyecto(p.id, false);
    expect((await db.proyectos.get(p.id))!.borrado).toBe(false);
    expect((await db.notas.get(viva.id))!.borrado).toBe(false);
    expect((await db.notas.get(vieja.id))!.borrado).toBe(true);
  });
});

describe('de noche en Argentina', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  it('una cuenta creada a las 22 hs cuenta hoy en el patrimonio, no mañana', async () => {
    process.env.TZ = 'America/Argentina/Buenos_Aires';
    const creadoEn = '2026-12-24T01:00:00.000Z'; // 23/12 a las 22 hs
    expect(diaDe(creadoEn)).toBe('2026-12-23');
    const { pesos } = await base();
    const d = { cuentas: [{ ...pesos, saldoInicial: 150_000_00, creadoEn }], categorias: [], movimientos: [], cotizacion: 1500 };
    const puntos = patrimonioMensual(d, { inflacion: new Map(), dolar: [] }, '2026-12-23');
    expect(puntos).toEqual([{ mes: '2026-12', enCurso: true, dolares: 100_00 }]);
  });
});
