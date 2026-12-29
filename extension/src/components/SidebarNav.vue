<template>
  <aside class="news-sidebar">
    <!-- Add feed: solo el botón; URL y credenciales se piden al pulsar (#49) -->
    <div class="news-sidebar-top">
      <button class="news-cta" type="button" @click="emit('addFeed')">
        <Plus style="width: 16px; height: 16px" />
        {{ $gettext('Add feed') }}
      </button>
    </div>

    <!-- Sidebar nav -->
    <nav class="news-sidebar-nav">
      <div class="news-section">
        <span class="news-section-label">{{ $gettext('Subscriptions') }}</span>
        <span style="display: flex; align-items: center; gap: 4px">
          <oc-button
            color-role="secondary"
            appearance="raw"
            :aria-label="$gettext('Refresh')"
            :title="$gettext('Refresh')"
            :disabled="refreshing"
            @click="emit('refresh')"
          >
            <RefreshCw style="width: 15px; height: 15px" :style="refreshing ? 'animation: news-spin 1s linear infinite' : ''" />
          </oc-button>
          <oc-button
            color-role="secondary"
            appearance="raw"
            :aria-label="$gettext('New folder')"
            :title="$gettext('New folder')"
            @click="emit('createFolder')"
          >
            <FolderPlus style="width: 16px; height: 16px" />
          </oc-button>
        </span>
      </div>

      <template v-for="entry in entries" :key="entry.key">
        <div
          class="news-nav-entry"
          data-testid="nav-entry"
          :data-kind="entry.kind"
          :style="{
            background: entry.key === activeKey ? 'var(--oc-role-secondary-container)' : 'transparent',
            paddingLeft: 8 + (entry.depth ?? 0) * 20 + 'px',
            fontWeight: entry.unread ? 600 : 400
          }"
          @mouseenter="hovered = entry.key"
          @mouseleave="hovered = ''"
          @click="emit('select', entry)"
        >
          <button
            v-if="entry.kind === 'folder' && entry.hasChildren"
            type="button"
            class="news-folder-toggle"
            data-testid="folder-toggle"
            :aria-label="entry.collapsed ? $gettext('Expand folder') : $gettext('Collapse folder')"
            :title="entry.collapsed ? $gettext('Expand folder') : $gettext('Collapse folder')"
            :aria-expanded="entry.collapsed ? 'false' : 'true'"
            @click.stop="emit('toggleFolder', entry)"
          >
            <ChevronRight v-if="entry.collapsed" style="width: 14px; height: 14px" />
            <ChevronDown v-else style="width: 14px; height: 14px" />
          </button>
          <img
            v-if="entry.kind === 'feed' && entry.favicon"
            :src="entry.favicon"
            alt=""
            width="16"
            height="16"
            loading="lazy"
            style="width: 16px; height: 16px; border-radius: 4px; object-fit: contain; flex-shrink: 0"
          />
          <component :is="entry.icon" v-else style="width: 16px; height: 16px; opacity: 0.7; flex-shrink: 0" />
          <span style="flex: 1; min-width: 0; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
            {{ entry.label }}
          </span>
          <span v-if="entry.error" :title="entry.error" style="flex-shrink: 0; display: inline-flex">
            <AlertTriangle style="width: 14px; height: 14px; color: var(--news-warning)" />
          </span>
          <span v-if="entry.unread" style="font-size: 12px; opacity: 0.6; flex-shrink: 0">{{ entry.unread }}</span>
          <oc-button
            v-if="entry.kind === 'feed' || entry.kind === 'folder' || entry.kind === 'search'"
            color-role="secondary"
            appearance="raw"
            data-testid="nav-options"
            style="flex-shrink: 0"
            :aria-label="$gettext('Options')"
            :title="$gettext('Options')"
            @click.stop="toggleMenu(entry.key, $event)"
          >
            <MoreHorizontal style="width: 16px; height: 16px" />
          </oc-button>
        </div>
      </template>
    </nav>

    <!-- Menú contextual: fijo a la ventana y anclado al botón "...", para que
         las filas del final de la barra no queden cortadas por el nav con
         scroll ni tapadas por el pie de Ajustes (#229). -->
    <div
      v-if="menuEntry"
      ref="menuEl"
      data-testid="context-menu"
      class="news-context-menu"
      :style="menuStyle"
      @click.stop
    >
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Rename')" @click="emit('rename', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Move to folder…')" @click="emit('move', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Credentials…')" @click="emit('credentials', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Filter articles…')" @click="emit('filter', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Rules…')" @click="emit('rules', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Scraper…')" @click="emit('scraper', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'feed'" :label="$gettext('Retention…')" @click="emit('retention', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'folder'" :label="$gettext('Rename')" @click="emit('renameFolder', menuEntry)" />
      <MenuBtn v-if="menuEntry.kind === 'folder'" :label="$gettext('New subfolder…')" @click="emit('newSubfolder', menuEntry)" />
      <MenuBtn
        v-if="menuEntry.kind === 'feed' || menuEntry.kind === 'folder'"
        :label="$gettext('Mark all read')"
        @click="emit('markRead', menuEntry)"
      />
      <MenuBtn
        v-if="menuEntry.kind === 'feed' || menuEntry.kind === 'folder' || menuEntry.kind === 'search'"
        :label="$gettext('Delete')"
        danger
        @click="emit('delete', menuEntry)"
      />
    </div>

    <!-- Pie: Ajustes (OPML vive dentro del diálogo de ajustes) + atajos -->
    <div class="news-sidebar-bottom">
      <button class="news-quiet-action" type="button" @click="emit('settings')">
        <Settings style="width: 16px; height: 16px" />
        {{ $gettext('News settings') }}
      </button>
      <button class="news-quiet-action" type="button" @click="emit('shortcuts')">
        <Keyboard style="width: 16px; height: 16px" />
        {{ $gettext('Keyboard shortcuts') }}
      </button>
      <input
        ref="opmlInputEl"
        type="file"
        accept=".opml,.xml,text/xml,text/x-opml"
        style="display: none"
        @change="onOpmlFile"
      />
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Keyboard,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings
} from 'lucide-vue-next'

import MenuBtn from './MenuBtn.vue'
import type { NavEntry } from '../lib/nav'

const props = defineProps<{ entries: NavEntry[]; activeKey: string; refreshing?: boolean }>()

const openMenu = defineModel<string>('openMenu', { required: true })

const menuAnchor = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})

