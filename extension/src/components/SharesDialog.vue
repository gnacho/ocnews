<template>
  <div
    role="dialog"
    aria-modal="true"
    :aria-label="$gettext('Shared articles')"
    style="position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); display: flex; align-items: center; justify-content: center; z-index: 1000"
    @click.self="emit('close')"
  >
    <div style="background: var(--news-bg); border-radius: 12px; padding: 20px; width: 520px; max-width: 92vw; box-shadow: 0 8px 32px var(--news-shadow); color: var(--news-fg)">
      <h3 style="margin: 0 0 4px; font-size: 15px; font-weight: 600">{{ $gettext('Shared articles') }}</h3>
      <p style="margin: 0 0 12px; font-size: 12px; opacity: 0.65">
        {{ $gettext('These articles have a public link that needs no password. Anyone holding the link can read them.') }}
      </p>
      <p v-if="loading" style="margin: 0 0 12px; font-size: 13px; opacity: 0.65">{{ $gettext('Loading…') }}</p>
      <p v-else-if="!shares.length" data-testid="shares-empty" style="margin: 0 0 12px; font-size: 13px; opacity: 0.65">
        {{ $gettext('Nothing is shared right now.') }}
      </p>
      <div v-else data-testid="shares-list" style="margin-bottom: 12px; max-height: 320px; overflow-y: auto">
        <div
          v-for="share in shares"
          :key="share.token"
          style="display: flex; align-items: center; gap: 8px; padding: 6px; border-radius: 6px; font-size: 13px"
        >
          <span style="flex: 1; min-width: 0">
            <span style="display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ share.title }}</span>
            <span style="display: block; font-size: 11px; opacity: 0.6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ share.feedTitle }} · {{ sharedOn(share.createdAt) }}
            </span>
          </span>
          <button
            style="background: none; border: 0; cursor: pointer; padding: 2px; display: inline-flex"
            :aria-label="$gettext('Copy link')"
            :title="$gettext('Copy link')"
            @click="emit('copy', share)"
          >
            <Link2 style="width: 15px; height: 15px; color: var(--news-muted)" />
          </button>
          <button
            style="background: none; border: 0; cursor: pointer; padding: 2px; display: inline-flex"
            :aria-label="$gettext('Stop sharing')"
            :title="$gettext('Stop sharing')"
            @click="emit('revoke', share)"
          >
            <X style="width: 15px; height: 15px; color: var(--news-muted)" />
          </button>
        </div>
      </div>
      <div style="display: flex; gap: 8px; justify-content: flex-end">
        <oc-button color-role="primary" appearance="filled" style="font-size: 13px" @click="emit('close')">
          {{ $gettext('Close') }}
        </oc-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Link2, X } from 'lucide-vue-next'
import { useGettext } from 'vue3-gettext'

import type { SharedItem } from '../api'
import { relativeLabel } from '../lib/format'

defineProps<{ shares: SharedItem[]; loading?: boolean }>()

const { $gettext, $ngettext } = useGettext()

const emit = defineEmits<{ revoke: [share: SharedItem]; copy: [share: SharedItem]; close: [] }>()

// Cuándo se publicó. Importa más de lo que parece: lo que se audita aquí es
// sobre todo lo que uno compartió hace tanto que ya no lo recuerda.
function sharedOn(epoch: number) {
  return relativeLabel(epoch, Date.now(), {
    t: $gettext,
    n: $ngettext,
    date: (value) =>
      new Date(value * 1000).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
  })
}
</script>
