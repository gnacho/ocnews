import { describe, expect, it } from 'vitest'
import { createGettext } from 'vue3-gettext'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import table from '../../l10n/translations.json'

// Lo que sostiene el catálogo tras #126: el inglés no tiene tabla, y el
// castellano no tiene claves que ya nadie pida. Las dos mitades necesitan una
// prueba, porque las dos se rompen en silencio.
//
// plurals.spec.ts cubre lo contrario - que toda cadena del código esté en el
// catálogo castellano - y es lo que caza una cadena nueva sin traducir.

// Todo src/ menos los specs. Un test que mencione una cadena no la mantiene
// viva: lo que decide es si algo de producción la pide.
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if ((name.endsWith('.ts') || name.endsWith('.vue')) && !name.endsWith('.spec.ts')) out.push(full)
  }
  return out
}

const sources = sourceFiles('src')
const blob = sources.map((f) => readFileSync(f, 'utf-8')).join('\n')

describe('the English side of the catalogue', () => {
  // Estaba llena de entradas que traducían cada cadena a sí misma: 121 de 125
  // eran identidades y las otras 4 eran plurales cuya forma singular también lo
  // era. Y ya venía incompleta - 79 claves castellanas no estaban en ella -, así
  // que no era una tabla a medias, era ruido que obligaba a tocar dos sitios por
  // cada cadena nueva.
  it('is empty, because the source strings are already English', () => {
    expect(table.en).toEqual({})
  })

  // La razón por la que vaciarla es seguro, y la única que daba algo de miedo:
  // los plurales. El inglés los necesita en dos formas, y si el fallback solo
  // devolviera el msgid singular se leería "5 hour ago".
  it('still pluralises without a table, which is why emptying it was safe', () => {
    const g = createGettext({
      availableLanguages: { en: 'English', es: 'Español' },
      defaultLanguage: 'en',
      translations: table as Record<string, Record<string, string | string[]>>,
      silent: true
    })
    expect(g.$ngettext('%d hour ago', '%d hours ago', 1)).toBe('%d hour ago')
    expect(g.$ngettext('%d hour ago', '%d hours ago', 5)).toBe('%d hours ago')
    expect(g.$gettext('Shared articles')).toBe('Shared articles')
  })
})

describe('the Spanish side of the catalogue', () => {
  // Esta es la mitad que sí se puede comprobar por barrido, y conviene decir por
  // qué: #126 avisa, con razón, de que un barrido de `$gettext(...)` da falsos
  // positivos, porque a una cadena se llega de al menos cuatro formas - directa,
  // como dato en lib/shortcuts.ts, a través de una función pasada por parámetro,
  // o reconstruida en format.ts. Lo que se busca aquí no es la llamada sino el
  // literal, que está presente en todas esas formas. Medido sobre las 204 claves
  // que había: encontró las cinco muertas que la issue nombraba, una sexta que
  // una reescritura dejó huérfana, y ningún falso positivo.
  it('has no key that nothing in src/ asks for any more', () => {
    const orphans = Object.keys(table.es).filter((key) => !blob.includes(key))
    expect(orphans).toEqual([])
  })

  // Y por qué el barrido no se sustituye por el extractor que vue3-gettext ya
  // trae, que es lo que #126 proponía. Medido corriendo vue-gettext-extract de
  // verdad sobre este src/: extrae 175 cadenas y **no ve 25 de las 198 vivas**,
  // un 12,6%. Son precisamente las indirectas - los rótulos de lib/shortcuts.ts,
  // 'All articles' y las demás de buildNavEntries, 'just now' y '%d minute ago'
  // de format.ts -, o sea las tres trampas que la propia issue describe. Un gate
  // construido solo sobre el extractor sería más ciego que este, no menos.
  // En la otra dirección salió limpio: de las 175 que sí ve, ninguna está sin
  // traducir, así que hoy no hay ninguna cadena llegando en inglés a un usuario
  // español.
  it('reads enough files for the sweep above to mean something', () => {
    // Si el recorrido se rompiera y leyera cuatro ficheros, el barrido anterior
    // declararía muerto el catálogo entero y seguiría en verde si alguien
    // "arreglara" el test borrándolo todo.
    expect(sources.length).toBeGreaterThan(30)
    expect(blob.length).toBeGreaterThan(100_000)
  })
})
