// cocina.js
// Pantalla de cocina / barra (KDS). Muestra las comandas pendientes de la estación elegida,
// en orden de llegada, con cronómetro, tachado de productos y botones Empezar / ¡Listo!.
// Todo sale de api.js (simulado en localStorage) y se actualiza solo entre pestañas.

import { getOrders, getOrder, setStationStatus, subscribe, seedDemo } from "../core/api.js"
import { fulfillmentTypes } from "../data/data.js"
import { formatOrderNumber, formatElapsed, escapeHTML } from "../core/format.js"
import { initSeason, mountSeasonToggle } from "../core/theme.js"

// ========================
// CONSTANTES
// ========================

const STATIONS = {
  cocina: { name: "Cocina", empty: "Sin comandas pendientes 🎉" },
  barra: { name: "Barra", empty: "Sin bebidas pendientes 🎉" }
}
const STATION_KEY = "demo-cocina-station"   // localStorage: estación elegida en este equipo
const TICKS_KEY = "demo-cocina-ticks"       // sessionStorage: productos tachados
const RECENT_KEY = "demo-cocina-recent"     // sessionStorage: listos recientemente

const WARN_MINUTES = 10      // hasta aquí el ticket va normal; después, ámbar
const LATE_MINUTES = 20      // pasado esto, rojo y con pulso
const UNDO_WINDOW_MS = 2 * 60 * 1000
const RECENT_LIMIT = 5
const TOAST_MS = 4000
const FRESH_MS = 6000        // cuánto dura el resaltado de una comanda nueva

const ACTIVE_STATES = ["pendiente", "preparacion"]

// ========================
// ESTADO LOCAL
// ========================

const readSession = (key, fallback) => {
  try {
    const value = JSON.parse(sessionStorage.getItem(key))
    return value ?? fallback
  } catch { return fallback }
}
const writeSession = (key, value) => {
  try { sessionStorage.setItem(key, JSON.stringify(value)) } catch { /* modo privado: se queda en memoria */ }
}

const initialStation = () => {
  const fromUrl = new URLSearchParams(location.search).get("estacion")
  if (fromUrl in STATIONS) return fromUrl
  try {
    const saved = localStorage.getItem(STATION_KEY)
    if (saved in STATIONS) return saved
  } catch { /* sin almacenamiento */ }
  return "cocina"
}

let station = initialStation()
let ticks = new Set(Array.isArray(readSession(TICKS_KEY, [])) ? readSession(TICKS_KEY, []) : [])
let recent = (Array.isArray(readSession(RECENT_KEY, [])) ? readSession(RECENT_KEY, []) : [])
  .filter(r => r && typeof r.id === "string" && r.station in STATIONS && Number.isFinite(r.at))
let known = null              // ids de comandas ya vistas en esta estación (null = primera carga)
const freshUntil = new Map()  // id → timestamp hasta el que se resalta

// ========================
// DOM
// ========================

const grid = document.getElementById("kds-grid")
const recentSection = document.getElementById("kds-recent")
const recentList = document.getElementById("kds-recent-list")
const stationButtons = document.querySelectorAll(".kds-station [data-station]")
const statPending = document.getElementById("stat-pending")
const statCooking = document.getElementById("stat-cooking")
const statAverage = document.getElementById("stat-average")
const clock = document.getElementById("panel-clock")
const toast = document.getElementById("toast")
const soundToggle = document.getElementById("sound-toggle")
const fullscreenToggle = document.getElementById("fullscreen-toggle")

// ========================
// DATOS
// ========================

const isActiveFor = (order, st) =>
  order.status !== "cancelado" && ACTIVE_STATES.includes(order.stations?.[st])

const ticketsFor = (orders, st) =>
  orders
    .filter(o => isActiveFor(o, st))
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))

const itemsFor = (order, st) =>
  order.items.filter(item => (item.station ?? "cocina") === st)

const itemKey = (order, item, index) => `${order.id}|${item.key ?? index}`

