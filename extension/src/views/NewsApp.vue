<template>
  <main
    :class="themeClass"
    style="display: flex; height: 100%; width: 100%; overflow: hidden; background: var(--news-bg); color: var(--news-fg)"
  >
    <!-- Sidebar -->
    <SidebarNav
      ref="sidebarRef"
      v-model:open-menu="openMenu"
      :entries="navEntries"
      :active-key="activeEntryKey"
      :refreshing="refreshing"
      @add-feed="openAddFeed"
      @refresh="refreshNow"
      @create-folder="createFolder"
      @select="select"
      @toggle-folder="toggleFolderExpanded"
      @rename="renameFeed"
      @move="moveFeed"
      @credentials="openCredentials"
      @filter="openFilter"
      @rules="openRules"
      @scraper="openScraper"
      @retention="openRetention"
      @rename-folder="renameFolder"
      @new-subfolder="createSubfolder"
      @mark-read="markEntryRead"
      @delete="deleteEntry"
      @settings="openSettings"
      @shortcuts="showShortcuts = true"
      @import-opml="importOpml"
    />

    <!-- Lista -->
    <NoteList
      ref="noteListRef"
      v-model:read-state="readState"
      v-model:oldest-first="oldestFirst"
      v-model:search-query="searchQuery"
      :items="items"
      :feeds="feeds"
      :loading="loading"
      :notice="notice"
      :title="currentTitle"
      :unread="headerUnreadState"
      :search-active="searchActive"
      :selected-id="detail?.id ?? null"
      :more-available="moreAvailable"
      :appending="itemsInFlight > 0"
      :width="listWidth"
      @select="openItem"
      @toggle-unread="toggleUnread"
      @toggle-star="toggleStar"
      @mark-all-read="markAllRead"
      @search="doSearch"
      @clear-search="clearSearch"
      @save-search="saveCurrentSearch"
      @load-more="loadMore"
    />

    <!-- Divisor redimensionable de la columna de titulares -->
    <div
      ref="resizerEl"
      style="width: 7px; flex-shrink: 0; cursor: col-resize; background: transparent"
      :style="{ background: resizing ? 'rgba(0,100,200,0.25)' : 'transparent' }"
      @mousedown="resizeStart"
    ></div>

    <!-- Detalle -->
    <ReaderPane
      v-if="detail"
      :item="detail"
      :feeds="feeds"
      :body="detailBody"
      :reader="readerStyle"
      :shared="!!sharedUrl"
      :full-loading="fullLoading"
      :full-failed="fullFailed"
      :full-body-active="!!fullBody"
      @close="detail = null"
      @toggle-full="toggleFull"
      @toggle-unread="toggleUnread"
      @toggle-star="toggleStar"
      @toggle-share="toggleShare"
      @open-original="openOriginal"
    />

    <!-- Estado vacío: ningún artículo seleccionado -->
    <section
      v-else
      style="display: flex; flex-direction: column; flex: 1; min-width: 0; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center"
    >
      <Newspaper style="width: 64px; height: 64px; opacity: 0.25" />
      <p style="margin: 8px 0 0; font-size: 18px; font-weight: 600">{{ $gettext('No article selected') }}</p>
      <p style="margin: 0; font-size: 14px; opacity: 0.6">{{ $gettext('Please select an article from the list.') }}</p>
    </section>

    <!-- Filtro de artículos por feed (News 28.4.0) -->
    <FeedFilterDialog
      v-if="filterOpen"
      v-model="filterForm"
      :has-filter="filterHasFilter"
      :saving="filterSaving"
      @confirm="saveFilter"
      @cancel="closeFilter"
      @clear="clearFilter"
    />

    <!-- Retención por feed -->
    <RetentionDialog
      v-if="retentionOpen"
      v-model="retentionForm"
      :saving="retentionSaving"
      @confirm="saveRetention"
      @cancel="retentionOpen = false"
    />

    <!-- Ajustes de usuario -->
    <SettingsDialog
      v-if="settingsOpen"
      v-model="settingsForm"
      :saving="settingsSaving"
      @save="saveSettings"
      @cancel="settingsOpen = false"
      @export-opml="exportOpml"
      @import-opml="sidebarRef?.openOpmlPicker()"
      @open-global-rules="openGlobalRules"
      @open-auto-read="openAutoRead"
      @open-shares="openShares"
    />

    <!-- Añadir feed: URL y credenciales solo visibles al abrirlo (#49) -->
    <AddFeedDialog
      v-if="addFeedOpen"
      v-model:url="newFeedUrl"
      v-model:auth="newFeedAuth"
      v-model:user="newFeedUser"
      v-model:pass="newFeedPass"
      :error="addFeedError"
      :submitting="subscribing"
      @confirm="subscribeFeed"
      @cancel="addFeedOpen = false"
    />

    <!-- Selector de feeds descubiertos -->
    <DiscoverFeedsDialog
      v-if="discoverPickerOpen"
      v-model="discoverSelected"
      :candidates="discoverCandidates"
      :submitting="discoverSubscribing"
      @confirm="subscribeDiscovered"
      @cancel="discoverPickerOpen = false"
    />

    <!-- Diálogo de texto genérico (nueva carpeta / renombrar feed / renombrar carpeta) -->
    <TextPromptDialog
      v-if="textPrompt"
      v-model="textPrompt.value"
      :title="textPrompt.title"
      :saving="textPromptSaving"
      @confirm="confirmTextPrompt"
      @cancel="textPrompt = null"
    />

    <!-- Mover feed a carpeta -->
    <MoveFeedDialog
      v-if="moveOpen"
      v-model="moveFolderSel"
      :folders="folders"
      :saving="moveSaving"
      @confirm="confirmMove"
      @cancel="moveOpen = false"
    />

    <!-- Credenciales del feed (Basic auth) -->
    <FeedCredentialsDialog
      v-if="credOpen"
      v-model:user="credUser"
      v-model:pass="credPass"
      :has-auth="credHasAuth"
      :saving="credSaving"
      @confirm="saveCredentials"
      @remove="removeCredentials"
      @cancel="credOpen = false"
    />

    <!-- Reglas de auto-marcado como leído -->
    <AutoReadRulesDialog
      v-if="autoReadOpen"
      v-model:pattern="autoReadPattern"
      v-model:feed-id="autoReadFeedSel"
      :rules="autoReadRules"
      :feeds="feeds"
      :saving="autoReadSaving"
      @add="addAutoReadRule"
      @remove="removeAutoRead"
      @close="autoReadOpen = false"
    />

    <!-- Inventario de artículos con URL pública (#141) -->
    <SharesDialog
      v-if="sharesOpen"
      :shares="shares"
      :loading="sharesLoading"
      @revoke="revokeShare"
      @copy="copyShareLink"
      @close="sharesOpen = false"
    />

    <!-- Selector CSS de extracción por feed (#39) -->
    <ScraperDialog
      v-if="scraperOpen"
      v-model="scraperForm"
      :saving="scraperSaving"
      @confirm="saveScraper"
      @cancel="scraperOpen = false"
      @clear="scraperForm = ''"
    />

    <!-- Reglas block/keep (feed o globales) -->
    <FeedRulesDialog
      v-if="rulesOpen"
      v-model="rulesForm"
      :title="rulesTitle"
      :has-rules="rulesHasRules"
      :saving="rulesSaving"
      @confirm="saveRules"
      @cancel="rulesOpen = false"
      @clear="clearRules"
    />

    <!-- Atajos de teclado -->
    <ShortcutsDialog v-if="showShortcuts" :shortcuts="SHORTCUTS" @close="showShortcuts = false" />
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
// useRouter SIEMPRE desde web-pkg (inyecta el router del host); el de
// vue-router no tiene inyección en el contexto de extensión (issues #002/#004)
import { useRouter } from '@opencloud-eu/web-pkg'
import { useGettext } from 'vue3-gettext'
import {
  Newspaper,
  Star,
  FolderOpen,
  Rss,
  Podcast,
  Bookmark
} from 'lucide-vue-next'
import SettingsDialog from '../components/SettingsDialog.vue'
import NoteList from '../components/NoteList.vue'
import { apiErrorDetail, apiErrorMessage } from '../lib/apiError'
import { buildNavEntries, hasUnread, headerUnread, type NavEntry } from '../lib/nav'
import { activeEntry, sameSelection, selectionFromRoute } from '../lib/selection'
import {
  BATCH,
  effectiveReadState,
  fetchSelection,
  itemLoadAction,
  mergePage
} from '../lib/itemQuery'
import {
  applyOptimistic,
  itemCallFailure,
  performItemCall,
  readOnOpenPlan,
  starPlan,
  unreadPlan,
  type OptimisticPlan
} from '../lib/itemMutation'
import {
  filterForm as filterForm_,
  loadDialog,
  retentionDays,
  rulesForm as rulesForm_,
  scraperForm as scraperForm_
} from '../lib/feedDialog'
import { credentialsRequest } from '../lib/credentials'
import type { MarkReadTarget } from '../lib/markRead'
import { navigateList } from '../lib/listNav'
import { markReadItems, markReadRequest, markReadTarget } from '../lib/markRead'
import { fetchFullOnOpen, fullBodyAction, fullBodyFailureApplies, fullBodyResult } from '../lib/fullBody'
import { isCurrentRequest } from '../lib/request'
import type { Notice } from '../lib/notice'
import { failure, warning } from '../lib/notice'
import { createSidebarLoad } from '../lib/sidebarLoad'
import { runStep, startupNotice } from '../lib/startup'
import {
  applyChange,
  changeNotice,
  type ChangeOutcome,
  type ChangeText
} from '../lib/mutation'
import { exportPlan, importNotice, importOutcome } from '../lib/opml'
import { discoverOutcome, errorTarget, subscribeFailure } from '../lib/subscribe'
import { autoReadWithRule, settingsForm as settingsForm_, settingsRequest } from '../lib/settings'
import { selectRequest } from '../lib/navigate'
import {
  shareAction,
  shareMessage,
  shareOutcome,
  shareUrl,
  shareUrlFor,
  withoutShare,
  withShare
} from '../lib/share'
import { feedTitle } from '../lib/format'
import { promptRequest, type TextPrompt } from '../lib/textPrompt'
import ReaderPane from '../components/ReaderPane.vue'
import SidebarNav from '../components/SidebarNav.vue'
import FeedFilterDialog from '../components/FeedFilterDialog.vue'
import RetentionDialog from '../components/RetentionDialog.vue'
import AddFeedDialog from '../components/AddFeedDialog.vue'
import DiscoverFeedsDialog from '../components/DiscoverFeedsDialog.vue'
import AutoReadRulesDialog from '../components/AutoReadRulesDialog.vue'
import SharesDialog from '../components/SharesDialog.vue'
import ScraperDialog from '../components/ScraperDialog.vue'
import FeedRulesDialog from '../components/FeedRulesDialog.vue'
import ShortcutsDialog from '../components/ShortcutsDialog.vue'
import { SHORTCUTS } from '../lib/shortcuts'
import { safeWebUrl } from '../lib/safeUrl'
import TextPromptDialog from '../components/TextPromptDialog.vue'
import MoveFeedDialog from '../components/MoveFeedDialog.vue'
import FeedCredentialsDialog from '../components/FeedCredentialsDialog.vue'
import { useNewsApi, Item, Feed, Folder, Selection, FeedFilter, UserSettings, DiscoveredFeed, SavedSearch, Rules, AutoReadRule, ReadState, SharedItem } from '../api'
import { useListWidth } from '../composables/useListWidth'
import { useCollapsedFolders } from '../composables/useCollapsedFolders'
import {
  dialogsOpen,
  useKeyboardShortcuts,
  type Dialog,
  type GoTarget
} from '../composables/useKeyboardShortcuts'
import { useReaderTheme } from '../composables/useReaderTheme'
import { useAppFavicon } from '../composables/useAppFavicon'

const { $gettext, $ngettext } = useGettext()
const router = useRouter()
const route = computed(() => router.currentRoute.value)
const api = useNewsApi()

// botón de menú contextual (componente local mínimo)

const folders = ref<Folder[]>([])
const feeds = ref<Feed[]>([])
const starredCount = ref(0)
const savedSearches = ref<SavedSearch[]>([])
const items = ref<Item[]>([])
const detail = ref<Item | null>(null)
const fullBody = ref('')
const fullLoading = ref(false)
const fullFailed = ref(false)
// Ajuste global: al abrir un articulo, pedir su texto completo automaticamente.
const fetchFullText = ref(false)
// Token de la última extracción pedida. No es reactivo a propósito: solo sirve
// para que una respuesta tardía sepa que ya no manda (#157).
let fullRequest = 0
const sharedUrl = ref('')
// Inventario de artículos con URL pública (#141). Se pide UNA vez, en cuanto
// hace falta, y sirve para dos cosas: el diálogo y saber si el artículo abierto
// ya está compartido. La alternativa era un join de shared_items en la consulta
// de items, que es la ruta caliente de cada carga de lista.
const shares = ref<SharedItem[]>([])
const sharesLoaded = ref(false)
const sharesLoading = ref(false)
const sharesOpen = ref(false)
const loading = ref(false)
// Token de la última petición de lista y cuántas hay en vuelo. El token no es
// reactivo (solo decide quién manda); el contador sí, porque el botón de
// "Cargar más" se deshabilita con él (#162).
let itemsRequest = 0
const itemsInFlight = ref(0)
// Un solo canal para todo lo que la app dice, con el tono dentro: pintarlo
// siempre de rojo convertía "Share link copied" en un fallo aparente, y
// compartir es un interruptor (#174). Dos refs en paralelo - texto y color - es
// justo el par que hay que mantener sincronizado y que causó #149.
const notice = ref<Notice | null>(null)
const newFeedUrl = ref('')
const newFeedAuth = ref(false)
const newFeedUser = ref('')
const newFeedPass = ref('')
const subscribing = ref(false)
// #49: el formulario de suscripción vive en un diálogo; los campos no se ven hasta abrirlo.
const addFeedOpen = ref(false)
const addFeedError = ref('')
const addFeedUrlEl = ref<HTMLInputElement | null>(null)

function openAddFeed() {
  addFeedError.value = ''
  addFeedOpen.value = true
  nextTick(() => addFeedUrlEl.value?.focus())
}
const refreshing = ref(false)
const openMenu = ref('')
const sidebarRef = ref<InstanceType<typeof SidebarNav> | null>(null)
// Three states (#107): "all" was never a read view - on an account whose
// feeds publish all day the unread items fill the whole first page, so it
// showed the very same rows as "unread" and looked like a broken selector.
const readState = ref<ReadState>('unread')
const oldestFirst = ref(false)
const moreAvailable = ref(false)
// Por dónde pedir la página siguiente, según la última respuesta del servidor.
const cursor = ref<number | undefined>(undefined)
const searchQuery = ref('')
const noteListRef = ref<InstanceType<typeof NoteList> | null>(null)

// Atajos de teclado (#34): índice del item "en foco" de la lista y ayuda.
const listIndex = ref(-1)
const showShortcuts = ref(false)

// resize de la columna de titulares arrastrando el divisor derecho. Los
// límites, la persistencia local y la remota viven en el composable, que tiene
// sus propios tests (#82); aquí solo se le pasa cómo persistir.
const resizerEl = ref<HTMLElement | null>(null)
const {
  width: listWidth,
  resizing,
  start: resizeStart,
  stop: resizeEnd,
  applyRemote: applyRemoteListWidth
} = useListWidth((width) => api.updateSettings({ readerListWidth: String(width) }))

const searchActive = computed(() => searchQuery.value.trim() !== '')

// Tema y tipografía del lector: derivación pura de cuatro ajustes más la
// preferencia del sistema, probada en useReaderTheme. El listener de
// prefers-color-scheme vive con el composable, para que "System" funcione sin
// recargar y se retire solo al desmontar.
const {
  themeClass,
  readerStyle,
  applySettings: applyThemeSettings
} = useReaderTheme()

// Icono de la pestaña mientras la app está abierta, devuelto al salir (#120).
useAppFavicon()

// Ya no se traga su fallo: quien la llama decide qué decir. Tragárselo dejaba
// el tema claro a quien tiene guardado el oscuro sin una palabra, y el catch
// del arranque no podía ni enterarse (#170).
async function loadSettings() {
  const s = await api.mySettings()
  applyThemeSettings(s)
  fetchFullText.value = !!s.fetchFullText
  // ancho de lista persistido en el backend (tras cualquier refresco)
  applyRemoteListWidth(s.readerListWidth)
}

function doSearch() {
  if (searchQuery.value.trim()) {
    detail.value = null
    loadItems()
  }
}

function clearSearch() {
  searchQuery.value = ''
  detail.value = null
  loadItems()
}
const filterOpen = ref(false)
const filterSaving = ref(false)
const filterFeedId = ref<number | null>(null)
const filterForm = ref<Omit<FeedFilter, 'feedId'>>({ titleKeywords: '', bodyKeywords: '', urlKeywords: '' })

const filterHasFilter = computed(
  () =>
    filterForm.value.titleKeywords.trim() !== '' ||
    filterForm.value.bodyKeywords.trim() !== '' ||
    filterForm.value.urlKeywords.trim() !== ''
)

const retentionOpen = ref(false)
const retentionSaving = ref(false)
const retentionFeedId = ref<number | null>(null)
const retentionForm = ref(0)

const settingsOpen = ref(false)
const settingsSaving = ref(false)
const settingsForm = ref<UserSettings>({ theme: 'system', readerMaxWidth: 'wide', feedIntervalMin: '', readerFont: 'default', readerFontSize: '15', ntfyTopic: '', linkHygiene: 'clean' })

const discoverPickerOpen = ref(false)
const discoverCandidates = ref<DiscoveredFeed[]>([])
const discoverSelected = ref(0)
const discoverSubscribing = ref(false)

const selection = computed<Selection>(() =>
  selectionFromRoute(route.value.name, route.value.params)
)

const podcastFeeds = computed(() => feeds.value.filter((f) => f.isPodcast))
const podcastIds = computed(() => new Set(podcastFeeds.value.map((f) => f.id)))

const { collapsed: collapsedFolders, toggle: toggleCollapsedFolder } = useCollapsedFolders()

function toggleFolderExpanded(entry: NavEntry) {
  if (entry.sel.kind === 'folder') toggleCollapsedFolder(entry.sel.id)
}

const navEntries = computed<NavEntry[]>(() =>
  buildNavEntries({
    folders: folders.value,
    feeds: feeds.value,
    savedSearches: savedSearches.value,
    totalUnread: totalUnread.value,
    starredCount: starredCount.value,
    collapsed: collapsedFolders.value,
    icons: {
      all: Newspaper,
      starred: Star,
      podcasts: Podcast,
      search: Bookmark,
      folder: FolderOpen,
      feed: Rss
    },
    t: $gettext
  })
)

async function toggleFull(auto = false) {
  const action = fullBodyAction({
    itemId: detail.value?.id ?? null,
    shown: !!fullBody.value,
    loading: fullLoading.value
  })
  // busy: cada pulsación descargaba otra vez la página original en el servidor,
  // porque fullBody sigue vacío mientras carga (#157).
  if (action.kind !== 'fetch') {
    if (action.kind === 'collapse') fullBody.value = '' // volver al resumen del feed
    return
  }

  const requestedFor = action.itemId
  const token = ++fullRequest
  fullLoading.value = true
  fullFailed.value = false
  try {
    const res = await api.itemFull(requestedFor)
    // La extracción tarda y el lector puede haberse movido: aplicarla sin
    // comprobarlo pintaba el texto completo de un artículo bajo el titular de
    // otro (#157).
    const outcome = fullBodyResult(requestedFor, detail.value?.id ?? null, res.body)
    if (outcome.kind === 'stale') return
    if (outcome.kind === 'empty') {
      // La petición fue bien: esa página no tiene texto que extraer, y el resumen
      // del feed se queda. No es un fallo. Con carga automática no se avisa:
      // aparecería en cada artículo de un sitio que no se deja extraer.
      if (!auto) notice.value = warning($gettext('No article text could be extracted from this page'))
      return
    }
    fullBody.value = outcome.body
  } catch (e) {
    if (fullBodyFailureApplies(requestedFor, detail.value?.id ?? null)) {
      fullFailed.value = true
      if (!auto) {
        notice.value = failure($gettext('Could not load the full article: ') + apiErrorDetail(e))
      }
    }
  } finally {
    // Solo la última petición manda sobre el indicador: si no, una respuesta
    // vieja lo apagaba mientras el artículo de verdad seguía cargando.
    if (isCurrentRequest(token, fullRequest)) fullLoading.value = false
  }
}

// cuerpo del detalle: enlaces del artículo a pestaña nueva (dentro del host
// navegarían en el propio frame); las imágenes ya llegan vía proxy firmado
const detailBody = computed(() => {
  const base = fullBody.value || detail.value?.body || ""
  return base.replaceAll('<a ', '<a target="_blank" rel="noopener noreferrer" ')
})

const totalUnread = computed(() => feeds.value.reduce((a, f) => a + f.unreadCount, 0))
// Una sola respuesta a "qué está seleccionado": el resalte de la barra lateral
// y el título de la cabecera salen de aquí, no de dos cálculos que discrepan (#127).
const activeNavEntry = computed(() =>
  activeEntry(navEntries.value, selection.value, searchQuery.value)
)

const activeEntryKey = computed(() => activeNavEntry.value?.key ?? '')
const currentTitle = computed(() => activeNavEntry.value?.label ?? $gettext('News'))
// El número de la cabecera sale de la misma entrada que resalta la barra
// lateral: contar los artículos cargados daba como mucho 50 y chocaba con el
// número del servidor que se ve al lado (#138).
const headerUnreadState = computed(() => headerUnread(activeNavEntry.value, items.value))

async function select(entry: NavEntry) {
  detail.value = null
  const request = selectRequest(entry, searchActive.value)
  if (request.kind === 'search') {
    // La caja se rellena ANTES de navegar para que la carga que dispara el
    // watcher ya lleve la búsqueda; si no, cargaría la lista del feed y la
    // búsqueda vendría detrás, con dos peticiones y la lista parpadeando.
    searchQuery.value = request.query
    const from = selection.value
    await router.push(request.path)
    // Igual que abajo: si ya estabas ahí, la ruta no cambia y el watcher no
    // dispara.
    if (sameSelection(from, selection.value)) loadItems()
    return
  }
  // Pinchar un feed significa "enséñame esto": dejar la búsqueda puesta hacía
  // que la cabecera dijera una cosa y la lista enseñara otra (#143).
  if (request.clearSearch) searchQuery.value = ''
  const before = selection.value
  await router.push(request.path)
  // Si ya estabas en esa entrada la ruta no cambia, así que watch(selection) no
  // dispara y hay que recargar a mano; si cambió, ya lo hace el watcher.
  if (request.clearSearch && sameSelection(before, selection.value)) loadItems()
}

// Las dos cargas de la barra lateral comparten reloj: la que se adelanta gana,
// no la que contesta antes. Con un token por función la resurrección del
// contador seguía pasando, porque los que compiten son estos dos (#172).
const sidebarLoad = createSidebarLoad(api)

async function loadSidebar() {
  const patch = await sidebarLoad.all()
  if (!patch) return
  feeds.value = patch.feeds
  starredCount.value = patch.starredCount
  folders.value = patch.folders
  savedSearches.value = patch.searches
}

async function loadItems(append = false) {
  // Una respuesta que ya no manda se descarta ENTERA: lista, cursor, botón de
  // página siguiente, indicador de carga y banner de error. Antes la que
  // llegaba la última ganaba, así que cambiar de feed mientras cargaba el
  // anterior enseñaba los artículos del anterior bajo el nombre del nuevo
  // (#162).
  const action = itemLoadAction({ append, inFlight: itemsInFlight.value > 0 })
  if (action.kind === 'busy') return
  const token = ++itemsRequest
  itemsInFlight.value++
  loading.value = !append
  notice.value = null
  try {
    const readStateForFetch = effectiveReadState(selection.value, readState.value)
    if (searchActive.value) {
      const res = await api.search(searchQuery.value.trim(), fetchSelection(selection.value), {
        readState: readStateForFetch,
        batchSize: BATCH,
        oldestFirst: oldestFirst.value,
        offset: append ? cursor.value : undefined
      })
      if (!isCurrentRequest(token, itemsRequest)) return
      // La búsqueda pedía 100 a pelo y fijaba `moreAvailable` a false, así que
      // la lista afirmaba que no había más cuando podía haber miles: con un
      // archivo de meses, buscar es justo lo que no llegaba al final (#176).
      const merged = mergePage({
        previous: append ? items.value : [],
        page: res.items,
        selection: selection.value,
        podcastIds: podcastIds.value,
        oldestFirst: oldestFirst.value
      })
      items.value = merged.items
      cursor.value = merged.cursor
      moreAvailable.value = merged.more
      if (!append) listIndex.value = -1
      return
    }
    const res = await api.items(fetchSelection(selection.value), {
      readState: readStateForFetch,
      batchSize: BATCH,
      oldestFirst: oldestFirst.value,
      // El cursor es el de la última página que devolvió el servidor, no el de
      // la lista en pantalla: en podcasts se filtra aquí y mirarla dejaba el
      // cursor clavado (#132).
      offset: append ? cursor.value : undefined
    })
    if (!isCurrentRequest(token, itemsRequest)) return
    const merged = mergePage({
      previous: append ? items.value : [],
      page: res.items,
      selection: selection.value,
      podcastIds: podcastIds.value,
      oldestFirst: oldestFirst.value
    })
    items.value = merged.items
    cursor.value = merged.cursor
    moreAvailable.value = merged.more
    if (!append) listIndex.value = -1
  } catch (e) {
    // El error de un feed que el usuario ya ha dejado no se pinta sobre el que
    // está mirando ahora.
    if (isCurrentRequest(token, itemsRequest)) {
      notice.value = failure($gettext('Could not load items: ') + apiErrorDetail(e))
    }
  } finally {
    itemsInFlight.value--
    if (isCurrentRequest(token, itemsRequest)) loading.value = false
  }
}

async function refreshCounts() {
  try {
    const patch = await sidebarLoad.counts()
    if (!patch) return
    feeds.value = patch.feeds
    starredCount.value = patch.starredCount
  } catch {
    // Callar aquí es deliberado: el artículo SÍ se marcó - mutateItem informa
    // de su propio fallo - y solo ha fallado el refresco del número, así que un
    // aviso por cada tecla sería peor que el número viejo. Se recupera en la
    // siguiente lectura o acción que vaya bien; NO en el siguiente loadItems,
    // que no toca feeds.value (#172).
  }
}

// Dónde aterriza el cursor se decide en lib/listNav, que es puro y está
// probado; aquí solo queda leer el estado y ejecutar. Antes eran cinco líneas
// que topaban en el último artículo CARGADO - con teclado te quedabas en el 50
// de 4000 en silencio - y que reabrían el artículo cuando la tecla no movía
// nada, borrando el cuerpo completo que tuvieras desplegado (#182).
async function navList(delta: number) {
  await navigateList(
    () => ({
      index: listIndex.value,
      count: items.value.length,
      moreAvailable: moreAvailable.value,
      appending: itemsInFlight.value > 0
    }),
    delta,
    {
      // openItem fija listIndex por id: el cursor no se escribe dos veces.
      open: (index) => openItem(items.value[index]),
      loadMore
    }
  )
}

function focusSearch() {
  noteListRef.value?.focusSearch()
}

// handler global de teclado (#34). Qué significa cada tecla se decide en
// useKeyboardShortcuts, que es pura y está probada; aquí solo queda ejecutarlo.
const GO_KIND: Record<GoTarget, NavEntry['kind']> = {
  all: 'all',
  starred: 'starred',
  podcasts: 'podcasts'
}

// Un solo registro de diálogos: antes estaban escritos dos veces (este objeto y
// una cadena de if/else para cerrarlos), más una tercera en ESCAPE_ORDER, y tres
// se habían quedado fuera de dos de las tres (#149).
const DIALOGS: Record<Dialog, { isOpen: () => boolean; close: () => void }> = {
  shortcuts: { isOpen: () => showShortcuts.value, close: () => (showShortcuts.value = false) },
  filter: { isOpen: () => filterOpen.value, close: () => (filterOpen.value = false) },
  rules: { isOpen: () => rulesOpen.value, close: () => (rulesOpen.value = false) },
  autoRead: { isOpen: () => autoReadOpen.value, close: () => (autoReadOpen.value = false) },
  shares: { isOpen: () => sharesOpen.value, close: () => (sharesOpen.value = false) },
  scraper: { isOpen: () => scraperOpen.value, close: () => (scraperOpen.value = false) },
  retention: { isOpen: () => retentionOpen.value, close: () => (retentionOpen.value = false) },
  settings: { isOpen: () => settingsOpen.value, close: () => (settingsOpen.value = false) },
  discoverPicker: {
    isOpen: () => discoverPickerOpen.value,
    close: () => (discoverPickerOpen.value = false)
  },
  addFeed: { isOpen: () => addFeedOpen.value, close: () => (addFeedOpen.value = false) },
  textPrompt: { isOpen: () => textPrompt.value != null, close: () => (textPrompt.value = null) },
  move: { isOpen: () => moveOpen.value, close: () => (moveOpen.value = false) },
  credentials: { isOpen: () => credOpen.value, close: () => (credOpen.value = false) },
  menu: { isOpen: () => openMenu.value !== '', close: () => (openMenu.value = '') }
}

useKeyboardShortcuts(
  () => ({
    open: dialogsOpen(DIALOGS),
    hasDetail: detail.value != null,
    itemCount: items.value.length,
    searchRunning: searchActive.value,
    hasUnread: hasUnread(headerUnreadState.value),
    goTargets: (['all', 'starred', 'podcasts'] as const).filter((t) =>
      navEntries.value.some((x) => x.kind === GO_KIND[t])
    )
  }),
  {
    close: ({ dialog }) => DIALOGS[dialog].close(),
    navigate: ({ delta }) => navList(delta),
    go: ({ target }) => {
      const entry = navEntries.value.find((x) => x.kind === GO_KIND[target])
      if (entry) select(entry)
    },
    toggleUnread: () => {
      if (detail.value) toggleUnread(detail.value)
    },
    toggleStarred: () => {
      if (detail.value) toggleStar(detail.value)
    },
    openOriginal: () => openOriginal(),
    markAllRead: () => markAllRead(),
    refresh: () => refreshNow(),
    focusSearch: () => focusSearch(),
    // La misma función que la cruz de la caja: vaciar el texto sin recargar
    // dejaba los resultados en pantalla bajo una cabecera que ya decía otra
    // cosa, que es lo que hacía el Escape del navegador (#190).
    clearSearch: () => clearSearch(),
    toggleShortcuts: () => {
      showShortcuts.value = !showShortcuts.value
    }
  }
)

async function openItem(item: Item) {
  listIndex.value = items.value.findIndex((x) => x.id === item.id)
  detail.value = item
  fullBody.value = ''
  fullFailed.value = false
  // Sin esto el indicador se quedaba encendido con la petición del artículo
  // anterior en vuelo, y el botón contestaba 'busy' para siempre.
  fullLoading.value = false
  // Antes esto era `sharedUrl.value = ''` a secas y nada volvía a rellenarlo:
  // reabrir un artículo publicado hace meses enseñaba el botón de compartir
  // como si no lo estuviera (#141). Ahora sale del inventario, que ya está en
  // memoria si se ha cargado; si no, se carga de fondo y el botón se corrige
  // solo cuando llega.
  sharedUrl.value = shareUrlFor(shares.value, item.id, window.location.origin)
  void ensureShares()
  // Ajuste general: traer el articulo completo al abrirlo, salvo que el feed
  // ya lo traiga entero (feedFullContent).
  if (fetchFullOnOpen(fetchFullText.value, item.feedFullContent)) void toggleFull(true)
  await mutateItem(item, readOnOpenPlan(item))
}

async function toggleUnread(item: Item) {
  await mutateItem(item, unreadPlan(item))
}

async function toggleStar(item: Item) {
  await mutateItem(item, starPlan(item))
}

/**
 * Pinta el cambio, lo llama y lo devuelve a su sitio si falla.
 *
 * Los tres sitios que marcaban leído o destacaban se pintaban sin try, así que
 * un fallo dejaba la pantalla diciendo algo que no había pasado (#135).
 */
async function mutateItem(
  item: Item,
  plan: OptimisticPlan<{ unread?: boolean; starred?: boolean }>
) {
  const failed = await applyOptimistic(item, plan, (call) => performItemCall(api, call, item.id))
  // El mensaje sale de la llamada, no de quien la pide: pasarlo como argumento
  // hacía que desdestacar dijera "no se pudo destacar" (#192).
  if (failed) notice.value = failure(itemCallFailure(plan.call, $gettext) + apiErrorDetail(failed))
  // Abrir un artículo ya leído no cambia ningún contador.
  else if (plan.call !== 'none') refreshCounts()
}

/** Volver a leer lo que hay, que es lo que sigue a casi cualquier cambio. */
async function reloadSidebarAndItems() {
  await loadSidebar()
  await loadItems()
}

/**
 * Informa de un cambio, distinguiendo "no se hizo" de "se hizo y la pantalla
 * es la de antes". Lo segundo se reportaba como lo primero en siete sitios, y
 * el peor decía "Delete failed" con la carpeta y sus feeds ya borrados (#166).
 */
function reportChange<T>(outcome: ChangeOutcome<T>, text: ChangeText) {
  const message = changeNotice(outcome, text)
  if (message) notice.value = message
}

async function refreshNow() {
  refreshing.value = true
  notice.value = null
  const outcome = await applyChange(() => api.refresh(), reloadSidebarAndItems)
  reportChange(outcome, {
    failed: (e) => $gettext('Refresh failed: ') + apiErrorDetail(e),
    stale: (e) =>
      $gettext('Feeds refreshed, but the list could not be updated: ') + apiErrorDetail(e)
  })
  refreshing.value = false
}

async function loadMore() {
  await loadItems(true)
}

async function markAllRead() {
  // El botón vive en la cabecera de la lista, así que marca LO QUE HAY EN LA
  // LISTA. Con una búsqueda activa eso no es la entrada seleccionada: mandaba
  // el ámbito del servidor y en "todos los artículos" marcaba la cuenta entera
  // con doce resultados en pantalla (#178).
  await markReadFor(markReadTarget(selection.value, searchActive.value))
}

/**
 * Marca como leído lo que haya en `target`, venga del botón de la cabecera o
 * del menú de la barra lateral. El menú lo hacía con su propia copia de la
 * llamada y SIN nada que recogiera el fallo: marcar y que no pasara nada
 * visible era indistinguible de marcar bien (#168).
 */
async function markReadFor(target: MarkReadTarget) {
  const outcome = await applyChange(
    async () => {
      // El ámbito depende de dónde estés: llamar siempre al de toda la cuenta
      // marcaba leídos artículos de feeds sin abrir (#134). El corte lo da el
      // servidor, no el máximo de la lista en pantalla.
      //
      // currentNewest() va aquí dentro: si no se puede saber por dónde cortar,
      // no se ha marcado nada, y eso sí es un fallo del marcado. Se pasa sin
      // llamar porque la mitad de las ramas marca por id y no lo necesita.
      const request = await markReadRequest(target, {
        newestItemId: currentNewest,
        items: markReadItems(target, { selection: selection.value, items: items.value })
      })
      switch (request.kind) {
        case 'feed':
          await api.markFeedRead(request.feedId, request.newestItemId)
          break
        case 'folder':
          await api.markFolderRead(request.folderId, request.newestItemId)
          break
        case 'all':
          await api.markAllRead(request.newestItemId)
          break
        case 'items':
          await api.markReadMultiple(request.ids)
          break
        case 'none':
          break
        default: {
          // Una selección nueva sin llamada propia es un error de compilación,
          // no una petición que se cae por el último else (#129).
          const unhandled: never = request
          return unhandled
        }
      }
      return request.kind
    },
    // Nada que marcar, nada que volver a leer.
    (kind) => (kind === 'none' ? Promise.resolve() : reloadSidebarAndItems())
  )
  reportChange(outcome, {
    failed: (e) => $gettext('Could not mark as read: ') + apiErrorDetail(e),
    stale: (e) => $gettext('Marked as read, but the list could not be updated: ') + apiErrorDetail(e)
  })
}

/** Los textos de la clasificación de errores de alta, en un solo sitio. */
const subscribeText = () => ({
  needsAuth: $gettext('This feed requires authentication (username and password)'),
  failed: $gettext('Could not subscribe to the feed')
})

/** El formulario de añadir, vaciado. Estaba escrito cuatro veces (#164). */
function clearAddFeedForm() {
  newFeedUrl.value = ''
  newFeedAuth.value = false
  newFeedUser.value = ''
  newFeedPass.value = ''
}

/**
 * Lo que viene después de que el feed EXISTA: ni esto ni su fallo pueden
 * reportarse como "no se pudo suscribir", porque sí se pudo (#153, #164). Y el
 * aviso va al banner, no al diálogo, que ya está cerrado.
 */
async function afterSubscribe() {
  clearAddFeedForm()
  addFeedOpen.value = false
  discoverPickerOpen.value = false
  try {
    await reloadSidebarAndItems()
  } catch (e) {
    // El feed YA existe: lo que falló es la recarga, así que no es un fallo
    // del alta (#164).
    notice.value = warning(
      $gettext('Subscribed, but the feed list could not be refreshed: ') + apiErrorDetail(e)
    )
  }
}

/** Dónde se escribe un error de alta para que se pueda leer. */
function reportSubscribeError(message: string) {
  if (errorTarget(addFeedOpen.value) === 'dialog') addFeedError.value = message
  else notice.value = failure(message)
}

async function subscribeFeed() {
  const url = newFeedUrl.value.trim()
  if (!url) return
  subscribing.value = true
  addFeedError.value = ''
  const authUser = newFeedAuth.value ? newFeedUser.value.trim() : ''
  const authPass = newFeedAuth.value ? newFeedPass.value : ''
  try {
    await addSubscription(url, authUser, authPass, { canDiscover: true })
  } finally {
    subscribing.value = false
  }
}

/**
 * Un alta, con el mismo trato de los errores venga la URL de donde venga: la
 * ruta descubierta se tragaba `feed_auth_required` y enseñaba el mensaje del
 * 422 original, así que el mismo feed pedía credenciales o no según dónde
 * estuviera escrita su URL (#164).
 */
async function addSubscription(
  url: string,
  authUser: string,
  authPass: string,
  options: { canDiscover: boolean }
) {
  try {
    await api.addFeed(url, null, authUser, authPass)
  } catch (e: unknown) {
    const failure = subscribeFailure(e, subscribeText(), options)
    if (failure.kind === 'needs-auth') {
      // el origen pide auth: abrir los campos de credenciales y avisar
      newFeedAuth.value = true
      reportSubscribeError(failure.message)
      return
    }
    if (failure.kind === 'failed') {
      reportSubscribeError(failure.message)
      return
    }
    // no es un feed directo: probar autodetección en la URL del sitio
    await discoverAndSubscribe(url, authUser, authPass, e)
    return
  }
  await afterSubscribe()
}

async function discoverAndSubscribe(
  url: string,
  authUser: string,
  authPass: string,
  original: unknown
) {
  let found
  try {
    found = discoverOutcome(
      (await api.discover(url)).feeds,
      $gettext('That page was read, but it does not link to any feed')
    )
  } catch {
    // la autodetección no llegó a responder: el error que vale es el del alta
    reportSubscribeError(apiErrorMessage(original, subscribeText().failed))
    return
  }
  if (found.kind === 'none') {
    reportSubscribeError(found.message)
    return
  }
  if (found.kind === 'choose') {
    discoverCandidates.value = found.feeds
    discoverSelected.value = 0
    discoverPickerOpen.value = true
    return
  }
  // Un solo candidato: se suscribe solo, pero su error es SUYO, no el del 422
  // de la página, y ya no se vuelve a descubrir sobre lo descubierto.
  await addSubscription(found.url, authUser, authPass, { canDiscover: false })
}

// subscribeDiscovered: suscribe el feed elegido en el selector de descubrimiento.
async function subscribeDiscovered() {
  const feed = discoverCandidates.value[discoverSelected.value]
  if (!feed) {
    discoverPickerOpen.value = false
    return
  }
  discoverSubscribing.value = true
  // cerrar el selector para que el error se vea en el diálogo de añadir, que
  // sigue abierto detrás
  discoverPickerOpen.value = false
  try {
    await addSubscription(
      feed.url,
      newFeedAuth.value ? newFeedUser.value.trim() : '',
      newFeedAuth.value ? newFeedPass.value : '',
      { canDiscover: false }
    )
  } finally {
    discoverSubscribing.value = false
  }
}

// Diálogo de texto genérico (sustituye window.prompt, que el host puede
// suprimir): nueva carpeta, renombrar feed, renombrar carpeta, guardar búsqueda.
const textPrompt = ref<TextPrompt | null>(null)
const textPromptSaving = ref(false)

function saveCurrentSearch() {
  textPrompt.value = { action: 'saveSearch', title: $gettext('Save search'), value: searchQuery.value.trim() }
}

function createFolder() {
  textPrompt.value = { action: 'newFolder', title: $gettext('New folder'), value: '' }
}

function createSubfolder(entry: NavEntry) {
  openMenu.value = ''
  textPrompt.value = { action: 'newSubfolder', title: $gettext('New subfolder'), value: '', entryKey: entry.key }
}

async function confirmTextPrompt() {
  const request = promptRequest(textPrompt.value, {
    folders: folders.value,
    feeds: feeds.value,
    searchQuery: searchQuery.value
  })
  // Campo en blanco: el diálogo se queda abierto para que se pueda escribir.
  if (request.kind === 'none' && request.reason === 'empty') return
  textPromptSaving.value = true
  const outcome = await applyChange(
    async () => {
      if (request.kind === 'addFolder') await api.addFolder(request.name, request.parentId)
      else if (request.kind === 'renameFeed') await api.renameFeed(request.feedId, request.title)
      else if (request.kind === 'renameFolder') await api.renameFolder(request.folderId, request.name)
      else if (request.kind === 'addSearch') await api.addSearch(request.name, request.query)
    },
    async () => {
      // El diálogo se cierra porque el cambio ya es un hecho, lo enseñe o no
      // la barra lateral después.
      textPrompt.value = null
      await loadSidebar()
    }
  )
  reportChange(outcome, {
    failed: (e) => apiErrorDetail(e),
    stale: (e) => $gettext('Saved, but the feed list could not be refreshed: ') + apiErrorDetail(e)
  })
  textPromptSaving.value = false
}

function entryFeed(entry: NavEntry): Feed | undefined {
  return feeds.value.find((f) => `feed-${f.id}` === entry.key)
}
function entryFolder(entry: NavEntry): Folder | undefined {
  return folders.value.find((f) => `folder-${f.id}` === entry.key)
}

function renameFeed(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  textPrompt.value = { action: 'renameFeed', title: $gettext('Rename'), value: f.title, entryKey: entry.key }
}

// Mover a carpeta con selector (antes: window.prompt con el nombre a mano).
const moveOpen = ref(false)
const moveFeedId = ref(0)
const moveFolderSel = ref(0)
const moveSaving = ref(false)

function moveFeed(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  moveFeedId.value = f.id
  moveFolderSel.value = f.folderId ?? 0
  moveOpen.value = true
}

async function confirmMove() {
  moveSaving.value = true
  const outcome = await applyChange(
    () => api.moveFeed(moveFeedId.value, moveFolderSel.value || null),
    async () => {
      moveOpen.value = false
      await loadSidebar()
    }
  )
  reportChange(outcome, {
    failed: (e) => apiErrorDetail(e),
    stale: (e) =>
      $gettext('Feed moved, but the feed list could not be refreshed: ') + apiErrorDetail(e)
  })
  moveSaving.value = false
}

function renameFolder(entry: NavEntry) {
  openMenu.value = ''
  const fo = entryFolder(entry)
  if (!fo) return
  textPrompt.value = { action: 'renameFolder', title: $gettext('Rename'), value: fo.name, entryKey: entry.key }
}

// Credenciales Basic del feed (#27).
const credOpen = ref(false)
const credFeedId = ref(0)
const credUser = ref('')
const credPass = ref('')
const credHasAuth = ref(false)
const credSaving = ref(false)

function openCredentials(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  credFeedId.value = f.id
  credUser.value = f.authUser || ''
  credPass.value = ''
  credHasAuth.value = !!f.authUser
  credOpen.value = true
}

async function saveCredentials() {
  const request = credentialsRequest({ username: credUser.value, password: credPass.value })
  if (request.kind === 'invalid') {
    notice.value = failure($gettext('Username is required to set credentials'))
    return
  }
  credSaving.value = true
  const outcome = await applyChange(
    () => api.setFeedCredentials(credFeedId.value, request.username, request.password),
    async () => {
      credOpen.value = false
      await loadSidebar()
    }
  )
  reportChange(outcome, {
    failed: (e) => apiErrorMessage(e, $gettext('Could not save credentials')),
    // Decir "no se pudieron guardar" con la contraseña YA guardada manda a
    // escribirla otra vez para nada (#166).
    stale: (e) =>
      $gettext('Credentials saved, but the feed list could not be refreshed: ') + apiErrorDetail(e)
  })
  credSaving.value = false
}

async function removeCredentials() {
  credSaving.value = true
  const outcome = await applyChange(
    () => api.setFeedCredentials(credFeedId.value, '', ''),
    async () => {
      credOpen.value = false
      await loadSidebar()
    }
  )
  reportChange(outcome, {
    failed: (e) => apiErrorMessage(e, $gettext('Could not remove credentials')),
    stale: (e) =>
      $gettext('Credentials removed, but the feed list could not be refreshed: ') +
      apiErrorDetail(e)
  })
  credSaving.value = false
}

function openOriginal() {
  const url = safeWebUrl(detail.value?.url)
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}

// Inventario de lo publicado (#141). Se pide una sola vez por sesión: el
// servidor no dice en el payload del item si está compartido, así que sin esto
// el lector no tenía de dónde sacarlo.
async function ensureShares() {
  if (sharesLoaded.value || sharesLoading.value) return
  sharesLoading.value = true
  try {
    const res = await api.listShares()
    shares.value = res.shares
    sharesLoaded.value = true
    // El artículo puede haberse abierto antes de que llegara la lista; sin esto
    // el botón se quedaría mintiendo hasta el siguiente openItem.
    const open = detail.value
    if (open) sharedUrl.value = shareUrlFor(shares.value, open.id, window.location.origin)
  } catch (e) {
    notice.value = failure($gettext('Could not load shared articles: ') + apiErrorDetail(e))
  } finally {
    sharesLoading.value = false
  }
}

async function openShares() {
  sharesOpen.value = true
  await ensureShares()
}

// Revocar desde el diálogo. Es el mismo DELETE que el botón del lector, así que
// también apaga el enlace del artículo abierto si resulta ser ese.
async function revokeShare(share: SharedItem) {
  try {
    await api.unshareItem(share.itemId)
    shares.value = withoutShare(shares.value, share.itemId)
    if (detail.value?.id === share.itemId) sharedUrl.value = ''
  } catch (e) {
    notice.value = failure($gettext('Could not stop sharing: ') + apiErrorDetail(e))
  }
}

// Copiar desde el diálogo. Si el portapapeles falla, el enlace va en el aviso:
// es el mismo criterio que al compartir (#140), porque un enlace público que no
// se puede leer en ninguna parte deja el artículo publicado y sin dirección.
async function copyShareLink(share: SharedItem) {
  const url = shareUrl(window.location.origin, share.url)
  let copied = true
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    copied = false
  }
  notice.value = shareMessage(shareOutcome({ url, copied }), {
    copied: () => $gettext('Share link copied'),
    manual: (link) => $gettext('Share link: ') + link
  })
}

// Compartir artículo con URL pública (#43): crea el token, copia el enlace y
// permite revocarlo con un segundo clic.
async function toggleShare() {
  const item = detail.value
  const action = shareAction({ hasItem: !!item, sharedUrl: sharedUrl.value })
  if (!item || action.kind === 'none') return
  if (action.kind === 'unshare') {
    try {
      await api.unshareItem(item.id)
      sharedUrl.value = ''
      shares.value = withoutShare(shares.value, item.id)
    } catch (e) {
      notice.value = failure($gettext('Could not stop sharing: ') + apiErrorDetail(e))
    }
    return
  }
  try {
    const res = await api.shareItem(item.id)
    const url = shareUrl(window.location.origin, res.share.url)
    sharedUrl.value = url
    // El POST solo devuelve token y ruta, así que el título y el feed salen del
    // artículo abierto: sin ellos la fila del diálogo no responde "¿qué he
    // publicado?", que es la pregunta por la que existe.
    shares.value = withShare(shares.value, {
      token: res.share.token,
      itemId: item.id,
      url: res.share.url,
      title: item.title,
      feedTitle: feedTitle(feeds.value, item.feedId),
      createdAt: Math.floor(Date.now() / 1000)
    })
    let copied = true
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      copied = false
    }
    // Sin portapapeles el enlace va en el propio aviso: no se enseña en ningún
    // otro sitio, así que decir "copiado" dejaba el artículo público y su
    // dirección fuera del alcance del usuario (#140).
    notice.value = shareMessage(shareOutcome({ url, copied }), {
      copied: () => $gettext('Share link copied'),
      manual: (link) => $gettext('Share link: ') + link
    })
  } catch (e) {
    notice.value = failure($gettext('Could not share article: ') + apiErrorDetail(e))
  }
}

async function markEntryRead(entry: NavEntry) {
  openMenu.value = ''
  await markReadFor(entry.sel)
}

async function currentNewest(): Promise<number> {
  const f = await api.feeds()
  return f.newestItemId ?? 0
}

async function deleteEntry(entry: NavEntry) {
  openMenu.value = ''
  let label = entry.label
  if (entry.kind === 'feed') label = entryFeed(entry)?.title ?? entry.label
  else if (entry.kind === 'folder') label = entryFolder(entry)?.name ?? entry.label
  const extra = entry.kind === 'folder' ? ' ' + $gettext('(feeds inside will be deleted)') : ''
  if (!window.confirm($gettext('Delete') + ` "${label}"?` + extra)) return
  const outcome = await applyChange(
    async () => {
      if (entry.kind === 'feed') await api.deleteFeed((entry.sel as { id: number }).id)
      else if (entry.kind === 'folder') await api.deleteFolder((entry.sel as { id: number }).id)
      else if (entry.kind === 'search' && entry.searchId != null) {
        await api.deleteSearch(entry.searchId)
        // Solo si la borrada es la que se está ejecutando: borrar otra no debe
        // cancelar la búsqueda en curso.
        if (searchQuery.value.trim() === entry.searchQuery) {
          searchQuery.value = ''
          detail.value = null
        }
      }
    },
    async () => {
      // Si la ruta apunta a lo que acabamos de borrar, se queda colgando. Una
      // búsqueda guardada no está en la ruta, así que no la arrastra.
      if (entry.kind !== 'search' && sameSelection(entry.sel, selection.value)) router.push('/news/')
      await reloadSidebarAndItems()
    }
  )
  reportChange(outcome, {
    failed: (e) => $gettext('Delete failed: ') + apiErrorDetail(e),
    // Borrar una carpeta se lleva por delante los feeds de dentro y no hay
    // vuelta atrás: decir que falló con todo ya borrado era lo peor de #166.
    stale: (e) => $gettext('Deleted, but the feed list could not be refreshed: ') + apiErrorDetail(e)
  })
}

async function openFilter(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  // Si la carga falla no se abre: enseñar los campos vacíos como si fueran la
  // configuración actual hacía que Guardar borrase la de verdad (#145).
  const loaded = await loadDialog(() => api.getFilter(f.id), filterForm_)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load filter: ') + apiErrorDetail(loaded.error))
    return
  }
  filterFeedId.value = f.id
  filterForm.value = loaded.form
  filterOpen.value = true
}

