import { sumarDias } from './fechas';

/**
 * Un rango de fechas para filtrar Movimientos, contando los dos días. Una
 * punta vacía queda abierta: sin "desde" es desde siempre; sin "hasta", sin fin.
 */
export interface RangoFechas {
  desde: string;
  hasta: string;
}

/**
 * Si pusiste las fechas al revés, vale lo mismo: del 1 al 15 es del 15 al 1.
 * Así elegir primero una y después la otra nunca da un error en el medio.
 */
export function ordenarRango({ desde, hasta }: RangoFechas): RangoFechas {
  return desde && hasta && desde > hasta ? { desde: hasta, hasta: desde } : { desde, hasta };
}

/** Devuelve el filtro ya armado, para no reordenar el rango por cada movimiento. */
export function dentroDe(rango: RangoFechas): (fecha: string) => boolean {
  const { desde, hasta } = ordenarRango(rango);
  return (fecha) => (!desde || fecha >= desde) && (!hasta || fecha <= hasta);
}

/** Atajos, siempre hasta hoy. "7 días" son hoy y los 6 anteriores. */
export function atajosRango(hoyStr: string): { nombre: string; largo: string; rango: RangoFechas }[] {
  const ultimos = (n: number) => ({
    nombre: `${n} días`,
    largo: `Últimos ${n} días`,
    rango: { desde: sumarDias(hoyStr, 1 - n), hasta: hoyStr },
  });
  return [
    ultimos(7),
    ultimos(30),
    ultimos(90),
    { nombre: 'Este año', largo: 'Este año', rango: { desde: `${hoyStr.slice(0, 4)}-01-01`, hasta: hoyStr } },
  ];
}
