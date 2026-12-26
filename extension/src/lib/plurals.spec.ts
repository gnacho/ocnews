import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { createGettext } from 'vue3-gettext'

import translations from '../../l10n/translations.json'

// Los plurales del catálogo no funcionaban en ningún idioma: vue3-gettext busca
// por el msgid SINGULAR y solo elige forma cuando el valor es un array, así que
// una cadena plana se devolvía para cualquier n y todas las fechas relativas
// decían "hace 5 minuto" / "5 minute ago" (#154).
//
// Este fichero no prueba una función: prueba el catálogo contra las llamadas que
// hay en el código, porque el siguiente plural roto tiene exactamente el mismo
// aspecto que uno que funciona.

const LANGS = ['es', 'en'] as const
// Los idiomas que tienen tabla. El inglés no la tiene desde #126: las entradas
// traducían cada cadena a sí misma y vue3-gettext ya devuelve el msgid cuando no
// encuentra nada. Sigue estando en LANGS porque su *comportamiento* se comprueba
// igual - es el test de aquí abajo que resuelve cada plural a dos formas -, que
// es lo que de verdad importaba de él.
const CATALOGUED = ['es'] as const
const table = translations as Record<string, Record<string, string | string[]>>

/** Ficheros de origen donde puede haber una llamada con plural. */
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) {
      out.push(...sourceFiles(path))
    } else if (/\.(ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts')) {
      out.push(path)
    }
  }
  return out
}

/**
 * Los pares (singular, plural) que el código pide de verdad.
 *
 * Se sacan del fuente a propósito: una lista escrita a mano aquí sería la cuarta
 * copia de la misma información, y la causa del bug fue justo esa - el msgid
 * plural vivía solo en el segundo argumento de la llamada.
 */
function declaredPlurals(): Array<{ singular: string; plural: string; where: string }> {
  const pattern = /(?:\$ngettext|\bn)\(\s*'((?:[^'\\]|\\.)+)'\s*,\s*'((?:[^'\\]|\\.)+)'\s*,/g
  const found: Array<{ singular: string; plural: string; where: string }> = []
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(pattern)) {
      found.push({ singular: match[1], plural: match[2], where: file })
    }
  }
  return found
}

const plurals = declaredPlurals()

describe('the plural calls in the code', () => {
  it('finds the ones that exist, so an empty sweep cannot pass by accident', () => {
    // If the regex stops matching, every test below would pass vacuously.
    expect(plurals.length).toBeGreaterThanOrEqual(4)
    expect(plurals.map((p) => p.singular)).toContain('%d minute ago')
  })

  it.each(LANGS)('resolves every one to a different form in %s', (lang) => {
    const gt = createGettext({
      availableLanguages: { en: 'English', es: 'Español' },
      defaultLanguage: lang,
      translations: translations as never,
      silent: true
    })
    for (const { singular, plural, where } of plurals) {
      const one = gt.$ngettext(singular, plural, 1)
      const many = gt.$ngettext(singular, plural, 7)
      expect(one, `${singular} (${where})`).not.toBe(many)
      // And the plural has to be a real translation, not the English msgid
      // leaking through because the entry was missing.
      if (lang === 'es') {
        expect(many, `${singular} (${where})`).not.toBe(plural)
      }
    }
  })

  it.each(CATALOGUED)('stores them as an array in %s, which is the only shape that works', (lang) => {
    for (const { singular, where } of plurals) {
      const entry = table[lang][singular]
      expect(entry, `${singular} missing from ${lang} (${where})`).toBeDefined()
      expect(Array.isArray(entry), `${singular} in ${lang} is a plain string (${where})`).toBe(true)
      expect((entry as string[]).length, `${singular} in ${lang}`).toBe(2)
      for (const form of entry as string[]) expect(form.trim()).not.toBe('')
    }
  })

  it('does not keep the plural msgid as a key of its own', () => {
    // It never was one: the lookup is by singular. A key like '%d minutes ago'
    // is dead weight that reads like the thing doing the work.
    for (const { plural } of plurals) {
      for (const lang of LANGS) {
        expect(table[lang][plural], `${plural} in ${lang}`).toBeUndefined()
      }
    }
  })

  it('carries the count in both forms, substituted and present', () => {
    const gt = createGettext({
      availableLanguages: { en: 'English', es: 'Español' },
      defaultLanguage: 'es',
      translations: translations as never,
      silent: true
    })
    for (const { singular, plural } of plurals) {
      for (const n of [1, 2, 11]) {
        const text = gt.$ngettext(singular, plural, n).replace('%d', String(n))
        expect(text, `${singular} with n=${n}`).not.toContain('%d')
        // Not only that the placeholder is gone: a translation that dropped it
        // ('hace unos minutos') leaves no %d either, and tells the user
        // nothing. The number has to be in there.
        expect(text, `${singular} with n=${n} does not say how many`).toContain(String(n))
      }
    }
  })
})

