import { leerMonto } from './dinero';
import { normalizarTexto } from './sugerencias';
import type { Categoria, Cuenta, Movimiento } from './tipos';

/**
 * El buscador de Movimientos. Cada palabra tiene que aparecer en la nota, la
 * categoría, la cuenta (también la de destino) o ser el monto, en cualquier
 * orden: "super efectivo", "coto 2500". Sin importar acentos ni mayúsculas.
 */
export function crearBuscador(
  busqueda: string,
  cuentas: Map<string, Cuenta>,
  categorias: Map<string, Categoria>,
): (m: Movimiento) => boolean {
  // Los símbolos de moneda no se buscan: "$ 2.500" es lo mismo que "2500".
  const palabras = normalizarTexto(busqueda.replace(/U\$S|US\$|\$/gi, ' '))
    .split(' ')
    .filter(Boolean)
    .map((texto) => ({ texto, esMonto: comparadorDeMonto(texto) }));
  if (palabras.length === 0) return () => false;

  // Los nombres se normalizan una sola vez, no por cada movimiento.
  const nombres = new Map<string, string>();
  for (const [id, c] of [...cuentas, ...categorias]) nombres.set(id, normalizarTexto(c.nombre));
  // "100 usd": la moneda de la cuenta, sólo si está escrita entera.
  const esMoneda = (id: string | null, texto: string) => id !== null && cuentas.get(id)?.moneda.toLowerCase() === texto;
  const nombre = (id: string | null) => (id && nombres.get(id)) || '';

  return (m) => {
    const donde = [normalizarTexto(m.nota), nombre(m.categoriaId), nombre(m.cuentaId), nombre(m.cuentaDestinoId)];
    return palabras.every(
      ({ texto, esMonto }) =>
        donde.some((d) => d.includes(texto)) ||
        esMoneda(m.cuentaId, texto) ||
        esMoneda(m.cuentaDestinoId, texto) ||
        esMonto(m.monto) ||
        (m.montoDestino !== null && esMonto(m.montoDestino)),
    );
  };
}

/** "2500" encuentra también $ 2.500,75; con centavos ("2500,75"), sólo el exacto. */
function comparadorDeMonto(texto: string): (centavos: number) => boolean {
  const monto = leerMonto(texto);
  if (monto === null) return () => false;
  const conCentavos = texto.includes(',') || monto % 100 !== 0;
  return conCentavos ? (c) => c === monto : (c) => Math.floor(c / 100) * 100 === monto;
}
