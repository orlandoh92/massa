// caja.js
// Caja (PC fijo en recepción): pedidos web por estado, cobro de mesas,
// reservas del día, confirmación de pago (con sellos) y tickets/comandas de 80 mm.
// DEMO: lee y escribe con api.js (simulado con localStorage).

import { business, menuItems, pizzaExtras, isPizza, fulfillmentTypes, stampCard } from "../data/data.js"
import { formatPrice, formatOrderNumber, formatTime, formatElapsed, escapeHTML } from "../core/format.js"
import {
  getOrders, getOrder, submitOrder, subscribe, seedDemo, getSettings,
  confirmPayment, advanceOrder, cancelOrder, statusLabel,
  getTables, closeTable, getReservations, updateReservation, RESERVATION_STATUS, getStamps
} from "../core/api.js"
import { initSeason, mountSeasonToggle } from "../core/theme.js"

seedDemo()
initSeason({ snow: false })
mountSeasonToggle(document.getElementById("demo-banner"))

// ========================
// HELPERS
// ========================

const $ = (id) => document.getElementById(id)
const isToday = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString()
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const paymentName = (id) => business.paymentMethods.find(m => m.id === id)?.name ?? "Sin indicar"
const isWeb = (o) => o.type === "delivery" || o.type === "pickup"
const hour12 = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`
}
const bolivares = (usd) => {
  const rate = Number(getSettings().exchangeRate) || 0
  return rate ? `Bs ${(usd * rate).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""
}

// "2× Pepperoni" + "Tradicional · + Borde · ✎ sin cebolla"
const itemDetail = (item) => [
  item.size,
  item.extras?.length ? "+ " + item.extras.map(e => e.name).join(", ") : "",
  item.note ? "✎ " + item.note : ""
].filter(Boolean).join(" · ")

const itemsHTML = (items) => `
  <ul class="order-card__items">
    ${items.map(item => `
      <li><b>${Number(item.quantity)}×</b> ${escapeHTML(item.name)}
        ${itemDetail(item) ? `<small class="order-card__detail">${escapeHTML(itemDetail(item))}</small>` : ""}
      </li>`).join("")}
  </ul>`

const STATION_LABEL = { pendiente: "en espera", preparacion: "preparando", listo: "listo ✓" }
const stationsHTML = (o) => Object.entries(o.stations ?? {})
  .filter(([, state]) => state)
  .map(([station, state]) => `<span class="badge badge--station badge--${state}">${station === "barra" ? "🍹 Barra" : "🍳 Cocina"}: ${STATION_LABEL[state] ?? state}</span>`)
  .join("")

// ========================
// TOAST & SOUND
// ========================

const toast = $("toast")
let toastTimer = null
const showToast = (message) => {
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, 4500)
}

let audioContext = null
const soundToggle = $("sound-toggle")

const playChime = () => {
  if (audioContext?.state !== "running") return
  ;[880, 1175, 1568].forEach((frequency, i) => {
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const start = audioContext.currentTime + i * 0.18
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4)
    oscillator.connect(gain).connect(audioContext.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.45)
  })
}

// Los navegadores solo permiten sonido después de un clic
soundToggle.addEventListener("click", async () => {
  if (audioContext?.state === "running") await audioContext.suspend()
  else { audioContext ??= new AudioContext(); await audioContext.resume(); playChime() }
  const on = audioContext.state === "running"
  soundToggle.setAttribute("aria-pressed", String(on))
  soundToggle.textContent = on ? "🔔 Sonido activado" : "🔕 Activar sonido"
})

// ========================
// PEDIDOS WEB (columnas)
// ========================

