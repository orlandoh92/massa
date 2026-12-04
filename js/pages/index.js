import { saveData, getData, removeData } from "./storage.js"
import { addToCart, changeQuantity, removeFromCart, getCartTotal, sanitizeCart } from "./cart.js"
import { business, menuCategories, menuItems, merchItems } from "./data.js"

// Animation system
document.documentElement.classList.add("js-loaded")

// Everything that can go in the cart: food + merch
const catalog = [...menuItems, ...merchItems]

const now = new Date()
const today = now.getDay()       // 0 = Sunday ... 6 = Saturday
const currentHour = now.getHours()

// ========================
// PURE HELPERS
// ========================

// Returns greeting based on current hour
const getGreeting = (hour) => {
  if (hour < 12) return "Buenos días"
  if (hour < 18) return "Buenas tardes"
  return "Buenas noches"
}

// Formats a number as price string
const formatPrice = (price) => `$${Number(price).toFixed(2)}`

// Returns product object by its value (id)
const getProductByValue = (value) =>
  catalog.find(item => item.value === value)

// Returns the products of a menu category ("recomendados" is virtual)
const getProductsByCategory = (items, categoryId) =>
  categoryId === "recomendados"
    ? items.filter(item => item.recommended)
    : items.filter(item => item.category === categoryId)

const getCategoryName = (categoryId) =>
  menuCategories.find(c => c.id === categoryId)?.name ?? ""

// Turns "Edición local" into "edicion-local" (for CSS modifiers)
const slugify = (text) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "-")

// Returns business status for a given day and hour
const getBusinessStatus = (day, hour, schedule) => {
  const isWeekend = (d) => d === 0 || d === 6
  const hoursFor = (d) => (isWeekend(d) ? schedule.weekend : schedule.weekday)
  const crossesMidnight = ({ open, close }) => close < open

  const todayHours = hoursFor(day)
  const yesterdayHours = hoursFor((day + 6) % 7)

  const openFromToday =
    hour >= todayHours.open &&
    (crossesMidnight(todayHours) || hour < todayHours.close)
  const openFromYesterday =
    crossesMidnight(yesterdayHours) && hour < yesterdayHours.close

  const isOpen = openFromToday || openFromYesterday

  return { isOpen, status: isOpen ? "Abierto ahora" : "Cerrado ahora" }
}

// ========================
// TEMPLATES
// ========================

// One product card (used by the menu and the merch section)
const productCardHTML = (item, { showCategory = false } = {}) => {
  const { value, name, price, description, icon, category, tags = [] } = item

  const tagsHTML = tags.length
    ? `<ul class="product__tags">${tags
        .map(tag => `<li class="tag tag--${slugify(tag)}">${tag}</li>`)
        .join("")}</ul>`
    : ""

  return `
    <article class="product" data-value="${value}" data-category="${category}">
      <div class="product__media" aria-hidden="true">${icon}</div>
      <div class="product-info">
        ${showCategory ? `<span class="product__category">${getCategoryName(category)}</span>` : ""}
        <h4>${name}</h4>
        <p>${description}</p>
        ${tagsHTML}
        <div class="product__footer">
          <span class="price">${formatPrice(price)}</span>
          <button type="button"
            class="product__add"
            data-action="add"
            data-value="${value}"
            aria-label="Agregar ${name} al pedido">Agregar</button>
        </div>
      </div>
    </article>
  `
}

// ========================
// CART STATE
// ========================

let cart = sanitizeCart(getData("cart"), catalog)

