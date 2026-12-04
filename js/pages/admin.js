// admin.js
// Panel del encargado (/admin): resumen del día, carta (precios, agotados y recomendados),
// historial de pedidos, reservas, sellos y reseñas, y ajustes (tema de temporada, costos, promos).
// Todo se guarda con api.js; las otras pestañas abiertas (página, meseros, caja) se actualizan solas.

import {
  getSettings, updateSettings, getActiveSeason, getMenu, getOrders, getReservations,
  updateReservation, createReservation, RESERVATION_STATUS, getAllStamps, adjustStamps,
  stampKey, getReviews, statusLabel, subscribe, seedDemo, getTables
} from "../core/api.js"
import {
  menuItems, menuCategories, seasonalItems, waiters, tables, business, stampCard, fulfillmentTypes
} from "../data/data.js"
import { formatPrice, formatOrderNumber, formatTime, formatElapsed, escapeHTML } from "../core/format.js"
import { initSeason, applySeason, mountSeasonToggle } from "../core/theme.js"

const PIN = "0000"
const SESSION_KEY = "demo-admin-ok"
const TAB_KEY = "demo-admin-tab"
const TABS = ["resumen", "carta", "pedidos", "reservas", "clientes", "ajustes"]

const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
const esc = escapeHTML
const money = formatPrice
const round2 = (n) => Math.round(n * 100) / 100

// ========================
// FECHAS
// ========================

const isoDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d }
const isToday = (iso) => isoDay(new Date(iso)) === isoDay()
const fromIsoDay = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d) }
const dayLabel = (day) => {
  const today = isoDay()
  if (day === today) return "Hoy"
  if (day === isoDay(addDays(new Date(), 1))) return "Mañana"
  return fromIsoDay(day).toLocaleDateString("es-VE", { weekday: "short", day: "numeric" })
}
const longDate = (date = new Date()) =>
  date.toLocaleDateString("es-VE", { weekday: "long", day: "numeric", month: "long" })
// "hace 5 min" hoy; "ayer" / "hace 3 días" / fecha si es más viejo
const ago = (iso) => {
  const days = Math.round((fromIsoDay(isoDay()) - fromIsoDay(isoDay(new Date(iso)))) / 864e5)
  if (days <= 0) return formatElapsed(iso)
  if (days === 1) return "ayer"
  if (days < 7) return `hace ${days} días`
  return new Date(iso).toLocaleDateString("es-VE", { day: "numeric", month: "short" })
}
const shortDateTime = (iso) => {
  const d = new Date(iso)
  return isToday(iso) ? formatTime(iso) : `${d.toLocaleDateString("es-VE", { day: "numeric", month: "short" })} ${formatTime(iso)}`
}

// ========================
// AYUDANTES DE PRESENTACIÓN
// ========================

const methodName = (id) => business.paymentMethods.find(m => m.id === id)?.name ?? null
const typeInfo = (type) => fulfillmentTypes[type] ?? { name: type, icon: "" }
const typeBadge = (type) => {
  const cls = { delivery: "badge--delivery", pickup: "badge--pickup", mesa: "badge--local" }[type] ?? ""
  return `<span class="badge ${cls}">${typeInfo(type).icon} ${esc(typeInfo(type).name)}</span>`
}
const statusBadge = (order) => {
  const cls = order.status === "cancelado" ? "badge--cancelled"
    : order.status === "entregado" ? "badge--paid"
    : order.status === "listo" || order.status === "encamino" ? "badge--delivery" : "badge--pending"
  return `<span class="badge ${cls}">${esc(statusLabel(order.status, order.type))}</span>`
}
const payBadge = (order) => {
  if (order.status === "cancelado") return `<span class="admin-muted">—</span>`
  const name = methodName(order.paymentMethod) ?? (order.type === "mesa" ? "En caja" : "Sin definir")
  return order.paymentStatus === "confirmado"
    ? `<span class="badge badge--paid">✓ ${esc(name)}</span>`
    : `<span class="badge badge--pending">🕓 ${esc(name)}</span>`
}
const tableLabel = (t) => t.bar ? `Barra ${t.label}` : `Mesa ${t.n}`
const formatKey = (key) => {
  if (/^\d{11}$/.test(key)) return `${key.slice(0, 4)}-${key.slice(4, 7)}.${key.slice(7, 9)}.${key.slice(9)}`
  if (/^[VE]\d+$/.test(key)) return `${key[0]}-${Number(key.slice(1)).toLocaleString("es-VE")}`
  return key
}
const stars = (n) => `<span class="admin-stars" role="img" aria-label="${n} de 5 estrellas">${"★".repeat(n)}<span aria-hidden="true">${"★".repeat(5 - n)}</span></span>`
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// ========================
// AVISO "GUARDADO ✓"
// ========================

const toast = $("#toast")
let toastTimer = null
const showToast = (message) => {
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, 2200)
}
const saved = (what = "") => showToast(what ? `Guardado ✓ ${what}` : "Guardado ✓")

// ========================
// DATOS DEL DÍA
// ========================

const todayOrders = () => getOrders().filter(o => isToday(o.createdAt) && o.status !== "cancelado")

const renderHeaderStats = () => {
  const orders = todayOrders()
  const sales = orders.reduce((a, o) => a + o.total, 0)
  const pending = orders.filter(o => o.paymentStatus !== "confirmado").reduce((a, o) => a + o.total, 0)
  $("#stat-sales").textContent = money(sales)
  $("#stat-orders").textContent = String(orders.length)
  $("#stat-pending").textContent = money(pending)
}

// ========================
// RESUMEN
// ========================

const barChart = (rows, { format = (v) => v, label = "" } = {}) => {
  if (!rows.length) return `<p class="empty">Todavía no hay datos de hoy.</p>`
  const max = Math.max(...rows.map(r => r.value), 1)
  return `<ul class="bar-chart" aria-label="${esc(label)}">${rows.map(r => `
    <li class="bar-chart__row">
      <span class="bar-chart__label">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ""}</span>
      <span class="bar-chart__track" aria-hidden="true"><span class="bar-chart__fill" style="width:${(r.value / max * 100).toFixed(1)}%"></span></span>
      <span class="bar-chart__value">${esc(format(r.value))}</span>
    </li>`).join("")}</ul>`
}