const COLUMNS = [
  { id: "nuevo", title: "Nuevos", hint: "Revisa el pago y confírmalo", statuses: ["nuevo"], empty: "Sin pedidos nuevos." },
  { id: "preparacion", title: "En cocina", hint: "La cocina los está preparando", statuses: ["preparacion"], empty: "Nada en el horno." },
  { id: "listo", title: "Listos", hint: "Para entregar o despachar", statuses: ["listo"], empty: "Nada esperando." },
  { id: "encamino", title: "En camino", hint: "Delivery en la calle", statuses: ["encamino"], empty: "Ningún delivery en la calle." },
  { id: "cerrados", title: "Completados hoy", statuses: ["entregado", "cancelado"], empty: "Aún no hay pedidos cerrados.", limit: 10 }
]

const nextActionLabel = (o) => ({
  listo: o.type === "delivery" ? "🛵 Salió con el delivery" : "🥡 Entregado al cliente",
  encamino: "✓ Entregado"
})[o.status]

const paymentHTML = (o) => {
  if (o.status === "cancelado") return `<span class="badge badge--cancelled">Cancelado</span>`
  const paid = o.paymentStatus === "confirmado"
  const proof = o.paymentRef ? ` · Ref ${escapeHTML(o.paymentRef)}` : o.cashPhoto ? " · 📸 foto del billete" : ""
  return `<span class="badge ${paid ? "badge--paid" : "badge--pending"}">${paid ? "Pagado" : "Por confirmar"} · ${escapeHTML(paymentName(o.paymentMethod))}${proof}</span>`
}

const stampHTML = (o) => {
  if (o.stampUsed) return `<p class="order-card__stamp">🎁 Usa su cena gratis (−${formatPrice(o.stampDiscount)})</p>`
  if (!o.stampKey || o.paymentStatus === "confirmado") return ""
  const stamps = getStamps(o.stampKey)
  const adds = o.total >= stampCard.minOrder
  return `<p class="order-card__stamp">🎟 ${stamps?.count ?? 0}/${stampCard.goal} sellos${adds ? " · este pedido suma 1 al confirmar el pago" : ""}</p>`
}

const webCardHTML = (o) => {
  const type = fulfillmentTypes[o.type]
  const active = !["entregado", "cancelado"].includes(o.status)
  const paid = o.paymentStatus === "confirmado"
  const where = o.type === "delivery"
    ? `<p class="order-card__where">📍 ${escapeHTML(o.address)}${o.reference ? `<br><small>Ref.: ${escapeHTML(o.reference)}</small>` : ""}${o.mapLink ? ` · <a href="${escapeHTML(o.mapLink)}" target="_blank" rel="noopener">Ver mapa</a>` : ""}</p>`
    : `<p class="order-card__where">🕒 Retira: <strong>${escapeHTML(o.pickupTime || "Lo antes posible")}</strong></p>`

  return `
    <article class="order-card order-card--${escapeHTML(o.status)}" data-id="${escapeHTML(o.id)}">
      <div class="order-card__head">
        <span class="order-card__number">${formatOrderNumber(o.number)}</span>
        <span class="order-card__time" data-created="${escapeHTML(o.createdAt)}">${formatTime(o.createdAt)} · ${formatElapsed(o.createdAt)}</span>
      </div>
      <div class="order-card__badges">
        <span class="badge badge--${escapeHTML(o.type)}">${type.icon} ${type.name}</span>
        ${paymentHTML(o)}
        ${o.printed ? `<span class="badge" title="Ticket impreso">🖨</span>` : ""}
      </div>
      ${o.status === "preparacion" ? `<div class="order-card__badges">${stationsHTML(o)}</div>` : ""}
      <p class="order-card__customer"><strong>${escapeHTML(o.customer.name)}</strong> ·
        <a href="tel:${escapeHTML(o.customer.phone)}">${escapeHTML(o.customer.phone)}</a></p>
      ${where}
      ${itemsHTML(o.items)}
      ${o.notes ? `<p class="order-card__notes">📝 ${escapeHTML(o.notes)}</p>` : ""}
      ${stampHTML(o)}
      <p class="order-card__total">
        ${o.deliveryFee || o.packaging ? `<small>Productos ${formatPrice(o.subtotal)}${o.deliveryFee ? ` + delivery ${formatPrice(o.deliveryFee)}` : ""}${o.packaging ? ` + empaque ${formatPrice(o.packaging)}` : ""}</small>` : ""}
        Total <strong>${formatPrice(o.total)}</strong>${bolivares(o.total) ? `<small>${bolivares(o.total)}</small>` : ""}
      </p>
      <div class="order-card__actions">
        ${active && !paid ? `<button type="button" data-action="pay" class="btn btn--pay">💵 Confirmar pago</button>` : ""}
        ${nextActionLabel(o) ? `<button type="button" data-action="advance" class="btn btn--accent">${nextActionLabel(o)}</button>` : ""}
        <button type="button" data-action="ticket" class="btn">🧾 Imprimir</button>
        ${active && o.status === "nuevo" ? `<button type="button" data-action="cancel" class="btn btn--ghost">Cancelar</button>` : ""}
      </div>
    </article>`
}

