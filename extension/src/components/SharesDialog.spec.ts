import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue3-gettext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGettext: () => ({
    $gettext: (message: string) => message,
    $ngettext: (singular: string, plural: string, count: number) => (count === 1 ? singular : plural)
  })
}))

import SharesDialog from './SharesDialog.vue'
import type { SharedItem } from '../api'

const stubs = { 'oc-button': { template: '<button><slot /></button>' } }
const global = { stubs, mocks: { $gettext: (m: string) => m } }

function entry(itemId: number, title: string): SharedItem {
  return {
    token: `tok${itemId}`,
    itemId,
    url: `/index.php/apps/news/api/v1-3/share/tok${itemId}`,
    title,
    feedTitle: 'Diario',
    createdAt: Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 400
  }
}

// El diálogo del inventario de #141: antes de existir, compartir creaba una URL
// pública y el único registro de cuáles existían vivía en la base de datos.
describe('SharesDialog', () => {
  it('lists every shared article with its feed', () => {
    const w = mount(SharesDialog, {
      props: { shares: [entry(1, 'Primero'), entry(2, 'Segundo')] },
      global
    })
    const list = w.get('[data-testid="shares-list"]')
    expect(list.text()).toContain('Primero')
    expect(list.text()).toContain('Segundo')
    expect(list.text()).toContain('Diario')
    expect(w.find('[data-testid="shares-empty"]').exists()).toBe(false)
  })

  // Lo que se audita aquí es sobre todo lo compartido hace tanto que ya no se
  // recuerda, así que la fecha tiene que salir.
  it('dates each share', () => {
    const w = mount(SharesDialog, { props: { shares: [entry(1, 'Primero')] }, global })
    expect(w.get('[data-testid="shares-list"]').text()).toMatch(/\d{4}/)
  })

  it('says so when nothing is shared, instead of showing an empty box', () => {
    const w = mount(SharesDialog, { props: { shares: [] }, global })
    expect(w.find('[data-testid="shares-empty"]').exists()).toBe(true)
    expect(w.find('[data-testid="shares-list"]').exists()).toBe(false)
  })

  // Mientras carga no puede afirmar que no hay nada: eso es exactamente la
  // respuesta equivocada y confiada que el usuario se creería.
  it('does not claim the list is empty while it is still loading', () => {
    const w = mount(SharesDialog, { props: { shares: [], loading: true }, global })
    expect(w.find('[data-testid="shares-empty"]').exists()).toBe(false)
    expect(w.find('[data-testid="shares-list"]').exists()).toBe(false)
  })

  it('emits the share it was asked to revoke, not just a signal', async () => {
    const shares = [entry(1, 'Primero'), entry(2, 'Segundo')]
    const w = mount(SharesDialog, { props: { shares }, global })
    const buttons = w.findAll('[aria-label="Stop sharing"]')
    expect(buttons).toHaveLength(2)
    await buttons[1].trigger('click')
    expect(w.emitted('revoke')).toEqual([[shares[1]]])
  })

  it('emits the share it was asked to copy', async () => {
    const shares = [entry(7, 'Uno')]
    const w = mount(SharesDialog, { props: { shares }, global })
    await w.get('[aria-label="Copy link"]').trigger('click')
    expect(w.emitted('copy')).toEqual([[shares[0]]])
  })

  it('closes on the backdrop and on the button', async () => {
    const w = mount(SharesDialog, { props: { shares: [] }, global })
    await w.get('[role="dialog"]').trigger('click')
    await w.get('button').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
  })
})