const renderResumen = () => {
  const orders = todayOrders()
  const allToday = getOrders().filter(o => isToday(o.createdAt))
  const cancelled = allToday.length - orders.length
  const sales = round2(orders.reduce((a, o) => a + o.total, 0))
  const paid = round2(orders.filter(o => o.paymentStatus === "confirmado").reduce((a, o) => a + o.total, 0))
  const pendingOrders = orders.filter(o => o.paymentStatus !== "confirmado")
  const pendingTotal = round2(pendingOrders.reduce((a, o) => a + o.total, 0))
  const avgTicket = orders.length ? sales / orders.length : 0
  const stampEligible = orders.filter(o => o.total >= stampCard.minOrder).length
  const webCount = orders.filter(o => o.source === "web").length

  const reviews = getReviews()
  const avgStars = reviews.length ? reviews.reduce((a, r) => a + r.stars, 0) / reviews.length : 0

  const cooked = orders.filter(o => o.times?.ready)
    .map(o => (new Date(o.times.ready) - new Date(o.createdAt)) / 60000)
    .filter(m => m > 0 && m < 240)
  const avgCook = cooked.length ? Math.round(cooked.reduce((a, m) => a + m, 0) / cooked.length) : null
  const inKitchen = orders.filter(o => o.status === "nuevo" || o.status === "preparacion").length

  // Por canal
  const channels = Object.entries(fulfillmentTypes).map(([id, t]) => {
    const list = orders.filter(o => o.type === id)
    return { label: `${t.icon} ${t.name}`, value: round2(list.reduce((a, o) => a + o.total, 0)), note: plural(list.length, "pedido", "pedidos") }
  })

  // Por forma de pago
  const byMethod = new Map()
  orders.forEach(o => {
    const name = methodName(o.paymentMethod) ?? (o.paymentStatus === "confirmado" ? "Cobrado en caja" : "Por definir (mesa)")
    const row = byMethod.get(name) ?? { label: name, value: 0, count: 0 }
    row.value = round2(row.value + o.total); row.count++
    byMethod.set(name, row)
  })
  const methods = [...byMethod.values()].sort((a, b) => b.value - a.value)
    .map(r => ({ ...r, note: plural(r.count, "pedido", "pedidos") }))

  // Top 5 productos
  const products = new Map()
  orders.forEach(o => o.items.forEach(item => {
    const row = products.get(item.value) ?? { label: `${item.icon ?? ""} ${item.name}`.trim(), value: 0, sales: 0 }
    row.value += item.quantity; row.sales = round2(row.sales + item.lineTotal)
    products.set(item.value, row)
  }))
  const top = [...products.values()].sort((a, b) => b.value - a.value || b.sales - a.sales).slice(0, 5)
    .map(r => ({ ...r, note: money(r.sales) }))

  // Ventas por hora
  const now = new Date()
  const hourTotals = new Map()
  orders.forEach(o => {
    const h = new Date(o.createdAt).getHours()
    hourTotals.set(h, round2((hourTotals.get(h) ?? 0) + o.total))
  })
  const hours = [...hourTotals.keys()]
  const start = Math.min(11, ...hours)
  const end = Math.min(23, Math.max(start + 5, now.getHours() >= start ? now.getHours() : start, ...hours))
  const hourRows = []
  for (let h = start; h <= end; h++) hourRows.push({ h, value: hourTotals.get(h) ?? 0 })
  const hourMax = Math.max(...hourRows.map(r => r.value), 1)
  const peak = hourRows.reduce((best, r) => r.value > best.value ? r : best, { h: null, value: 0 })

  // Pendientes
  const openTables = getTables().filter(t => t.status !== "libre")
  const reservationsToday = getReservations()
    .filter(r => r.date === isoDay() && r.status !== "cancelada")
    .sort((a, b) => a.time.localeCompare(b.time))

  $("#resumen-date").textContent = longDate()
  $("#resumen-body").innerHTML = `
    <dl class="admin-kpis">
      <div class="card kpi">
        <dt>Ventas del día</dt>
        <dd>${money(sales)}</dd>
        <small>${money(paid)} cobrado · ${money(pendingTotal)} por cobrar</small>
      </div>
      <div class="card kpi">
        <dt>Pedidos</dt>
        <dd>${orders.length}</dd>
        <small>${webCount} por la web · ${orders.length - webCount} de meseros${cancelled ? ` · ${cancelled} cancelado${cancelled === 1 ? "" : "s"}` : ""}</small>
      </div>
      <div class="card kpi">
        <dt>Ticket promedio</dt>
        <dd>${money(avgTicket)}</dd>
        <small>${stampEligible} de ${orders.length} llegan a ${money(stampCard.minOrder)} (suman sello)</small>
      </div>
      <div class="card kpi">
        <dt>Reseñas promedio</dt>
        <dd>${reviews.length ? `${avgStars.toFixed(1)} <span class="admin-kpi-star" aria-hidden="true">★</span>` : "—"}</dd>
        <small>${reviews.length ? `${plural(reviews.length, "reseña", "reseñas")} · ${reviews.filter(r => r.stars === 5).length} de 5 ★` : "Aún no hay reseñas"}</small>
      </div>
      <div class="card kpi">
        <dt>Tiempo de cocina</dt>
        <dd>${avgCook === null ? "—" : `${avgCook} min`}</dd>
        <small>Promedio de pedido a listo${inKitchen ? ` · ${inKitchen} en cocina ahora` : ""}</small>
      </div>
    </dl>

    <div class="admin-resumen-row">
      <section class="card" aria-labelledby="h-hours">
        <div class="admin-card-head">
          <h3 id="h-hours">Ventas por hora</h3>
          <small class="admin-muted">${peak.h === null ? "Sin ventas todavía" : `Hora pico: ${peak.h}:00 (${money(peak.value)})`}</small>
        </div>
        <ol class="hour-chart" aria-label="Ventas por hora">
          ${hourRows.map(r => `
            <li class="hour-chart__col${r.h === now.getHours() ? " is-now" : ""}">
              <span class="hour-chart__value">${r.value ? money(r.value).replace(".00", "") : ""}</span>
              <span class="hour-chart__bar" style="height:${(r.value / hourMax * 100).toFixed(1)}%" aria-hidden="true"></span>
              <span class="hour-chart__label">${r.h}h</span>
              <span class="visually-hidden">: ${money(r.value)}</span>
            </li>`).join("")}
        </ol>
      </section>

      <section class="card admin-pending" aria-labelledby="h-pending">
        <h3 id="h-pending">Pendiente ahora</h3>
        <ul>
          <li>
            <span class="admin-pending__n${pendingOrders.length ? " is-alert" : ""}">${pendingOrders.length}</span>
            <div>
              <strong>Pagos por confirmar</strong>
              <small>${pendingOrders.length ? `${money(pendingTotal)} · ${pendingOrders.slice(0, 3).map(o => formatOrderNumber(o.number)).join(", ")}${pendingOrders.length > 3 ? "…" : ""}` : "Todo cobrado 👌"}</small>
            </div>
            <button type="button" class="btn btn--ghost" data-goto="pedidos" data-status="porcobrar">Ver</button>
          </li>
          <li>
            <span class="admin-pending__n">${openTables.length}</span>
            <div>
              <strong>Mesas abiertas</strong>
              <small>${openTables.length ? openTables.map(t => `${esc(tableLabel(t))}${t.waiter ? ` (${esc(t.waiter.name)})` : ""}${t.status === "cuenta" ? " · pide la cuenta" : ""}`).join(" · ") : "Ninguna"}</small>
            </div>
          </li>
          <li>
            <span class="admin-pending__n">${reservationsToday.length}</span>
            <div>
              <strong>Reservas de hoy</strong>
              <small>${reservationsToday.length ? reservationsToday.slice(0, 3).map(r => `${esc(r.time)} ${esc(r.name)} (${r.people})`).join(" · ") : "Ninguna"}</small>
            </div>
            <button type="button" class="btn btn--ghost" data-goto="reservas">Ver</button>
          </li>
        </ul>
      </section>
    </div>

    <div class="grid-3 admin-resumen-row">
      <section class="card" aria-labelledby="h-channel">
        <h3 id="h-channel">Por canal</h3>
        ${barChart(orders.length ? channels : [], { format: money, label: "Ventas por canal" })}
      </section>
      <section class="card" aria-labelledby="h-method">
        <h3 id="h-method">Por forma de pago</h3>
        ${barChart(methods, { format: money, label: "Ventas por forma de pago" })}
      </section>
      <section class="card" aria-labelledby="h-top">
        <h3 id="h-top">Top 5 productos</h3>
        ${barChart(top, { format: (v) => `${v} u.`, label: "Productos más vendidos por unidades" })}
      </section>
    </div>`
}

