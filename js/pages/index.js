// script.js
// Página pública de Massa: carta con tamaños y extras, pedido (delivery, pick-up o en el local),
// tarjeta de sellos, reservas, seguimiento del pedido en vivo, reseñas y tema de temporada.
// Los datos salen de data.js y de los ajustes que el encargado cambia en /admin (api.js).

import { saveData, getData, removeData } from "../core/storage.js"
import { addToCart, changeQuantity, removeFromCart, lineKey, countUnits } from "../core/cart.js"
import {
  business, menuCategories, fulfillmentTypes, stampCard, stickers, optionLabel, defaultSize
} from "../data/data.js"
import { formatPrice, formatOrderNumber, formatTime, escapeHTML } from "../core/format.js"
import {
  getSettings, getMenu, getCatalog, findProduct, getExtrasFor, fromPrice, priceLines, computeTotals,
  submitOrder, getOrder, subscribe, seedDemo, statusLabel, ORDER_FLOW,
  getStamps, createReservation, addReview
} from "../core/api.js"
import { initSeason, mountSeasonToggle, getSeason } from "../core/theme.js"

document.documentElement.classList.add("js-loaded")
seedDemo()
initSeason({ effects: true })   // nieve en Navidad, brasas del horno el resto del año
mountSeasonToggle(document.getElementById("demo-banner"))

const $ = (id) => document.getElementById(id)
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches

let settings = getSettings()
let catalog = getCatalog(settings)

const CART_KEY = "demo-cart"
const LAST_CART_KEY = "demo-last-cart"
const LAST_ORDER_KEY = "demo-last-order"
const REVIEWED_KEY = "demo-reviewed"
const CUSTOMER_KEY = "demo-customer-name"

// ========================
// HELPERS
// ========================