const isToday = (iso) => {
  const d = new Date(iso), now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

// Minutos promedio de preparación hoy en esta estación
const averageMinutes = (orders, st) => {
  const durations = orders.flatMap(o => {
    if (o.status === "cancelado" || o.stations?.[st] !== "listo") return []
    const ready = o.times?.[`${st}Ready`] ?? o.times?.ready
    if (!ready || !isToday(ready)) return []
    const start = o.times?.[`${st}Start`] ?? o.createdAt
    const minutes = (new Date(ready) - new Date(start)) / 60000
    return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : []
  })
  if (!durations.length) return null
  return Math.round(durations.reduce((a, m) => a + m, 0) / durations.length)
}

const elapsedMs = (iso, now = Date.now()) => Math.max(0, now - new Date(iso).getTime())

const formatTimer = (ms) => {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = String(total % 60).padStart(2, "0")
  return `${String(minutes).padStart(2, "0")}:${seconds}`
}

const urgency = (ms) => {
  const minutes = ms / 60000
  if (minutes > LATE_MINUTES) return "late"
  if (minutes > WARN_MINUTES) return "warn"
  return "ok"
}

// ========================
// PLANTILLAS (todo dato del pedido pasa por escapeHTML)
// ========================

const typeBadge = (order) => {
  const type = fulfillmentTypes[order.type] ?? { name: order.type, icon: "" }
  if (order.type === "mesa") {
    const waiter = order.waiter?.name ? ` · ${escapeHTML(order.waiter.name)}` : ""
    return `<span class="badge badge--mesa">${type.icon} Mesa ${escapeHTML(order.mesa ?? "?")}${waiter}</span>`
  }
  const who = order.customer?.name ? `<span class="kds-ticket__customer">${escapeHTML(order.customer.name)}</span>` : ""
  return `<span class="badge badge--${escapeHTML(order.type)}">${type.icon} ${escapeHTML(type.name)}</span>${who}`
}

const itemTemplate = (order, item, index) => {
  const key = itemKey(order, item, index)
  const done = ticks.has(key)
  const extras = (Array.isArray(item.extras) ? item.extras : [])
    .map(e => `<span class="kds-item__extra">+ ${escapeHTML(e?.name)}</span>`).join("")
  return `
    <li>
      <button type="button" class="kds-item${done ? " is-done" : ""}" data-tick="${escapeHTML(key)}" aria-pressed="${done}">
        <span class="kds-item__main"><b>${escapeHTML(item.quantity)}×</b> ${escapeHTML(item.name)}</span>
        ${item.size ? `<span class="kds-item__size">${escapeHTML(item.size)}</span>` : ""}
        ${extras}
        ${item.note ? `<span class="kds-item__note">✎ ${escapeHTML(item.note)}</span>` : ""}
      </button>
    </li>`
}

const ticketTemplate = (order, now, arriving) => {
  const state = order.stations[station]
  const ms = elapsedMs(order.createdAt, now)
  const fresh = (freshUntil.get(order.id) ?? 0) > now
    ? arriving.has(order.id) ? " is-fresh is-arriving" : " is-fresh"
    : ""
  const items = itemsFor(order, station)
  const number = escapeHTML(formatOrderNumber(order.number))
  const actions = state === "pendiente"
    ? `<button type="button" class="btn btn--big btn--accent" data-action="start" data-id="${escapeHTML(order.id)}">▶ Empezar</button>
       <button type="button" class="btn btn--big btn--ghost" data-action="ready" data-id="${escapeHTML(order.id)}">¡Listo!</button>`
    : `<button type="button" class="btn btn--big btn--pay" data-action="ready" data-id="${escapeHTML(order.id)}">✓ ¡Listo!</button>`

  return `
    <article class="kds-ticket kds-ticket--${state} kds-ticket--${urgency(ms)}${fresh}"
             data-order="${escapeHTML(order.id)}" aria-label="Comanda ${number}">
      <div class="kds-ticket__head">
        <span class="kds-ticket__number">${number}</span>
        <span class="kds-ticket__timer" data-created="${escapeHTML(order.createdAt)}" title="Tiempo desde que entró el pedido">${formatTimer(ms)}</span>
      </div>
      <div class="kds-ticket__meta">
        ${typeBadge(order)}
        ${state === "preparacion" ? `<span class="kds-ticket__state">🔥 En preparación</span>` : `<span class="kds-ticket__state kds-ticket__state--new">Nueva</span>`}
      </div>
      <ul class="kds-items">${items.map(item => itemTemplate(order, item, order.items.indexOf(item))).join("")}</ul>
      ${order.notes ? `<p class="kds-ticket__notes">📝 ${escapeHTML(order.notes)}</p>` : ""}
      <div class="kds-ticket__actions">${actions}</div>
    </article>`
}

// ========================
// RENDER
// ========================

const render = () => {
  const orders = getOrders()
  const now = Date.now()
  const tickets = ticketsFor(orders, station)

  // Comandas nuevas (no se avisa en la primera carga ni al cambiar de estación)
  const ids = new Set(tickets.map(o => o.id))
  const arriving = new Set()
  if (known) {
    const arrivals = tickets.filter(o => !known.has(o.id) && o.stations[station] === "pendiente")
    arrivals.forEach(o => { freshUntil.set(o.id, now + FRESH_MS); arriving.add(o.id) })
    if (arrivals.length) announceArrivals(arrivals)
  }
  known = ids

  // Conserva el foco del teclado al redibujar
  const focused = document.activeElement
  const focusKey = focused?.dataset?.tick ? `[data-tick="${CSS.escape(focused.dataset.tick)}"]`
    : focused?.dataset?.action ? `[data-action="${focused.dataset.action}"][data-id="${CSS.escape(focused.dataset.id)}"]`
    : null

  grid.innerHTML = tickets.length
    ? tickets.map(o => ticketTemplate(o, now, arriving)).join("")
    : `<p class="empty kds-empty">${STATIONS[station].empty}</p>`

  if (focusKey) grid.querySelector(focusKey)?.focus()

  // Resumen
  const pending = tickets.filter(o => o.stations[station] === "pendiente").length
  statPending.textContent = pending
  statCooking.textContent = tickets.length - pending
  const avg = averageMinutes(orders, station)
  statAverage.textContent = avg === null ? "—" : `${avg} min`

  for (const st of Object.keys(STATIONS)) {
    const count = ticketsFor(orders, st).length
    document.querySelector(`[data-count="${st}"]`).textContent = count
  }

  document.title = `${tickets.length ? `(${tickets.length}) ` : ""}${STATIONS[station].name} · MASSA`
  renderRecent(orders, now)
  cleanTicks(orders)
}

const renderRecent = (orders = getOrders(), now = Date.now()) => {
  const list = recent.filter(r => r.station === station).slice(-RECENT_LIMIT).reverse()
  recentSection.hidden = !list.length
  if (!list.length) { recentList.innerHTML = ""; return }

  const focusedUndo = document.activeElement?.dataset?.undo
  recentList.innerHTML = list.map(r => {
    const order = orders.find(o => o.id === r.id)
    if (!order) return ""
    const left = UNDO_WINDOW_MS - (now - r.at)
    const canUndo = left > 0 && order.stations?.[station] === "listo" &&
      !["cancelado", "entregado", "encamino"].includes(order.status)
    const type = fulfillmentTypes[order.type]
    const where = order.type === "mesa" ? `Mesa ${escapeHTML(order.mesa ?? "?")}` : escapeHTML(type?.name ?? "")
    return `
      <li class="kds-recent__item">
        <span class="kds-recent__number">${escapeHTML(formatOrderNumber(order.number))}</span>
        <span>${type?.icon ?? ""} ${where}</span>
        <small data-ago="${r.at}">${formatElapsed(new Date(r.at).toISOString(), now)}</small>
        ${canUndo ? `<button type="button" class="btn" data-undo="${escapeHTML(r.id)}" data-at="${r.at}">↶ Deshacer <small>(${Math.ceil(left / 1000)} s)</small></button>` : ""}
      </li>`
  }).join("")
  if (focusedUndo) recentList.querySelector(`[data-undo="${CSS.escape(focusedUndo)}"]`)?.focus()
}

// Olvida los tachados de comandas que ya no están activas
const cleanTicks = (orders) => {
  const active = new Set(orders.filter(o => Object.keys(STATIONS).some(st => isActiveFor(o, st))).map(o => o.id))
  let changed = false
  for (const key of ticks) {
    if (!active.has(key.split("|")[0])) { ticks.delete(key); changed = true }
  }
  if (changed) writeSession(TICKS_KEY, [...ticks])
}

// Cada segundo: cronómetros, colores, reloj y "Deshacer" (sin redibujar todo)
const tick = () => {
  const now = Date.now()
  grid.querySelectorAll(".kds-ticket").forEach(card => {
    const timer = card.querySelector(".kds-ticket__timer")
    const ms = elapsedMs(timer.dataset.created, now)
    timer.textContent = formatTimer(ms)
    const level = urgency(ms)
    card.classList.toggle("kds-ticket--ok", level === "ok")
    card.classList.toggle("kds-ticket--warn", level === "warn")
    card.classList.toggle("kds-ticket--late", level === "late")
    if ((freshUntil.get(card.dataset.order) ?? 0) <= now) card.classList.remove("is-fresh", "is-arriving")
  })
  clock.textContent = new Date(now).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

  // "Deshacer": solo se actualiza el texto (redibujar le quitaría el toque al botón)
  recentList.querySelectorAll("[data-ago]").forEach(el => {
    el.textContent = formatElapsed(new Date(Number(el.dataset.ago)).toISOString(), now)
  })
  let expired = false
  recentList.querySelectorAll("[data-undo]").forEach(button => {
    const left = UNDO_WINDOW_MS - (now - Number(button.dataset.at))
    if (left <= 0) expired = true
    else button.querySelector("small").textContent = `(${Math.ceil(left / 1000)} s)`
  })
  if (expired) renderRecent(undefined, now)
}

// ========================
// AVISOS (toast + sonido)
// ========================

let toastTimer = null
const showToast = (message) => {
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, TOAST_MS)
}