function closeFilter() {
  filterOpen.value = false
  filterFeedId.value = null
}

async function saveFilter() {
  if (filterFeedId.value == null) return
  filterSaving.value = true
  try {
    await api.setFilter(filterFeedId.value, {
      titleKeywords: filterForm.value.titleKeywords.trim(),
      bodyKeywords: filterForm.value.bodyKeywords.trim(),
      urlKeywords: filterForm.value.urlKeywords.trim()
    })
    closeFilter()
  } catch (e) {
    notice.value = failure($gettext('Could not save filter: ') + apiErrorDetail(e))
  } finally {
    filterSaving.value = false
  }
}

async function clearFilter() {
  if (filterFeedId.value == null) return
  filterSaving.value = true
  try {
    await api.deleteFilter(filterFeedId.value)
    closeFilter()
  } catch (e) {
    notice.value = failure($gettext('Could not clear filter: ') + apiErrorDetail(e))
  } finally {
    filterSaving.value = false
  }
}

// Reglas block/keep por feed o globales (#35).
const rulesOpen = ref(false)
const rulesSaving = ref(false)
const rulesFeedId = ref<number | null>(null)
const rulesTitle = ref('')
const rulesForm = ref<Rules>({ block: '', keep: '' })

const rulesHasRules = computed(() => rulesForm.value.block.trim() !== '' || rulesForm.value.keep.trim() !== '')