const categoryName = (id) => menuCategories.find(c => c.id === id)?.name ?? (id === "merch" ? "Merch" : "")
const slugify = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "-")
const plain = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const bolivares = (usd) => {
  const rate = Number(settings.exchangeRate) || 0
  return rate ? `Bs ${(usd * rate).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""
}
// La tasa BCV trabaja en segundo plano: no se muestra en la portada,
// solo al momento de pedir y pagar (total en Bs, Pago móvil, efectivo y confirmación)
const rateText = () => {
  const rate = Number(settings.exchangeRate) || 0
  return rate ? `tasa BCV ${rate.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""
}
const hour12 = (hhmm) => {
  if (hhmm === "00:00") return "12 de la noche"
  const [h, m] = hhmm.split(":").map(Number)
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`
}
const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m }

let toastTimer = null
const showToast = (message) => {
  const toast = $("toast")
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true }, 2600)
}

// Lluvia de emojis al completar un pedido o una reserva
const celebrate = () => {
  if (reducedMotion) return
  const set = getSeason() === "navidad" ? ["🎄", "🎁", "❄️", "🍕", "⭐"] : ["🍕", "🍕", "⭐", "🧀", "🍕"]
  for (let i = 0; i < 18; i++) {
    const drop = document.createElement("div")
    drop.className = "rain-drop"
    drop.setAttribute("aria-hidden", "true")
    drop.textContent = set[i % set.length]
    drop.style.left = `${Math.random() * 100}vw`
    document.body.appendChild(drop)
    drop.animate(
      [{ transform: "translateY(0) rotate(0)" }, { transform: `translateY(${innerHeight + 120}px) rotate(${(Math.random() - 0.5) * 720}deg)` }],
      { duration: 1600 + Math.random() * 1200, delay: Math.random() * 400, easing: "cubic-bezier(.3,.1,.6,1)" }
    ).onfinish = () => drop.remove()
  }
}

// ========================
// HORARIO: abierto / cerrado
// ========================

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]

const getBusinessStatus = (date = new Date()) => {
  const now = date.getHours() * 60 + date.getMinutes()
  const day = date.getDay()
  const today = business.schedule[day]
  const yesterday = business.schedule[(day + 6) % 7]
  const crosses = (r) => toMinutes(r.close) <= toMinutes(r.open)

  // Abierto: ¿la cocina ya cerró? (minutos desde que abrió, para pasar la medianoche)
  const openText = (r) => {
    if (!r.kitchen) return { isOpen: true, text: `Abierto · hasta las ${hour12(r.close)}` }
    const since = (t) => (toMinutes(t) - toMinutes(r.open) + 1440) % 1440
    const kitchenClosed = since(`${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`) >= since(r.kitchen)
    return kitchenClosed
      ? { isOpen: true, kitchenClosed: true, text: `Cocina cerrada · abierto hasta las ${hour12(r.close)}`, short: "Cocina cerrada" }
      : { isOpen: true, text: `Abierto · hasta las ${hour12(r.close)} · cocina hasta las ${hour12(r.kitchen)}`, short: `Abierto · hasta las ${hour12(r.close)}` }
  }

  if (today && now >= toMinutes(today.open) && (crosses(today) || now < toMinutes(today.close))) return openText(today)
  if (yesterday && crosses(yesterday) && now < toMinutes(yesterday.close)) return openText(yesterday)
  if (today && now < toMinutes(today.open)) return { isOpen: false, text: `Cerrado · abierto hoy desde las ${hour12(today.open)}` }
  const tomorrow = business.schedule[(day + 1) % 7]
  return { isOpen: false, text: tomorrow ? `Cerrado · abierto mañana desde las ${hour12(tomorrow.open)}` : "Cerrado" }
}

const renderStatus = () => {
  const { isOpen, kitchenClosed, text, short } = getBusinessStatus()
  const el = $("business-status")
  // En la barra va la versión corta ("Abierto · hasta las 3 am"); la completa, con la cocina, al pasar el cursor
  el.textContent = short ?? text
  el.title = text
  el.className = `status-chip ${kitchenClosed ? "status--kitchen" : isOpen ? "status--open" : "status--closed"}`
}

// ========================
// HERO, VENTAJAS, STICKERS, FOOTER
// ========================

// Saludo según la hora; si ya pidió antes, con su nombre
const getGreeting = (hour) =>
  hour < 5 ? "Buenas noches" : hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches"

const renderGreeting = () => {
  const greeting = getGreeting(new Date().getHours())
  const firstName = String(getData(CUSTOMER_KEY) ?? "").trim().split(/\s+/)[0]
  $("hero-greeting").textContent = firstName
    ? `¡${greeting}, ${firstName}! Qué bueno verte de nuevo`
    : `¡${greeting}! Bienvenido a ${business.name}`
}

const renderHero = () => {
  const navidad = getSeason() === "navidad"
  renderGreeting()
  $("hero-season").hidden = !navidad
  $("cta-order").textContent = navidad ? "🎄 Pedir ahora" : "🍕 Pedir ahora"

  const chips = [
    `🛵 Delivery ${formatPrice(settings.deliveryFee)} · 🥡 Pick-Up · 🍽 En el local`,
    !settings.ordersOpen ? "⏸ Pedidos en línea pausados por un momento" : ""
  ].filter(Boolean)
  $("hero-chips").innerHTML = chips.map(c => `<li>${escapeHTML(c)}</li>`).join("")

  const promoProducts = catalog.filter(p => p.category === "promos" && !p.soldOut)
  // Las promos con días (ej.: jueves a sábado) solo salen esos días
  const weekday = new Date().getDay()
  const promoTexts = (settings.promos ?? []).filter(p => p.active && p.text && (!p.days?.length || p.days.includes(weekday)))
  $("promos").hidden = !promoProducts.length && !promoTexts.length
  $("promos").innerHTML = [
    ...promoProducts.map(p => `<button type="button" class="promo" data-product="${escapeHTML(p.value)}">🔥 ${escapeHTML(p.name)} · ${formatPrice(fromPrice(p))} <b>Pedir →</b></button>`),
    ...promoTexts.map(p => `<span class="promo">🔥 ${escapeHTML(p.text)}</span>`)
  ].join("")
}

$("perks-list").innerHTML = business.perks.map(p => `
  <li class="perk"><span class="perk__icon" aria-hidden="true">${p.icon}</span><b>${escapeHTML(p.title)}</b><small>${escapeHTML(p.text)}</small></li>`).join("")

$("sticker-grid").innerHTML = stickers.map((s, i) => `
  <li class="sticker" style="--tilt:${[-6, 4, -3, 7, -5, 3][i % 6]}deg"><span class="sticker__art" aria-hidden="true">${s.icon}</span><span class="sticker__name">${escapeHTML(s.name)}</span></li>`).join("")

$("stamps-rules").textContent = `Cada pedido de ${formatPrice(stampCard.minOrder)} o más suma 1 sello cuando lo pagas: delivery, pick-up o comiendo en el local. Con ${stampCard.goal} sellos, tu siguiente pedido trae una cena gratis: ${stampCard.prizeText}.`

const stampCardHTML = (count, goal = stampCard.goal) => `
  ${Array.from({ length: goal }, (_, i) => `<i class="${i < count ? "on" : ""}">${i < count ? "🍕" : ""}</i>`).join("")}
  <i class="prize ${count >= goal ? "on" : ""}">🎁</i>`
$("stamps-preview").innerHTML = stampCardHTML(6)

$("footer-region").textContent = business.region
const mapQuery = encodeURIComponent(business.mapQuery)
$("footer-map").src = `https://www.google.com/maps?q=${mapQuery}&output=embed`
$("footer-map-link").href = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`
$("footer-slogan").textContent = business.slogan
$("footer-whatsapp").href = business.whatsappLink
$("footer-whatsapp").textContent = `💬 WhatsApp ${business.whatsapp}`
$("footer-instagram").href = business.instagramLink
$("footer-instagram").textContent = `📷 ${business.instagram}`

// Horario agrupando los días iguales ("Domingo a miércoles")
const renderSchedule = () => {
  const today = new Date().getDay()
  const rows = []
  for (let d = 0; d < 7; d++) {
    const r = business.schedule[d]
    const text = r ? `${hour12(r.open)} – ${hour12(r.close)}${r.kitchen ? ` · cocina hasta ${hour12(r.kitchen)}` : ""}` : "Cerrado"
    const last = rows[rows.length - 1]
    if (last && last.text === text) { last.to = d; last.days.push(d) } else rows.push({ from: d, to: d, text, days: [d] })
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1)
  $("schedule").innerHTML = rows.map(r => `
    <div class="${r.days.includes(today) ? "schedule--active" : ""}">
      <dt>${r.from === r.to ? cap(DAY_NAMES[r.from]) : `${cap(DAY_NAMES[r.from])} a ${DAY_NAMES[r.to]}`}</dt><dd>${r.text}</dd>
    </div>`).join("")
}
renderSchedule()

$("share-button").addEventListener("click", async () => {
  const data = { title: business.fullName, text: `Mira la carta de ${business.name} 🍕 ${business.slogan}`, url: location.origin + location.pathname }
  try {
    if (navigator.share) return await navigator.share(data)
    await navigator.clipboard.writeText(data.url)
    showToast("Enlace copiado ✓")
  } catch { /* el usuario canceló */ }
})

// Juego
const gameLink = $("game-link")
if (business.links.game) {
  gameLink.href = business.links.game
  gameLink.setAttribute("aria-label", `Jugar ${business.links.gameName} — abre en nueva pestaña`)
} else {
  gameLink.removeAttribute("href")
  gameLink.removeAttribute("target")
  gameLink.setAttribute("aria-disabled", "true")
  gameLink.querySelector(".game-cta__label").textContent = "Próximamente"
}

// Altura real de la barra (cambia en el teléfono y al abrir el menú): la usan
// "Mi pedido" fijo y los saltos a cada sección para no quedar debajo de ella
const header = document.querySelector("header")
// (alto exacto con decimales, para que la sección encaje sin dejar ni tapar un píxel)
const measureHeader = () => document.documentElement.style.setProperty("--header-h", `${header.getBoundingClientRect().height}px`)
new ResizeObserver(measureHeader).observe(header)
measureHeader()

// Menú hamburguesa
const menuToggle = $("menu-toggle")
const navMenu = $("main-nav")
const setNavOpen = (open) => {
  navMenu.classList.toggle("nav--open", open)
  menuToggle.setAttribute("aria-expanded", String(open))
  menuToggle.setAttribute("aria-label", open ? "Cerrar menú de navegación" : "Abrir menú de navegación")
}
menuToggle.addEventListener("click", () => setNavOpen(!navMenu.classList.contains("nav--open")))
// Al pulsar una sección: primero se cierra el menú (en el teléfono la barra se encoge),
// se mide la barra ya cerrada y recién ahí se salta, para que la sección encaje justo debajo
navMenu.querySelectorAll("a").forEach(a => a.addEventListener("click", (e) => {
  const target = document.querySelector(a.getAttribute("href"))
  if (!target) return
  e.preventDefault()
  setNavOpen(false)
  measureHeader()
  target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" })
  history.replaceState(null, "", a.getAttribute("href"))
}))

// ========================
// CARTA
// ========================

// Foto del producto si existe (assets/fotos/); si no, o si no carga, su ícono
const mediaHTML = (item, { lazy = true } = {}) => item.image
  ? `<img src="${escapeHTML(item.image)}" alt="" ${lazy ? 'loading="lazy"' : ""} decoding="async" onerror="this.parentNode.classList.remove('has-photo');this.replaceWith(document.createTextNode('${item.icon}'))">`
  : item.icon

const productCardHTML = (item) => {
  const tags = [
    item.seasonal ? "🎄 Edición navideña" : "",
    item.top ? "🔥 Lo más pedido" : "",
    ...(item.tags ?? [])
  ].filter(Boolean)
  const price = fromPrice(item)
  return `
    <article class="product${item.soldOut ? " product--soldout" : ""}" data-value="${escapeHTML(item.value)}" data-category="${escapeHTML(item.category)}">
      <div class="product__media${item.image ? " has-photo" : ""}" aria-hidden="true">${mediaHTML(item)}</div>
      <div class="product-info">
        <span class="product__category">${escapeHTML(categoryName(item.category))}</span>
        <h4>${escapeHTML(item.name)}</h4>
        <p>${escapeHTML(item.description)}</p>
        ${tags.length ? `<ul class="product__tags">${tags.map(t => `<li class="tag tag--${slugify(t.replace(/[^\p{L}\s]/gu, "").trim())}">${escapeHTML(t)}</li>`).join("")}</ul>` : ""}
        <div class="product__footer">
          <span class="price">${item.sizes?.length ? "<small>desde</small> " : ""}${formatPrice(price)}</span>
          ${item.soldOut
            ? `<span class="soldout-label">Agotado</span>`
            : `<button type="button" class="product__add" data-action="add" data-value="${escapeHTML(item.value)}"
                aria-label="Agregar ${escapeHTML(item.name)} al pedido"><span aria-hidden="true">+</span></button>`}
        </div>
      </div>
    </article>`
}

const menuContainer = $("menu-container")
let activeTab = getData("menuTab") ?? "recomendados"

const menuGroups = () => {
  const menu = catalog.filter(p => p.category !== "merch")
  return menuCategories
    .map(c => ({ ...c, products: c.id === "recomendados" ? menu.filter(p => p.recommended) : menu.filter(p => p.category === c.id) }))
    .filter(c => c.products.length)
}

const renderMenu = () => {
  const groups = menuGroups()
  if (!groups.some(g => g.id === activeTab)) activeTab = groups[0]?.id
  menuContainer.innerHTML = `
    <div class="menu-tabs" role="tablist" aria-label="Categorías de la carta">
      ${groups.map(({ id, name }) => `
        <button type="button" class="menu-tab" role="tab" id="tab-${id}" aria-controls="panel-${id}"
          aria-selected="${id === activeTab}" tabindex="${id === activeTab ? 0 : -1}">${escapeHTML(name)}</button>`).join("")}
    </div>
    ${groups.map(({ id, name, description, products }) => `
      <div class="category" role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}" tabindex="0" ${id === activeTab ? "" : "hidden"}>
        <div class="category__header"><h3>${escapeHTML(name)}</h3><p>${escapeHTML(description)}</p></div>
        <div class="products-grid">${products.map(productCardHTML).join("")}</div>
      </div>`).join("")}
    <div class="category" id="panel-search" hidden>
      <div class="category__header"><h3>Resultados</h3><p id="search-count"></p></div>
      <div class="products-grid" id="search-results"></div>
    </div>`
  applySearch()
}

const activateTab = (id, { focus = false } = {}) => {
  activeTab = id
  saveData("menuTab", id)
  menuContainer.querySelectorAll("[role='tab']").forEach(t => {
    const on = t.id === `tab-${id}`
    t.setAttribute("aria-selected", String(on))
    t.tabIndex = on ? 0 : -1
    if (on && focus) t.focus()
  })
  menuContainer.querySelectorAll("[role='tabpanel']").forEach(p => { p.hidden = p.id !== `panel-${id}` })
}

menuContainer.addEventListener("click", (e) => {
  const tab = e.target.closest("[role='tab']")
  if (tab) {
    $("menu-search").value = ""
    applySearch()
    activateTab(tab.id.replace("tab-", ""))
  }
})

menuContainer.addEventListener("keydown", (e) => {
  const tabs = [...menuContainer.querySelectorAll("[role='tab']")]
  const i = tabs.indexOf(document.activeElement)
  if (i === -1) return
  const target = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
  if (target === undefined) return
  e.preventDefault()
  activateTab(tabs[target].id.replace("tab-", ""), { focus: true })
})

// Buscador: por nombre, descripción o categoría, sin acentos
const applySearch = () => {
  const q = plain($("menu-search").value.trim())
  const searchPanel = $("panel-search")
  const tabsEl = menuContainer.querySelector(".menu-tabs")
  if (!searchPanel) return
  if (!q) {
    searchPanel.hidden = true
    tabsEl.hidden = false
    $("search-empty").hidden = true
    activateTab(activeTab)
    return
  }
  const results = catalog.filter(p => p.category !== "merch" && plain(`${p.name} ${p.description} ${categoryName(p.category)}`).includes(q))
  menuContainer.querySelectorAll("[role='tabpanel']").forEach(p => { p.hidden = true })
  tabsEl.hidden = true
  searchPanel.hidden = !results.length
  $("search-results").innerHTML = results.map(productCardHTML).join("")
  $("search-count").textContent = `${results.length} ${results.length === 1 ? "producto" : "productos"}`
  $("search-empty").hidden = results.length > 0
}
$("menu-search").addEventListener("input", applySearch)

// Merch
const merchContainer = $("merch-container")
const renderMerch = () => { merchContainer.innerHTML = catalog.filter(p => p.category === "merch").map(productCardHTML).join("") }

// "¿Lo mismo de la otra vez?"
const renderRepeat = () => {
  const box = $("repeat-order")
  const last = getData(LAST_CART_KEY)
  const lines = cart.length || !Array.isArray(last) ? [] : priceLines(last, catalog)
  if (!lines.length) { box.innerHTML = ""; return }
  const total = lines.reduce((a, l) => a + l.lineTotal, 0)
  box.innerHTML = `
    <div class="repeat">
      <span class="repeat__icon" aria-hidden="true">🔁</span>
      <span class="repeat__text"><b>¿Lo mismo de la otra vez?</b>
        <small>${escapeHTML(lines.map(l => `${l.quantity}× ${l.name}`).join(", "))} · ${formatPrice(total)}</small></span>
      <button type="button" class="btn-primary btn-small" data-repeat>Repetir</button>
      <button type="button" class="repeat__close" data-repeat-dismiss aria-label="No, gracias">✕</button>
    </div>`
}

$("repeat-order").addEventListener("click", (e) => {
  if (e.target.closest("[data-repeat-dismiss]")) { removeData(LAST_CART_KEY); renderRepeat(); return }
  if (!e.target.closest("[data-repeat]")) return
  const last = getData(LAST_CART_KEY)
  priceLines(last, catalog).forEach(l => { cart = addToCart(cart, l) })
  updateCart(cart)
  showToast("Listo: tu pedido de la otra vez 🍕")
  $("order").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" })
})

// ========================
// VENTANA (producto, sellos, reservas, confirmación, reseña)
// ========================

const sheet = $("sheet")
const sheetBody = $("sheet-body")
let sheetCleanup = null

const openSheet = (html, { onClose } = {}) => {
  sheetCleanup?.()
  sheetCleanup = onClose ?? null
  sheetBody.innerHTML = html
  if (!sheet.open) sheet.showModal()
  sheetBody.querySelector("[autofocus]")?.focus()
}
const closeSheet = () => sheet.close()
$("sheet-close").addEventListener("click", closeSheet)
sheet.addEventListener("close", () => { sheetCleanup?.(); sheetCleanup = null })
sheet.addEventListener("click", (e) => { if (e.target === sheet) closeSheet() })

document.addEventListener("click", (e) => {
  const opener = e.target.closest("[data-open]")
  if (opener?.dataset.open === "reservation") openReservation()
  if (opener?.dataset.open === "stamps") openStamps()
})

// Ficha del producto: tamaño, extras, nota y cantidad
const openProduct = (value) => {
  const product = findProduct(value, catalog)
  if (!product || product.soldOut) return
  const extras = getExtrasFor(product)
  const state = { size: defaultSize(product)?.name ?? null, extras: new Set(), quantity: 1 }

  const unit = () => {
    const base = state.size ? product.sizes.find(s => s.name === state.size).price : product.price
    return base + extras.filter(e => state.extras.has(e.id)).reduce((a, e) => a + e.price, 0)
  }

  const draw = () => {
    const note = sheetBody.querySelector("#product-note")?.value ?? ""
    openSheet(`
      <div class="product-sheet">
        <div class="product-sheet__media${product.image ? " has-photo" : ""}" aria-hidden="true">${mediaHTML(product, { lazy: false })}</div>
        <span class="product__category">${escapeHTML(categoryName(product.category))}</span>
        <h3 id="sheet-title">${escapeHTML(product.name)}</h3>
        <p class="product-sheet__desc">${escapeHTML(product.description)}</p>
        ${product.sizes?.length ? `
          <fieldset class="option-group"><legend>${optionLabel(product)}</legend>
            ${product.sizes.map(s => `
              <label class="option"><input type="radio" name="size" value="${escapeHTML(s.name)}" ${s.name === state.size ? "checked" : ""}>
                <span>${escapeHTML(s.name)}</span><b>${formatPrice(s.price)}</b></label>`).join("")}
          </fieldset>` : ""}
        ${extras.length ? `
          <fieldset class="option-group"><legend>Extras <small>(opcional)</small></legend>
            ${extras.map(x => `
              <label class="option"><input type="checkbox" name="extra" value="${escapeHTML(x.id)}" ${state.extras.has(x.id) ? "checked" : ""}>
                <span>${escapeHTML(x.name)}</span><b>+${formatPrice(x.price)}</b></label>`).join("")}
          </fieldset>` : ""}
        <label for="product-note">Nota (opcional)</label>
        <input id="product-note" maxlength="80" placeholder="Ej.: sin cebolla, bien cocida" value="${escapeHTML(note)}">
        <div class="product-sheet__footer">
          <div class="stepper" role="group" aria-label="Cantidad">
            <button type="button" data-qty="-1" aria-label="Menos">−</button>
            <span aria-live="polite">${state.quantity}</span>
            <button type="button" data-qty="1" aria-label="Más">+</button>
          </div>
          <button type="button" class="btn-primary product-sheet__add" data-add>Agregar · ${formatPrice(unit() * state.quantity)}</button>
        </div>
      </div>`)
  }

  draw()
  sheetBody.onchange = (e) => {
    if (e.target.name === "size") state.size = e.target.value
    if (e.target.name === "extra") e.target.checked ? state.extras.add(e.target.value) : state.extras.delete(e.target.value)
    const addButton = sheetBody.querySelector("[data-add]")
    if (addButton) addButton.textContent = `Agregar · ${formatPrice(unit() * state.quantity)}`
  }
  sheetBody.onclick = (e) => {
    const qty = e.target.closest("[data-qty]")
    if (qty) {
      state.quantity = Math.max(1, Math.min(30, state.quantity + Number(qty.dataset.qty)))
      sheetBody.querySelector(".stepper span").textContent = state.quantity
      sheetBody.querySelector("[data-add]").textContent = `Agregar · ${formatPrice(unit() * state.quantity)}`
      return
    }
    if (!e.target.closest("[data-add]")) return
    updateCart(addToCart(cart, {
      value: product.value, size: state.size, extras: [...state.extras],
      note: sheetBody.querySelector("#product-note").value, quantity: state.quantity
    }))
    closeSheet()
    showToast(`Agregado: ${product.name}`)
    bumpOrderBar()
  }
}

// Clic en una tarjeta o en su "+": con tamaños o extras abre la ficha; si no, agrega directo
const handleProductClick = (e) => {
  const card = e.target.closest(".product, [data-product]")
  if (!card) return
  const value = card.dataset.value ?? card.dataset.product
  const product = findProduct(value, catalog)
  if (!product || product.soldOut) return
  const quick = e.target.closest("[data-action='add']") && !product.sizes?.length && !getExtrasFor(product).length
  if (quick) {
    updateCart(addToCart(cart, { value, size: null, extras: [], note: "", quantity: 1 }))
    showToast(`Agregado: ${product.name}`)
    bumpOrderBar()
  } else {
    sheetBody.onchange = null
    sheetBody.onclick = null
    openProduct(value)
  }
}
menuContainer.addEventListener("click", handleProductClick)
merchContainer.addEventListener("click", handleProductClick)
$("promos").addEventListener("click", handleProductClick)

// ========================
// CARRITO
// ========================

let cart = []
const loadCart = () => {
  cart = priceLines(getData(CART_KEY) ?? [], catalog).map(l => ({ value: l.value, size: l.size, extras: l.extras.map(e => e.id), note: l.note, quantity: l.quantity }))
}

const getType = () => $("order-form").querySelector("input[name='fulfillment']:checked")?.value ?? "delivery"
let useStamp = false

const currentTotals = () => computeTotals({ cart, type: getType(), useStamp, phone: $("phone").value }, settings)

const renderCart = () => {
  const { lines, subtotal, deliveryFee, packaging, stampDiscount, total } = currentTotals()
  $("cart-items").innerHTML = lines.map(l => `
    <li class="cart__item">
      <div class="cart__info">
        <span class="cart__name">${escapeHTML(l.name)}</span>
        ${[l.size, l.extras.length ? "+ " + l.extras.map(e => e.name).join(", ") : "", l.note ? "✎ " + l.note : ""].filter(Boolean).length
          ? `<small class="cart__detail">${escapeHTML([l.size, l.extras.length ? "+ " + l.extras.map(e => e.name).join(", ") : "", l.note ? "✎ " + l.note : ""].filter(Boolean).join(" · "))}</small>` : ""}
      </div>
      <div class="cart__controls">
        <button type="button" data-action="decrease" data-key="${escapeHTML(l.key)}" aria-label="Quitar una unidad de ${escapeHTML(l.name)}">−</button>
        <span class="cart__quantity">${l.quantity}</span>
        <button type="button" data-action="increase" data-key="${escapeHTML(l.key)}" aria-label="Agregar una unidad de ${escapeHTML(l.name)}">+</button>
      </div>
      <span class="cart__line-total">${formatPrice(l.lineTotal)}</span>
      <button type="button" class="cart__remove" data-action="remove" data-key="${escapeHTML(l.key)}" aria-label="Quitar ${escapeHTML(l.name)} del pedido">Quitar</button>
    </li>`).join("")
  $("cart-empty").hidden = lines.length > 0

  const rows = lines.length ? [
    ["Productos", formatPrice(subtotal)],
    deliveryFee ? ["Delivery", formatPrice(deliveryFee)] : null,
    packaging ? ["Empaque", formatPrice(packaging)] : null,
    stampDiscount ? ["🎁 Cena gratis (sellos)", `−${formatPrice(stampDiscount)}`] : null
  ].filter(Boolean) : []
  $("cart-totals").innerHTML = `
    ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}
    <div class="cart__total"><dt>Total</dt><dd><strong>${formatPrice(total)}</strong>${bolivares(total) ? `<small>${bolivares(total)} · ${rateText()}</small>` : ""}</dd></div>`

  const units = countUnits(cart)
  $("order-bar").hidden = !units || orderInView
  $("order-bar-count").textContent = units
  $("order-bar-total").textContent = formatPrice(total)
  renderPayDetails()
  renderStampBox()
}

const updateCart = (newCart) => {
  cart = newCart
  saveData(CART_KEY, cart)
  renderCart()
  renderRepeat()
}

$("cart").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]")
  if (!button) return
  const { action, key } = button.dataset
  const next = { increase: () => changeQuantity(cart, key, 1), decrease: () => changeQuantity(cart, key, -1), remove: () => removeFromCart(cart, key) }[action]?.()
  if (!next) return
  updateCart(next)
  ;(document.querySelector(`#cart-items button[data-action="${action}"][data-key="${CSS.escape(key)}"]`) ?? $("cart-title")).focus()
})