// ========================
// CARTA
// ========================

const cartaFilter = { text: "", soldOut: false, recommended: false }
const normalize = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
const baseProduct = (id) => [...menuItems, ...Object.values(seasonalItems).flat()].find(p => p.value === id)

const renderCarta = () => {
  const menu = getMenu()
  const categories = menuCategories.filter(c => c.id !== "recomendados")
  $("#carta-list").innerHTML = categories.map(cat => {
    const items = menu.filter(i => i.category === cat.id)
    if (!items.length) return ""
    return `
      <section class="card admin-cat" data-cat="${esc(cat.id)}" aria-labelledby="cat-${esc(cat.id)}">
        <h3 id="cat-${esc(cat.id)}">${esc(cat.icon)} ${esc(cat.name)} <small class="admin-muted">(${items.length})</small></h3>
        <table class="data-table admin-carta">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col">Precio</th>
              <th scope="col" class="center">Recomendado</th>
              <th scope="col" class="center">Agotado</th>
            </tr>
          </thead>
          <tbody>${items.map(cartaRow).join("")}</tbody>
        </table>
      </section>`
  }).join("")
  applyCartaFilter()
}

const cartaRow = (item) => {
  const base = baseProduct(item.value)
  const id = esc(item.value)
  const prices = item.sizes?.length
    ? item.sizes.map(s => {
        const original = base?.sizes?.find(b => b.name === s.name)?.price
        return priceField(item, `${id}--${esc(s.name)}`, s.price, original, s.name)
      }).join("")
    : priceField(item, id, item.price, base?.price, null)
  return `
    <tr data-id="${id}" data-search="${esc(normalize(`${item.name} ${item.description ?? ""}`))}" class="${item.soldOut ? "is-off" : ""}">
      <th scope="row"><div class="admin-carta__name">
        <span class="admin-carta__icon" aria-hidden="true">${esc(item.icon)}</span>
        <span>
          ${esc(item.name)}
          ${item.seasonal ? `<span class="badge badge--season">🎄 Temporada</span>` : ""}
          ${item.soldOut ? `<span class="badge badge--cancelled">Agotado</span>` : ""}
        </span>
      </div></th>
      <td><div class="admin-prices">${prices}</div></td>
      <td class="center">
        <input type="checkbox" class="switch" role="switch" id="rec-${id}" data-action="recommended" ${item.recommended ? "checked" : ""}
          aria-label="Recomendado: ${esc(item.name)}">
      </td>
      <td class="center">
        <input type="checkbox" class="switch switch--danger" role="switch" id="out-${id}" data-action="soldout" ${item.soldOut ? "checked" : ""}
          aria-label="Agotado: ${esc(item.name)}">
      </td>
    </tr>`
}

const priceField = (item, fieldId, price, original, size) => {
  const changed = original !== undefined && Number(original) !== Number(price)
  return `
    <div class="admin-price${changed ? " is-changed" : ""}">
      <label for="price-${fieldId}" ${size ? "" : `class="visually-hidden"`}>${size ? esc(size) : "Precio"}<span class="visually-hidden"> de ${esc(item.name)} en dólares</span></label>
      <span class="admin-price__input">
        <span aria-hidden="true">$</span>
        <input type="number" id="price-${fieldId}" min="0" step="0.5" inputmode="decimal" value="${Number(price)}"
          data-action="price" data-id="${esc(item.value)}" ${size ? `data-size="${esc(size)}"` : ""}>
      </span>
      ${changed ? `<small>Antes ${money(original)}</small>` : ""}
    </div>`
}

const applyCartaFilter = () => {
  const q = normalize(cartaFilter.text.trim())
  const menu = getMenu()
  let visible = 0
  $$("#carta-list tr[data-id]").forEach(row => {
    const item = menu.find(i => i.value === row.dataset.id)
    const show = (!q || row.dataset.search.includes(q)) &&
      (!cartaFilter.soldOut || item?.soldOut) && (!cartaFilter.recommended || item?.recommended)
    row.hidden = !show
    if (show) visible++
  })
  $$("#carta-list .admin-cat").forEach(section => {
    section.hidden = !$$("tr[data-id]", section).some(r => !r.hidden)
  })
  const soldOut = menu.filter(i => i.soldOut).length
  const recommended = menu.filter(i => i.recommended).length
  $("#carta-summary").textContent =
    `${plural(visible, "producto", "productos")} · ${recommended} recomendados · ${soldOut} agotado${soldOut === 1 ? "" : "s"}`
  if (!visible) {
    const empty = $("#carta-list .empty") ?? Object.assign(document.createElement("p"), { className: "empty card" })
    empty.textContent = cartaFilter.soldOut && !q ? "No hay nada agotado. ¡Bien!" : "No hay productos con ese filtro."
    $("#carta-list").appendChild(empty)
  } else {
    $("#carta-list .empty")?.remove()
  }
}

const updateCartaRowState = (id) => {
  const item = getMenu().find(i => i.value === id)
  const row = $(`#carta-list tr[data-id="${CSS.escape(id)}"]`)
  if (!item || !row) return
  row.outerHTML = cartaRow(item)
}

