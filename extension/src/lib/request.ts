// Qué respuesta manda cuando hay varias en vuelo.
//
// La app pide listas y cuerpos de artículo que el servidor tarda en contestar,
// y el usuario sigue navegando mientras tanto. Sin esto, la respuesta que
// llegaba la última ganaba, aunque fuera de algo que ya no está en pantalla
// (#157 en el lector, #162 en la lista).

/**
 * Si una respuesta que acaba de llegar sigue siendo la que manda.
 *
 * Comparar el id de lo pedido NO basta: volver a lo mismo mientras su primera
 * petición sigue en vuelo deja dos peticiones para un id, y la que termine
 * antes decidiría por la otra. Un token por petición no tiene ese caso.
 */
export function isCurrentRequest(token: number, latestToken: number): boolean {
  return token === latestToken
}