const menuEntry = computed(() => props.entries.find((entry) => entry.key === openMenu.value))

function toggleMenu(key: string, event: MouseEvent) {
  if (openMenu.value === key) {
    openMenu.value = ''
    return
  }
  menuAnchor.value = event.currentTarget as HTMLElement | null
  // Oculto hasta medir: sin esto el menú asoma un frame en la esquina.
  menuStyle.value = { visibility: 'hidden' }
  openMenu.value = key
}

function placeMenu() {
  const anchor = menuAnchor.value
  const menu = menuEl.value
  if (!anchor || !menu) return
  const gap = 4
  const margin = 8
  const rect = anchor.getBoundingClientRect()
  const box = menu.getBoundingClientRect()
  let top = rect.bottom + gap
  if (top + box.height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - box.height - gap)
  }
  let left = rect.right - box.width
  left = Math.min(Math.max(left, margin), Math.max(margin, window.innerWidth - box.width - margin))
  menuStyle.value = { top: `${top}px`, left: `${left}px`, visibility: 'visible' }
}

function onDocMouseDown(event: MouseEvent) {
  const target = event.target as Node | null
  if (target && (menuEl.value?.contains(target) || menuAnchor.value?.contains(target))) return
  openMenu.value = ''
}

function bindGlobalListeners(active: boolean) {
  if (active) {
    document.addEventListener('mousedown', onDocMouseDown, true)
    window.addEventListener('resize', placeMenu)
    window.addEventListener('scroll', placeMenu, true)
  } else {
    document.removeEventListener('mousedown', onDocMouseDown, true)
    window.removeEventListener('resize', placeMenu)
    window.removeEventListener('scroll', placeMenu, true)
  }
}

watch(
  () => openMenu.value,
  async (key) => {
    bindGlobalListeners(key !== '')
    if (!key) return
    await nextTick()
    placeMenu()
  },
  { immediate: true }
)

onBeforeUnmount(() => bindGlobalListeners(false))

const emit = defineEmits<{
  addFeed: []
  refresh: []
  createFolder: []
  select: [entry: NavEntry]
  toggleFolder: [entry: NavEntry]
  rename: [entry: NavEntry]
  move: [entry: NavEntry]
  credentials: [entry: NavEntry]
  filter: [entry: NavEntry]
  rules: [entry: NavEntry]
  scraper: [entry: NavEntry]
  retention: [entry: NavEntry]
  renameFolder: [entry: NavEntry]
  newSubfolder: [entry: NavEntry]
  markRead: [entry: NavEntry]
  delete: [entry: NavEntry]
  settings: []
  shortcuts: []
  importOpml: [file: File]
}>()

const hovered = ref('')
const opmlInputEl = ref<HTMLInputElement | null>(null)

function onOpmlFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('importOpml', file)
  input.value = ''
}

function openOpmlPicker() {
  opmlInputEl.value?.click()
}

defineExpose({ hovered, openOpmlPicker })
</script>