const onCartaChange = (event) => {
  const input = event.target
  const row = input.closest("tr[data-id]")
  if (!row) return
  const id = row.dataset.id
  const settings = getSettings()
  const item = getMenu(settings).find(i => i.value === id)
  if (!item) return

  if (input.dataset.action === "soldout") {
    const list = new Set(settings.soldOut ?? [])
    input.checked ? list.add(id) : list.delete(id)
    updateSettings({ soldOut: [...list] })
    saved(input.checked ? `· ${item.name} agotado` : `· ${item.name} disponible`)
  } else if (input.dataset.action === "recommended") {
    // Si nunca se tocó, la lista parte de los recomendados actuales de la carta
    const current = Array.isArray(settings.recommended)
      ? settings.recommended
      : getMenu(settings).filter(i => i.recommended).map(i => i.value)
    const list = new Set(current)
    input.checked ? list.add(id) : list.delete(id)
    updateSettings({ recommended: [...list] })
    saved(input.checked ? `· ${item.name} recomendado` : "")
  } else if (input.dataset.action === "price") {
    const value = Number(input.value)
    if (input.value === "" || !Number.isFinite(value) || value < 0 || value > 999) {
      showToast("⚠ Precio no válido, no se guardó")
      updateCartaRowState(id)
      return
    }
    const price = round2(value)
    const overrides = { ...(settings.priceOverrides ?? {}) }
    const base = baseProduct(id)
    if (item.sizes?.length) {
      const sizes = Object.fromEntries($$('input[data-action="price"]', row).map(i => [i.dataset.size, round2(Number(i.value) || 0)]))
      sizes[input.dataset.size] = price
      const same = base?.sizes?.every(s => Number(sizes[s.name]) === Number(s.price))
      if (same) delete overrides[id]; else overrides[id] = sizes
    } else if (Number(base?.price) === price) {
      delete overrides[id]
    } else {
      overrides[id] = price
    }
    updateSettings({ priceOverrides: overrides })
    saved(`· ${item.name}${input.dataset.size ? ` ${input.dataset.size}` : ""} a ${money(price)}`)
  }
  // Redibuja solo la fila cuando el foco ya se movió (Tab/Enter), y lo devuelve a donde estaba
  setTimeout(() => {
    const focusId = document.activeElement?.id
    updateCartaRowState(id)
    applyCartaFilter()
    if (focusId && document.activeElement?.id !== focusId) document.getElementById(focusId)?.focus({ preventScroll: true })
  }, 0)
}

// ========================
// PEDIDOS
// ========================

const pedidosFilter = { range: "hoy", type: "", status: "", text: "" }