async function openRules(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  const loaded = await loadDialog(() => api.getFeedRules(f.id), rulesForm_)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load rules: ') + apiErrorDetail(loaded.error))
    return
  }
  rulesFeedId.value = f.id
  rulesTitle.value = $gettext('Rules for this feed')
  rulesForm.value = loaded.form
  rulesOpen.value = true
}

async function openGlobalRules() {
  const loaded = await loadDialog(
    () => api.myRules(),
    (r) => rulesForm_({ rules: r })
  )
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load rules: ') + apiErrorDetail(loaded.error))
    return
  }
  rulesFeedId.value = null
  rulesTitle.value = $gettext('Global rules')
  rulesForm.value = loaded.form
  rulesOpen.value = true
}

async function saveRules() {
  rulesSaving.value = true
  try {
    const payload = { block: rulesForm.value.block.trim(), keep: rulesForm.value.keep.trim() }
    if (rulesFeedId.value != null) await api.setFeedRules(rulesFeedId.value, payload)
    else await api.updateMyRules(payload)
    rulesOpen.value = false
  } catch (e) {
    notice.value = failure($gettext('Could not save rules: ') + apiErrorDetail(e))
  } finally {
    rulesSaving.value = false
  }
}

async function clearRules() {
  rulesSaving.value = true
  try {
    if (rulesFeedId.value != null) await api.deleteFeedRules(rulesFeedId.value)
    else await api.updateMyRules({ block: '', keep: '' })
    rulesOpen.value = false
  } catch (e) {
    notice.value = failure($gettext('Could not clear rules: ') + apiErrorDetail(e))
  } finally {
    rulesSaving.value = false
  }
}