// Draws the cart on screen from the cart state
const renderCart = () => {
  const itemsList = document.getElementById("cart-items")
  const emptyMessage = document.getElementById("cart-empty")
  const totalElement = document.getElementById("cart-total")
  if (!itemsList || !emptyMessage || !totalElement) return

  // Combine each cart line with its product data (name, price) from the catalog
  const lines = cart
    .map(line => {
      const product = getProductByValue(line.value)
      return product ? { ...product, quantity: line.quantity } : null
    })
    .filter(Boolean)

  itemsList.innerHTML = lines.map(({ value, name, price, quantity }) => `
    <li class="cart__item">
      <span class="cart__name">${name}</span>
      <div class="cart__controls">
        <button type="button" data-action="decrease" data-value="${value}"
                aria-label="Quitar una unidad de ${name}">−</button>
        <span class="cart__quantity">${quantity}</span>
        <button type="button" data-action="increase" data-value="${value}"
                aria-label="Agregar una unidad de ${name}">+</button>
      </div>
      <span class="cart__line-total">${formatPrice(price * quantity)}</span>
      <button type="button" class="cart__remove" data-action="remove" data-value="${value}"
              aria-label="Quitar ${name} del pedido">Quitar</button>
    </li>
  `).join("")

  emptyMessage.hidden = lines.length > 0
  totalElement.textContent = formatPrice(getCartTotal(cart, catalog))
}

// The single entry point to change the cart: update, save and redraw
const updateCart = (newCart) => {
  cart = newCart
  saveData("cart", cart)
  renderCart()
}

renderCart()

// ========================
// HEADER & HERO
// ========================

const heroTitle = document.querySelector("#hero h2")
if (heroTitle) {
  heroTitle.textContent = `¡${getGreeting(currentHour)}! Bienvenido a ${business.name}`
}

const statusElement = document.getElementById("business-status")
if (statusElement) {
  const { isOpen, status } = getBusinessStatus(today, currentHour, business.schedule)
  statusElement.textContent = status
  statusElement.classList.add(isOpen ? "status--open" : "status--closed")
}

// Hamburger menu
const menuToggle = document.getElementById("menu-toggle")
const navMenu = document.getElementById("main-nav")

if (menuToggle && navMenu) {
  const setNavOpen = (open) => {
    navMenu.classList.toggle("nav--open", open)
    menuToggle.setAttribute("aria-expanded", String(open))
    menuToggle.setAttribute("aria-label", open ? "Cerrar menú de navegación" : "Abrir menú de navegación")
  }

  menuToggle.addEventListener("click", () => {
    setNavOpen(!navMenu.classList.contains("nav--open"))
  })

  // Close menu when a nav link is clicked
  navMenu.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => setNavOpen(false))
  })
}

// ========================
// MENU (tabs by category)
// ========================

const menuContainer = document.getElementById("menu-container")

const activateTab = (categoryId, { focus = false } = {}) => {
  if (!menuContainer) return
  const tab = menuContainer.querySelector(`#tab-${categoryId}`)
  if (!tab) return

  menuContainer.querySelectorAll("[role='tab']").forEach(t => {
    const selected = t === tab
    t.setAttribute("aria-selected", String(selected))
    t.tabIndex = selected ? 0 : -1
  })

  menuContainer.querySelectorAll("[role='tabpanel']").forEach(panel => {
    panel.hidden = panel.id !== `panel-${categoryId}`
  })

  if (focus) tab.focus()
  saveData("menuTab", categoryId)
}

