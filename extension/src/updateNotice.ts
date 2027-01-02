import { watch, watchEffect } from 'vue'
import { useAuthStore } from '@opencloud-eu/web-pkg'

// Ribbon with the result of the last automatic update of the ocapps backend.
// The server only answers it to administrators, and only when it could not be
// sent by email. This file is the same in the news, notes and photos
// extensions: whichever is installed shows it, once, over any page.

const RIBBON_ID = 'ocapps-update-notice'
const CLOSED_KEY = 'ocapps-update-notice-closed'

type Gettext = (message: string, parameters?: Record<string, string>) => string

interface UpdateNotice {
  id: string
  result: 'updated' | 'rolled_back' | 'failed'
  from: string
  to: string
}

function closedId(): string | null {
  try {
    return localStorage.getItem(CLOSED_KEY)
  } catch {
    return null
  }
}

function text(notice: UpdateNotice, $gettext: Gettext): string {
  const versions = { from: notice.from, to: notice.to }
  switch (notice.result) {
    case 'updated':
      return $gettext('ocapps was updated from %{from} to %{to}.', versions)
    case 'rolled_back':
      return $gettext('ocapps could not be updated to %{to}. Version %{from} is running again.', versions)
    default:
      return $gettext('The update of ocapps to %{to} failed. Check the server.', versions)
  }
}

export function showUpdateNotice(notice: UpdateNotice, $gettext: Gettext): void {
  if (document.getElementById(RIBBON_ID) || closedId() === notice.id) return

  const ribbon = document.createElement('div')
  ribbon.id = RIBBON_ID
  ribbon.setAttribute('role', 'status')
  ribbon.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;flex-wrap:wrap;gap:4px 16px;' +
    'align-items:center;justify-content:center;padding:8px 16px;font-size:14px;color:#fff;' +
    `background:${notice.result === 'updated' ? '#166534' : '#991b1b'}`

  const message = document.createElement('span')

  const link = document.createElement('a')
  link.href = `https://github.com/gnacho/ocapps/releases/tag/v${encodeURIComponent(notice.to)}`
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.style.cssText = 'color:inherit;text-decoration:underline'

  const close = document.createElement('button')
  close.type = 'button'
  close.style.cssText =
    'color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;padding:4px 12px;cursor:pointer'

  // The host may load the translations, or change the language, later.
  const stop = watchEffect(() => {
    message.textContent = text(notice, $gettext)
    link.textContent = $gettext('See changes')
    close.textContent = $gettext('Close')
  })

  close.addEventListener('click', () => {
    stop()
    try {
      localStorage.setItem(CLOSED_KEY, notice.id)
    } catch {
      // Without storage it comes back on the next load.
    }
    ribbon.remove()
  })

  ribbon.append(message, link, close)
  document.body.append(ribbon)
}

// Asks once, when the session has a token. Any problem means no ribbon: an
// older backend answers 404 here.
export function useUpdateNotice(base: string, $gettext: Gettext): void {
  const auth = useAuthStore()
  let asked = false
  watch(
    () => auth.accessToken,
    async (token) => {
      if (!token || asked) return
      asked = true
      try {
        const response = await fetch(`${base}/update-notice`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        if (response.status === 200) showUpdateNotice(await response.json(), $gettext)
      } catch {
        // offline or not JSON
      }
    },
    { immediate: true }
  )
}