const filteredOrders = () => {
  const q = normalize(pedidosFilter.text.trim()).replace(/^#0*/, "")
  return getOrders()
    .filter(o => pedidosFilter.range === "todos" || isToday(o.createdAt))
    .filter(o => !pedidosFilter.type || o.type === pedidosFilter.type)
    .filter(o => {
      switch (pedidosFilter.status) {
        case "curso": return !["entregado", "cancelado"].includes(o.status)
        case "entregado": return o.status === "entregado"
        case "cancelado": return o.status === "cancelado"
        case "porcobrar": return o.status !== "cancelado" && o.paymentStatus !== "confirmado"
        default: return true
      }
    })
    .filter(o => !q || normalize(o.customer?.name ?? "").includes(q) || String(o.number).includes(q))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

const renderPedidos = () => {
  const list = filteredOrders()
  const total = round2(list.filter(o => o.status !== "cancelado").reduce((a, o) => a + o.total, 0))
  $("#pedidos-summary").textContent = `${plural(list.length, "pedido", "pedidos")} · ${money(total)}`
  $$("#panel-pedidos [data-range]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.range === pedidosFilter.range)))
  $("#pedidos-status").value = pedidosFilter.status
  $("#pedidos-body").innerHTML = list.length
    ? list.map(o => `
      <tr data-order="${esc(o.id)}" class="${o.status === "cancelado" ? "is-off" : ""}">
        <td><button type="button" class="admin-link" data-open="${esc(o.id)}" aria-label="Ver detalle del pedido ${esc(formatOrderNumber(o.number))}">${esc(formatOrderNumber(o.number))}</button></td>
        <td>${esc(shortDateTime(o.createdAt))}</td>
        <td>${typeBadge(o.type)}</td>
        <td>${esc(o.customer?.name ?? "")}${o.waiter ? `<small class="admin-muted"> · ${esc(o.waiter.name)}</small>` : ""}</td>
        <td class="num"><strong>${money(o.total)}</strong></td>
        <td>${payBadge(o)}</td>
        <td>${statusBadge(o)}</td>
      </tr>`).join("")
    : `<tr><td colspan="7"><p class="empty">No hay pedidos con ese filtro.</p></td></tr>`
}

const orderDialog = $("#order-dialog")
let openOrderId = null

const renderOrderDetail = () => {
  const o = getOrders().find(x => x.id === openOrderId)
  if (!o) { orderDialog.close(); return }
  const line = (label, value, cls = "") => `<div class="admin-totals__row ${cls}"><dt>${label}</dt><dd>${value}</dd></div>`
  $("#order-dialog-body").innerHTML = `
    <div class="admin-dialog__head">
      <h2 id="order-dialog-title">Pedido ${esc(formatOrderNumber(o.number))}</h2>
      <div class="admin-badges">${typeBadge(o.type)} ${statusBadge(o)} ${payBadge(o)}</div>
    </div>
    <p class="admin-muted">${esc(longDate(new Date(o.createdAt)))} · ${esc(formatTime(o.createdAt))} (${esc(formatElapsed(o.createdAt))}) · ${o.source === "mesero" ? "Tomado por mesero" : "Pedido web"}</p>
    <dl class="admin-facts">
      <div><dt>Cliente</dt><dd>${esc(o.customer?.name ?? "")}${o.customer?.phone ? ` · ${esc(o.customer.phone)}` : ""}</dd></div>
      ${o.type === "delivery" ? `<div><dt>Dirección</dt><dd>${esc(o.address)}${o.reference ? ` <small>(${esc(o.reference)})</small>` : ""}</dd></div>` : ""}
      ${o.type === "pickup" && o.pickupTime ? `<div><dt>Retira</dt><dd>${esc(o.pickupTime)}</dd></div>` : ""}
      ${o.mesa ? `<div><dt>Mesa</dt><dd>${esc(o.mesa)}${o.waiter ? ` · atendió ${esc(o.waiter.name)}` : ""}</dd></div>` : ""}
      ${o.paymentRef ? `<div><dt>Referencia</dt><dd>…${esc(o.paymentRef)}</dd></div>` : ""}
      ${o.cancelReason ? `<div><dt>Motivo de cancelación</dt><dd>${esc(o.cancelReason)}</dd></div>` : ""}
    </dl>
    <h3 class="admin-dialog__sub">Productos</h3>
    <ul class="admin-items">
      ${o.items.map(i => `
        <li>
          <span class="admin-items__qty">${i.quantity}×</span>
          <span>
            <strong>${esc(i.icon ?? "")} ${esc(i.name)}</strong>${i.size ? ` <span class="admin-muted">(${esc(i.size)})</span>` : ""}
            ${i.extras?.length ? `<small>+ ${i.extras.map(e => `${esc(e.name)} (${money(e.price)})`).join(", ")}</small>` : ""}
            ${i.note ? `<small class="admin-items__note">📝 ${esc(i.note)}</small>` : ""}
          </span>
          <span class="num">${money(i.lineTotal)}</span>
        </li>`).join("")}
    </ul>
    ${o.notes ? `<p class="admin-items__note admin-items__note--block">📝 ${esc(o.notes)}</p>` : ""}
    <dl class="admin-totals">
      ${line("Subtotal", money(o.subtotal))}
      ${o.deliveryFee ? line("Delivery", money(o.deliveryFee)) : ""}
      ${o.packaging ? line("Empaque", money(o.packaging)) : ""}
      ${o.stampDiscount ? line("Descuento sellos 🎁", `−${money(o.stampDiscount)}`, "is-discount") : ""}
      ${line("Total", money(o.total), "is-total")}
    </dl>`
}

const openOrder = (id) => {
  openOrderId = id
  renderOrderDetail()
  orderDialog.showModal()
}

// ========================
// RESERVAS
// ========================

let selectedDay = isoDay()
const RES_CLASS = { pendiente: "badge--pending", confirmada: "badge--paid", llego: "badge--delivery", novino: "badge--cancelled", cancelada: "badge--cancelled" }
const RES_ACTIONS = [
  { status: "confirmada", label: "Confirmar", cls: "btn--pay" },
  { status: "llego", label: "Llegó", cls: "" },
  { status: "novino", label: "No vino", cls: "" },
  { status: "cancelada", label: "Cancelar", cls: "btn--danger" }
]

const renderReservas = () => {
  const all = getReservations()
  const days = Array.from({ length: 14 }, (_, i) => isoDay(addDays(new Date(), i)))
  if (!days.includes(selectedDay) && !all.some(r => r.date === selectedDay)) selectedDay = days[0]

  $("#reservas-days").innerHTML = days.map(day => {
    const count = all.filter(r => r.date === day && r.status !== "cancelada").length
    const people = all.filter(r => r.date === day && r.status !== "cancelada").reduce((a, r) => a + r.people, 0)
    return `
      <button type="button" class="admin-day${count ? " has-res" : ""}" data-day="${day}" aria-pressed="${day === selectedDay}"
        aria-label="${esc(dayLabel(day))}, ${esc(fromIsoDay(day).toLocaleDateString("es-VE", { day: "numeric", month: "long" }))}: ${plural(count, "reserva", "reservas")}">
        <span class="admin-day__name">${esc(dayLabel(day))}</span>
        <span class="admin-day__date">${fromIsoDay(day).toLocaleDateString("es-VE", { day: "numeric", month: "short" })}</span>
        <span class="admin-day__count">${count ? `${count} · ${people} pers.` : "—"}</span>
      </button>`
  }).join("")

  const list = all.filter(r => r.date === selectedDay).sort((a, b) => a.time.localeCompare(b.time))
  const active = list.filter(r => r.status !== "cancelada")
  const tableOptions = (current) => `<option value="">Sin mesa</option>` + tables.map(t =>
    `<option value="${t.n}" ${Number(current) === t.n ? "selected" : ""}>${esc(tableLabel(t))} · ${t.seats} ${t.seats === 1 ? "puesto" : "puestos"}</option>`).join("")

  $("#reservas-list").innerHTML = `
    <div class="admin-card-head">
      <h3>${esc(dayLabel(selectedDay))} · ${esc(longDate(fromIsoDay(selectedDay)))}</h3>
      <small class="admin-muted">${plural(active.length, "reserva", "reservas")} · ${active.reduce((a, r) => a + r.people, 0)} personas</small>
    </div>
    ${list.length ? `<ul class="admin-res-list">${list.map(r => `
      <li class="card admin-res${["cancelada", "novino"].includes(r.status) ? " is-off" : ""}" data-res="${esc(r.id)}">
        <div class="admin-res__time">${esc(r.time)}</div>
        <div class="admin-res__info">
          <p><strong>${esc(r.name)}</strong> · ${plural(r.people, "persona", "personas")} <span class="badge ${RES_CLASS[r.status] ?? ""}">${esc(RESERVATION_STATUS[r.status] ?? r.status)}</span></p>
          <p class="admin-muted">📞 ${esc(r.phone)}${r.note ? ` · 📝 ${esc(r.note)}` : ""}</p>
        </div>
        <div class="field admin-res__mesa">
          <label for="mesa-${esc(r.id)}">Mesa</label>
          <select id="mesa-${esc(r.id)}" data-res-mesa="${esc(r.id)}">${tableOptions(r.mesa)}</select>
        </div>
        <div class="admin-res__actions">
          ${RES_ACTIONS.map(a => `<button type="button" class="btn ${a.cls}" data-res-status="${a.status}" data-res-id="${esc(r.id)}"
            ${r.status === a.status ? "disabled aria-disabled=\"true\"" : ""} aria-label="${esc(a.label)}: ${esc(r.name)} a las ${esc(r.time)}">${esc(a.label)}</button>`).join("")}
        </div>
      </li>`).join("")}</ul>`
    : `<p class="empty card">No hay reservas para este día.</p>`}`

  const dateInput = $("#res-date")
  dateInput.min = isoDay()
  if (document.activeElement !== dateInput && !dateInput.dataset.touched) dateInput.value = selectedDay
}

// ========================
// CLIENTES Y SELLOS
// ========================

let stampsQuery = ""

const knownNames = () => {
  const names = new Map()
  getReservations().forEach(r => { const k = stampKey(r.phone); if (k) names.set(k, r.name) })
  getOrders().sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach(o => { if (o.stampKey && o.customer?.name) names.set(o.stampKey, o.customer.name) })
  return names
}

const renderClientes = () => {
  $("#stamps-rule").textContent = `${stampCard.goal} sellos = ${stampCard.prizeText}. Suman los pedidos de ${money(stampCard.minOrder)} o más.`
  const names = knownNames()
  const q = normalize(stampsQuery.trim())
  const qDigits = stampsQuery.replace(/\D/g, "")
  const rows = getAllStamps()
    .map(s => ({ ...s, name: names.get(s.key) ?? "" }))
    .filter(s => !q || normalize(s.name).includes(q) || (qDigits && s.key.includes(qDigits)))
    .sort((a, b) => b.count - a.count || String(b.updatedAt).localeCompare(String(a.updatedAt)))

  $("#stamps-body").innerHTML = rows.length ? rows.map(s => {
    const label = s.name ? `${s.name} (${formatKey(s.key)})` : formatKey(s.key)
    return `
    <tr>
      <th scope="row">
        <strong>${esc(s.name || "Cliente")}</strong><br>
        <small class="admin-muted">${esc(formatKey(s.key))}</small>
      </th>
      <td>
        <span class="admin-dots" role="img" aria-label="${s.count} de ${stampCard.goal} sellos">
          ${Array.from({ length: stampCard.goal }, (_, i) => `<i class="${i < s.count ? "is-on" : ""}"></i>`).join("")}
          ${s.count > stampCard.goal ? `<b>+${s.count - stampCard.goal}</b>` : ""}
        </span>
        ${s.count >= stampCard.goal ? `<span class="badge badge--paid">🎁 Cena gratis disponible</span>` : `<small class="admin-muted">${s.count}/${stampCard.goal}</small>`}
      </td>
      <td>${s.updatedAt ? esc(ago(s.updatedAt)) : "—"}</td>
      <td class="admin-stamp-actions">
        <button type="button" class="btn" data-stamp="${esc(s.key)}" data-delta="-1" ${s.count ? "" : "disabled"} aria-label="Quitar un sello a ${esc(label)}">−1</button>
        <button type="button" class="btn" data-stamp="${esc(s.key)}" data-delta="1" aria-label="Sumar un sello a ${esc(label)}">+1</button>
      </td>
    </tr>`
  }).join("") : `<tr><td colspan="4"><p class="empty">${q ? "Nadie coincide con la búsqueda." : "Todavía no hay clientes con sellos."}</p></td></tr>`

  const reviews = getReviews().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.stars, 0) / reviews.length : 0
  const dist = [5, 4, 3, 2, 1].map(n => ({ n, count: reviews.filter(r => r.stars === n).length }))
  $("#reviews").innerHTML = reviews.length ? `
    <div class="card admin-review-summary">
      <div>
        <p class="admin-review-summary__avg">${avg.toFixed(1)}</p>
        ${stars(Math.round(avg))}
        <p class="admin-muted">${plural(reviews.length, "reseña", "reseñas")}</p>
      </div>
      <ul class="bar-chart admin-review-dist" aria-label="Reseñas por estrellas">
        ${dist.map(d => `<li class="bar-chart__row"><span>${d.n} ★</span><span class="bar-chart__track" aria-hidden="true"><span class="bar-chart__fill" style="width:${(d.count / reviews.length * 100).toFixed(0)}%"></span></span><span class="bar-chart__value">${d.count}</span></li>`).join("")}
      </ul>
    </div>
    <ul class="admin-reviews">
      ${reviews.map(r => `
        <li class="card">
          <div class="admin-card-head">${stars(r.stars)}<small class="admin-muted">${esc(ago(r.createdAt))}</small></div>
          <p>“${esc(r.text || "Sin comentario")}”</p>
          <small class="admin-muted">${esc(r.name || "Anónimo")}${r.orderNumber ? ` · pedido ${esc(formatOrderNumber(r.orderNumber))}` : ""}</small>
        </li>`).join("")}
    </ul>` : `<p class="empty card">Todavía no hay reseñas.</p>`
}

// ========================
// AJUSTES
// ========================

const setIfIdle = (input, value) => { if (document.activeElement !== input) input.value = value }

const renderAjustes = () => {
  const settings = getSettings()
  const season = getActiveSeason(settings)
  const forced = new URLSearchParams(location.search).get("tema")

  $$('input[name="season"]').forEach(r => {
    r.checked = r.value === settings.seasonalTheme
    r.closest(".admin-radio-card").classList.toggle("is-checked", r.checked)
  })
  const autoText = season === "navidad"
    ? `hoy (${new Date().toLocaleDateString("es-VE", { day: "numeric", month: "short" })}) está dentro de la temporada.`
    : "hoy está fuera de la temporada (1 dic – 6 ene)."
  $("#season-state").innerHTML = `
    <span class="admin-season__dot ${season ? "is-on" : ""}" aria-hidden="true"></span>
    ${season === "navidad" ? "<strong>Ahora: tema navideño activo.</strong>" : "<strong>Ahora: sin tema de temporada.</strong>"}
    ${settings.seasonalTheme === "auto" ? `Automático: ${autoText}` : ""}
    ${forced ? `<br><small>Ojo: esta pestaña tiene <code>?tema=${esc(forced)}</code> en la dirección y eso manda sobre el ajuste.</small>` : ""}`

  const seasonal = season ? seasonalItems[season] ?? [] : []
  $("#season-preview").innerHTML = `
    <p class="admin-season__preview-label">Vista previa de la página</p>
    <div class="season-mock ${season === "navidad" ? "season-mock--navidad" : ""}" aria-hidden="true">
      <div class="season-mock__bar"><img class="season-mock__logo" src="assets/img/massa-logo-640.png" alt="" style="height:16px;width:auto"><span class="season-mock__nav">Carta · Pedir · Reservar</span></div>
      <div class="season-mock__hero">
        <p>${season === "navidad" ? "¡Feliz Navidad! 🎄" : "Pizzas napolitanas de masa madre"}</p>
        <span class="season-mock__btn">Pedir ahora</span>
      </div>
      <div class="season-mock__cards">
        ${(seasonal.length ? seasonal : menuItems.filter(i => i.recommended).slice(0, 3)).map(i =>
          `<span class="season-mock__card"><b>${esc(i.icon)}</b>${esc(i.name)}</span>`).join("")}
      </div>
    </div>
    <p class="admin-muted">${seasonal.length
      ? `En la carta aparecen: ${seasonal.map(i => esc(i.name)).join(", ")}.`
      : "Sin productos de temporada en la carta."}</p>`

  const open = settings.ordersOpen !== false
  $("#orders-open").checked = open
  $("#orders-open-help").innerHTML = open
    ? "<strong>Abiertos:</strong> los clientes pueden pedir delivery y pick-up desde la página. Apágalo cuando la cocina esté llena; los meseros siguen pudiendo tomar pedidos."
    : "<strong>⏸ Pausados:</strong> la página avisa que por ahora no se reciben pedidos en línea y ofrece WhatsApp. Los meseros siguen tomando pedidos en el local."

  $$("#costs-form [data-setting]").forEach(input => setIfIdle(input, settings[input.dataset.setting] ?? 0))
  const rate = Number(settings.exchangeRate) || 0
  $("#rate-help").textContent = rate
    ? `Con esta tasa, una Pepperoni Tradicional de ${money(14)} = Bs ${(14 * rate).toLocaleString("es-VE", { maximumFractionDigits: 2 })}. 0 = no mostrar Bs.`
    : "Con 0 la página solo muestra precios en dólares."

  const promos = Array.isArray(settings.promos) ? settings.promos : []
  const promoList = $("#promos-list")
  if (!promoList.contains(document.activeElement) || document.activeElement.type !== "text") {
    promoList.innerHTML = promos.length ? promos.map((p, i) => `
      <li class="admin-promo${p.active ? "" : " is-off"}" data-promo="${esc(p.id)}">
        <input type="checkbox" class="switch" role="switch" id="promo-on-${esc(p.id)}" data-promo-action="toggle" ${p.active ? "checked" : ""}
          aria-label="Promo ${i + 1} activa">
        <label class="visually-hidden" for="promo-text-${esc(p.id)}">Texto de la promo ${i + 1}</label>
        <input type="text" id="promo-text-${esc(p.id)}" data-promo-action="text" maxlength="120" value="${esc(p.text)}">
        <span class="chip" title="Días en que sale">${Array.isArray(p.days) && p.days.length ? p.days.map(d => ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][d]).join(" · ") : "Todos los días"}</span>
        <button type="button" class="btn btn--danger" data-promo-action="delete" aria-label="Eliminar la promo ${i + 1}">Eliminar</button>
      </li>`).join("") : `<li class="empty">No hay promos. Agrega una abajo.</li>`
  }

  $("#waiters-body").innerHTML = waiters.map(w =>
    `<tr><td>🧑‍🍳 ${esc(w.name)}</td><td><code class="admin-code">${esc(w.code)}</code></td></tr>`).join("")
}

const savePromos = (promos, message) => {
  updateSettings({ promos })
  renderAjustes()
  saved(message)
}

// ========================
// PESTAÑAS (patrón WAI-ARIA)
// ========================

const RENDER = {
  resumen: renderResumen,
  carta: renderCarta,
  pedidos: renderPedidos,
  reservas: renderReservas,
  clientes: renderClientes,
  ajustes: renderAjustes
}

let activeTab = TABS.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : "resumen"
const tabButtons = $$('[role="tab"]')

const selectTab = (name, { focus = false } = {}) => {
  activeTab = name
  localStorage.setItem(TAB_KEY, name)
  tabButtons.forEach(button => {
    const on = button.dataset.tab === name
    button.setAttribute("aria-selected", String(on))
    button.tabIndex = on ? 0 : -1
    if (on && focus) button.focus()
  })
  TABS.forEach(t => { $(`#panel-${t}`).hidden = t !== name })
  renderActive()
}

const isTyping = (el) => el && el.matches?.('input:not([type="checkbox"]):not([type="radio"]), textarea')
let deferred = false

// Redibuja la pestaña visible sin pisar lo que se está escribiendo
const renderActive = () => {
  const panel = $(`#panel-${activeTab}`)
  const focused = document.activeElement
  if (isTyping(focused) && focused.closest("[data-live]") && panel.contains(focused)) {
    deferred = true
    return
  }
  deferred = false
  const focusId = panel.contains(focused) ? focused.id : null
  RENDER[activeTab]()
  if (focusId && document.activeElement !== document.getElementById(focusId)) {
    document.getElementById(focusId)?.focus({ preventScroll: true })
  }
}

const renderAll = () => {
  renderHeaderStats()
  renderActive()
  if (orderDialog.open) renderOrderDetail()
}

$(".panel-tabs").addEventListener("click", (e) => {
  const button = e.target.closest('[role="tab"]')
  if (button) selectTab(button.dataset.tab)
})

$(".panel-tabs").addEventListener("keydown", (e) => {
  const index = tabButtons.findIndex(b => b.dataset.tab === activeTab)
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabButtons.length - 1 }[e.key]
  if (next === undefined) return
  e.preventDefault()
  selectTab(tabButtons[(next + tabButtons.length) % tabButtons.length].dataset.tab, { focus: true })
})

document.addEventListener("focusout", () => {
  if (deferred) setTimeout(() => { if (deferred) renderActive() }, 0)
})

// ========================
// EVENTOS POR PESTAÑA
// ========================

// Resumen: accesos directos
$("#panel-resumen").addEventListener("click", (e) => {
  const button = e.target.closest("[data-goto]")
  if (!button) return
  if (button.dataset.status) { pedidosFilter.status = button.dataset.status; pedidosFilter.range = "hoy" }
  selectTab(button.dataset.goto, { focus: true })
})

// Carta
$("#carta-list").addEventListener("change", onCartaChange)
$("#carta-list").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches('input[data-action="price"]')) e.target.blur()
})
$("#carta-search").addEventListener("input", (e) => { cartaFilter.text = e.target.value; applyCartaFilter() })
$("#carta-soldout").addEventListener("click", (e) => {
  cartaFilter.soldOut = !cartaFilter.soldOut
  e.currentTarget.setAttribute("aria-pressed", String(cartaFilter.soldOut))
  applyCartaFilter()
})
$("#carta-recommended").addEventListener("click", (e) => {
  cartaFilter.recommended = !cartaFilter.recommended
  e.currentTarget.setAttribute("aria-pressed", String(cartaFilter.recommended))
  applyCartaFilter()
})