// Barra fija del pedido en el teléfono (se esconde cuando ya estás en el pedido)
let orderInView = false
new IntersectionObserver(([entry]) => {
  orderInView = entry.isIntersecting
  $("order-bar").hidden = !countUnits(cart) || orderInView
}, { threshold: 0.1 }).observe($("order"))

const bumpOrderBar = () => {
  if (reducedMotion) return
  $("order-bar").animate([{ transform: "translateX(-50%) scale(1)" }, { transform: "translateX(-50%) scale(1.06)" }, { transform: "translateX(-50%) scale(1)" }], { duration: 320 })
}

// ========================
// FORMULARIO DEL PEDIDO
// ========================

const form = $("order-form")
const fieldsets = { delivery: $("delivery-fields"), pickup: $("pickup-fields"), mesa: $("mesa-fields") }
let selectedPayment = business.paymentMethods[0].id
let mapLink = ""
let cashPhoto = ""

const setFulfillment = (type) => {
  Object.entries(fieldsets).forEach(([k, fs]) => { fs.hidden = k !== type; fs.disabled = k !== type })
  const payment = $("payment-fields")
  payment.hidden = type === "mesa"
  payment.disabled = type === "mesa"
  $("phone").required = type !== "mesa"
  $("phone-label").textContent = type === "mesa" ? "Teléfono (opcional, para tus sellos)" : "Teléfono"
  renderCart()
}

