// mesero.js
// App del mesero (demo): pensada para el teléfono y para usarse con una mano.
// - Ingreso con código de 4 dígitos
// - Mesas: plano por piso con estados claros (libre, tuya, de otro mesero, pide cuenta, reservada)
// - Pedir: carta rápida con búsqueda, tamaños, extras y notas; se envía a cocina/barra
// - Aviso de "listo para servir" (con vibración y sonido opcional)
// - Reservas de los próximos 7 días (solo lectura, sin teléfonos)
// Todo pasa por api.js (simulado con localStorage, se sincroniza entre pestañas)

import {
  getMenu, findProduct, getExtrasFor, fromPrice, priceLines, submitOrder, getTables,
  requestBill, advanceOrder, getReservations, RESERVATION_STATUS, statusLabel, subscribe, seedDemo
} from "../core/api.js"
import { addToCart, changeQuantity, removeFromCart, countUnits } from "../core/cart.js"
import { waiters, floors, menuCategories, optionLabel, defaultSize } from "../data/data.js"
import { formatPrice, formatOrderNumber, formatTime, formatElapsed, escapeHTML } from "../core/format.js"
import { getData, saveData, removeData } from "../core/storage.js"
import { initSeason, mountSeasonToggle } from "../core/theme.js"

const SESSION_KEY = "demo-mesero-session"
const CART_KEY = "demo-mesero-cart"
const SOUND_KEY = "demo-mesero-sound"
const ACTIVE_RESERVATION = ["pendiente", "confirmada"]
const RESERVED_SOON_MINUTES = 240
const QUICK_NOTES = ["Bien cocida", "Sin cebolla", "Sin picante", "Para llevar"]

const $ = (selector, root = document) => root.querySelector(selector)
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches

const state = {
  waiter: null,
  view: "mesas",
  floor: null,
  category: "todo",
  search: "",
  resDay: 0,
  sheet: null,          // { type: "table" | "free" | "product" | "cart" | "logout", ... }
  ready: [],            // avisos visibles: [{ id, mesa }]
  tables: []
}
let prevStatuses = null   // Map(idPedido → estado) de MIS mesas, para detectar "listo"
let soundOn = getData(SOUND_KEY) === true
let audioCtx = null
let sheetReturnFocus = null
let toastTimer = null

// ========================
// AYUDAS
// ========================

const pad2 = (n) => String(n).padStart(2, "0")
const isoDay = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number)
  return Number.isFinite(h) ? h * 60 + (m || 0) : NaN
}
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }

// "20:00" → "8:00 pm"
const formatHour = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number)
  if (!Number.isFinite(h)) return String(hhmm)
  return `${h % 12 || 12}:${pad2(m || 0)} ${h < 12 ? "am" : "pm"}`
}

const dayLabel = (offset) => {
  if (offset === 0) return "Hoy"
  if (offset === 1) return "Mañana"
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const weekday = d.toLocaleDateString("es-VE", { weekday: "short" }).replace(".", "")
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d.getDate()}`
}

// Búsqueda sin acentos ni mayúsculas
const normalize = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()

const tableName = (t) => t ? (t.bar ? `Barra ${t.label}` : `Mesa ${t.label}`) : ""
const findTable = (n) => state.tables.find(t => t.n === Number(n)) ?? null
const isMine = (t) => t?.waiter?.id === state.waiter?.id
const shortElapsed = (iso) => iso ? formatElapsed(iso).replace(/^hace /, "") : ""
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// Próxima reserva activa de hoy para una mesa (que no haya pasado hace más de 30 min)
const reservationFor = (n) => {
  const today = isoDay(0), now = nowMinutes()
  return getReservations()
    .filter(r => r.date === today && Number(r.mesa) === n && ACTIVE_RESERVATION.includes(r.status) && minutesOf(r.time) >= now - 30)
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time))[0] ?? null
}
const isSoon = (r) => r && minutesOf(r.time) - nowMinutes() <= RESERVED_SOON_MINUTES

// Resumen del avance de los pedidos de una mesa
const tableProgress = (t) => {
  const statuses = t.orders.map(o => o.status)
  if (statuses.includes("listo")) return { key: "listo", text: "🍕 Listo para servir" }
  if (statuses.includes("preparacion")) return { key: "preparacion", text: "🔥 En el horno" }
  if (statuses.includes("nuevo")) return { key: "nuevo", text: "🕓 Recibido" }
  if (statuses.length) return { key: "entregado", text: "✓ Todo servido" }
  return { key: "vacia", text: "Sin pedidos" }
}

// ========================
// PEDIDO EN CURSO (uno por mesero, guardado en el navegador)
// ========================

const readDrafts = () => {
  const raw = getData(CART_KEY)
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
}

const getDraft = () => {
  const d = readDrafts()[state.waiter?.id] ?? {}
  return {
    mesa: Number(d.mesa) || null,
    customer: typeof d.customer === "string" ? d.customer.slice(0, 60) : "",
    items: Array.isArray(d.items) ? d.items : []
  }
}

const saveDraft = (draft) => {
  const all = readDrafts()
  all[state.waiter.id] = draft
  saveData(CART_KEY, all)
}

const updateDraft = (fn) => {
  const draft = getDraft()
  saveDraft({ ...draft, ...fn(draft) })
}

// Líneas válidas con nombre y precio (descarta agotados o productos que ya no existen)
const draftLines = () => priceLines(getDraft().items)

// ========================
// AVISOS
// ========================

const toast = (message) => {
  const el = $("#toast")
  el.textContent = message
  el.classList.add("is-visible")
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { el.classList.remove("is-visible"); el.textContent = "" }, 2800)
}

const unlockAudio = () => {
  if (audioCtx) { if (audioCtx.state === "suspended") audioCtx.resume(); return }
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (Ctx) audioCtx = new Ctx()
}

// Campanita corta de dos notas
const chime = () => {
  if (!soundOn || !audioCtx) return
  const t0 = audioCtx.currentTime
  ;[880, 1320].forEach((freq, i) => {
    const start = t0 + i * 0.16
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.type = "sine"
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
    osc.connect(gain).connect(audioCtx.destination)
    osc.start(start)
    osc.stop(start + 0.5)
  })
}

const renderSoundToggle = () => {
  const button = $("#sound-toggle")
  button.textContent = soundOn ? "🔔" : "🔕"
  button.setAttribute("aria-pressed", String(soundOn))
  button.title = soundOn ? "Sonido de avisos: activado" : "Sonido de avisos: desactivado"
}

const renderReadyStack = () => {
  $("#ready-stack").innerHTML = state.ready.map(({ id, mesa }) => {
    const name = escapeHTML(tableName(findTable(mesa)) || `Mesa ${mesa}`)
    return `
      <div class="m-ready" data-ready="${escapeHTML(id)}">
        <button type="button" class="m-ready__text" data-action="open-table" data-table="${Number(mesa)}">
          <span aria-hidden="true">🍕</span> <b>${name}</b>: listo para servir
        </button>
        <button type="button" class="btn btn--pay m-ready__served" data-action="served" data-order="${escapeHTML(id)}">Servido</button>
        <button type="button" class="m-icon-btn m-ready__close" data-action="dismiss-ready" data-order="${escapeHTML(id)}" aria-label="Ocultar aviso de ${name}">✕</button>
      </div>`
  }).join("")
}

// Compara estados para avisar cuando un pedido de MIS mesas pasa a "listo"
const detectReady = () => {
  const mine = state.tables.filter(isMine)
  const current = new Map()
  mine.forEach(t => t.orders.forEach(o => current.set(o.id, { status: o.status, mesa: t.n })))
  if (prevStatuses) {
    const fresh = [...current].filter(([id, o]) => o.status === "listo" && prevStatuses.get(id) !== "listo")
    if (fresh.length) {
      fresh.forEach(([id, o]) => {
        if (!state.ready.some(r => r.id === id)) state.ready.push({ id, mesa: o.mesa })
      })
      navigator.vibrate?.([180, 80, 180])
      chime()
    }
  }
  prevStatuses = new Map([...current].map(([id, o]) => [id, o.status]))
  // Quita avisos de pedidos que ya no están listos (servidos aquí o en otra pestaña)
  state.ready = state.ready.filter(r => current.get(r.id)?.status === "listo")
  renderReadyStack()
}

// ========================
// HOJA INFERIOR
// ========================

const sheetLayer = $("#sheet-layer")
const sheetEl = $("#sheet")
const BACKGROUND = ["#app", "#demo-banner"]

const openSheet = (sheet) => {
  const wasOpen = !sheetLayer.hidden
  state.sheet = sheet
  renderSheet()
  if (!wasOpen) {
    sheetReturnFocus = document.activeElement
    sheetLayer.hidden = false
    BACKGROUND.forEach(s => $(s)?.setAttribute("inert", ""))
    document.body.classList.add("is-sheet-open")
    requestAnimationFrame(() => sheetLayer.classList.add("is-open"))
  }
  sheetEl.scrollTop = 0
  $("#sheet-body").scrollTop = 0
  const first = sheet.focus ? $(sheet.focus, sheetEl) : null
  ;(first ?? sheetEl).focus({ preventScroll: true })
}

const closeSheet = () => {
  if (sheetLayer.hidden) return
  state.sheet = null
  sheetLayer.classList.remove("is-open")
  sheetLayer.hidden = true
  BACKGROUND.forEach(s => $(s)?.removeAttribute("inert"))
  document.body.classList.remove("is-sheet-open")
  if (sheetReturnFocus?.isConnected) sheetReturnFocus.focus({ preventScroll: true })
  sheetReturnFocus = null
}

// Re-dibuja la hoja sin perder el foco del botón que se tocó
const rerenderSheet = () => {
  const active = document.activeElement
  const key = active && sheetEl.contains(active) ? focusKey(active) : null
  const bodyScroll = $("#sheet-body").scrollTop
  renderSheet()
  $("#sheet-body").scrollTop = bodyScroll
  if (key) ($(key, sheetEl) ?? sheetEl).focus({ preventScroll: true })
}

const focusKey = (el) => {
  if (el.id) return `#${CSS.escape(el.id)}`
  const attrs = ["data-action", "data-line", "data-order", "data-size", "data-extra", "data-note"]
    .filter(a => el.hasAttribute(a)).map(a => `[${a}="${CSS.escape(el.getAttribute(a))}"]`)
  return attrs.length ? attrs.join("") : null
}