// Pedidos
$$("#panel-pedidos [data-range]").forEach(b => b.addEventListener("click", () => { pedidosFilter.range = b.dataset.range; renderPedidos() }))
$("#pedidos-type").addEventListener("change", (e) => { pedidosFilter.type = e.target.value; renderPedidos() })
$("#pedidos-status").addEventListener("change", (e) => { pedidosFilter.status = e.target.value; renderPedidos() })
$("#pedidos-search").addEventListener("input", (e) => { pedidosFilter.text = e.target.value; renderPedidos() })
$("#pedidos-body").addEventListener("click", (e) => {
  const row = e.target.closest("tr[data-order]")
  if (row) openOrder(row.dataset.order)
})
$("#order-dialog-close").addEventListener("click", () => orderDialog.close())
orderDialog.addEventListener("click", (e) => { if (e.target === orderDialog) orderDialog.close() })
orderDialog.addEventListener("close", () => {
  const button = $(`[data-open="${CSS.escape(openOrderId ?? "")}"]`)
  openOrderId = null
  button?.focus()
})

// Reservas
$("#reservas-days").addEventListener("click", (e) => {
  const button = e.target.closest("[data-day]")
  if (!button) return
  selectedDay = button.dataset.day
  delete $("#res-date").dataset.touched
  renderReservas()
  $(`[data-day="${selectedDay}"]`)?.focus()
})
$("#reservas-list").addEventListener("click", (e) => {
  const button = e.target.closest("[data-res-status]")
  if (!button) return
  const reservation = getReservations().find(r => r.id === button.dataset.resId)
  updateReservation(button.dataset.resId, { status: button.dataset.resStatus })
  renderReservas()
  renderHeaderStats()
  showToast(`${RESERVATION_STATUS[button.dataset.resStatus]} · ${reservation?.name ?? ""}`)
  $(`[data-res="${CSS.escape(button.dataset.resId)}"] select`)?.focus()
})
$("#reservas-list").addEventListener("change", (e) => {
  const select = e.target.closest("[data-res-mesa]")
  if (!select) return
  const id = select.dataset.resMesa
  const mesa = select.value ? Number(select.value) : null
  const reservation = getReservations().find(r => r.id === id)
  const clash = mesa && getReservations().find(r => r.id !== id && r.date === reservation?.date && r.mesa === mesa && !["cancelada", "novino"].includes(r.status))
  updateReservation(id, { mesa })
  renderReservas()
  $(`#mesa-${CSS.escape(id)}`)?.focus()
  const t = tables.find(x => x.n === mesa)
  showToast(clash ? `⚠ Guardado, pero ${tableLabel(t)} también está asignada a ${clash.name} (${clash.time})`
    : mesa ? `Guardado ✓ ${tableLabel(t)} para ${reservation?.name ?? ""}` : "Guardado ✓ sin mesa")
})
$("#res-date").addEventListener("input", (e) => { e.target.dataset.touched = "1" })
$("#reserva-form").addEventListener("submit", async (e) => {
  e.preventDefault()
  const form = e.currentTarget
  const button = $('button[type="submit"]', form)
  const error = $("#res-error")
  error.textContent = ""
  button.disabled = true
  button.textContent = "Guardando…"
  try {
    const reservation = await createReservation({
      name: $("#res-name").value, phone: $("#res-phone").value, date: $("#res-date").value,
      time: $("#res-time").value, people: $("#res-people").value, note: $("#res-note").value
    })
    form.reset()
    delete $("#res-date").dataset.touched
    selectedDay = reservation.date
    renderReservas()
    showToast(`Reserva guardada ✓ ${reservation.name}, ${dayLabel(reservation.date).toLowerCase()} ${reservation.time}`)
  } catch (err) {
    error.textContent = err.message
  } finally {
    button.disabled = false
    button.textContent = "Guardar reserva"
  }
})