form.addEventListener("change", (e) => {
  if (e.target.name === "fulfillment") setFulfillment(e.target.value)
  if (e.target.name === "payment") { selectedPayment = e.target.value; renderPayDetails() }
  if (e.target.matches("[data-use-stamp]")) { useStamp = e.target.checked; renderCart() }
  if (e.target.matches("[data-cash-photo]")) readCashPhoto(e.target.files?.[0])
})

$("pay-options").innerHTML = business.paymentMethods.map((m, i) => `
  <label class="pay-option"><input type="radio" name="payment" value="${m.id}" ${i === 0 ? "checked" : ""}><span>${escapeHTML(m.name)}</span></label>`).join("")

const renderPayDetails = () => {
  const method = business.paymentMethods.find(m => m.id === selectedPayment)
  const info = business.paymentInfo[selectedPayment] ?? []
  const total = currentTotals().total
  const ref = $("pay-details").querySelector("#pay-ref")?.value ?? ""
  $("pay-details").innerHTML = `
    ${info.length ? `<dl class="pay-info">${info.map(([k, v]) => `
      <div><dt>${escapeHTML(k)}</dt><dd><b>${escapeHTML(v)}</b> <button type="button" class="copy" data-copy="${escapeHTML(v)}">Copiar</button></dd></div>`).join("")}
      ${selectedPayment === "pago-movil" && bolivares(total) ? `<div><dt>Monto</dt><dd><b>${bolivares(total)}</b> <button type="button" class="copy" data-copy="${(total * settings.exchangeRate).toFixed(2).replace(".", ",")}">Copiar</button></dd></div>
        <div><dt>Tasa BCV</dt><dd>${rateText().replace("tasa BCV ", "")} Bs/$</dd></div>` : ""}
      ${["zelle", "binance"].includes(selectedPayment) && total ? `<div><dt>Monto</dt><dd><b>${formatPrice(total)}</b></dd></div>` : ""}
    </dl><p class="demo-note">Demo: datos de pago de ejemplo.</p>` : ""}
    ${method?.needsRef ? `
      <label for="pay-ref">Últimos 4 números de la referencia (si ya pagaste)</label>
      <input id="pay-ref" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${escapeHTML(ref)}" placeholder="1234">` : ""}
    ${method?.needsCashPhoto ? `
      <div class="cash-photo">
        ${bolivares(total) ? `<p class="form-hint">Si pagas en bolívares: <b>${bolivares(total)}</b> (${rateText()}).</p>` : ""}
        <p class="form-hint">📸 Tómale una foto al billete o billetes con que vas a pagar, así te llevamos el vuelto justo.</p>
        <label class="cash-photo__button ${cashPhoto ? "has-photo" : ""}" ${cashPhoto ? `style="background-image:url('${cashPhoto}')"` : ""}>
          <input type="file" accept="image/*" capture="environment" data-cash-photo class="sr-only">
          <span>${cashPhoto ? "Cambiar foto" : "📷 Tomar foto del billete"}</span>
        </label>
      </div>` : ""}`
}

// Achica la foto en el teléfono (en la demo solo se usa para la vista previa)
const readCashPhoto = async (file) => {
  if (!file) return
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url })
    const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(img.naturalWidth * k)
    canvas.height = Math.round(img.naturalHeight * k)
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height)
    cashPhoto = canvas.toDataURL("image/jpeg", 0.7)
    renderPayDetails()
  } catch {
    showToast("No se pudo leer la foto: prueba de nuevo")
  } finally {
    URL.revokeObjectURL(url)
  }
}

$("pay-details").addEventListener("click", async (e) => {
  const copy = e.target.closest("[data-copy]")
  if (!copy) return
  try { await navigator.clipboard.writeText(copy.dataset.copy); showToast("Copiado ✓") } catch { showToast(copy.dataset.copy) }
})

$("location-button").addEventListener("click", (e) => {
  const button = e.currentTarget
  if (!navigator.geolocation) return showToast("Tu teléfono no comparte la ubicación")
  button.textContent = "📍 Buscando…"
  navigator.geolocation.getCurrentPosition(
    (p) => {
      mapLink = `https://www.google.com/maps/search/?api=1&query=${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`
      button.textContent = "📍 Ubicación agregada ✓"
    },
    () => { button.textContent = "📍 Agregar mi ubicación"; showToast("No se pudo tomar la ubicación") },
    { enableHighAccuracy: true, timeout: 12000 })
})

