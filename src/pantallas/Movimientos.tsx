import { useMemo, useRef, useState } from 'react';
import { FilaMovimiento } from '../componentes/FilaMovimiento';
import { crearBuscador } from '../dominio/busqueda';
import { cotizacionVigente, enPesos, totales } from '../dominio/calculos';
import { formatearMonto } from '../dominio/dinero';
import { diasDelMes, fechaLarga, hoy, mesDe, nombreDia, nombreMes, sumarMeses } from '../dominio/fechas';
import { atajosRango, dentroDe, type RangoFechas } from '../dominio/rango';
import type { Movimiento } from '../dominio/tipos';
import type { Billetera } from '../estado/useBilletera';

const pesos = (c: number) => formatearMonto(c, 'ARS', { sinDecimales: true });
const conMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Buscando o entre fechas, cuántos se dibujan de entrada: con miles, escribir se trababa. */
const TANDA = 60;

export function Movimientos({
  billetera,
  mes,
  setMes,
  rango,
  setRango,
  categoriaId,
  setCategoriaId,
  alEditar,
}: {
  billetera: Billetera;
  mes: string;
  setMes: (m: string) => void;
  /** Entre dos fechas en vez de por mes; null es por mes. */
  rango: RangoFechas | null;
  setRango: (r: RangoFechas | null) => void;
  categoriaId: string | null;
  setCategoriaId: (id: string | null) => void;
  alEditar: (m: Movimiento) => void;
}) {
  const { cuentas, categorias, movimientos, ajustes } = billetera;
  const [cuentaId, setCuentaId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [limite, setLimite] = useState(TANDA);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const cotizacion = cotizacionVigente(ajustes);

  const porIdCuenta = useMemo(() => new Map(cuentas.map((c) => [c.id, c])), [cuentas]);
  const porIdCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  // Buscando, se busca en todos los meses: "¿cuándo pagué el seguro?" no sabe de meses.
  const buscando = busqueda.trim() !== '';

  const lista = useMemo(() => {
    const coincide = crearBuscador(busqueda, porIdCuenta, porIdCategoria);
    const enFecha = rango ? dentroDe(rango) : buscando ? () => true : (fecha: string) => mesDe(fecha) === mes;
    return movimientos
      .filter((m) => enFecha(m.fecha) && (!buscando || coincide(m)))
      .filter((m) => !cuentaId || m.cuentaId === cuentaId || m.cuentaDestinoId === cuentaId)
      .filter((m) => !categoriaId || m.categoriaId === categoriaId)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));
  }, [movimientos, mes, rango, cuentaId, categoriaId, busqueda, buscando, porIdCategoria, porIdCuenta]);

  const resumen = totales(lista, cuentas, cotizacion);

  const porDia: { fecha: string; lista: Movimiento[]; gastado: number }[] = [];
  for (const m of lista) {
    let dia = porDia[porDia.length - 1];
    if (!dia || dia.fecha !== m.fecha) {
      dia = { fecha: m.fecha, lista: [], gastado: 0 };
      porDia.push(dia);
    }
    dia.lista.push(m);
    if (m.tipo === 'gasto') dia.gastado += enPesos(m, porIdCuenta, cotizacion);
  }

  // Días enteros hasta llegar al límite, así el total de cada día queda completo.
  let dibujados = 0;
  const variosMeses = buscando || rango !== null;
  const diasVisibles = variosMeses
    ? porDia.filter((d) => {
        const entra = dibujados < limite;
        dibujados += entra ? d.lista.length : 0;
        return entra;
      })
    : porDia;
  const faltan = variosMeses ? lista.length - dibujados : 0;

  function buscar(texto: string) {
    setBusqueda(texto);
    setLimite(TANDA);
  }

  const hoyStr = hoy();
  function elegirRango(r: RangoFechas | null) {
    setRango(r);
    setLimite(TANDA);
  }
  /** Arranca con el mes que estabas viendo: del 1 a hoy, o hasta fin de mes si ya pasó. */
  function abrirRango() {
    if (rango) return;
    const fin = `${mes}-${diasDelMes(mes)}`;
    elegirRango({ desde: `${mes}-01`, hasta: mes === mesDe(hoyStr) ? hoyStr : fin });
  }

  // Se puede avanzar hasta el mes actual o, si cargaste algo con fecha futura, hasta ese mes.
  const ultimoMes = movimientos.reduce((max, m) => (mesDe(m.fecha) > max ? mesDe(m.fecha) : max), mesDe(hoyStr));
  const hayFiltros = cuentaId || categoriaId || rango;

  return (
    <div className="pantalla">
      <div className="buscador">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.2 16.2L20.5 20.5" />
        </svg>
        <input
          ref={campoBusqueda}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={rango ? 'Buscar entre esas fechas' : 'Buscar en todos los meses'}
          value={busqueda}
          onChange={(e) => buscar(e.target.value)}
          // "Buscar" en el teclado del iPhone: lo cierra para ver los resultados.
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label={rango ? 'Buscar movimientos entre esas fechas' : 'Buscar movimientos en todos los meses'}
        />
        {busqueda && (
          <button
            type="button"
            className="buscador-borrar"
            aria-label="Borrar la búsqueda"
            onClick={() => {
              buscar('');
              campoBusqueda.current?.focus();
            }}
          >
            <span aria-hidden>✕</span>
          </button>
        )}
      </div>

      <div className="fechas-filtro">
        <div className="segmentado" role="radiogroup" aria-label="Qué fechas se ven">
          <button type="button" role="radio" aria-checked={!rango} onClick={() => elegirRango(null)}>
            {buscando ? 'Todos los meses' : 'Por mes'}
          </button>
          <button type="button" role="radio" aria-checked={rango !== null} onClick={abrirRango}>
            Entre fechas
          </button>
        </div>
        {rango && (
          <>
            <div className="fila-campos">
              <label className="campo crece">
                <span>Desde</span>
                <input type="date" value={rango.desde} onChange={(e) => elegirRango({ ...rango, desde: e.target.value })} />
              </label>
              <label className="campo crece">
                <span>Hasta</span>
                <input type="date" value={rango.hasta} onChange={(e) => elegirRango({ ...rango, hasta: e.target.value })} />
              </label>
            </div>
            <div className="fechas-atajos" role="group" aria-label="Atajos">
              {atajosRango(hoyStr).map((a) => (
                <button
                  key={a.nombre}
                  type="button"
                  className="ficha"
                  aria-label={a.largo}
                  aria-pressed={rango.desde === a.rango.desde && rango.hasta === a.rango.hasta}
                  onClick={() => elegirRango(a.rango)}
                >
                  {a.nombre}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {buscando ? (
        // Los totales grandes empujarían los resultados debajo del teclado.
        <p className="busqueda-resumen" role="status">
          <strong>
            {lista.length.toLocaleString('es-AR')} {lista.length === 1 ? 'resultado' : 'resultados'}
          </strong>
          {resumen.gastos > 0 && <span className="num">Gastos {pesos(resumen.gastos)}</span>}
          {resumen.ingresos > 0 && <span className="num ingreso">Ingresos {pesos(resumen.ingresos)}</span>}
        </p>
      ) : (
        <>
          {!rango && (
            <div className="selector-mes">
              <button type="button" className="btn-icono" onClick={() => setMes(sumarMeses(mes, -1))} aria-label="Mes anterior">
                ‹
              </button>
              <h2>{nombreMes(mes)}</h2>
              <button
                type="button"
                className="btn-icono"
                onClick={() => setMes(sumarMeses(mes, 1))}
                disabled={mes >= ultimoMes}
                aria-label="Mes siguiente"
              >
                ›
              </button>
            </div>
          )}

          <div className="kpis">
            <div className="kpi">
              <span className="rotulo">Gastos</span>
              <span className="kpi-valor num">{pesos(resumen.gastos)}</span>
            </div>
            <div className="kpi">
              <span className="rotulo">Ingresos</span>
              <span className="kpi-valor num ingreso">{pesos(resumen.ingresos)}</span>
            </div>
            <div className="kpi">
              <span className="rotulo">Neto</span>
              <span className={`kpi-valor num ${resumen.ingresos - resumen.gastos < 0 ? 'gasto' : ''}`}>
                {formatearMonto(resumen.ingresos - resumen.gastos, 'ARS', { sinDecimales: true, signo: true })}
              </span>
            </div>
          </div>
        </>
      )}

      <div className="filtros">
        <div className="filtros-fila">
          <select value={cuentaId ?? ''} onChange={(e) => setCuentaId(e.target.value || null)} aria-label="Cuenta">
            <option value="">Todas las cuentas</option>
            {cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <select
            value={categoriaId ?? ''}
            onChange={(e) => setCategoriaId(e.target.value || null)}
            aria-label="Categoría"
          >
            <option value="">Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {porDia.length === 0 ? (
        <div className="vacio">
          {buscando
            ? `Nada con "${busqueda.trim()}" ${cuentaId || categoriaId ? 'y esos filtros' : rango ? 'entre esas fechas' : 'en ningún mes'}.`
            : cuentaId || categoriaId
              ? 'Nada con esos filtros.'
              : rango
                ? 'No hay movimientos entre esas fechas.'
                : 'No hay movimientos este mes.'}
          {hayFiltros && (
            <div>
              <button
                type="button"
                className="btn-texto"
                onClick={() => {
                  setCuentaId(null);
                  setCategoriaId(null);
                  elegirRango(null);
                }}
              >
                Quitar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        diasVisibles.map((dia) => (
          <section key={dia.fecha} className="dia">
            <h3 className="dia-titulo">
              <span>{conMayuscula(variosMeses ? fechaLarga(dia.fecha) : nombreDia(dia.fecha))}</span>
              {dia.gastado > 0 && <span className="dia-total num">−{pesos(dia.gastado)}</span>}
            </h3>
            <div className="lista">
              {dia.lista.map((m) => (
                <FilaMovimiento
                  key={m.id}
                  m={m}
                  cuentas={porIdCuenta}
                  categorias={porIdCategoria}
                  alTocar={() => alEditar(m)}
                />
              ))}
            </div>
          </section>
        ))
      )}
      {faltan > 0 && (
        <button type="button" className="btn ancho" onClick={() => setLimite(limite + TANDA)}>
          Ver más (quedan {faltan.toLocaleString('es-AR')})
        </button>
      )}
    </div>
  );
}