// Lo mismo para las cadenas SIN plural, que no tenian nada que las comprobara:
// vue3-gettext devuelve el msgid cuando no encuentra la entrada, asi que una
// cadena que falte en el catalogo espanol se ve en INGLES, en silencio, con la
// app diciendo que esta traducida. Habia una asi ('Feed', el aria-label del
// selector de reglas), y nada impedia la siguiente.
//
// `en` no entra: sus entradas son el propio msgid - 121 de 125 son identicas -
// asi que lo unico que necesita de verdad son los arrays de plural de arriba.

/**
 * Las cadenas con literal que el codigo traduce.
 *
 * Dos formas, porque hay dos: `$gettext('...')` en la vista y los componentes, y
 * `t('...')` en los modulos de `lib/`, que reciben el traductor como argumento
 * para no depender de Vue (`nav.ts`, `format.ts`, `itemMutation.ts`).
 *
 * El lookbehind NO excluye el punto a proposito: dos de esos modulos reciben un
 * OBJETO de traductores y llaman `tr.t('...')` (`format.ts`, `opml.ts`), que es
 * la misma cadena por una via distinta. Excluirlo dejaba fuera 'just now',
 * 'Nothing was imported' y 'Nothing new: ...'. Medido: el patron casa 13 veces
 * en el fuente y las 13 son traducciones, ninguna es un `.t(` de otra cosa.
 */
function declaredStrings(): Array<{ text: string; where: string }> {
  const patterns = [
    /\$gettext\(\s*'((?:[^'\\]|\\.)*)'/g,
    /(?<![\w$])t\(\s*'((?:[^'\\]|\\.)*)'/g
  ]
  const found: Array<{ text: string; where: string }> = []
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8')
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) found.push({ text: match[1], where: file })
    }
  }
  return found
}

/**
 * Las que NO se traducen donde se escriben.
 *
 * `ShortcutsDialog.vue` pinta `$gettext(shortcut.label)`, asi que los msgid de
 * verdad viven en la tabla de `lib/shortcuts.ts` y ningun barrido de
 * `$gettext('...')` los ve. #126 avisaba exactamente de esto: *"Do not trust a
 * regex sweep of $gettext(...)"*.
 */
function tableStrings(): Array<{ text: string; where: string }> {
  const file = 'src/lib/shortcuts.ts'
  const text = readFileSync(file, 'utf8')
  return [...text.matchAll(/label:\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => ({
    text: m[1],
    where: file
  }))
}

const singulars = [...declaredStrings(), ...tableStrings()]

describe('the singular strings in the code', () => {
  it('finds them, so an empty sweep cannot pass by accident', () => {
    expect(singulars.length).toBeGreaterThanOrEqual(200)
    expect(singulars.map((s) => s.text)).toContain('All articles')
    // The lib modules take the translator as an argument, so their calls look
    // different and were invisible to any sweep looking only for $gettext.
    expect(singulars.map((s) => s.text)).toContain('Could not mark as unread: ')
  })

  it('has every one of them in the Spanish catalogue', () => {
    const missing = singulars
      .filter(({ text }) => table.es[text] === undefined)
      .map(({ text, where }) => `${text} (${where})`)
    expect(missing).toEqual([])
  })

  it('includes the shortcut labels, which are translated through a variable', () => {
    // 14 rows that a sweep of $gettext('...') cannot see at all.
    const labels = tableStrings()
    expect(labels.length).toBeGreaterThanOrEqual(14)
    expect(labels.map((l) => l.text)).toContain('Next article')
  })

  it('has no other string translated through a variable', () => {
    // This is the guard on the guard. The sweep above can only see literals, so
    // the thing that would defeat it is a SECOND table translated at render
    // time - which would pass every test here while showing English rows. The
    // one that exists is $gettext(shortcut.label), whose msgids are swept from
    // lib/shortcuts.ts above; a new one has to be dealt with, not discovered.
    const indirect: string[] = []
    for (const file of sourceFiles('src')) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/\$gettext\(/g)) {
        const rest = text.slice(match.index + match[0].length, match.index + match[0].length + 40)
        if (!/^\s*'/.test(rest)) indirect.push(`${file}: $gettext(${rest.split('\n')[0].slice(0, 30)}`)
      }
    }
    expect(indirect).toEqual([
      'src/components/ShortcutsDialog.vue: $gettext(shortcut.label) }}</dd>'
    ])
  })

  it('translates them to something, not to an empty string', () => {
    for (const { text, where } of singulars) {
      const entry = table.es[text]
      if (Array.isArray(entry)) continue // plurals have their own tests above
      expect(String(entry).trim(), `${text} (${where})`).not.toBe('')
    }
  })
})