// Tarjeta de sellos dentro del pedido
const renderStampBox = () => {
  const box = $("stamp-box")
  const stamps = getType() !== "mesa" ? getStamps($("phone").value) : null
  if (!stamps) { box.hidden = true; useStamp = false; return }
  const hasPrize = cart.some(l => stampCard.prizeIds.includes(l.value))
  const { total } = currentTotals()
  box.hidden = false
  box.innerHTML = stamps.count >= stamps.goal
    ? hasPrize
      ? `<label class="stamp-box__use"><input type="checkbox" data-use-stamp ${useStamp ? "checked" : ""}> 🎁 Usar mi cena gratis en este pedido</label><small>${escapeHTML(stampCard.prizeText)}</small>`
      : `🎁 <b>¡Tienes una cena gratis!</b><small>Agrega una Pepperoni o una Mamasitas para usarla en este pedido.</small>`
    : `🎟 Llevas <b>${stamps.count} de ${stamps.goal}</b> sellos<small>${total >= stampCard.minOrder ? "Este pedido suma 1 cuando lo pagues." : `Los pedidos de ${formatPrice(stampCard.minOrder)} o más suman 1 sello.`}</small>`
  if (!(stamps.count >= stamps.goal && hasPrize)) useStamp = false
}

let phoneTimer = null
$("phone").addEventListener("input", () => {
  clearTimeout(phoneTimer)
  phoneTimer = setTimeout(renderCart, 400)
})