if (menuContainer) {
  const categories = menuCategories
    .map(category => ({ ...category, products: getProductsByCategory(menuItems, category.id) }))
    .filter(category => category.products.length > 0)

  const tabsHTML = categories.map(({ id, name, icon, products }) => `
    <button type="button" class="menu-tab" role="tab"
      id="tab-${id}" aria-controls="panel-${id}" aria-selected="false" tabindex="-1">
      <span aria-hidden="true">${icon}</span> ${name}
      <span class="menu-tab__count" aria-label="${products.length} productos">${products.length}</span>
    </button>
  `).join("")

  const panelsHTML = categories.map(({ id, name, description, products }) => `
    <div class="category" role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}" tabindex="0" hidden>
      <div class="category__header">
        <h3>${name}</h3>
        <p>${description}</p>
      </div>
      <div class="products-grid">
        ${products.map(item => productCardHTML(item, { showCategory: id === "recomendados" })).join("")}
      </div>
    </div>
  `).join("")

  menuContainer.innerHTML = `
    <div class="menu-tabs" role="tablist" aria-label="Categorías del menú">${tabsHTML}</div>
    ${panelsHTML}
  `

  // Restore the last tab the visitor saw (if it still exists)
  const savedTab = getData("menuTab")
  const initialTab = categories.some(c => c.id === savedTab) ? savedTab : categories[0]?.id
  if (initialTab) activateTab(initialTab)

  const tablist = menuContainer.querySelector("[role='tablist']")

  tablist.addEventListener("click", (e) => {
    const tab = e.target.closest("[role='tab']")
    if (tab) activateTab(tab.id.replace("tab-", ""))
  })

  // Keyboard navigation between tabs (WAI-ARIA tabs pattern)
  tablist.addEventListener("keydown", (e) => {
    const tabs = [...tablist.querySelectorAll("[role='tab']")]
    const index = tabs.indexOf(document.activeElement)
    if (index === -1) return

    const targets = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }
    if (!(e.key in targets)) return

    e.preventDefault()
    activateTab(tabs[targets[e.key]].id.replace("tab-", ""), { focus: true })
  })
}

// ========================
// MERCH
// ========================

const merchContainer = document.getElementById("merch-container")

if (merchContainer) {
  merchContainer.innerHTML = merchItems.map(item => productCardHTML(item)).join("")
}

// ========================
// GAME LINK
// ========================

const gameLink = document.getElementById("game-link")

if (gameLink) {
  if (business.links.game) {
    gameLink.href = business.links.game
    gameLink.setAttribute("aria-label", `Jugar al videojuego de ${business.name} — abre en nueva pestaña`)
  } else {
    // No URL configured yet: show the button as "coming soon"
    gameLink.removeAttribute("href")
    gameLink.removeAttribute("target")
    gameLink.setAttribute("aria-disabled", "true")
    gameLink.querySelector(".game-cta__label").textContent = "Próximamente"
  }
}

// ========================
// ORDER FORM SELECT
// ========================

const itemSelect = document.getElementById("item")

// Sets the select value and its "has value" style in one place
const setSelectValue = (value) => {
  if (!itemSelect) return
  itemSelect.value = value
  itemSelect.classList.toggle("selected", Boolean(itemSelect.value))
}

if (itemSelect) {
  const groups = [
    ...menuCategories
      .filter(c => c.id !== "recomendados")
      .map(c => ({ label: c.name, items: getProductsByCategory(menuItems, c.id) })),
    { label: "Merch", items: merchItems }
  ]

  itemSelect.insertAdjacentHTML("beforeend", groups
    .filter(group => group.items.length)
    .map(({ label, items }) => `
      <optgroup label="${label}">
        ${items.map(({ value, name, price }) =>
          `<option value="${value}">${name} - ${formatPrice(price)}</option>`).join("")}
      </optgroup>
    `).join(""))

  itemSelect.addEventListener("change", () => setSelectValue(itemSelect.value))
}

// ========================
// PRODUCT SELECTION
// ========================

// A product can appear twice (e.g. in "Recomendados" and its own category)
const highlightProduct = (value) => {
  document.querySelectorAll(".product--selected").forEach(p => p.classList.remove("product--selected"))
  if (!value) return
  document.querySelectorAll(`.product[data-value="${value}"]`).forEach(p => p.classList.add("product--selected"))
}

const clearSelection = () => {
  highlightProduct(null)
  setSelectValue("")
  removeData("selectedProduct")
}

// Restore previously selected product
const savedValue = getData("selectedProduct")

if (getProductByValue(savedValue)) {
  highlightProduct(savedValue)
  setSelectValue(savedValue)
} else if (savedValue) {
  removeData("selectedProduct")   // había un dato guardado, pero no es válido
}