let audioContext = null

// Los navegadores solo dejan sonar audio después de un clic: se activa una vez
soundToggle.addEventListener("click", async () => {
  try {
    if (audioContext?.state === "running") {
      await audioContext.suspend()
    } else {
      audioContext ??= new AudioContext()
      await audioContext.resume()
      playChime()
    }
  } catch { /* sin audio en este equipo */ }
  const on = audioContext?.state === "running"
  soundToggle.setAttribute("aria-pressed", String(on))
  soundToggle.textContent = on ? "🔔 Sonido activado" : "🔕 Activar sonido"
})

const playChime = () => {
  if (audioContext?.state !== "running") return
  ;[784, 1046.5].forEach((frequency, i) => {
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const start = audioContext.currentTime + i * 0.16
    oscillator.type = "triangle"
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
    oscillator.connect(gain).connect(audioContext.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.5)
  })
}

const announceArrivals = (arrivals) => {
  const numbers = arrivals.map(o => formatOrderNumber(o.number)).join(", ")
  showToast(arrivals.length === 1 ? `Nueva comanda ${numbers}` : `Nuevas comandas ${numbers}`)
  playChime()
}

// ========================
// ACCIONES
// ========================

grid.addEventListener("click", (event) => {
  const item = event.target.closest("[data-tick]")
  if (item) {
    const key = item.dataset.tick
    if (ticks.has(key)) ticks.delete(key); else ticks.add(key)
    writeSession(TICKS_KEY, [...ticks])
    const done = ticks.has(key)
    item.classList.toggle("is-done", done)
    item.setAttribute("aria-pressed", String(done))
    return
  }

  const button = event.target.closest("[data-action]")
  if (!button) return
  const id = button.dataset.id
  const order = getOrder(id)
  if (!order || !isActiveFor(order, station)) { render(); return }
  const number = formatOrderNumber(order.number)
  freshUntil.delete(id) // ya la vieron: se quita el resaltado

  if (button.dataset.action === "start") {
    setStationStatus(id, station, "preparacion")
    showToast(`${number} en preparación 🔥`)
  } else {
    const updated = setStationStatus(id, station, "listo")
    if (updated?.stations?.[station] === "listo") {
      recent = [...recent.filter(r => !(r.id === id && r.station === station)), { id, station, at: Date.now() }].slice(-20)
      writeSession(RECENT_KEY, recent)
      showToast(`${number} ¡listo! ✓`)
    }
  }
  render()
})