// Reglas de auto-marcado como leído (#40).
const autoReadOpen = ref(false)
const autoReadRules = ref<AutoReadRule[]>([])
const autoReadPattern = ref('')
const autoReadFeedSel = ref(0)
const autoReadSaving = ref(false)

async function openAutoRead() {
  // Una lista vacía no es "la carga falló", es "no tienes reglas", y nada las
  // distinguía en pantalla (#159).
  const loaded = await loadDialog(() => api.autoRead(), (res) => res.rules)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load auto-read rules: ') + apiErrorDetail(loaded.error))
    return
  }
  autoReadPattern.value = ''
  autoReadFeedSel.value = 0
  autoReadRules.value = loaded.form
  autoReadOpen.value = true
}

async function addAutoReadRule() {
  const pat = autoReadPattern.value.trim()
  if (!pat) return
  autoReadSaving.value = true
  try {
    // Con la regla que devuelve el alta, en vez de recargar la lista: esa
    // segunda llamada hacía que un alta correcta se reportase como fallida,
    // con la regla ya creada, y reintentarla dejaba duplicados (#159).
    const { rule } = await api.addAutoRead(autoReadFeedSel.value, pat)
    autoReadPattern.value = ''
    autoReadRules.value = autoReadWithRule(autoReadRules.value, rule)
  } catch (e) {
    notice.value = failure($gettext('Could not add auto-read rule: ') + apiErrorDetail(e))
  } finally {
    autoReadSaving.value = false
  }
}

