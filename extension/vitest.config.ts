import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts', 'src/**/*.vue'],
      exclude: ['src/**/*.spec.ts', 'src/shims.d.ts'],
      // The gate covers what is extracted and tested: the pure helpers, the
      // components with their own suite, and the composables holding state
      // pulled out of the view. NewsApp.vue itself is still outside it, which
      // is what is left of #82 - what comes out of it next arrives with a
      // suite, and the threshold here is what keeps that true.
      thresholds: {
        'src/lib/**': { statements: 95, branches: 90, functions: 95, lines: 95 },
        'src/composables/**': { statements: 95, branches: 90, functions: 100, lines: 95 },
        'src/components/**': { statements: 88, branches: 85, functions: 70, lines: 88 }
      }
    }
  }
})