recentList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-undo]")
  if (!button) return
  const id = button.dataset.undo
  const entry = recent.find(r => r.id === id && r.station === station)
  if (!entry || Date.now() - entry.at > UNDO_WINDOW_MS) { renderRecent(); return }
  const updated = setStationStatus(id, station, "preparacion")
  if (updated?.stations?.[station] === "preparacion") {
    recent = recent.filter(r => r !== entry)
    writeSession(RECENT_KEY, recent)
    known?.add(id) // vuelve a la pantalla sin sonar como comanda nueva
    showToast(`${formatOrderNumber(updated.number)} volvió a preparación`)
  } else {
    showToast("Ya no se puede deshacer: el pedido avanzó en caja.")
  }
  render()
})

// Selector de estación
const applyStation = (next, { save = true } = {}) => {
  station = next
  if (save) {
    try { localStorage.setItem(STATION_KEY, station) } catch { /* sin almacenamiento */ }
    const url = new URL(location.href)
    if (url.searchParams.has("estacion")) { url.searchParams.set("estacion", station); history.replaceState(null, "", url) }
  }
  stationButtons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.station === station)))
  document.body.dataset.kdsStation = station
  known = null // al cambiar de estación no se anuncian las comandas que ya estaban
  render()
}

stationButtons.forEach(button =>
  button.addEventListener("click", () => { if (button.dataset.station !== station) applyStation(button.dataset.station) }))

// Pantalla completa (se oculta el botón si el navegador no la permite)
if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
  fullscreenToggle.hidden = false
  fullscreenToggle.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { showToast("No se pudo abrir en pantalla completa.") }
  })
  document.addEventListener("fullscreenchange", () => {
    const on = Boolean(document.fullscreenElement)
    fullscreenToggle.setAttribute("aria-pressed", String(on))
    fullscreenToggle.textContent = on ? "⛶ Salir de pantalla completa" : "⛶ Pantalla completa"
  })
}

// ========================
// INICIO
// ========================

initSeason({ snow: false })
mountSeasonToggle(document.getElementById("demo-banner"))
seedDemo()
applyStation(station, { save: false })
tick()
setInterval(tick, 1000)

subscribe((name) => { if (name === "orders" || name === "all") render() })
