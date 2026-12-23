import { useCallback, useEffect, useRef, useState } from 'react';
import { FormMovimiento } from './componentes/FormMovimiento';
import { dondeCorre } from './datos/actualizacion';
import { guardarRespaldo, tocaBackup } from './datos/backup';
import { actualizarCotizaciones } from './datos/cotizacion';
import { pedirAlmacenamientoPersistente } from './datos/db';
import { repositorio } from './datos/repositorio';
import { mesDe } from './dominio/fechas';
import type { RangoFechas } from './dominio/rango';
import type { Movimiento } from './dominio/tipos';
import type { DatosMovimiento } from './dominio/validar';
import { useBilletera } from './estado/useBilletera';
import { useHoy } from './estado/useHoy';
import { repoFijos } from './fijos/repositorio';
import type { Fijo } from './fijos/tipos';
import { Ajustes } from './pantallas/Ajustes';
import { Inicio } from './pantallas/Inicio';
import { Movimientos } from './pantallas/Movimientos';
import { Proyectos } from './proyectos';
import { Reportes } from './reportes';

type IdPantalla = 'inicio' | 'movimientos' | 'reportes' | 'proyectos' | 'ajustes';

const TITULO: Record<IdPantalla, string> = {
  inicio: 'Billetera',
  movimientos: 'Movimientos',
  reportes: 'Reportes',
  proyectos: 'Proyectos',
  ajustes: 'Ajustes',
};

const GUARDADO = { gasto: 'Gasto guardado', ingreso: 'Ingreso guardado', transferencia: 'Transferencia guardada' } as const;

interface Aviso {
  texto: string;
  deshacer?: () => void;
}