const renderBoard = (orders) => {
  const web = orders.filter(isWeb)
  $("view-pedidos").innerHTML = COLUMNS.map(column => {
    let items = web.filter(o => column.statuses.includes(o.status))
    items = column.limit
      ? items.filter(o => isToday(o.updatedAt ?? o.createdAt))
          .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt)).slice(0, column.limit)
      : items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return `
      <section class="board__column board__column--${column.id}" aria-labelledby="col-${column.id}">
        <h2 id="col-${column.id}">${column.title} <span class="board__count">${items.length}</span></h2>
        ${column.hint ? `<p class="board__hint">${column.hint}</p>` : ""}
        <div class="board__list">
          ${items.length ? items.map(webCardHTML).join("") : `<p class="board__empty">${column.empty}</p>`}
        </div>
      </section>`
  }).join("")
}

// ========================
// MESAS
// ========================

const renderTables = () => {
  const open = getTables().filter(t => t.status !== "libre")
    .sort((a, b) => (b.status === "cuenta") - (a.status === "cuenta") || (a.openedAt ?? "").localeCompare(b.openedAt ?? ""))
  $("badge-mesas").hidden = !open.some(t => t.status === "cuenta")
  $("badge-mesas").textContent = open.filter(t => t.status === "cuenta").length

  $("view-mesas").innerHTML = `
    <h2 class="panel-section-title">Mesas abiertas · ${open.length}</h2>
    ${open.length ? `<div class="tables-grid">${open.map(t => {
      const items = t.orders.flatMap(o => o.items)
      const pending = t.orders.filter(o => !["entregado", "cancelado"].includes(o.status))
      return `
        <article class="order-card table-card ${t.status === "cuenta" ? "table-card--bill" : ""}" data-mesa="${t.n}">
          <div class="order-card__head">
            <span class="order-card__number">${t.bar ? "Barra " : "Mesa "}${escapeHTML(t.label)}</span>
            <span class="order-card__time">${t.openedAt ? `${formatTime(t.openedAt)} · ${formatElapsed(t.openedAt)}` : ""}</span>
          </div>
          <div class="order-card__badges">
            ${t.status === "cuenta" ? `<span class="badge badge--pending">🧾 Pidió la cuenta</span>` : `<span class="badge badge--mesa">🍽 Comiendo</span>`}
            ${t.waiter ? `<span class="badge">🧑‍🍳 ${escapeHTML(t.waiter.name)}</span>` : ""}
            ${pending.length ? `<span class="badge badge--station badge--preparacion">${pending.length} pedido${pending.length === 1 ? "" : "s"} en curso</span>` : ""}
          </div>
          ${t.customer ? `<p class="order-card__customer"><strong>${escapeHTML(t.customer)}</strong></p>` : ""}
          ${itemsHTML(items)}
          <p class="order-card__total">Total <strong>${formatPrice(t.total)}</strong>${bolivares(t.total) ? `<small>${bolivares(t.total)}</small>` : ""}</p>
          <div class="order-card__actions">
            <button type="button" class="btn btn--pay" data-table-action="charge">💵 Cobrar</button>
            <button type="button" class="btn" data-table-action="ticket">🧾 Cuenta</button>
          </div>
        </article>`
    }).join("")}</div>` : `<p class="empty">No hay mesas abiertas. Cuando un mesero envíe un pedido, la mesa aparece aquí.</p>`}`
}