async function removeAutoRead(rule: AutoReadRule) {
  try {
    await api.deleteAutoRead(rule.id)
    autoReadRules.value = autoReadRules.value.filter((x) => x.id !== rule.id)
  } catch (e) {
    notice.value = failure($gettext('Could not delete rule: ') + apiErrorDetail(e))
  }
}

// Selector CSS de extracción por feed (#39).
const scraperOpen = ref(false)
const scraperSaving = ref(false)
const scraperFeedId = ref<number | null>(null)
const scraperForm = ref('')

async function openScraper(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  const loaded = await loadDialog(() => api.getFeedScraper(f.id), scraperForm_)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load scraper: ') + apiErrorDetail(loaded.error))
    return
  }
  scraperFeedId.value = f.id
  scraperForm.value = loaded.form
  scraperOpen.value = true
}

async function saveScraper() {
  if (scraperFeedId.value == null) return
  scraperSaving.value = true
  try {
    await api.setFeedScraper(scraperFeedId.value, scraperForm.value.trim())
    scraperOpen.value = false
  } catch (e) {
    notice.value = failure($gettext('Could not save scraper: ') + apiErrorDetail(e))
  } finally {
    scraperSaving.value = false
  }
}

async function openRetention(entry: NavEntry) {
  openMenu.value = ''
  const f = entryFeed(entry)
  if (!f) return
  // La retención es la peor de las cinco: 0 no es "sin retención", es "usa la
  // global" (90 días por defecto), así que guardarlo por error BORRA artículos.
  const loaded = await loadDialog(() => api.getRetention(f.id), (res) => res.retentionDays ?? 0)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load retention: ') + apiErrorDetail(loaded.error))
    return
  }
  retentionFeedId.value = f.id
  retentionForm.value = loaded.form
  retentionOpen.value = true
}