const renderSheet = () => {
  const sheet = state.sheet
  if (!sheet) return
  const view = {
    table: tableSheet, free: freeSheet, product: productSheet, cart: cartSheet, logout: logoutSheet
  }[sheet.type]?.(sheet)
  if (!view) return closeSheet()
  $("#sheet-title").innerHTML = view.title
  $("#sheet-body").innerHTML = view.body
  $("#sheet-foot").innerHTML = view.foot ?? ""
  $("#sheet-foot").hidden = !view.foot
  sheetEl.dataset.type = sheet.type
}

// --- Mesa ocupada ---
const orderItemsHTML = (o) => `
  <ul class="m-items">
    ${o.items.map(l => `
      <li>
        <b>${Number(l.quantity)}×</b>
        <span>${escapeHTML(l.name)}${l.size ? ` <small>(${escapeHTML(l.size)})</small>` : ""}
          ${l.extras?.length ? `<small class="m-items__extra">+ ${l.extras.map(e => escapeHTML(e.name)).join(", ")}</small>` : ""}
          ${l.note ? `<small class="m-items__note">📝 ${escapeHTML(l.note)}</small>` : ""}
        </span>
        <span class="m-items__price">${formatPrice(l.lineTotal)}</span>
      </li>`).join("")}
  </ul>`