// ========================
// RESERVAS DE HOY
// ========================

const renderReservations = () => {
  const today = getReservations().filter(r => r.date === todayISO()).sort((a, b) => a.time.localeCompare(b.time))
  const active = today.filter(r => r.status === "pendiente" || r.status === "confirmada")
  $("badge-reservas").hidden = !active.length
  $("badge-reservas").textContent = active.length
  const people = active.reduce((a, r) => a + r.people, 0)

  $("view-reservas").innerHTML = `
    <h2 class="panel-section-title">Reservas de hoy · ${active.length} activas · ${people} personas</h2>
    ${today.length ? `<div class="card"><table class="data-table">
      <thead><tr><th>Hora</th><th>Nombre</th><th>Personas</th><th>Mesa</th><th>Nota</th><th>Estado</th><th><span class="sr-only">Acciones</span></th></tr></thead>
      <tbody>${today.map(r => `
        <tr class="${r.status === "cancelada" || r.status === "novino" ? "is-off" : ""}" data-res="${escapeHTML(r.id)}">
          <td><strong>${hour12(r.time)}</strong></td>
          <td>${escapeHTML(r.name)}<br><small><a href="tel:${escapeHTML(r.phone)}">${escapeHTML(r.phone)}</a></small></td>
          <td>${Number(r.people)}</td>
          <td>${r.mesa ? `Mesa ${Number(r.mesa)}` : "—"}</td>
          <td>${escapeHTML(r.note) || "—"}</td>
          <td>${RESERVATION_STATUS[r.status] ?? escapeHTML(r.status)}</td>
          <td class="res-actions">
            ${r.status === "pendiente" ? `<button type="button" class="btn" data-res-status="confirmada">Confirmar</button>` : ""}
            ${r.status === "pendiente" || r.status === "confirmada" ? `<button type="button" class="btn btn--pay" data-res-status="llego">Llegó</button><button type="button" class="btn btn--ghost" data-res-status="novino">No vino</button>` : ""}
          </td>
        </tr>`).join("")}</tbody></table></div>` : `<p class="empty">No hay reservas para hoy.</p>`}`
}

// ========================
// RENDER GENERAL
// ========================

const renderStats = (orders) => {
  const tables = getTables().filter(t => t.status !== "libre")
  const activeWeb = orders.filter(o => isWeb(o) && !["entregado", "cancelado"].includes(o.status))
  const toCharge = activeWeb.filter(o => o.paymentStatus !== "confirmado").reduce((a, o) => a + o.total, 0)
    + tables.reduce((a, t) => a + t.total, 0)
  const charged = orders.filter(o => o.paymentStatus === "confirmado" && o.status !== "cancelado" && isToday(o.paidAt ?? o.createdAt))
    .reduce((a, o) => a + o.total, 0)

  $("stat-active").textContent = activeWeb.length + tables.length
  $("stat-pending").textContent = formatPrice(toCharge)
  $("stat-total").textContent = formatPrice(charged)

  const fresh = orders.filter(o => isWeb(o) && o.status === "nuevo").length
  $("badge-pedidos").hidden = !fresh
  $("badge-pedidos").textContent = fresh
  document.title = fresh ? `(${fresh}) Caja · Massa` : "Caja · Massa"
}

const render = () => {
  const orders = getOrders()
  renderBoard(orders)
  renderTables()
  renderReservations()
  renderStats(orders)
}

// ========================
// TABS
// ========================