function Icono({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const ICONOS: Record<IdPantalla, string> = {
  inicio: 'M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5zM16 12h2',
  movimientos: 'M4 6h16M4 12h16M4 18h10',
  reportes: 'M6 20V12M12 20V5M18 20v-6',
  proyectos: 'M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6.5A1.5 1.5 0 0 0 5 7.5v12A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-12A1.5 1.5 0 0 0 17.5 6H16M9 14l2 2 4-4',
  ajustes: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h0a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

export function App() {
  const billetera = useBilletera();
  const { ajustes, cargando } = billetera;
  const [pantalla, setPantalla] = useState<IdPantalla>('inicio');
  // Cambia solo al pasar la medianoche o al volver a la app al día siguiente:
  // así Inicio, Reportes y los fijos se vuelven a calcular con el día nuevo.
  const hoyStr = useHoy();
  const [mes, setMes] = useState(mesDe(hoyStr));
  const mesActual = useRef(mesDe(hoyStr));
  const [filtroCategoria, setFiltroCategoria] = useState<string | null>(null);
  /** Movimientos entre dos fechas en vez de por mes. */
  const [rango, setRango] = useState<RangoFechas | null>(null);
  const [formulario, setFormulario] = useState<{
    existente: Movimiento | null;
    /** Uno nuevo que viene armado: un gasto fijo para confirmar. */
    inicial?: Partial<DatosMovimiento>;
    fijo?: Fijo;
  } | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [enLinea, setEnLinea] = useState(navigator.onLine);
  const [ofrecerBackup, setOfrecerBackup] = useState(false);
  const temporizador = useRef<number>(undefined);

  const avisar = useCallback((texto: string, deshacer?: () => void, ms = deshacer ? 5000 : 2500) => {
    window.clearTimeout(temporizador.current);
    setAviso({ texto, deshacer });
    temporizador.current = window.setTimeout(() => setAviso(null), ms);
  }, []);

  /* Empezó un mes nuevo: si Movimientos mostraba el mes en curso, pasa al nuevo. */
  useEffect(() => {
    const nuevo = mesDe(hoyStr);
    if (nuevo === mesActual.current) return;
    const viejo = mesActual.current;
    mesActual.current = nuevo;
    setMes((m) => (m === viejo ? nuevo : m));
  }, [hoyStr]);

  /* Primer uso, almacenamiento persistente y cotización. */
  useEffect(() => {
    repositorio.sembrarSiVacia();
    pedirAlmacenamientoPersistente();
    actualizarCotizaciones();
  }, []);

  /* Al volver la señal o volver a la app, refrescar la cotización si está vieja. */
  useEffect(() => {
    const alConectar = () => {
      setEnLinea(true);
      actualizarCotizaciones();
    };
    const alDesconectar = () => setEnLinea(false);
    const alVolver = () => document.visibilityState === 'visible' && actualizarCotizaciones();
    window.addEventListener('online', alConectar);
    window.addEventListener('offline', alDesconectar);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('online', alConectar);
      window.removeEventListener('offline', alDesconectar);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  useEffect(() => {
    tocaBackup().then(setOfrecerBackup);
  }, [billetera.movimientos.length, ajustes.ultimoBackup, hoyStr]);

  /* Tema. */
  useEffect(() => {
    const aplicar = () => {
      const oscuro = matchMedia('(prefers-color-scheme: dark)').matches;
      const tema = ajustes.tema === 'sistema' ? (oscuro ? 'oscuro' : 'claro') : ajustes.tema;
      document.documentElement.dataset.tema = tema;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', tema === 'oscuro' ? '#0A0F1C' : '#F5F7FB');
    };
    aplicar();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', aplicar);
    return () => mq.removeEventListener('change', aplicar);
  }, [ajustes.tema]);

  function irA(p: IdPantalla) {
    setPantalla(p);
    window.scrollTo(0, 0);
  }

  const fijoEnCurso = formulario?.fijo;

  const alGuardar = useCallback(
    async (m: Movimiento, esNuevo: boolean, fijoNuevo?: Fijo) => {
      setFormulario(null);
      // Confirmaste un gasto fijo: pasa al próximo vencimiento con lo que pagaste. Si el fijo ya
      // no existe (lo borraste en el medio), queda como un movimiento común.
      const antes = esNuevo && fijoEnCurso ? await repoFijos.confirmar(fijoEnCurso.id, m.monto, m).catch(() => null) : null;
      if (antes) {
        avisar(`${antes.nota}: cargado`, () => {
          repositorio.borrarMovimiento(m.id);
          repoFijos.restaurar(antes);
        });
      } else if (esNuevo) {
        avisar(fijoNuevo ? `${GUARDADO[m.tipo]} · se repite` : GUARDADO[m.tipo], () => {
          repositorio.borrarMovimiento(m.id);
          if (fijoNuevo) repoFijos.borrarFijo(fijoNuevo.id);
        });
      } else {
        avisar('Cambios guardados');
      }
    },
    [avisar, fijoEnCurso],
  );

  const cargarFijo = useCallback((f: Fijo) => {
    setAviso(null);
    setFormulario({
      existente: null,
      inicial: { tipo: f.tipo, monto: f.monto, cuentaId: f.cuentaId, categoriaId: f.categoriaId, nota: f.nota, fecha: f.proxima },
      fijo: f,
    });
  }, []);

  const saltearFijo = useCallback(
    async (f: Fijo) => {
      const antes = await repoFijos.saltear(f.id);
      avisar(`${f.nota}: salteado este vencimiento`, () => repoFijos.restaurar(antes));
    },
    [avisar],
  );

  const cerrarFormulario = useCallback(() => setFormulario(null), []);

  const alBorrar = useCallback(
    (m: Movimiento) => {
      setFormulario(null);
      avisar('Movimiento borrado', () => repositorio.restaurarMovimiento(m.id));
    },
    [avisar],
  );

  return (
    <div className="app">
      <header className="cabecera">
        <h1 className={pantalla === 'inicio' ? 'marca' : undefined}>{TITULO[pantalla]}</h1>
        {!enLinea && <span className="pastilla">Sin conexión</span>}
      </header>

      <main className="contenido">
        {dondeCorre() === 'safari' && (
          <div className="alerta" role="note">
            <span>
              Estás en <strong>Safari</strong>: lo que cargues acá se guarda aparte y <strong>no aparece en la app del
              ícono de inicio</strong>. Usala siempre desde el ícono. Si todavía no la instalaste: Compartir → Agregar a
              inicio.
            </span>
          </div>
        )}
        {ofrecerBackup && pantalla === 'inicio' && (
          <div className="alerta">
            <span>Hace más de una semana que no guardás un respaldo.</span>
            <button
              type="button"
              className="btn chico"
              onClick={async () => {
                const listo = await guardarRespaldo().catch(() => {
                  avisar('No se pudo guardar. Probá desde Ajustes');
                  return false;
                });
                if (listo) setOfrecerBackup(false);
              }}
            >
              Guardar
            </button>
          </div>
        )}

        {cargando ? (
          <p className="vacio">Cargando…</p>
        ) : pantalla === 'inicio' ? (
          <Inicio
            billetera={billetera}
            enLinea={enLinea}
            irAMovimientos={(categoriaId, periodo) => {
              setMes(mesDe(hoyStr));
              setRango(periodo ?? null);
              setFiltroCategoria(categoriaId);
              irA('movimientos');
            }}
            irAAjustes={() => irA('ajustes')}
            alCargarFijo={cargarFijo}
            alSaltearFijo={saltearFijo}
          />
        ) : pantalla === 'movimientos' ? (
          <Movimientos
            billetera={billetera}
            mes={mes}
            setMes={setMes}
            rango={rango}
            setRango={setRango}
            categoriaId={filtroCategoria}
            setCategoriaId={setFiltroCategoria}
            alEditar={(m) => {
              setAviso(null);
              setFormulario({ existente: m });
            }}
          />
        ) : pantalla === 'reportes' ? (
          <Reportes billetera={billetera} enLinea={enLinea} />
        ) : pantalla === 'proyectos' ? (
          <Proyectos avisar={avisar} />
        ) : (
          <Ajustes billetera={billetera} enLinea={enLinea} avisar={avisar} />
        )}
      </main>

      {(pantalla === 'inicio' || pantalla === 'movimientos') && (
        <button
          type="button"
          className="boton-agregar"
          aria-label="Cargar movimiento"
          onClick={() => {
            setAviso(null);
            setFormulario({ existente: null });
          }}
        >
          <Icono d="M12 5v14M5 12h14" />
        </button>
      )}

      <nav className="barra-pestanas" aria-label="Secciones">
        {(['inicio', 'movimientos', 'reportes', 'proyectos', 'ajustes'] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-current={pantalla === p ? 'page' : undefined}
            onClick={() => {
              if (p === 'movimientos' && pantalla !== 'movimientos') setFiltroCategoria(null);
              irA(p);
            }}
          >
            <Icono d={ICONOS[p]} />
            <span>{p === 'inicio' ? 'Inicio' : TITULO[p]}</span>
          </button>
        ))}
      </nav>

      {aviso && (
        <div className="aviso" role="status">
          <span>{aviso.texto}</span>
          {aviso.deshacer && (
            <button
              type="button"
              className="btn-texto fuerte"
              onClick={() => {
                aviso.deshacer!();
                setAviso(null);
              }}
            >
              Deshacer
            </button>
          )}
        </div>
      )}

      {formulario && (
        <FormMovimiento
          billetera={billetera}
          existente={formulario.existente}
          inicial={formulario.inicial}
          esFijo={Boolean(formulario.fijo)}
          alCerrar={cerrarFormulario}
          alGuardar={alGuardar}
          alBorrar={alBorrar}
        />
      )}
    </div>
  );
}