const tableSheet = ({ n }) => {
  const t = findTable(n)
  if (!t) return null
  if (t.status === "libre") return freeSheet({ n })
  const mine = isMine(t)
  const draft = getDraft()
  const unsent = draft.mesa === t.n ? countUnits(draftLines()) : 0
  const reservation = reservationFor(t.n)
  const orders = [...t.orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  const body = `
    <p class="m-sheet__sub">
      ${t.customer ? `<b>${escapeHTML(t.customer)}</b> · ` : ""}${t.seats} puestos
      ${t.openedAt ? ` · abierta ${escapeHTML(formatElapsed(t.openedAt))}` : ""}
      · ${mine ? "Tu mesa" : `Atiende ${escapeHTML(t.waiter?.name ?? "otro mesero")}`}
    </p>
    ${t.status === "cuenta" ? `
      <div class="m-callout m-callout--bill">
        <span>🧾 <b>Cuenta pedida</b> · la caja ya la ve</span>
        ${mine ? `<button type="button" class="btn btn--ghost" data-action="undo-bill" data-table="${t.n}">Deshacer</button>` : ""}
      </div>` : ""}
    ${reservation ? `<div class="m-callout m-callout--res">📅 Reservada a las ${escapeHTML(formatHour(reservation.time))} · ${escapeHTML(reservation.name)} (${Number(reservation.people)})</div>` : ""}
    ${unsent ? `
      <div class="m-callout m-callout--draft">
        <span>📝 Tienes ${plural(unsent, "producto", "productos")} sin enviar</span>
        <button type="button" class="btn btn--ghost" data-action="open-cart">Ver pedido</button>
      </div>` : ""}
    ${orders.length ? orders.map(o => `
      <article class="m-order m-order--${escapeHTML(o.status)}">
        <div class="m-order__head">
          <span class="m-order__num">${escapeHTML(formatOrderNumber(o.number))} · ${escapeHTML(formatTime(o.createdAt))}</span>
          <span class="m-status m-status--${escapeHTML(o.status)}">${statusIcon(o.status)} ${escapeHTML(statusLabel(o.status, "mesa"))}</span>
        </div>
        ${stationsHTML(o)}
        ${orderItemsHTML(o)}
        ${o.status === "listo" ? `<button type="button" class="btn btn--pay btn--big m-order__served" data-action="served" data-order="${escapeHTML(o.id)}">✓ Servido</button>` : ""}
      </article>`).join("") : `<p class="empty">Todavía no hay pedidos en esta mesa.</p>`}
    <div class="m-total"><span>Total de la mesa</span><strong>${formatPrice(t.total)}</strong></div>`

  const foot = `
    <button type="button" class="btn btn--accent btn--big" data-action="add-to-table" data-table="${t.n}">+ Agregar pedido</button>
    ${mine && t.status !== "cuenta" ? `<button type="button" class="btn btn--big" data-action="request-bill" data-table="${t.n}">🧾 Pedir la cuenta</button>` : ""}`

  return { title: `${escapeHTML(tableName(t))} <span class="m-sheet__state m-sheet__state--${t.status === "cuenta" ? "cuenta" : mine ? "mine" : "other"}">${t.status === "cuenta" ? "Pide cuenta" : mine ? "Tuya" : "Ocupada"}</span>`, body, foot }
}

const statusIcon = (status) => ({ nuevo: "🕓", preparacion: "🔥", listo: "🍕", entregado: "✓", cancelado: "✕" })[status] ?? ""

// Cocina y barra por separado: "Cocina: en el horno · Barra: lista"
const stationsHTML = (o) => {
  if (o.status !== "nuevo" && o.status !== "preparacion") return ""
  const label = { pendiente: "en cola", preparacion: "preparando", listo: "listo" }
  const parts = [["cocina", "🍕 Cocina"], ["barra", "🥤 Barra"]]
    .filter(([k]) => o.stations?.[k])
    .map(([k, name]) => `<span class="m-station m-station--${escapeHTML(o.stations[k])}">${name}: ${escapeHTML(label[o.stations[k]] ?? o.stations[k])}</span>`)
  return parts.length ? `<p class="m-stations">${parts.join("")}</p>` : ""
}

// --- Mesa libre ---
const freeSheet = ({ n }) => {
  const t = findTable(n)
  if (!t) return null
  if (t.status !== "libre") return tableSheet({ n })
  const reservation = reservationFor(t.n)
  const draft = getDraft()
  return {
    title: `${escapeHTML(tableName(t))} <span class="m-sheet__state m-sheet__state--libre">Libre</span>`,
    body: `
      <p class="m-sheet__sub">${t.seats} ${t.seats === 1 ? "puesto" : "puestos"} · ${escapeHTML(floors.find(f => f.id === t.floor)?.name ?? "")}</p>
      ${reservation ? `<div class="m-callout m-callout--res">📅 Reservada a las <b>${escapeHTML(formatHour(reservation.time))}</b> · ${escapeHTML(reservation.name)} (${Number(reservation.people)} personas). Avísale al cliente si se sienta antes.</div>` : ""}
      <div class="field">
        <label for="open-customer">Nombre del cliente (opcional)</label>
        <input id="open-customer" type="text" maxlength="60" autocomplete="off" placeholder="Ej.: Carlos" value="${draft.mesa === t.n ? escapeHTML(draft.customer) : ""}">
      </div>`,
    foot: `<button type="button" class="btn btn--accent btn--big" data-action="open-and-order" data-table="${t.n}">Abrir mesa y pedir</button>`
  }
}

// --- Producto: tamaño, extras, nota y cantidad ---
const productUnitPrice = (sheet, product) => {
  const base = product.sizes?.length ? product.sizes.find(s => s.name === sheet.size)?.price ?? 0 : product.price
  const extras = getExtrasFor(product).filter(e => sheet.extras.includes(e.id)).reduce((a, e) => a + e.price, 0)
  return Math.round((base + extras) * 100) / 100
}

const productSheet = (sheet) => {
  const product = findProduct(sheet.value, getMenu())
  if (!product || product.soldOut) return null
  const extras = getExtrasFor(product)
  const total = productUnitPrice(sheet, product) * sheet.quantity
  return {
    title: `<span aria-hidden="true">${escapeHTML(product.icon ?? "")}</span> ${escapeHTML(product.name)}`,
    body: `
      ${product.description ? `<p class="m-sheet__sub">${escapeHTML(product.description)}</p>` : ""}
      ${product.sizes?.length ? `
        <fieldset class="m-group">
          <legend>${optionLabel(product)}</legend>
          <div class="m-options" role="radiogroup" aria-label="${optionLabel(product)}">
            ${product.sizes.map(s => `
              <button type="button" class="m-option" role="radio" aria-checked="${s.name === sheet.size}" data-action="pick-size" data-size="${escapeHTML(s.name)}">
                <span>${escapeHTML(s.name)}</span><b>${formatPrice(s.price)}</b>
              </button>`).join("")}
          </div>
        </fieldset>` : ""}
      ${extras.length ? `
        <fieldset class="m-group">
          <legend>Extras</legend>
          <div class="m-extras">
            ${extras.map(e => `
              <button type="button" class="m-extra" aria-pressed="${sheet.extras.includes(e.id)}" data-action="toggle-extra" data-extra="${escapeHTML(e.id)}">
                <span>${escapeHTML(e.name)}</span><small>+${formatPrice(e.price)}</small>
              </button>`).join("")}
          </div>
        </fieldset>` : ""}
      <div class="field m-note">
        <label for="product-note">Nota para cocina</label>
        <input id="product-note" type="text" maxlength="80" autocomplete="off" placeholder="sin cebolla, bien cocida" value="${escapeHTML(sheet.note)}">
        <div class="m-quicknotes" role="group" aria-label="Notas rápidas">
          ${QUICK_NOTES.map(n => `<button type="button" class="chip" data-action="quick-note" data-note="${escapeHTML(n)}">${escapeHTML(n)}</button>`).join("")}
        </div>
      </div>
      <div class="m-qty-row">
        <span>Cantidad</span>
        ${stepperHTML(sheet.quantity, "product-qty", product.name)}
      </div>`,
    foot: `<button type="button" class="btn btn--accent btn--big m-add" data-action="add-product">Agregar · ${formatPrice(total)}</button>`
  }
}

const stepperHTML = (quantity, action, name, line = "") => `
  <div class="m-stepper">
    <button type="button" class="m-stepper__btn" data-action="${action}" data-delta="-1" ${line ? `data-line="${escapeHTML(line)}"` : ""} aria-label="Quitar uno${name ? ` de ${escapeHTML(name)}` : ""}">−</button>
    <output aria-live="polite">${Number(quantity)}</output>
    <button type="button" class="m-stepper__btn" data-action="${action}" data-delta="1" ${line ? `data-line="${escapeHTML(line)}"` : ""} aria-label="Agregar uno${name ? ` de ${escapeHTML(name)}` : ""}">+</button>
  </div>`

// --- Pedido en curso ---
const cartSheet = (sheet) => {
  const draft = getDraft()
  const t = findTable(draft.mesa)
  const lines = draftLines()
  const total = lines.reduce((a, l) => a + l.lineTotal, 0)
  const askName = t && (t.status === "libre" || !t.customer)
  return {
    title: `Pedido · ${escapeHTML(tableName(t) || "sin mesa")}`,
    body: lines.length ? `
      <ul class="m-cart">
        ${lines.map(l => `
          <li class="m-cart__line">
            <div class="m-cart__info">
              <span class="m-cart__name">${escapeHTML(l.name)}${l.size ? ` <small>(${escapeHTML(l.size)})</small>` : ""}</span>
              ${l.extras.length ? `<small class="m-items__extra">+ ${l.extras.map(e => escapeHTML(e.name)).join(", ")}</small>` : ""}
              ${l.note ? `<small class="m-items__note">📝 ${escapeHTML(l.note)}</small>` : ""}
              <small class="m-cart__station">${l.station === "barra" ? "🥤 Va a barra" : "🍕 Va a cocina"} · ${formatPrice(l.unitPrice)} c/u</small>
            </div>
            <div class="m-cart__side">
              ${stepperHTML(l.quantity, "line-qty", l.name, l.key)}
              <span class="m-cart__total">${formatPrice(l.lineTotal)}</span>
              <button type="button" class="m-cart__remove" data-action="remove-line" data-line="${escapeHTML(l.key)}" aria-label="Quitar ${escapeHTML(l.name)}">Quitar</button>
            </div>
          </li>`).join("")}
      </ul>
      ${askName ? `
        <div class="field">
          <label for="cart-customer">Nombre del cliente (opcional)</label>
          <input id="cart-customer" type="text" maxlength="60" autocomplete="off" placeholder="Ej.: Carlos" value="${escapeHTML(draft.customer)}">
        </div>` : ""}
      <div class="m-total"><span>Total de este pedido</span><strong>${formatPrice(total)}</strong></div>`
      : `<p class="empty">El pedido está vacío. Toca un producto de la carta para agregarlo.</p>`,
    foot: lines.length ? `
      <button type="button" class="btn btn--accent btn--big m-send" data-action="send-order" ${sheet.sending ? "disabled" : ""}>
        ${sheet.sending ? "Enviando…" : `🔥 Enviar a cocina · ${escapeHTML(tableName(t))}`}
      </button>
      <button type="button" class="btn btn--danger" data-action="clear-cart" ${sheet.sending ? "disabled" : ""}>Vaciar</button>`
      : `<button type="button" class="btn btn--big" data-action="close-sheet">Volver a la carta</button>`
  }
}

// --- Salir ---
const logoutSheet = () => ({
  title: "¿Salir de tu sesión?",
  body: `<p class="m-sheet__sub">Tus mesas siguen abiertas y el pedido sin enviar queda guardado para cuando vuelvas a entrar.</p>`,
  foot: `
    <button type="button" class="btn btn--danger btn--big" data-action="confirm-logout">Salir</button>
    <button type="button" class="btn btn--big" data-action="close-sheet">Cancelar</button>`
})

// ========================
// MESAS
// ========================

const tileHTML = (t) => {
  const mine = isMine(t)
  const reservation = t.status === "libre" ? reservationFor(t.n) : null
  const soon = isSoon(reservation)
  const progress = t.status !== "libre" ? tableProgress(t) : null
  const ready = mine && progress?.key === "listo"

  let kind, state, meta = "", extra = ""
  if (t.status === "libre") {
    kind = soon ? "reservada" : "libre"
    state = soon ? `📅 Reservada ${escapeHTML(formatHour(reservation.time))}` : "○ Libre"
    if (reservation && !soon) extra = `<span class="m-tile__later">📅 ${escapeHTML(formatHour(reservation.time))}</span>`
  } else if (!mine) {
    kind = "other"
    state = `Ocupada · ${escapeHTML(t.waiter?.name ?? "otro")}`
  } else {
    kind = t.status === "cuenta" ? "cuenta" : "mine"
    state = t.status === "cuenta" ? "🧾 Pide cuenta" : `● Tuya${t.customer ? ` · ${escapeHTML(t.customer)}` : ""}`
    meta = `<span class="m-tile__meta">⏱ ${escapeHTML(shortElapsed(t.openedAt))} · <b>${formatPrice(t.total)}</b></span>`
    extra = `<span class="m-tile__progress m-tile__progress--${progress.key}">${progress.text}</span>`
    if (t.status === "cuenta" && t.customer) state += ` · ${escapeHTML(t.customer)}`
  }
  const label = [tableName(t), `${t.seats} ${t.seats === 1 ? "puesto" : "puestos"}`,
    state.replace(/<[^>]+>/g, "").replace(/[○●🧾📅]\s?/gu, ""),
    mine && t.status !== "libre" ? `abierta ${formatElapsed(t.openedAt ?? new Date().toISOString())}, total ${formatPrice(t.total)}` : "",
    ready ? "listo para servir" : ""].filter(Boolean).join(", ")

  return `
    <button type="button" class="m-tile m-tile--${kind}${ready ? " is-ready" : ""}${t.bar ? " m-tile--bar" : ""}"
            data-action="open-table" data-table="${t.n}" aria-label="${escapeHTML(label)}">
      <span class="m-tile__top">
        <span class="m-tile__n">${escapeHTML(t.label)}</span>
        <span class="m-tile__seats" aria-hidden="true">👥 ${t.seats}</span>
      </span>
      <span class="m-tile__state">${state}</span>
      ${meta}${extra}
    </button>`
}

const renderMesas = () => {
  const tables = state.tables
  const mine = tables.filter(t => isMine(t) && t.status !== "libre")
  if (!state.floor) state.floor = mine.length ? (mine[0].floor ?? floors[0].id) : floors[0].id
  const onFloor = tables.filter(t => t.floor === state.floor)
  const regular = onFloor.filter(t => !t.bar)
  const bar = onFloor.filter(t => t.bar)

  $("#view-mesas").innerHTML = `
    <h2 class="sr-only">Mesas</h2>
    ${mine.length ? `
      <div class="m-mine">
        <h3 class="m-label">Tus mesas (${mine.length})</h3>
        <ul class="m-mine__list">
          ${mine.map(t => {
            const p = tableProgress(t)
            return `
              <li><button type="button" class="m-mine__item${p.key === "listo" ? " is-ready" : ""}${t.status === "cuenta" ? " is-bill" : ""}" data-action="open-table" data-table="${t.n}">
                <span class="m-mine__name">${escapeHTML(tableName(t))}${t.customer ? ` <small>${escapeHTML(t.customer)}</small>` : ""}</span>
                <span class="m-mine__state">${t.status === "cuenta" ? "🧾 Pide cuenta" : p.text}</span>
                <span class="m-mine__total">${formatPrice(t.total)}</span>
              </button></li>`
          }).join("")}
        </ul>
      </div>` : `<p class="m-hint">No tienes mesas abiertas. Toca una mesa libre para empezar.</p>`}

    <div class="m-floors" role="group" aria-label="Piso">
      ${floors.map(f => {
        const busy = tables.filter(t => t.floor === f.id && t.status !== "libre").length
        const total = tables.filter(t => t.floor === f.id).length
        return `<button type="button" class="m-floor" data-action="floor" data-floor="${f.id}" aria-pressed="${f.id === state.floor}">
          ${escapeHTML(f.name)} <small>${busy}/${total} ocupadas</small></button>`
      }).join("")}
    </div>

    <div class="m-tiles">${regular.map(tileHTML).join("")}</div>
    ${bar.length ? `<h3 class="m-label">Barra</h3><div class="m-tiles m-tiles--bar">${bar.map(tileHTML).join("")}</div>` : ""}

    <ul class="m-legend" aria-label="Leyenda">
      <li><i class="m-dot m-dot--libre"></i>Libre</li>
      <li><i class="m-dot m-dot--mine"></i>Tuya</li>
      <li><i class="m-dot m-dot--other"></i>Otro mesero</li>
      <li><i class="m-dot m-dot--cuenta"></i>Pide cuenta</li>
      <li><i class="m-dot m-dot--reservada"></i>Reservada</li>
    </ul>`
}

// ========================
// PEDIR
// ========================

const categoryChips = (menu) => {
  const chips = [{ id: "todo", name: "Todo" }]
  if (menu.some(p => p.recommended)) chips.push({ id: "recomendados", name: "⭐ Favoritos" })
  menuCategories.forEach(c => {
    if (c.id !== "recomendados" && menu.some(p => p.category === c.id)) chips.push({ id: c.id, name: c.name })
  })
  return chips
}

const renderPedir = () => {
  const view = $("#view-pedir")
  const draft = getDraft()
  const t = findTable(draft.mesa)
  if (!t) {
    view.innerHTML = tablePickerHTML()
    return
  }
  const menu = getMenu()
  if (!categoryChips(menu).some(c => c.id === state.category)) state.category = "todo"
  view.innerHTML = `
    <h2 class="sr-only">Pedir</h2>
    <div class="m-pedir-head">
      <div class="m-for">
        <span>Pidiendo para <b>${escapeHTML(tableName(t))}</b>${(draft.customer || t.customer) ? ` <small>· ${escapeHTML(draft.customer || t.customer)}</small>` : ""}</span>
        <button type="button" class="m-link" data-action="change-table">cambiar</button>
      </div>
      <label for="menu-search" class="sr-only">Buscar en la carta</label>
      <input id="menu-search" class="m-search" type="search" placeholder="🔎 Buscar: pepperoni, cerveza…" autocomplete="off" value="${escapeHTML(state.search)}">
      <div class="m-cats" role="group" aria-label="Categorías">
        ${categoryChips(menu).map(c => `<button type="button" class="chip" data-action="category" data-cat="${escapeHTML(c.id)}" aria-pressed="${c.id === state.category}">${escapeHTML(c.name)}</button>`).join("")}
      </div>
    </div>
    <div id="menu-list"></div>`
  renderMenuList()
}

const tablePickerHTML = () => {
  const tables = state.tables
  const chip = (t) => {
    const reservation = t.status === "libre" ? reservationFor(t.n) : null
    const sub = t.status === "libre"
      ? (isSoon(reservation) ? `📅 ${formatHour(reservation.time)}` : floors.find(f => f.id === t.floor)?.name ?? "")
      : isMine(t) ? (t.customer || "Tuya") : `de ${t.waiter?.name ?? "otro"}`
    return `<button type="button" class="m-pick m-pick--${t.status === "libre" ? "libre" : isMine(t) ? "mine" : "other"}" data-action="pick-table" data-table="${t.n}">
      <b>${escapeHTML(tableName(t))}</b><small>${escapeHTML(sub)}</small></button>`
  }
  const groups = [
    ["Tus mesas", tables.filter(t => isMine(t) && t.status !== "libre")],
    ["Libres", tables.filter(t => t.status === "libre")],
    ["De otros meseros", tables.filter(t => t.status !== "libre" && !isMine(t))]
  ].filter(([, list]) => list.length)
  return `
    <div class="m-picker">
      <h2 class="m-title">¿Para qué mesa?</h2>
      <p class="m-hint">Elige la mesa y luego los productos.</p>
      ${groups.map(([name, list]) => `
        <h3 class="m-label">${name}</h3>
        <div class="m-picks">${list.map(chip).join("")}</div>`).join("")}
    </div>`
}

const productRowHTML = (p, inCart) => {
  const simple = !p.sizes?.length && !getExtrasFor(p).length
  const qty = inCart[p.value] ?? 0
  return `
    <li>
      <button type="button" class="m-prod${p.soldOut ? " is-soldout" : ""}" data-action="product" data-value="${escapeHTML(p.value)}"
              ${p.soldOut ? "disabled" : ""} aria-label="${escapeHTML(`${p.name}, ${p.soldOut ? "agotado" : `${p.sizes?.length ? "desde " : ""}${formatPrice(fromPrice(p))}`}${simple && !p.soldOut ? ", toca para agregar 1" : ""}`)}">
        <span class="m-prod__icon" aria-hidden="true">${escapeHTML(p.icon ?? "🍽")}</span>
        <span class="m-prod__body">
          <span class="m-prod__name">${escapeHTML(p.name)}</span>
          <span class="m-prod__desc">${escapeHTML(p.description ?? "")}</span>
        </span>
        <span class="m-prod__price">${p.soldOut ? `<span class="m-soldout">Agotado</span>` : `${p.sizes?.length ? "<small>desde</small> " : ""}${formatPrice(fromPrice(p))}`}</span>
        <span class="m-prod__qty" data-qty="${escapeHTML(p.value)}" ${qty ? "" : "hidden"} aria-hidden="true">${qty}</span>
        ${p.soldOut ? "" : `<span class="m-prod__add" aria-hidden="true">${simple ? "+1" : "+"}</span>`}
      </button>
    </li>`
}

const renderMenuList = () => {
  const list = $("#menu-list")
  if (!list) return
  const menu = getMenu()
  const inCart = {}
  draftLines().forEach(l => { inCart[l.value] = (inCart[l.value] ?? 0) + l.quantity })
  const query = normalize(state.search)
  let html = ""
  if (query) {
    const words = query.split(/\s+/)
    const found = menu.filter(p => {
      const text = normalize(`${p.name} ${p.description ?? ""} ${menuCategories.find(c => c.id === p.category)?.name ?? ""}`)
      return words.every(w => text.includes(w))
    })
    html = found.length
      ? `<ul class="m-prods">${found.map(p => productRowHTML(p, inCart)).join("")}</ul>`
      : `<p class="empty">No hay nada con “${escapeHTML(state.search)}”.</p>`
  } else if (state.category === "recomendados") {
    html = `<ul class="m-prods">${menu.filter(p => p.recommended).map(p => productRowHTML(p, inCart)).join("")}</ul>`
  } else {
    const cats = menuCategories.filter(c => c.id !== "recomendados" && (state.category === "todo" || c.id === state.category))
    html = cats.map(c => {
      const items = menu.filter(p => p.category === c.id)
      if (!items.length) return ""
      return `<h3 class="m-label m-label--cat">${escapeHTML(c.icon ?? "")} ${escapeHTML(c.name)}</h3>
        <ul class="m-prods">${items.map(p => productRowHTML(p, inCart)).join("")}</ul>`
    }).join("")
  }
  list.innerHTML = html
}

const renderCartBar = () => {
  const bar = $("#cartbar")
  const draft = getDraft()
  const lines = draft.mesa ? draftLines() : []
  const units = countUnits(lines)
  const show = state.view === "pedir" && units > 0 && Boolean(findTable(draft.mesa))
  bar.hidden = !show
  document.body.classList.toggle("has-cartbar", show)
  if (!show) return
  const total = lines.reduce((a, l) => a + l.lineTotal, 0)
  bar.innerHTML = `
    <button type="button" class="m-cartbar__btn" data-action="open-cart">
      <span class="m-cartbar__count">${plural(units, "producto", "productos")} · ${formatPrice(total)}</span>
      <span class="m-cartbar__cta">Ver pedido →</span>
    </button>`
}

// Animación "+1" sobre la fila del producto
const bumpRow = (value, text = "+1") => {
  const row = $(`.m-prod[data-value="${CSS.escape(value)}"]`)
  if (!row) return
  const qty = draftLines().filter(l => l.value === value).reduce((a, l) => a + l.quantity, 0)
  const badge = $(".m-prod__qty", row)
  if (badge) { badge.textContent = qty; badge.hidden = !qty }
  if (reducedMotion) return
  const fly = document.createElement("span")
  fly.className = "m-fly"
  fly.setAttribute("aria-hidden", "true")
  fly.textContent = text
  row.appendChild(fly)
  fly.addEventListener("animationend", () => fly.remove())
}

// ========================
// RESERVAS (solo lectura, sin teléfonos)
// ========================

const renderReservas = () => {
  const all = getReservations()
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = isoDay(i)
    const list = all.filter(r => r.date === date)
    return { i, date, list, active: list.filter(r => ACTIVE_RESERVATION.includes(r.status) || r.status === "llego").length }
  })
  const day = days[state.resDay] ?? days[0]
  const list = [...day.list].sort((a, b) => minutesOf(a.time) - minutesOf(b.time))
  const people = list.filter(r => r.status !== "cancelada" && r.status !== "novino").reduce((a, r) => a + (Number(r.people) || 0), 0)

  $("#view-reservas").innerHTML = `
    <h2 class="m-title">Reservas</h2>
    <p class="m-hint">Solo lectura. Las gestiona la caja.</p>
    <div class="m-days" role="group" aria-label="Día">
      ${days.map(d => `
        <button type="button" class="m-day" data-action="res-day" data-day="${d.i}" aria-pressed="${d.i === state.resDay}">
          <span>${escapeHTML(dayLabel(d.i))}</span><b>${d.active}</b>
        </button>`).join("")}
    </div>
    ${list.length ? `
      <p class="m-res-summary">${plural(list.length, "reserva", "reservas")} · ${plural(people, "persona", "personas")}</p>
      <ul class="m-res">
        ${list.map(r => `
          <li class="m-res__item m-res__item--${escapeHTML(r.status)}">
            <span class="m-res__time">${escapeHTML(formatHour(r.time))}</span>
            <div class="m-res__info">
              <span class="m-res__name">${escapeHTML(r.name)}</span>
              <span class="m-res__meta">👥 ${Number(r.people) || "?"} · ${r.mesa ? `Mesa ${escapeHTML(r.mesa)}` : "Sin mesa asignada"}</span>
              ${r.note ? `<span class="m-res__note">${escapeHTML(r.note)}</span>` : ""}
            </div>
            <span class="m-res__status">${escapeHTML(RESERVATION_STATUS[r.status] ?? r.status)}</span>
          </li>`).join("")}
      </ul>` : `<p class="empty">No hay reservas para ${day.i === 0 ? "hoy" : day.i === 1 ? "mañana" : "este día"}.</p>`}`
}