async function saveRetention() {
  if (retentionFeedId.value == null) return
  retentionSaving.value = true
  try {
    const days = retentionDays(retentionForm.value)
    await api.setRetention(retentionFeedId.value, days)
    retentionOpen.value = false
  } catch (e) {
    notice.value = failure($gettext('Could not save retention: ') + apiErrorDetail(e))
  } finally {
    retentionSaving.value = false
  }
}

async function openSettings() {
  // Igual que los cinco diálogos de feed (#145): si la carga falla no se abre.
  // Enseñar los defaults como si fueran la configuración actual hacía que
  // Guardar borrase los siete ajustes, el topic de ntfy incluido (#159). Abrir
  // solo con los valores dentro quita además la carrera: antes el diálogo se
  // podía tocar antes de estar relleno y la respuesta pisaba lo elegido.
  const loaded = await loadDialog(() => api.mySettings(), settingsForm_)
  if (loaded.kind === 'failed') {
    notice.value = failure($gettext('Could not load settings: ') + apiErrorDetail(loaded.error))
    return
  }
  settingsForm.value = loaded.form
  settingsOpen.value = true
}

async function saveSettings() {
  settingsSaving.value = true
  try {
    const updated = await api.updateSettings(settingsRequest(settingsForm.value))
    applyThemeSettings(updated)
    fetchFullText.value = !!updated.fetchFullText
    settingsOpen.value = false
  } catch (e) {
    notice.value = failure($gettext('Could not save settings: ') + apiErrorDetail(e))
  } finally {
    settingsSaving.value = false
  }
}