const tabs = [...document.querySelectorAll(".panel-tabs [role='tab']")]
const selectTab = (tab, { focus = false } = {}) => {
  tabs.forEach(t => {
    const on = t === tab
    t.setAttribute("aria-selected", String(on))
    t.tabIndex = on ? 0 : -1
    $(t.getAttribute("aria-controls")).hidden = !on
  })
  if (focus) tab.focus()
  sessionStorage.setItem("caja-tab", tab.id)
}
tabs.forEach(tab => tab.addEventListener("click", () => selectTab(tab)))
document.querySelector(".panel-tabs").addEventListener("keydown", (e) => {
  const i = tabs.indexOf(document.activeElement)
  const target = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length }[e.key]
  if (i === -1 || target === undefined) return
  e.preventDefault()
  selectTab(tabs[target], { focus: true })
})
const savedTab = $(sessionStorage.getItem("caja-tab") ?? "")
if (savedTab) selectTab(savedTab)

// ========================
// ACCIONES
// ========================

$("view-pedidos").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]")
  const card = e.target.closest(".order-card")
  if (!button || !card) return
  const o = getOrder(card.dataset.id)
  if (!o) return

  const actions = {
    pay: () => {
      confirmPayment(o.id)
      const stamps = o.stampKey ? getStamps(o.stampKey) : null
      showToast(`Pago de ${formatOrderNumber(o.number)} confirmado${stamps ? ` · ${stamps.count}/${stampCard.goal} sellos` : ""}`)
    },
    advance: () => {
      if (o.paymentStatus !== "confirmado" && !confirm(`El pago de ${formatOrderNumber(o.number)} no está confirmado. ¿Continuar igualmente?`)) return
      advanceOrder(o.id)
    },
    cancel: () => { if (confirm(`¿Cancelar el pedido ${formatOrderNumber(o.number)}?`)) cancelOrder(o.id) },
    ticket: () => openTicket({ order: o })
  }
  actions[button.dataset.action]?.()
  render()
})

$("view-mesas").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-table-action]")
  const card = e.target.closest("[data-mesa]")
  if (!button || !card) return
  const table = getTables().find(t => t.n === Number(card.dataset.mesa))
  if (!table) return
  if (button.dataset.tableAction === "charge") openCharge(table)
  else openTicket({ table })
})

$("view-reservas").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-res-status]")
  const row = e.target.closest("[data-res]")
  if (!button || !row) return
  updateReservation(row.dataset.res, { status: button.dataset.resStatus })
  render()
})

// ========================
// COBRAR MESA
// ========================

const chargeDialog = $("charge-dialog")
let chargeTable = null

const openCharge = (table) => {
  chargeTable = table.n
  $("charge-title").textContent = `Cobrar ${table.bar ? "barra" : "mesa"} ${table.label}`
  $("charge-body").innerHTML = `
    ${itemsHTML(table.orders.flatMap(o => o.items))}
    <p class="order-card__total">Total <strong>${formatPrice(table.total)}</strong>${bolivares(table.total) ? `<small>${bolivares(table.total)}</small>` : ""}</p>
    <div class="field">
      <label for="charge-method">Forma de pago</label>
      <select id="charge-method">${business.paymentMethods.map(m => `<option value="${m.id}">${m.name}</option>`).join("")}<option value="punto">Punto de venta</option></select>
    </div>
    ${table.orders.some(o => !["entregado", "cancelado", "listo"].includes(o.status)) ? `<p class="order-card__notes">⚠ Hay pedidos de esta mesa que todavía no salen de la cocina.</p>` : ""}`
  chargeDialog.showModal()
}

$("charge-confirm").addEventListener("click", () => {
  if (chargeTable == null) return
  closeTable(chargeTable, { method: $("charge-method").value })
  showToast(`Mesa ${chargeTable} cobrada y cerrada`)
  chargeDialog.close()
  render()
})
$("charge-cancel").addEventListener("click", () => chargeDialog.close())

// ========================
// TICKET Y COMANDA (80 mm)
// ========================

const ticketDialog = $("ticket-dialog")
let ticketSource = null
let ticketKind = "ticket"