// Clientes y sellos
$("#stamps-search").addEventListener("input", (e) => { stampsQuery = e.target.value; renderClientes() })
$("#stamps-body").addEventListener("click", (e) => {
  const button = e.target.closest("[data-stamp]")
  if (!button) return
  const key = button.dataset.stamp, delta = Number(button.dataset.delta)
  adjustStamps(key, delta)
  renderClientes()
  const again = $(`[data-stamp="${CSS.escape(key)}"][data-delta="${delta}"]`)
  ;(again && !again.disabled ? again : $(`[data-stamp="${CSS.escape(key)}"][data-delta="1"]`))?.focus()
  saved(delta > 0 ? "· +1 sello" : "· −1 sello")
})
$("#stamp-add-form").addEventListener("submit", (e) => {
  e.preventDefault()
  const input = $("#stamp-add")
  const key = stampKey(input.value)
  if (!key) { showToast("⚠ Escribe un teléfono (0414-1234567) o una cédula"); input.focus(); return }
  adjustStamps(key, 1)
  input.value = ""
  renderClientes()
  saved(`· +1 sello a ${formatKey(key)}`)
})

// Ajustes
$$('input[name="season"]').forEach(radio => radio.addEventListener("change", () => {
  updateSettings({ seasonalTheme: radio.value })
  applySeason({ snow: false })
  renderAjustes()
  renderHeaderStats()
  const season = getActiveSeason()
  saved(season === "navidad" ? "· 🎄 Tema navideño activo" : "· Sin tema de temporada")
}))
document.addEventListener("seasonchange", () => renderAll())
// El botón del aviso "Demo" también cambia el tema
$("#demo-banner").addEventListener("click", (e) => {
  if (e.target.closest("[data-season-toggle]")) setTimeout(renderAll, 0)
})