// Horas para pick-up: cada 30 min desde dentro de ~45 min
const slot = new Date()
slot.setMinutes(slot.getMinutes() + 45)
slot.setMinutes(Math.ceil(slot.getMinutes() / 30) * 30, 0, 0)
for (let i = 0; i < 6; i++) {
  const label = slot.toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" })
  $("pickup-time").insertAdjacentHTML("beforeend", `<option value="${label}">${label}</option>`)
  slot.setMinutes(slot.getMinutes() + 30)
}

const renderNotices = () => {
  const status = getBusinessStatus()
  const notice = $("closed-notice")
  const text = !settings.ordersOpen
    ? "⏸ En este momento no estamos recibiendo pedidos en línea. Escríbenos por WhatsApp."
    : status.kitchenClosed ? "🟠 La cocina ya cerró: escríbenos por WhatsApp para ver qué podemos prepararte."
    : !status.isOpen ? `🔴 Ahora estamos cerrados (${status.text.replace("Cerrado · ", "")}). Tu pedido lo atendemos apenas abramos.` : ""
  notice.hidden = !text
  notice.textContent = text
  $("submit-order").disabled = !settings.ordersOpen
  $("delivery-hint").textContent = `Te lo llevamos · ${formatPrice(settings.deliveryFee)}`
  $("delivery-note").textContent = `Delivery ${formatPrice(settings.deliveryFee)}. Si estás lejos de la zona te confirmamos por WhatsApp.`
}

const showError = (message) => {
  $("order-error").textContent = message
  $("order-error").hidden = !message
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  showError("")
  if (!cart.length) return showError("Agrega al menos un producto de la carta.")
  const type = getType()
  const method = business.paymentMethods.find(m => m.id === selectedPayment)
  if (type !== "mesa" && method?.needsCashPhoto && !cashPhoto) return showError("📸 Falta la foto del billete.")

  const button = $("submit-order")
  button.disabled = true
  button.textContent = "Enviando…"
  try {
    const order = await submitOrder({
      items: cart, type,
      name: $("full-name").value, phone: $("phone").value,
      address: $("address").value, reference: "", mapLink,
      pickupTime: $("pickup-time").value, mesa: $("mesa").value,
      paymentMethod: selectedPayment, paymentRef: $("pay-ref")?.value ?? "", cashPhoto: Boolean(cashPhoto),
      notes: $("notes").value, useStamp
    })
    saveData(LAST_ORDER_KEY, order.id)
    saveData(LAST_CART_KEY, cart)
    if (type !== "mesa") saveData(CUSTOMER_KEY, order.customer.name)
    renderGreeting()
    cashPhoto = ""
    mapLink = ""
    useStamp = false
    $("location-button").textContent = "📍 Agregar mi ubicación"
    $("notes").value = ""
    updateCart([])
    renderLastOrder()
    openConfirmation(order.id)
    setTimeout(celebrate, 250)
  } catch (error) {
    showError(error.message || "No pudimos enviar tu pedido. Inténtalo de nuevo.")
  } finally {
    button.disabled = !settings.ordersOpen
    button.textContent = "Completar pedido"
  }
})