async function exportOpml() {
  try {
    const res = await api.exportOpml()
    const plan = exportPlan(res.data)
    if (plan.kind !== 'download') {
      // Un cuerpo vacío se descargaba igual, y una página de sesión caducada
      // devuelta con 200 se guardaba con extensión .opml: las dos se descubren
      // meses después, al querer restaurar (#153).
      notice.value = failure(
        plan.kind === 'empty'
          ? $gettext('Export failed: the server returned nothing')
          : $gettext('Export failed: the server did not return an OPML file')
      )
      return
    }
    const url = URL.createObjectURL(new Blob([plan.text], { type: 'text/x-opml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = plan.filename
    a.click()
    URL.revokeObjectURL(url)
    notice.value = null
  } catch (e) {
    notice.value = failure($gettext('Export failed: ') + apiErrorDetail(e))
  }
}

async function importOpml(file: File) {
  let res: { data: { imported: number; skipped: number } }
  try {
    res = await api.importOpml(file)
  } catch (e) {
    notice.value = failure($gettext('Import failed: ') + apiErrorDetail(e))
    return
  }

  // A partir de aquí las suscripciones YA existen en el servidor. Lo que venga
  // después puede fallar, pero no es un fallo de la importación: antes lo era
  // porque loadSidebar iba dentro del mismo try y es el único sitio de la vista
  // sin try propio, así que un 503 en /feeds decía "no se pudo importar" con los
  // feeds ya creados y la barra lateral sin enseñarlos (#153).
  const done = importNotice(importOutcome(res.data), { t: $gettext, n: $ngettext })

  try {
    await loadSidebar()
    await loadItems()
    notice.value = done
  } catch (e) {
    // Las suscripciones ya existen: el tono no puede ser el de un fallo, pero
    // tampoco el de un éxito limpio.
    notice.value = warning(
      done.text + '. ' + $gettext('Could not refresh the view: ') + apiErrorDetail(e)
    )
  }
}

watch(selection, () => loadItems())
watch(readState, () => loadItems())
watch(oldestFirst, () => loadItems())
watch(() => route.value.fullPath, () => (detail.value = null))

onMounted(async () => {
  // Nada se reporta hasta el final: loadItems empieza vaciando el banner, así
  // que el aviso del arranque se borraba en la misma microtarea y NUNCA
  // llegaba a pintarse (#170). Y el fallo de un paso no corta los siguientes:
  // sin ajustes se pueden leer artículos.
  const settings = await runStep(loadSettings)
  const sidebar = await runStep(loadSidebar)
  await loadItems()
  const message = startupNotice(
    { settings, sidebar },
    {
      sidebar: (e) => $gettext('Could not load folders/feeds: ') + apiErrorDetail(e),
      settings: (e) =>
        $gettext('Could not load your settings, showing the defaults: ') + apiErrorDetail(e)
    }
  )
  // Si la lista ya ha dicho que algo falla, eso sitúa igual al usuario y su
  // mensaje no se pisa.
  if (message && !notice.value) notice.value = message
})

onUnmounted(() => {
  resizeEnd()
})
</script>

<style>
main {
  /* Variables de tema; se sobreescriben en .news-theme-dark */
  --news-bg: #ffffff;
  --news-fg: #1a1a1a;
  --news-border: rgba(125, 125, 125, 0.25);
  --news-border-light: rgba(125, 125, 125, 0.2);
  --news-border-lighter: rgba(125, 125, 125, 0.15);
  --news-border-medium: rgba(125, 125, 125, 0.3);
  --news-border-soft: rgba(125, 125, 125, 0.35);
  --news-input-border: #94a3b8;
  --news-primary: #2563eb;
  --news-warning: #d97706;
  --news-success: #15803d;
  --news-error: #b91c1c;
  --news-muted: rgba(0, 0, 0, 0.35);
  --news-active-bg: rgba(0, 100, 200, 0.12);
  --news-hover-bg: rgba(0, 100, 200, 0.08);
  --news-shadow: rgba(0, 0, 0, 0.15);
}
/* The host sets global element rules (body, h1-h6, p, dialog, a, a:hover)
   and oc-button colors from its --oc-role-* tokens, and a direct rule beats
   inheritance. Override those tokens in both themes so the app palette does
   not depend on the host theme (issue #23). */
main.news-theme-light {
  --oc-role-surface: var(--news-bg);
  --oc-role-on-surface: var(--news-fg);
  --oc-role-secondary: #4b5563;
  --oc-role-on-secondary: #ffffff;
}
main.news-theme-dark {
  --news-bg: #161616;
  --news-fg: #e5e5e5;
  --news-border: rgba(255, 255, 255, 0.18);
  --news-border-light: rgba(255, 255, 255, 0.12);
  --news-border-lighter: rgba(255, 255, 255, 0.08);
  --news-border-medium: rgba(255, 255, 255, 0.22);
  --news-border-soft: rgba(255, 255, 255, 0.3);
  --news-input-border: #64748b;
  --news-primary: #60a5fa;
  --news-warning: #f59e0b;
  --news-success: #4ade80;
  --news-error: #f87171;
  --news-muted: rgba(255, 255, 255, 0.4);
  --news-active-bg: rgba(96, 165, 250, 0.18);
  --news-hover-bg: rgba(96, 165, 250, 0.12);
  --news-shadow: rgba(0, 0, 0, 0.45);
  --oc-role-surface: var(--news-bg);
  --oc-role-on-surface: var(--news-fg);
  --oc-role-secondary: #cbd5e1;
  --oc-role-on-secondary: #1a1a1a;
}
@keyframes news-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
/* Menú lateral: mismos colores y filas que el sidebar de ocnotes y el del
   host (fondo surface-container #f6f8fa, filas de 14px, radio 8px, iconos
   16px, hover surface-container-highest, activo secondary-container), y 301px
   de ancho fijo (5% menos que los 317px de #231). flex-basis fijo para que no
   crezca con la pantalla desplegada ni en pantallas anchas (#236). */
.news-sidebar {
  display: flex;
  flex-direction: column;
  width: 301px;
  flex: 0 0 301px;
  background: var(--oc-role-surface-container);
  border-right: 1px solid var(--oc-role-outline-variant);
  overflow: hidden;
}
.news-sidebar-top {
  padding: 8px;
}
.news-sidebar-nav {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}
.news-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 8px 4px;
}
.news-section-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--oc-role-on-surface-variant);
}
.news-nav-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 8px;
  border-radius: 10.5px;
  cursor: pointer;
  font-size: 14px;
  color: var(--oc-role-on-surface);
}
/* Menú contextual de la barra: fuera del flujo del nav y anclado al botón
   "..." con top/left calculados en SidebarNav.vue, para que no lo recorte el
   scroll ni lo tape el pie de Ajustes (#229). */
