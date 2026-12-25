// Marcar leído y destacar se pintan antes de que el servidor conteste, que es
// lo correcto: la respuesta no aporta nada y esperarla se nota. Lo que faltaba
// era la otra mitad, devolver el estado si la llamada falla (#135). Estaba en
// tres sitios de la vista, los tres sin try, así que un fallo dejaba la estrella
// encendida, no decía nada y la promesa rechazada se perdía en el @click.

/** Las cuatro llamadas de un artículo, más \"no hay nada que llamar\". */
export type ItemCall = 'star' | 'unstar' | 'markRead' | 'markUnread' | 'none'

/** Lo que la vista necesita de la API para esto. */
export interface ItemApi {
  star(id: number): Promise<unknown>
  unstar(id: number): Promise<unknown>
  markRead(id: number): Promise<unknown>
  markUnread(id: number): Promise<unknown>
}

export interface OptimisticPlan<T> {
  /** Lo que se pinta ya. */
  patch: Partial<T>
  /** Lo que se vuelve a pintar si la llamada falla. */
  undo: Partial<T>
  call: ItemCall
}

/** Destacar o dejar de destacar, según cómo esté. */
export function starPlan(item: { starred?: boolean }): OptimisticPlan<{ starred?: boolean }> {
  const starred = !item.starred
  return { patch: { starred }, undo: { starred: item.starred }, call: starred ? 'star' : 'unstar' }
}

/** Marcar como leído o como no leído, según cómo esté. */
export function unreadPlan(item: { unread?: boolean }): OptimisticPlan<{ unread?: boolean }> {
  const unread = !item.unread
  return { patch: { unread }, undo: { unread: item.unread }, call: unread ? 'markUnread' : 'markRead' }
}

/**
 * Marcar como leído al abrir.
 *
 * Un artículo ya leído no se vuelve a marcar: la llamada sobra y además
 * reabrirlo no debería volver a tocar `lastModified` en el servidor.
 */
export function readOnOpenPlan(item: { unread?: boolean }): OptimisticPlan<{ unread?: boolean }> {
  if (!item.unread) return { patch: {}, undo: {}, call: 'none' }
  return { patch: { unread: false }, undo: { unread: true }, call: 'markRead' }
}

/** Ejecuta la llamada que pide el plan. */
export function performItemCall(api: ItemApi, call: ItemCall, id: number): Promise<unknown> {
  switch (call) {
    case 'star':
      return api.star(id)
    case 'unstar':
      return api.unstar(id)
    case 'markRead':
      return api.markRead(id)
    case 'markUnread':
      return api.markUnread(id)
    case 'none':
      return Promise.resolve()
    default: {
      // Una llamada nueva sin rama es un error de compilación, no una llamada
      // que se pierde por el último else.
      const unhandled: never = call
      throw new Error(`unknown item call: ${String(unhandled)}`)
    }
  }
}

/**
 * Pinta el cambio, hace la llamada y lo devuelve a su sitio si falla.
 *
 * Devuelve el error en vez de lanzarlo porque quien llama es un manejador de
 * click: una promesa rechazada ahí no la recoge nadie, que es justo lo que
 * pasaba. La vista decide el texto; aquí solo se garantiza que la pantalla no
 * se quede diciendo algo que no ocurrió.
 */
export async function applyOptimistic<T extends object>(
  target: T,
  plan: OptimisticPlan<T>,
  perform: (call: ItemCall) => Promise<unknown>
): Promise<unknown | undefined> {
  Object.assign(target, plan.patch)
  try {
    await perform(plan.call)
    return undefined
  } catch (e) {
    Object.assign(target, plan.undo)
    return e
  }
}