// ========================
// PESTAÑAS Y REFRESCO
// ========================

const renderBadges = () => {
  const readyTables = state.tables.filter(t => isMine(t) && t.orders.some(o => o.status === "listo")).length
  const units = getDraft().mesa ? countUnits(draftLines()) : 0
  const today = isoDay(0)
  const resToday = getReservations().filter(r => r.date === today && ACTIVE_RESERVATION.includes(r.status)).length
  const set = (id, n, label) => {
    const el = $(id)
    el.hidden = !n
    el.textContent = n
    el.setAttribute("aria-label", label)
  }
  set("#badge-mesas", readyTables, `${readyTables} con platos listos`)
  set("#badge-pedir", units, `${units} sin enviar`)
  set("#badge-reservas", resToday, `${resToday} hoy`)
}

const renderView = () => {
  if (state.view === "mesas") renderMesas()
  else if (state.view === "pedir") renderPedir()
  else renderReservas()
}

const showView = (view) => {
  state.view = view
  ;["mesas", "pedir", "reservas"].forEach(v => {
    $(`#view-${v}`).hidden = v !== view
    const tab = $(`#tab-${v}`)
    if (v === view) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current")
  })
  renderView()
  renderCartBar()
  window.scrollTo({ top: 0, behavior: "instant" })
}