.news-context-menu {
  position: fixed;
  z-index: 1000;
  width: max-content;
  min-width: 190px;
  max-width: 280px;
  margin: 0;
  border: 1px solid var(--news-border-medium);
  border-radius: 8px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: var(--news-bg);
  box-shadow: 0 4px 12px var(--news-shadow);
}
.news-sidebar-bottom {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border-top: 1px solid var(--oc-role-outline-variant);
}
.news-quiet-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--oc-role-on-surface);
  font-family: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}
.news-quiet-action:hover {
  background: var(--oc-role-surface-container-highest);
}
/* hover de navegación (carpetas/suscripciones) y de opciones del menú (#48):
   mismo token que el menú lateral nativo del host (SidebarNavItem.vue) */
.news-nav-entry:hover {
  background: var(--oc-role-surface-container-highest);
}
.news-folder-toggle {
  appearance: none;
  border: 0;
  margin: 0;
  padding: 0;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  cursor: pointer;
  border-radius: 4px;
}
.news-folder-toggle:hover {
  opacity: 1;
}
.news-menu-btn:hover {
  background: var(--oc-role-surface-container-highest);
}
/* Botones CTA (ajustes + añadir feed): mismo aspecto que el botón flotante
   del host en OpenCloud 9 (web-runtime SidebarNav.vue: appearance="filled"
   color-role="primary"), sin gradiente propio. El color sale del token del
   tema, así que sigue al tema claro/oscuro sin hex fijos. (#49) */
.news-cta {
  appearance: none;
  border: 0;
  margin: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border-radius: 4px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  background: var(--oc-role-primary);
  color: var(--oc-role-on-primary);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1);
  transition: filter 150ms ease-out, box-shadow 150ms ease-out;
}
.news-cta:hover {
  filter: brightness(1.1);
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1);
}
.news-cta:disabled {
  opacity: 0.5;
  cursor: default;
  filter: none;
}
main.news-theme-dark .news-cta {
  background: var(--oc-role-primary);
  color: var(--oc-role-on-primary);
}
.news-body p { margin: 0 0 0.9em; line-height: 1.65; }
.news-body h1, .news-body h2, .news-body h3, .news-body h4 {
  margin: 1.2em 0 0.5em;
  line-height: 1.3;
  font-weight: 600;
}
.news-body h2 { font-size: 1.3em; }
.news-body h3 { font-size: 1.15em; }
.news-body ul, .news-body ol { margin: 0 0 1em; padding-left: 1.4em; line-height: 1.6; }
.news-body li { margin-bottom: 0.3em; }
.news-body img {
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  margin: 0.4em 0 1em;
}
.news-body a { color: var(--news-primary); text-decoration: underline; }
.news-body a:hover { color: var(--news-primary); }
.news-body blockquote {
  margin: 0 0 1em;
  padding: 0.4em 1em;
  border-left: 3px solid var(--news-border-soft);
  opacity: 0.9;
}
.news-body pre {
  background: var(--news-border-lighter);
  border-radius: 8px;
  padding: 0.8em 1em;
  overflow-x: auto;
  font-size: 0.9em;
}
.news-body code { background: var(--news-border-lighter); border-radius: 4px; padding: 0.1em 0.35em; }
.news-body pre code { background: none; padding: 0; }
.news-body figure { margin: 0 0 1em; }
.news-body figcaption { font-size: 0.85em; opacity: 0.65; margin-top: 0.3em; }
.news-body table { border-collapse: collapse; margin-bottom: 1em; }
.news-body th, .news-body td { border: 1px solid var(--news-border-soft); padding: 0.4em 0.7em; }
</style>