// Clicks on product cards (menu and merch) via event delegation
const handleProductClick = (e) => {
  // 1. "Agregar" button → add to cart
  const addButton = e.target.closest("button[data-action='add']")
  if (addButton) {
    updateCart(addToCart(cart, addButton.dataset.value))
    return
  }

  // 2. Anywhere else on the card → select it in the form
  const product = e.target.closest(".product")
  if (!product) return

  highlightProduct(product.dataset.value)
  setSelectValue(product.dataset.value)
  saveData("selectedProduct", product.dataset.value)
}

menuContainer?.addEventListener("click", handleProductClick)
merchContainer?.addEventListener("click", handleProductClick)

// Clear selection with Escape key
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.querySelector(".product--selected")) clearSelection()
})

// ========================
// CART BUTTONS (−, +, Quitar)
// ========================

const cartElement = document.getElementById("cart")

if (cartElement) {
  cartElement.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-action]")
    if (!button) return

    const { action, value } = button.dataset
    const actions = {
      increase: () => changeQuantity(cart, value, 1),
      decrease: () => changeQuantity(cart, value, -1),
      remove: () => removeFromCart(cart, value)
    }
    if (!actions[action]) return

    updateCart(actions[action]())

    // Keep keyboard focus after the cart is redrawn
    const sameButton = document.querySelector(
      `#cart-items button[data-action="${action}"][data-value="${value}"]`
    )
    ;(sameButton ?? document.getElementById("cart-title"))?.focus()
  })
}

// ========================
// LAST ORDER
// ========================

const renderLastOrder = () => {
  const lastOrder = getData("lastOrder")
  const heading = document.querySelector("#order h2")
  if (!heading || !lastOrder?.total) return

  // Supports the current format (items[]) and the old one (product)
  const items = Array.isArray(lastOrder.items)
    ? lastOrder.items.filter(i => typeof i === "string")
    : [lastOrder.product].filter(Boolean)
  if (!items.length) return

  document.querySelector(".last-order")?.remove()

  const box = document.createElement("div")
  box.className = "last-order"

  const summary = document.createElement("p")
  const strong = document.createElement("strong")
  strong.textContent = items.join(", ")
  summary.append("Tu último pedido: ", strong, ` — ${lastOrder.total}`)

  const time = document.createElement("p")
  time.className = "last-order__time"
  time.textContent = `Realizado el ${lastOrder.timestamp}`

  box.append(summary, time)
  heading.after(box)
}

renderLastOrder()

// ========================
// FORM SUBMISSION
// ========================

const orderForm = document.querySelector("#order form")

if (orderForm) {
  orderForm.addEventListener("submit", (e) => {
    e.preventDefault()

    const name = document.getElementById("full-name").value.trim()
    const phone = document.getElementById("phone").value.trim()
    const notes = document.getElementById("notes").value.trim()
    const selected = itemSelect?.value

    // The order is the cart, plus the product chosen in the select if it isn't already there
    const orderCart = selected && !cart.some(line => line.value === selected)
      ? addToCart(cart, selected)
      : cart

    if (orderCart.length === 0) {
      alert("Agrega al menos un producto a tu pedido.")
      return
    }

    const items = orderCart
      .map(({ value, quantity }) => {
        const product = getProductByValue(value)
        return product ? `${quantity}x ${product.name}` : null
      })
      .filter(Boolean)
    const total = formatPrice(getCartTotal(orderCart, catalog))

    saveData("lastOrder", {
      customer: name,
      phone,
      items,
      total,
      notes,
      timestamp: new Date().toLocaleString("es-VE")
    })

    alert(`¡Pedido recibido!\n\n${items.join("\n")}\nTotal: ${total}\n\nTe llamaremos al ${phone} para confirmar, ${name}.`)

    orderForm.reset()
    clearSelection()
    updateCart([])
    renderLastOrder()
  })
}

// ========================
// FOOTER: highlight today's schedule
// ========================

const isWeekday = today >= 1 && today <= 5

document.querySelectorAll("footer tbody tr").forEach((row, index) => {
  if ((index === 0 && isWeekday) || (index === 1 && !isWeekday)) {
    row.classList.add("schedule--active")
  }
})