// ========================
// SEGUIMIENTO DEL PEDIDO
// ========================

const trackerHTML = (order) => {
  if (order.status === "cancelado") return `<p class="tracker__cancelled">Este pedido fue cancelado. Si tienes dudas, escríbenos por WhatsApp.</p>`
  const flow = ORDER_FLOW[order.type]
  const current = flow.indexOf(order.status)
  return `<ol class="tracker" style="--steps:${flow.length}">
    ${flow.map((s, i) => `<li class="tracker__step${i < current ? " is-done" : ""}${i === current ? " is-current" : ""}" ${i === current ? 'aria-current="step"' : ""}>${statusLabel(s, order.type)}</li>`).join("")}
  </ol>`
}

const paymentText = (order) => order.type === "mesa"
  ? "Pagas en la caja cuando quieras."
  : order.paymentStatus === "confirmado" ? "Pago confirmado ✓" : "Pago pendiente: la caja lo confirma en un momento."

let trackedOrderId = null

const renderConfirmation = () => {
  const order = getOrder(trackedOrderId)
  if (!order || !sheet.open) return
  const type = fulfillmentTypes[order.type]
  const where = order.type === "delivery" ? `Lo llevamos a: <strong>${escapeHTML(order.address)}</strong>`
    : order.type === "pickup" ? `Pasa a buscarlo: <strong>${escapeHTML(order.pickupTime)}</strong>`
    : `Mesa <strong>${Number(order.mesa)}</strong>`
  openSheet(`
    <div class="confirmation">
      <p class="confirmation__eyebrow">${order.status === "nuevo" ? "¡Pedido enviado!" : escapeHTML(statusLabel(order.status, order.type))}</p>
      <h3 id="sheet-title" class="confirmation__number">${formatOrderNumber(order.number)}</h3>
      <p>Gracias, ${escapeHTML(order.customer.name)}. ${type.icon} ${type.name} · ${where}</p>
      ${trackerHTML(order)}
      <ul class="confirmation__items">
        ${order.items.map(i => `<li><span>${i.quantity}× ${escapeHTML(i.name)}${i.size ? ` <small>${escapeHTML(i.size)}</small>` : ""}</span><span>${formatPrice(i.lineTotal)}</span></li>`).join("")}
        ${order.deliveryFee ? `<li><span>Delivery</span><span>${formatPrice(order.deliveryFee)}</span></li>` : ""}
        ${order.packaging ? `<li><span>Empaque</span><span>${formatPrice(order.packaging)}</span></li>` : ""}
        ${order.stampDiscount ? `<li><span>🎁 Cena gratis</span><span>−${formatPrice(order.stampDiscount)}</span></li>` : ""}
        <li class="confirmation__total"><span>Total</span><span>${formatPrice(order.total)}</span></li>
        ${bolivares(order.total) ? `<li class="confirmation__bs"><span>${rateText()}</span><span>${bolivares(order.total)}</span></li>` : ""}
      </ul>
      <p class="confirmation__payment">${escapeHTML(paymentText(order))}</p>
      <p class="demo-note">Demo: en la versión real aquí también puedes mandarnos el comprobante por WhatsApp. Abre la <a href="caja.html" target="_blank" rel="noopener">caja</a> y la <a href="cocina.html" target="_blank" rel="noopener">cocina</a> para ver cómo avanza.</p>
      <button type="button" class="btn-primary confirmation__close" data-close>Volver a la carta</button>
    </div>`)
  sheetBody.querySelector("[data-close]").onclick = closeSheet
}

const openConfirmation = (id) => {
  trackedOrderId = id
  sheetBody.onchange = null
  sheetBody.onclick = null
  if (!sheet.open) sheet.showModal()
  renderConfirmation()
}

const renderLastOrder = () => {
  document.querySelector(".last-order")?.remove()
  const order = getOrder(getData(LAST_ORDER_KEY))
  if (!order || order.status === "entregado" && Date.now() - new Date(order.updatedAt ?? order.createdAt) > 3 * 3600e3) return
  const box = document.createElement("div")
  box.className = "last-order"
  box.innerHTML = `
    <p>Tu último pedido <strong>${formatOrderNumber(order.number)}</strong> — ${formatPrice(order.total)}
      <button type="button" class="link-button" data-track>Ver detalle</button></p>
    ${trackerHTML(order)}
    <p class="last-order__time">Realizado a las ${formatTime(order.createdAt)} · ${escapeHTML(fulfillmentTypes[order.type].name)} · ${escapeHTML(paymentText(order))}</p>`
  box.querySelector("[data-track]").onclick = () => openConfirmation(order.id)
  $("order").querySelector("h2").after(box)
}

// ========================
// TARJETA DE SELLOS
// ========================

const openStamps = (error = "", value = "") => {
  sheetBody.onchange = null
  sheetBody.onclick = null
  const stamps = value ? getStamps(value) : null
  openSheet(`
    <h3 id="sheet-title">🎟 Tarjeta de sellos</h3>
    <p class="sheet__sub">${escapeHTML($("stamps-rules").textContent)}</p>
    <div class="stamp-card">${stampCardHTML(stamps ? Math.min(stamps.count, stamps.goal) : 0)}</div>
    ${stamps ? `<p class="stamp-card__text">${stamps.count >= stamps.goal
      ? "🎁 ¡Tienes tu cena gratis! Agrega una Pepperoni o una Mamasitas y márcala al pedir."
      : `Llevas ${stamps.count} de ${stamps.goal} sellos`}</p>` : ""}
    ${error ? `<p class="form-error">${escapeHTML(error)}</p>` : ""}
    <form class="sheet__form" data-stamps-form>
      <label for="stamp-id">Tu teléfono o tu cédula</label>
      <input id="stamp-id" autocomplete="off" placeholder="0414-1234567 o V-12345678" value="${escapeHTML(value)}" autofocus>
      <button type="submit" class="btn-primary">Ver mis sellos</button>
      <p class="demo-note">Demo: prueba con 0414-1234567 (tiene una cena gratis).</p>
    </form>`)
  sheetBody.querySelector("[data-stamps-form]").onsubmit = (e) => {
    e.preventDefault()
    const v = $("stamp-id").value
    if (!getStamps(v)) return openStamps("Escribe tu teléfono o tu cédula", v)
    openStamps("", v)
  }
}

// ========================
// RESERVAS
// ========================