const ticketItemsHTML = (items, { prices }) => items.map(item => `
  <div class="ticket__row"><span>${Number(item.quantity)} x ${escapeHTML(item.name)}</span>${prices ? `<span>${Number(item.lineTotal).toFixed(2)}</span>` : ""}</div>
  ${itemDetail(item) ? `<p class="ticket__detail">${escapeHTML(itemDetail(item))}</p>` : ""}`).join("")

const ticketHTML = ({ order, table }, kind) => {
  const isComanda = kind === "comanda"
  const items = order ? order.items : table.orders.flatMap(o => o.items)
  const shown = isComanda ? items.filter(i => i.station !== "barra") : items
  const date = new Date().toLocaleString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
  const header = order
    ? `<p class="ticket__big">PEDIDO ${formatOrderNumber(order.number)}</p><p class="ticket__big">${escapeHTML(fulfillmentTypes[order.type].name.toUpperCase())}</p>`
    : `<p class="ticket__big">${table.bar ? "BARRA" : "MESA"} ${escapeHTML(table.label)}</p>${table.waiter ? `<p>Mesero: ${escapeHTML(table.waiter.name)}</p>` : ""}`

  if (isComanda) {
    return `
      <p class="ticket__center ticket__big">COMANDA · COCINA</p><hr>
      ${header}<p>${date}</p><hr>
      ${shown.length ? ticketItemsHTML(shown, { prices: false }) : "<p>(Solo bebidas: va a la barra)</p>"}
      ${order?.notes ? `<hr><p class="ticket__big">NOTAS:</p><p>${escapeHTML(order.notes)}</p>` : ""}`
  }

  const total = order ? order.total : table.total
  return `
    <div class="ticket__center"><img class="ticket__logo" src="assets/img/massa-logo-640.png" alt="Massa"><p>${escapeHTML(business.slogan)}</p></div><hr>
    ${header}<p>${date}</p>
    ${order ? `<hr><p>Cliente: ${escapeHTML(order.customer.name)}</p><p>Tel.: ${escapeHTML(order.customer.phone)}</p>
      ${order.type === "delivery" ? `<p>Dir.: ${escapeHTML(order.address)}</p>${order.reference ? `<p>Ref.: ${escapeHTML(order.reference)}</p>` : ""}` : `<p>Retira: ${escapeHTML(order.pickupTime || "Lo antes posible")}</p>`}` : ""}
    <hr>${ticketItemsHTML(items, { prices: true })}<hr>
    ${order?.deliveryFee ? `<div class="ticket__row"><span>Delivery</span><span>${order.deliveryFee.toFixed(2)}</span></div>` : ""}
    ${order?.packaging ? `<div class="ticket__row"><span>Empaque</span><span>${order.packaging.toFixed(2)}</span></div>` : ""}
    ${order?.stampDiscount ? `<div class="ticket__row"><span>Cena gratis (sellos)</span><span>-${order.stampDiscount.toFixed(2)}</span></div>` : ""}
    <div class="ticket__row ticket__big"><span>TOTAL</span><span>${formatPrice(total)}</span></div>
    ${bolivares(total) ? `<p class="ticket__center">${bolivares(total)}</p>` : ""}
    ${order ? `<p>Pago: ${escapeHTML(paymentName(order.paymentMethod))} (${order.paymentStatus === "confirmado" ? "CONFIRMADO" : "PENDIENTE"})</p>` : ""}
    ${order?.notes ? `<hr><p class="ticket__big">NOTAS:</p><p>${escapeHTML(order.notes)}</p>` : ""}
    <hr><p class="ticket__center">¡Gracias por elegir Massa! 🍕</p>
    <p class="ticket__center">${escapeHTML(business.instagram)} · ${escapeHTML(business.whatsapp)}</p>
    <p class="ticket__center">Orden interna · No es factura fiscal</p>
    <p class="ticket__center">*** DEMO ***</p>`
}

