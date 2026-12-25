// Las credenciales Basic de un feed. El campo de la contraseña SIEMPRE se abre
// en blanco, porque la API no devuelve nunca la guardada, así que "vacío"
// significa dos cosas distintas según si el feed ya tenía credenciales: en un
// caso conserva la que hay, en el otro manda Basic con la contraseña vacía. El
// diálogo prometía lo primero en los dos (#147).

export type CredentialsRequest =
  /** Falta el usuario: sin él no hay nada que mandar. */
  | { kind: 'invalid'; reason: 'username-required' }
  /**
   * Guardar.
   *
   * Una contraseña en blanco se manda en blanco: el servidor conserva la
   * guardada si la hay, y si no la hay el feed se queda con usuario y
   * contraseña vacía, que es lo que el fetcher manda tal cual. Cuál de las dos
   * cosas va a pasar se le dice al usuario ANTES, con passwordHint.
   */
  | { kind: 'save'; username: string; password: string }

/**
 * Qué hace el botón de guardar del diálogo de credenciales.
 */
export function credentialsRequest(input: {
  username: string
  password: string
}): CredentialsRequest {
  const username = input.username.trim()
  if (!username) return { kind: 'invalid', reason: 'username-required' }
  return {
    kind: 'save',
    username,
    // La contraseña NO se recorta: los espacios pueden ser parte de ella y
    // recortarlos rompería el acceso sin decir por qué.
    password: input.password
  }
}

/** Qué se le dice al usuario sobre dejar la contraseña en blanco. */
export type PasswordHint = 'keeps-current' | 'sends-none'

export function passwordHint(hasAuth: boolean): PasswordHint {
  return hasAuth ? 'keeps-current' : 'sends-none'
}