// Refresco completo (cambios de otras pestañas o propios)
const refresh = ({ keepPedir = false } = {}) => {
  if (!state.waiter) return
  state.tables = getTables()
  detectReady()
  renderBadges()
  if (state.view === "pedir" && keepPedir && $("#menu-list")) renderMenuList()
  else renderView()
  renderCartBar()
  if (state.sheet && ["table", "free", "cart"].includes(state.sheet.type)) rerenderSheet()
}

// ========================
// ACCIONES
// ========================

const goOrderFor = (n, customer) => {
  const draft = getDraft()
  const changes = { mesa: n }
  if (customer !== undefined) changes.customer = customer
  else if (draft.mesa !== n) changes.customer = ""
  updateDraft(() => changes)
  state.search = ""
  state.category = "todo"
  closeSheet()
  showView("pedir")
  renderBadges()
}

const openProduct = (value) => {
  const product = findProduct(value, getMenu())
  if (!product || product.soldOut) return toast("Ese producto está agotado.")
  if (!product.sizes?.length && !getExtrasFor(product).length) {
    updateDraft(d => ({ items: addToCart(d.items, { value, quantity: 1 }) }))
    bumpRow(value)
    renderCartBar()
    renderBadges()
    return
  }
  const sizes = product.sizes ?? []
  const preferred = defaultSize(product) ?? sizes[0]
  openSheet({ type: "product", value, size: preferred?.name ?? null, extras: [], note: "", quantity: 1, focus: "[role=radio][aria-checked=true], .m-extra, #product-note" })
}