const isoDay = (offset = 0) => {
  const d = new Date(Date.now() + offset * 864e5)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

const openReservation = () => {
  sheetBody.onchange = null
  sheetBody.onclick = null
  let people = 2
  openSheet(`
    <h3 id="sheet-title">📅 Reservar mesa</h3>
    <p class="sheet__sub">Te confirmamos por WhatsApp.</p>
    <form class="sheet__form" data-reservation-form>
      <label for="res-name">Tu nombre</label>
      <input id="res-name" autocomplete="name" maxlength="60" required value="${escapeHTML($("full-name").value)}" autofocus>
      <label for="res-phone">Teléfono</label>
      <input id="res-phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="0414-1234567" value="${escapeHTML($("phone").value)}">
      <div class="sheet__row">
        <div><label for="res-date">Día</label><input id="res-date" type="date" min="${isoDay()}" max="${isoDay(90)}" value="${isoDay()}" required></div>
        <div><label for="res-time">Hora</label><input id="res-time" type="time" value="20:00" required></div>
      </div>
      <label id="res-people-label">¿Cuántos son?</label>
      <div class="stepper" role="group" aria-labelledby="res-people-label">
        <button type="button" data-people="-1" aria-label="Menos">−</button><span aria-live="polite">2</span><button type="button" data-people="1" aria-label="Más">+</button>
      </div>
      <label for="res-note">Nota (opcional)</label>
      <input id="res-note" maxlength="200" placeholder="Cumpleaños, aniversario…">
      <p class="form-error" id="res-error" hidden></p>
      <button type="submit" class="btn-primary">Pedir reserva</button>
    </form>`)
  sheetBody.onclick = (e) => {
    const b = e.target.closest("[data-people]")
    if (!b) return
    people = Math.max(1, Math.min(50, people + Number(b.dataset.people)))
    sheetBody.querySelector(".stepper span").textContent = people
  }
  sheetBody.querySelector("[data-reservation-form]").onsubmit = async (e) => {
    e.preventDefault()
    const submit = e.target.querySelector("[type='submit']")
    submit.disabled = true
    submit.textContent = "Enviando…"
    try {
      const r = await createReservation({
        name: $("res-name").value, phone: $("res-phone").value, date: $("res-date").value,
        time: $("res-time").value, people, note: $("res-note").value
      })
      const when = new Date(`${r.date}T12:00`).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" })
      openSheet(`
        <div class="confirmation">
          <p class="confirmation__eyebrow">¡Reserva pedida!</p>
          <h3 id="sheet-title">📅 ${escapeHTML(when)} · ${hour12(r.time)}</h3>
          <p>${r.people} persona${r.people === 1 ? "" : "s"} a nombre de ${escapeHTML(r.name)}. Te escribimos por WhatsApp para confirmarla.</p>
          <p class="demo-note">Demo: la reserva aparece en la caja, en /admin y en la app de meseros.</p>
          <button type="button" class="btn-primary confirmation__close" data-close>Listo</button>
        </div>`)
      sheetBody.querySelector("[data-close]").onclick = closeSheet
      celebrate()
    } catch (error) {
      $("res-error").textContent = error.message
      $("res-error").hidden = false
      submit.disabled = false
      submit.textContent = "Pedir reserva"
    }
  }
}

// ========================
// RESEÑA (después de recibir el pedido)
// ========================

const maybeAskReview = () => {
  const order = getOrder(getData(LAST_ORDER_KEY))
  if (!order || order.status !== "entregado" || getData(REVIEWED_KEY) === order.id || document.querySelector(".review-card")) return
  const card = document.createElement("div")
  card.className = "review-card"
  card.setAttribute("role", "dialog")
  card.setAttribute("aria-label", "Califica tu pedido")
  card.innerHTML = `
    <button type="button" class="review-card__close" aria-label="Ahora no">✕</button>
    <b>¿Qué tal tu pedido ${formatOrderNumber(order.number)}?</b>
    <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" aria-label="${n} estrella${n > 1 ? "s" : ""}">★</button>`).join("")}</div>`
  document.body.appendChild(card)
  card.querySelector(".review-card__close").onclick = () => { saveData(REVIEWED_KEY, order.id); card.remove() }
  card.querySelectorAll("[data-star]").forEach(b => b.onclick = () => { card.remove(); openReview(order, Number(b.dataset.star)) })
}

const openReview = (order, stars) => {
  sheetBody.onchange = null
  openSheet(`
    <h3 id="sheet-title">¿Qué tal tu pedido?</h3>
    <p class="sheet__sub">Pedido ${formatOrderNumber(order.number)} · nos ayuda a mejorar</p>
    <div class="stars stars--big">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${n <= stars ? "on" : ""}" aria-label="${n} estrella${n > 1 ? "s" : ""}">★</button>`).join("")}</div>
    <label for="review-text">¿Algo que contarnos? (opcional)</label>
    <textarea id="review-text" rows="3" maxlength="300" placeholder="Lo que más te gustó o lo que podemos mejorar"></textarea>
    <button type="button" class="btn-primary" data-send-review>Enviar</button>`)
  sheetBody.onclick = (e) => {
    const star = e.target.closest("[data-star]")
    if (star) {
      stars = Number(star.dataset.star)
      sheetBody.querySelectorAll("[data-star]").forEach(b => b.classList.toggle("on", Number(b.dataset.star) <= stars))
      return
    }
    if (!e.target.closest("[data-send-review]")) return
    addReview({ orderNumber: order.number, stars, text: $("review-text").value, name: order.customer.name })
    saveData(REVIEWED_KEY, order.id)
    openSheet(`<h3 id="sheet-title">¡Gracias! ${stars >= 4 ? "🍕" : "🙏"}</h3><p class="sheet__sub">${stars >= 4 ? "Qué bueno que te gustó." : "Lo vamos a revisar para que la próxima sea mejor."}</p>`)
    setTimeout(closeSheet, 1800)
  }
}

// ========================
// ARRANQUE Y TIEMPO REAL
// ========================

const refreshCatalog = () => {
  settings = getSettings()
  catalog = getCatalog(settings)
  loadCart()
  renderHero()
  renderMenu()
  renderMerch()
  renderNotices()
  renderCart()
  renderRepeat()
}

refreshCatalog()
setFulfillment(getType())
renderStatus()
renderLastOrder()
maybeAskReview()
setInterval(() => { renderStatus(); renderNotices() }, 60000)

// Si la caja, la cocina o el encargado cambian algo en otra pestaña, la página se pone al día sola
subscribe((name) => {
  if (name === "settings" || name === "all") {
    const before = countUnits(cart)
    refreshCatalog()
    if (countUnits(cart) < before) showToast("Un producto de tu pedido se agotó y lo quitamos")
  }
  if (name === "orders" || name === "all") {
    renderLastOrder()
    renderConfirmation()
    maybeAskReview()
  }
})
document.addEventListener("seasonchange", refreshCatalog)
