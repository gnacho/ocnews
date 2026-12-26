module.exports = {
  input: {
    path: './src',
    include: ['**/*.js', '**/*.ts', '**/*.vue']
  },
  output: {
    // Solo 'es'. Con 'en' aquí, el pipeline regenera una tabla inglesa que
    // traduce cada cadena a sí misma, que es de donde salió la que #126 quitó.
    // El inglés es el idioma de origen: no necesita catálogo.
    locales: ['es'],
    path: './l10n/locale',
    potPath: '../template.pot',
    jsonPath: '../translations.json',
    flat: false,
    linguas: false
  }
}