const addProduct = () => {
  const s = state.sheet
  const note = $("#product-note")?.value ?? s.note
  updateDraft(d => ({ items: addToCart(d.items, { value: s.value, size: s.size, extras: s.extras, note, quantity: s.quantity }) }))
  const product = findProduct(s.value, getMenu())
  closeSheet()
  bumpRow(s.value, `+${s.quantity}`)
  renderCartBar()
  renderBadges()
  toast(`Agregado: ${s.quantity}× ${product?.name ?? ""}${s.size ? ` ${s.size}` : ""}`)
}

const sendOrder = async () => {
  const sheet = state.sheet
  if (!sheet || sheet.sending) return
  const draft = getDraft()
  const t = findTable(draft.mesa)
  const customer = $("#cart-customer")?.value.trim() ?? draft.customer
  if (!t) return toast("Elige una mesa primero.")
  sheet.sending = true
  rerenderSheet()
  try {
    await submitOrder({
      source: "mesero", type: "mesa", mesa: t.n, waiterId: state.waiter.id,
      name: customer || draft.customer || "", items: draft.items
    }, { delay: true })
    saveDraft({ mesa: null, customer: "", items: [] })
    closeSheet()
    toast(`Enviado a cocina · ${tableName(t)}`)
    state.floor = t.floor
    state.tables = getTables()
    prevStatuses = null
    detectReady()
    showView("mesas")
    renderBadges()
  } catch (error) {
    sheet.sending = false
    if (state.sheet === sheet) rerenderSheet()
    toast(error.message || "No se pudo enviar. Intenta de nuevo.")
  }
}