const renderTicketPreview = () => {
  const order = ticketSource.order ? getOrder(ticketSource.order.id) : null
  const table = ticketSource.table ? getTables().find(t => t.n === ticketSource.table.n) ?? ticketSource.table : null
  $("ticket-preview").innerHTML = ticketHTML({ order, table }, ticketKind)
  document.querySelectorAll("[data-ticket-kind]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.ticketKind === ticketKind)))
}

const openTicket = (source) => {
  ticketSource = source
  ticketKind = "ticket"
  renderTicketPreview()
  ticketDialog.showModal()
}

document.querySelectorAll("[data-ticket-kind]").forEach(button => button.addEventListener("click", () => {
  ticketKind = button.dataset.ticketKind
  renderTicketPreview()
}))

$("ticket-close").addEventListener("click", () => ticketDialog.close())
$("ticket-print").addEventListener("click", () => {
  $("print-area").innerHTML = $("ticket-preview").innerHTML
  ticketDialog.close()
  window.print()
})

// ========================
// PEDIDO DE PRUEBA
// ========================

const SAMPLE = [
  { name: "María Pérez", phone: "0414-5551234", address: "Av. 23 de Enero, Res. Los Samanes, apto 4B", reference: "Frente a la plaza" },
  { name: "José Rodríguez", phone: "0424-5559876", address: "Calle 30 entre avenidas 33 y 34, casa 12", reference: "Portón negro" },
  { name: "Andreína Gómez", phone: "0412-5554433", address: "Urb. Villa Araure, calle 5", reference: "" },
  { name: "Cliente con sellos", phone: "0414-1234567", address: "Av. Los Pioneros, edificio Massa", reference: "" }
]
const pick = (list) => list[Math.floor(Math.random() * list.length)]

$("test-order").addEventListener("click", async (e) => {
  const button = e.currentTarget
  const pizzas = menuItems.filter(p => isPizza(p))
  const drinks = menuItems.filter(p => p.category === "bebidas")
  const pizza = pick(pizzas)
  const drink = pick(drinks)
  const items = [
    { value: pizza.value, size: pick(pizza.sizes).name, extras: Math.random() < 0.4 ? [pick(pizzaExtras).id] : [], note: pick(["", "", "bien cocida", "sin cebolla"]), quantity: 1 + Math.floor(Math.random() * 2) },
    { value: drink.value, size: drink.sizes ? pick(drink.sizes).name : null, extras: [], note: "", quantity: 1 }
  ]
  const who = pick(SAMPLE)
  const type = Math.random() < 0.6 ? "delivery" : "pickup"
  const method = pick(business.paymentMethods.filter(m => !m.needsCashPhoto))
  button.disabled = true
  try {
    await submitOrder({ items, ...who, type, pickupTime: "Lo antes posible", paymentMethod: method.id, paymentRef: method.needsRef ? String(1000 + Math.floor(Math.random() * 9000)) : "" })
    handleChange()
  } catch (error) {
    showToast(error.message)
  } finally {
    button.disabled = false
  }
})

// ========================
// TIEMPO REAL
// ========================

let knownIds = new Set(getOrders().map(o => o.id))

const handleChange = () => {
  const orders = getOrders()
  const fresh = orders.filter(o => !knownIds.has(o.id))
  knownIds = new Set(orders.map(o => o.id))
  render()
  if (!fresh.length) return
  playChime()
  showToast(fresh.map(o => o.type === "mesa" ? `🍽 Mesa ${o.mesa} envió un pedido` : `🔔 Nuevo pedido ${formatOrderNumber(o.number)}`).join(" · "))
  fresh.forEach(o => document.querySelector(`[data-id="${CSS.escape(o.id)}"]`)?.classList.add("is-fresh"))
}

subscribe((name) => {
  if (["orders", "tables", "reservations", "settings", "all"].includes(name)) handleChange()
})
document.addEventListener("seasonchange", render)

// Reloj y tiempos transcurridos
const tick = () => {
  $("panel-clock").textContent = new Date().toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" })
  document.querySelectorAll("[data-created]").forEach(el => {
    el.textContent = `${formatTime(el.dataset.created)} · ${formatElapsed(el.dataset.created)}`
  })
}

render()
tick()
setInterval(tick, 30000)