$("#orders-open").addEventListener("change", (e) => {
  updateSettings({ ordersOpen: e.target.checked })
  renderAjustes()
  saved(e.target.checked ? "· Pedidos web abiertos" : "· Pedidos web en pausa")
})

$("#costs-form").addEventListener("change", (e) => {
  const input = e.target.closest("[data-setting]")
  if (!input) return
  const value = Number(input.value)
  if (input.value === "" || !Number.isFinite(value) || value < 0) {
    showToast("⚠ Valor no válido, no se guardó")
    input.value = getSettings()[input.dataset.setting]
    return
  }
  updateSettings({ [input.dataset.setting]: round2(value) })
  renderAjustes()
  saved()
})
$("#costs-form").addEventListener("submit", (e) => e.preventDefault())

$("#promos-list").addEventListener("change", (e) => {
  const li = e.target.closest("[data-promo]")
  if (!li) return
  const promos = getSettings().promos.map(p => ({ ...p }))
  const promo = promos.find(p => p.id === li.dataset.promo)
  if (!promo) return
  if (e.target.dataset.promoAction === "toggle") {
    promo.active = e.target.checked
    savePromos(promos, promo.active ? "· Promo activa" : "· Promo apagada")
    $(`#promo-on-${CSS.escape(promo.id)}`)?.focus()
  } else if (e.target.dataset.promoAction === "text") {
    const text = e.target.value.trim().slice(0, 120)
    if (!text) { showToast("⚠ La promo no puede quedar vacía"); e.target.value = promo.text; return }
    promo.text = text
    updateSettings({ promos })
    saved("· Promo")
  }
})
$("#promos-list").addEventListener("click", (e) => {
  const button = e.target.closest('[data-promo-action="delete"]')
  if (!button) return
  const id = button.closest("[data-promo]").dataset.promo
  savePromos(getSettings().promos.filter(p => p.id !== id), "· Promo eliminada")
  $("#promo-new").focus()
})
$("#promos-list").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset.promoAction === "text") e.target.blur()
})
$("#promo-add-form").addEventListener("submit", (e) => {
  e.preventDefault()
  const input = $("#promo-new")
  const text = input.value.trim().slice(0, 120)
  if (!text) { input.focus(); return }
  const promos = [...(getSettings().promos ?? []), { id: `promo-${Date.now().toString(36)}`, text, active: true }]
  input.value = ""
  savePromos(promos, "· Promo agregada")
})

$("#reset-demo").addEventListener("click", () => {
  if (!confirm("¿Restablecer los datos de ejemplo? Se borran los pedidos, reservas, sellos, reseñas y ajustes de esta demo.")) return
  seedDemo({ force: true })
  applySeason({ snow: false })
  renderAll()
  showToast("Datos de ejemplo restablecidos ✓")
})

// ========================
// ACCESO
// ========================

const showApp = () => {
  $("#login").hidden = true
  $("#app").hidden = false
  renderHeaderStats()
  selectTab(activeTab)
}

const showLogin = () => {
  $("#app").hidden = true
  $("#login").hidden = false
  $("#login-pin").value = ""
  $("#login-pin").focus()
}

$("#login-form").addEventListener("submit", (e) => {
  e.preventDefault()
  const pin = $("#login-pin")
  if (pin.value.trim() === PIN) {
    sessionStorage.setItem(SESSION_KEY, "1")
    $("#login-error").textContent = ""
    showApp()
    $(`#tab-${activeTab}`).focus()
  } else {
    $("#login-error").textContent = "Clave incorrecta. En la demo es 0000."
    pin.select()
    const card = $(".admin-login__card")
    card.classList.remove("is-wrong"); void card.offsetWidth; card.classList.add("is-wrong")
  }
})

$("#logout").addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY)
  showLogin()
})

// ========================
// INICIO
// ========================

seedDemo()
initSeason({ snow: false })
const bannerSlot = document.createElement("span")
$("#demo-banner").appendChild(bannerSlot)
mountSeasonToggle(bannerSlot)

// Tiempo real: pedidos nuevos, reservas o cambios hechos en otras pestañas
subscribe(() => { if (!$("#app").hidden) renderAll() })
// Refresca los "hace X min" y las horas
setInterval(() => { if (!$("#app").hidden && !document.hidden && activeTab === "resumen") renderAll() }, 60000)

if (sessionStorage.getItem(SESSION_KEY) === "1") showApp()
else showLogin()