const markServed = (id) => {
  advanceOrder(id)
  state.ready = state.ready.filter(r => r.id !== id)
  toast("Marcado como servido ✓")
  refresh({ keepPedir: true })
}

const actions = {
  "close-sheet": () => closeSheet(),
  "open-table": (el) => {
    const t = findTable(el.dataset.table)
    if (!t) return
    openSheet(t.status === "libre"
      ? { type: "free", n: t.n, focus: "#open-customer" }
      : { type: "table", n: t.n })
  },
  "floor": (el) => { state.floor = el.dataset.floor; renderMesas() },
  "open-and-order": (el) => goOrderFor(Number(el.dataset.table), $("#open-customer")?.value.trim() ?? ""),
  "add-to-table": (el) => goOrderFor(Number(el.dataset.table)),
  "request-bill": (el) => {
    requestBill(Number(el.dataset.table), true)
    toast("Cuenta pedida · la caja ya la ve")
    refresh({ keepPedir: true })
  },
  "undo-bill": (el) => {
    requestBill(Number(el.dataset.table), false)
    toast("Listo, se deshizo")
    refresh({ keepPedir: true })
  },
  "served": (el) => markServed(el.dataset.order),
  "dismiss-ready": (el) => {
    state.ready = state.ready.filter(r => r.id !== el.dataset.order)
    renderReadyStack()
  },
  "change-table": () => {
    updateDraft(() => ({ mesa: null }))
    renderPedir()
    renderCartBar()
  },
  "pick-table": (el) => {
    const t = findTable(el.dataset.table)
    if (t?.status === "libre") openSheet({ type: "free", n: t.n, focus: "#open-customer" })
    else goOrderFor(Number(el.dataset.table))
  },
  "category": (el) => {
    state.category = el.dataset.cat
    state.search = ""
    const search = $("#menu-search")
    if (search) search.value = ""
    document.querySelectorAll(".m-cats .chip").forEach(c => c.setAttribute("aria-pressed", String(c === el)))
    el.scrollIntoView({ block: "nearest", inline: "center", behavior: reducedMotion ? "instant" : "smooth" })
    renderMenuList()
    const head = $(".m-pedir-head")
    if (head && window.scrollY > head.offsetTop) window.scrollTo({ top: head.offsetTop, behavior: "instant" })
  },
  "product": (el) => openProduct(el.dataset.value),
  "pick-size": (el) => {
    state.sheet.size = el.dataset.size
    state.sheet.note = $("#product-note")?.value ?? state.sheet.note
    rerenderSheet()
  },
  "toggle-extra": (el) => {
    const s = state.sheet
    const id = el.dataset.extra
    s.extras = s.extras.includes(id) ? s.extras.filter(e => e !== id) : [...s.extras, id]
    s.note = $("#product-note")?.value ?? s.note
    rerenderSheet()
  },
  "quick-note": (el) => {
    const input = $("#product-note")
    const current = input.value.trim()
    const note = el.dataset.note.toLowerCase()
    if (normalize(current).includes(normalize(note))) return
    input.value = (current ? `${current}, ${note}` : el.dataset.note).slice(0, 80)
    state.sheet.note = input.value
  },
  "product-qty": (el) => {
    const s = state.sheet
    s.quantity = Math.max(1, Math.min(30, s.quantity + Number(el.dataset.delta)))
    s.note = $("#product-note")?.value ?? s.note
    rerenderSheet()
  },
  "add-product": () => addProduct(),
  "open-cart": () => openSheet({ type: "cart" }),
  "line-qty": (el) => {
    updateDraft(d => ({ items: changeQuantity(priceLinesToCart(d.items), el.dataset.line, Number(el.dataset.delta)) }))
    afterCartChange()
  },
  "remove-line": (el) => {
    updateDraft(d => ({ items: removeFromCart(priceLinesToCart(d.items), el.dataset.line) }))
    afterCartChange()
  },
  "clear-cart": () => {
    updateDraft(() => ({ items: [] }))
    afterCartChange()
    toast("Pedido vaciado")
  },
  "send-order": () => sendOrder(),
  "res-day": (el) => { state.resDay = Number(el.dataset.day) || 0; renderReservas() },
  "confirm-logout": () => logout()
}

// Las líneas guardadas pueden traer datos viejos; se normalizan antes de editarlas
const priceLinesToCart = (items) => priceLines(items).map(l => ({
  value: l.value, size: l.size, extras: l.extras.map(e => e.id), note: l.note, quantity: l.quantity
}))

const afterCartChange = () => {
  if (state.sheet?.type === "cart") rerenderSheet()
  renderMenuList()
  renderCartBar()
  renderBadges()
}

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]")
  if (!el || el.disabled) return
  actions[el.dataset.action]?.(el)
})

// Guardar lo que se escribe en las hojas
document.addEventListener("input", (event) => {
  const { id, value } = event.target
  if (id === "menu-search") { state.search = value; renderMenuList() }
  else if (id === "product-note" && state.sheet) state.sheet.note = value
  else if (id === "cart-customer") updateDraft(() => ({ customer: value.trim().slice(0, 60) }))
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !sheetLayer.hidden) { event.preventDefault(); closeSheet() }
  if (event.key === "Enter" && event.target.id === "product-note") addProduct()
  if (event.key === "Enter" && event.target.id === "open-customer") $("[data-action=open-and-order]")?.click()
})

// ========================
// SESIÓN
// ========================

const pin = $("#pin")

const showLogin = () => {
  state.waiter = null
  $("#app").hidden = true
  $("#login").hidden = false
  document.body.classList.remove("is-logged")
  pin.value = ""
  $("#login-error").textContent = ""
  pin.focus({ preventScroll: true })
}

const startSession = (waiter) => {
  state.waiter = waiter
  state.floor = null
  state.ready = []
  prevStatuses = null
  $("#waiter-name").textContent = waiter.name
  $("#login").hidden = true
  $("#app").hidden = false
  document.body.classList.add("is-logged")
  state.tables = getTables()
  detectReady()
  renderBadges()
  showView(getDraft().items.length && getDraft().mesa ? "pedir" : "mesas")
}

const tryLogin = () => {
  const code = pin.value
  if (code.length < 4) return
  const waiter = waiters.find(w => w.code === code)
  if (!waiter) {
    $("#login-error").textContent = "Código incorrecto. Prueba otra vez."
    const box = $(".m-login")
    box.classList.remove("is-shaking")
    void box.offsetWidth
    box.classList.add("is-shaking")
    navigator.vibrate?.(120)
    pin.value = ""
    return
  }
  saveData(SESSION_KEY, { waiterId: waiter.id, at: new Date().toISOString() })
  startSession(waiter)
}

const logout = () => {
  closeSheet()
  removeData(SESSION_KEY)
  $("#ready-stack").innerHTML = ""
  showLogin()
}

$(".m-keypad").addEventListener("click", (event) => {
  const key = event.target.closest("[data-key]")?.dataset.key
  if (!key) return
  $("#login-error").textContent = ""
  if (key === "back") pin.value = pin.value.slice(0, -1)
  else if (key === "clear") pin.value = ""
  else if (pin.value.length < 4) pin.value += key
  tryLogin()
})

pin.addEventListener("input", () => {
  pin.value = pin.value.replace(/\D/g, "").slice(0, 4)
  $("#login-error").textContent = ""
  tryLogin()
})

$("#logout").addEventListener("click", () => openSheet({ type: "logout", focus: "[data-action=close-sheet].btn" }))

$("#sound-toggle").addEventListener("click", () => {
  soundOn = !soundOn
  saveData(SOUND_KEY, soundOn)
  if (soundOn) { unlockAudio(); chime() }
  renderSoundToggle()
  toast(soundOn ? "🔔 Sonido de avisos activado" : "🔕 Sonido de avisos desactivado")
})

// El navegador exige un toque antes de reproducir sonido
document.addEventListener("pointerdown", () => { if (soundOn) unlockAudio() }, { once: true })

document.querySelectorAll(".m-tab").forEach(tab =>
  tab.addEventListener("click", () => showView(tab.dataset.view)))

// ========================
// INICIO
// ========================

seedDemo()
initSeason({ snow: false })

// Alto real del encabezado, para que la barra "Pidiendo para…" quede pegada debajo
const header = $(".m-header")
new ResizeObserver(() => document.documentElement.style.setProperty("--m-header-h", `${header.offsetHeight}px`)).observe(header)
mountSeasonToggle($("#season-slot"))
renderSoundToggle()

const session = getData(SESSION_KEY)
const sessionWaiter = waiters.find(w => w.id === session?.waiterId)
if (sessionWaiter) startSession(sessionWaiter)
else showLogin()

// Cambios desde otras pestañas (cocina, caja, otro mesero)
subscribe(() => refresh({ keepPedir: true }))

// Si otra pestaña cierra o abre la sesión del mesero
window.addEventListener("storage", (event) => {
  if (event.key !== SESSION_KEY && event.key !== null) return
  const s = getData(SESSION_KEY)
  const w = waiters.find(x => x.id === s?.waiterId)
  if (!w && state.waiter) showLogin()
  else if (w && w.id !== state.waiter?.id) startSession(w)
})

// Tiempos "hace X min" y reservas próximas
setInterval(() => {
  if (!state.waiter) return
  state.tables = getTables()
  if (state.view === "mesas") renderMesas()
  if (state.sheet?.type === "table") rerenderSheet()
}, 30000)
