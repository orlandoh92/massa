// api.js
// ─────────────────────────────────────────────────────────────────────────
// ALMACÉN DE LA DEMO (SIMULADO)
//
// Todo lo que en producción haría el SERVIDOR pasa por aquí: carta con
// precios y agotados, pedidos, cocina/barra, mesas, pagos, reservas, sellos,
// reseñas y ajustes del encargado. En la demo se guarda en el localStorage
// del navegador, así que SOLO se comparte entre pestañas del mismo navegador.
//
// En producción este archivo se reemplaza por llamadas a la API manteniendo
// los mismos nombres de funciones; las páginas no deberían cambiar.
// ─────────────────────────────────────────────────────────────────────────

import { getData, saveData, removeData } from "./storage.js"
import { sanitizeCart, lineKey } from "./cart.js"
import {
  business, defaultSettings, stampCard, menuItems, merchItems, seasonalItems,
  pizzaExtras, isPizza, fulfillmentTypes, tables as tableList, waiters
} from "../data/data.js"

const KEYS = {
  orders: "demo-orders",
  counter: "demo-order-counter",
  settings: "demo-settings",
  reservations: "demo-reservations",
  stamps: "demo-stamps",
  reviews: "demo-reviews",
  tables: "demo-tables"
}
const FIRST_ORDER_NUMBER = 141

const round2 = (n) => Math.round(n * 100) / 100
const clean = (text, max) => String(text ?? "").trim().slice(0, max)
const networkDelay = (ms = 600) => new Promise(resolve => setTimeout(resolve, ms))
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

// ========================
// AJUSTES DEL ENCARGADO
// ========================

export const getSettings = () => {
  const saved = getData(KEYS.settings)
  return { ...defaultSettings, ...(saved && typeof saved === "object" ? saved : {}) }
}

export const updateSettings = (changes) => {
  const settings = { ...getSettings(), ...changes }
  saveData(KEYS.settings, settings)
  return settings
}

// Tema de temporada activo. "auto": Navidad del 1 de diciembre al 6 de enero.
// ?tema=navidad / ?tema=ninguno en la URL lo fuerza (útil para presentar)
export const getActiveSeason = (settings = getSettings(), date = new Date()) => {
  const forced = new URLSearchParams(location.search).get("tema")
  const mode = forced === "navidad" || forced === "ninguno" ? forced : settings.seasonalTheme
  if (mode === "navidad") return "navidad"
  if (mode === "ninguno") return null
  const month = date.getMonth(), day = date.getDate()
  return month === 11 || (month === 0 && day <= 6) ? "navidad" : null
}

// ========================
// CARTA (con precios, agotados y recomendados del encargado)
// ========================

const effectivePrice = (item, overrides) => {
  const o = overrides[item.value]
  if (item.sizes?.length) {
    return { sizes: item.sizes.map(s => ({ ...s, price: Number(o?.[s.name] ?? s.price) })) }
  }
  return { price: Number(typeof o === "number" ? o : item.price) }
}

export const getMenu = (settings = getSettings()) => {
  const season = getActiveSeason(settings)
  const base = [...menuItems, ...(season ? seasonalItems[season] ?? [] : [])]
  const recommendedIds = Array.isArray(settings.recommended) ? settings.recommended : null
  return base.map(item => ({
    ...item,
    ...effectivePrice(item, settings.priceOverrides ?? {}),
    station: item.station ?? "cocina",
    soldOut: (settings.soldOut ?? []).includes(item.value),
    recommended: recommendedIds ? recommendedIds.includes(item.value) : Boolean(item.recommended)
  }))
}

export const getCatalog = (settings = getSettings()) => [
  ...getMenu(settings),
  ...merchItems.map(m => ({ ...m, station: "caja" }))
]

export const findProduct = (value, catalog = getCatalog()) => catalog.find(p => p.value === value) ?? null

export const getExtrasFor = (product) =>
  isPizza(product) ? pizzaExtras : product?.extras ?? []

// Precio "desde" para la tarjeta
export const fromPrice = (product) =>
  product.sizes?.length ? Math.min(...product.sizes.map(s => s.price)) : product.price

// Convierte líneas del carrito en líneas con nombre y precio (como lo haría el servidor)
export const priceLines = (cart, catalog = getCatalog()) => {
  const find = (v) => findProduct(v, catalog)
  return sanitizeCart(cart, find, getExtrasFor).map(line => {
    const product = find(line.value)
    const base = line.size ? product.sizes.find(s => s.name === line.size).price : product.price
    const extras = getExtrasFor(product).filter(e => line.extras.includes(e.id))
    const unitPrice = round2(base + extras.reduce((acc, e) => acc + e.price, 0))
    return {
      key: lineKey(line),
      value: product.value,
      name: product.name,
      category: product.category,
      icon: product.icon,
      size: line.size,
      basePrice: base,
      extras: extras.map(e => ({ id: e.id, name: e.name, price: e.price })),
      note: line.note,
      quantity: line.quantity,
      unitPrice,
      lineTotal: round2(unitPrice * line.quantity),
      station: product.station ?? "cocina"
    }
  })
}

// ========================
// SELLOS
// ========================

// "0414-123.45.67" → "04141234567"; cédula "V-12.345.678" → "V12345678"
export const stampKey = (value) => {
  const raw = String(value ?? "").toUpperCase()
  let digits = raw.replace(/\D/g, "")
  if (digits.length === 12 && digits.startsWith("58")) digits = "0" + digits.slice(2)
  if (digits.length === 10 && digits[0] === "4") digits = "0" + digits
  if (digits.length === 11 && digits[0] === "0") return digits
  if (digits.length >= 6 && digits.length <= 9) return (/^\s*E/.test(raw) ? "E" : "V") + digits
  return ""
}

const readStamps = () => {
  const raw = getData(KEYS.stamps)
  return raw && typeof raw === "object" ? raw : {}
}

export const getStamps = (value) => {
  const key = stampKey(value)
  return key ? { key, count: Number(readStamps()[key]?.count) || 0, goal: stampCard.goal } : null
}

const changeStamps = (key, delta) => {
  if (!key) return
  const all = readStamps()
  const count = Math.max(0, (Number(all[key]?.count) || 0) + delta)
  all[key] = { count, updatedAt: new Date().toISOString() }
  saveData(KEYS.stamps, all)
}

// Ajuste manual desde /admin (ej.: corregir un sello mal sumado)
export const adjustStamps = (value, delta) => changeStamps(stampKey(value) || value, delta)

export const getAllStamps = () =>
  Object.entries(readStamps()).map(([key, v]) => ({ key, count: Number(v.count) || 0, updatedAt: v.updatedAt }))

// Descuento de la cena gratis: la pizza premio más cara del pedido, hasta el precio Tradicional, sin extras
const stampDiscountFor = (lines, stamps) => {
  if (!stamps || stamps.count < stampCard.goal) return 0
  const prizes = lines.filter(l => stampCard.prizeIds.includes(l.value))
  if (!prizes.length) return 0
  const catalog = getCatalog()
  return Math.max(...prizes.map(l => {
    const prizeSize = new RegExp(`^${stampCard.prizeSize}`, "i")
    const tradicional = findProduct(l.value, catalog)?.sizes?.find(s => prizeSize.test(s.name))?.price ?? l.basePrice
    return Math.min(l.basePrice, tradicional)
  }))
}

// ========================
// TOTALES (como los calcularía el servidor)
// ========================

export const computeTotals = ({ cart, type, useStamp = false, phone = "" }, settings = getSettings()) => {
  const lines = priceLines(cart)
  const subtotal = round2(lines.reduce((acc, l) => acc + l.lineTotal, 0))
  const takeaway = type === "delivery" || type === "pickup"
  // El merch (station "caja") no lleva empaque de comida
  const kitchenUnits = lines.filter(l => l.station === "cocina").reduce((a, l) => a + l.quantity, 0)
  const barUnits = lines.filter(l => l.station === "barra").reduce((a, l) => a + l.quantity, 0)
  const deliveryFee = type === "delivery" ? Number(settings.deliveryFee) || 0 : 0
  const packaging = takeaway
    ? round2(kitchenUnits * (Number(settings.packagingFee) || 0) + barUnits * (Number(settings.packagingDrinkFee) || 0))
    : 0
  const stampDiscount = useStamp && type !== "mesa" ? stampDiscountFor(lines, getStamps(phone)) : 0
  const total = round2(subtotal + deliveryFee + packaging - stampDiscount)
  return { lines, subtotal, deliveryFee, packaging, stampDiscount, total }
}

// ========================
// PEDIDOS
// ========================

export const ORDER_FLOW = {
  delivery: ["nuevo", "preparacion", "listo", "encamino", "entregado"],
  pickup: ["nuevo", "preparacion", "listo", "entregado"],
  mesa: ["nuevo", "preparacion", "listo", "entregado"]
}

// Cómo se llama cada estado según el tipo de pedido (lo que ve el cliente)
export const statusLabel = (status, type) => ({
  nuevo: "Recibido",
  preparacion: "En el horno",
  listo: type === "delivery" ? "Listo, esperando delivery" : type === "pickup" ? "Listo para buscar" : "Listo para servir",
  encamino: "En camino",
  entregado: type === "pickup" ? "Retirado" : type === "mesa" ? "Servido" : "Entregado",
  cancelado: "Cancelado"
})[status] ?? status

const readOrders = () => {
  const raw = getData(KEYS.orders)
  if (!Array.isArray(raw)) return []
  return raw.filter(o =>
    o && typeof o === "object" && typeof o.id === "string" && typeof o.createdAt === "string" &&
    o.type in fulfillmentTypes && Array.isArray(o.items) && o.customer && Number.isFinite(o.total))
}

const writeOrders = (orders) => saveData(KEYS.orders, orders)

const nextOrderNumber = () => {
  const number = (getData(KEYS.counter) ?? FIRST_ORDER_NUMBER) + 1
  saveData(KEYS.counter, number)
  return number
}

export const getOrders = () => readOrders()
export const getOrder = (id) => readOrders().find(o => o.id === id) ?? null

const patchOrder = (id, fn) => {
  let updated = null
  writeOrders(readOrders().map(o => {
    if (o.id !== id) return o
    updated = { ...o, ...fn(o), updatedAt: new Date().toISOString() }
    return updated
  }))
  return updated
}

export const updateOrder = (id, changes) => patchOrder(id, () => changes)

// Crea un pedido (web o mesero). Valida y recalcula todo; nunca confía en el navegador
export const submitOrder = async (input, { delay = true } = {}) => {
  if (delay) await networkDelay()
  const settings = getSettings()
  const source = input.source === "mesero" ? "mesero" : "web"
  const type = input.type in fulfillmentTypes ? input.type : null
  if (!type) throw new Error("Elige delivery, pick-up o en el local.")
  if (source === "web" && !settings.ordersOpen) throw new Error("En este momento no estamos recibiendo pedidos en línea. Escríbenos por WhatsApp.")

  const name = clean(input.name, 60)
  const phone = clean(input.phone, 30)
  const mesa = type === "mesa" ? Number(input.mesa) || null : null
  if (type === "mesa" && !tableList.some(t => t.n === mesa)) throw new Error("¿Qué mesa es?")
  if (source === "web" && type !== "mesa" && (!name || phone.replace(/\D/g, "").length < 10)) {
    throw new Error("Faltan tu nombre o tu teléfono.")
  }
  const address = clean(input.address, 200)
  if (type === "delivery" && !address) throw new Error("Falta la dirección de entrega.")

  const method = business.paymentMethods.find(m => m.id === input.paymentMethod) ?? null
  if (type !== "mesa" && method?.needsCashPhoto && !input.cashPhoto) throw new Error("Falta la foto del billete.")

  const { lines, subtotal, deliveryFee, packaging, stampDiscount, total } =
    computeTotals({ cart: input.items, type, useStamp: Boolean(input.useStamp), phone }, settings)
  if (!lines.length) throw new Error("El pedido no tiene productos.")

  const hasKitchen = lines.some(l => l.station === "cocina")
  const hasBar = lines.some(l => l.station === "barra")
  const waiter = source === "mesero" ? waiters.find(w => w.id === input.waiterId) ?? null : null

  const order = {
    id: newId("ped"),
    number: nextOrderNumber(),
    createdAt: new Date().toISOString(),
    source,
    type,
    status: hasKitchen || hasBar ? "nuevo" : "listo",
    stations: { cocina: hasKitchen ? "pendiente" : null, barra: hasBar ? "pendiente" : null },
    paymentStatus: "pendiente",
    paymentMethod: type === "mesa" ? null : method?.id ?? null,
    paymentRef: type === "mesa" ? "" : clean(input.paymentRef, 4).replace(/\D/g, ""),
    cashPhoto: Boolean(input.cashPhoto),
    customer: { name: name || (mesa ? `Mesa ${mesa}` : "Cliente"), phone, idDoc: clean(input.idDoc, 12) },
    address: type === "delivery" ? address : "",
    reference: type === "delivery" ? clean(input.reference, 200) : "",
    mapLink: type === "delivery" && /^https:\/\/www\.google\.com\/maps/.test(input.mapLink ?? "") ? input.mapLink : "",
    pickupTime: type === "pickup" ? clean(input.pickupTime, 40) : "",
    mesa,
    waiter: waiter ? { id: waiter.id, name: waiter.name } : null,
    notes: clean(input.notes, 300),
    items: lines,
    subtotal, deliveryFee, packaging, stampDiscount, total,
    stampUsed: stampDiscount > 0,
    stampKey: stampKey(phone) || "",
    closed: false
  }

  writeOrders([...readOrders(), order])
  if (mesa) openTable(mesa, { waiter: order.waiter, customer: name })
  return order
}

// Cocina / barra: "pendiente" → "preparacion" → "listo". El estado del pedido se deduce
export const setStationStatus = (id, station, state) =>
  patchOrder(id, (o) => {
    if (!o.stations?.[station] || ["cancelado", "entregado", "encamino"].includes(o.status)) return {}
    const stations = { ...o.stations, [station]: state }
    const active = Object.values(stations).filter(Boolean)
    const allReady = active.every(s => s === "listo")
    const started = active.some(s => s !== "pendiente")
    const status = allReady ? "listo" : started ? "preparacion" : "nuevo"
    const times = { ...(o.times ?? {}) }
    if (state === "preparacion" && !times[`${station}Start`]) times[`${station}Start`] = new Date().toISOString()
    if (state === "listo") times[`${station}Ready`] = new Date().toISOString()
    else { delete times[`${station}Ready`]; delete times.ready }   // deshacer "listo" no deja horas viejas
    if (allReady && !times.ready) times.ready = new Date().toISOString()
    return { stations, status, times }
  })

// Caja / mesero: siguiente paso después de "listo"
export const advanceOrder = (id) =>
  patchOrder(id, (o) => {
    const flow = ORDER_FLOW[o.type]
    const index = flow.indexOf(o.status)
    if (index < flow.indexOf("listo") || index === flow.length - 1) return {}
    const next = flow[index + 1]
    return { status: next, times: { ...(o.times ?? {}), [next]: new Date().toISOString() } }
  })

export const cancelOrder = (id, reason = "") =>
  patchOrder(id, () => ({ status: "cancelado", cancelReason: clean(reason, 120) }))

// Confirmar el pago: suma 1 sello si el pedido llega al mínimo, y gasta los 9 si usó la cena gratis
export const confirmPayment = (id, { method } = {}) =>
  patchOrder(id, (o) => {
    if (o.paymentStatus === "confirmado") return {}
    const changes = { paymentStatus: "confirmado", paidAt: new Date().toISOString() }
    if (method) changes.paymentMethod = method
    if (o.stampKey && !o.stampApplied) {
      if (o.stampUsed) changeStamps(o.stampKey, -stampCard.goal)
      if (o.total >= stampCard.minOrder) changeStamps(o.stampKey, 1)
      changes.stampApplied = true
    }
    return changes
  })

// ========================
// MESAS
// ========================

const readTables = () => {
  const raw = getData(KEYS.tables)
  return raw && typeof raw === "object" ? raw : {}
}

const openTable = (n, { waiter, customer }) => {
  const all = readTables()
  if (!all[n]) all[n] = { openedAt: new Date().toISOString(), waiter: waiter ?? null, customer: customer ?? "", billRequested: false }
  else if (customer && !all[n].customer) all[n].customer = customer
  saveData(KEYS.tables, all)
}

// Estado de cada mesa: libre, ocupada o pide la cuenta, con sus pedidos abiertos
export const getTables = () => {
  const state = readTables()
  const orders = readOrders().filter(o => o.type === "mesa" && !o.closed && o.status !== "cancelado")
  return tableList.map(t => {
    const info = state[t.n]
    const tableOrders = orders.filter(o => o.mesa === t.n)
    const open = Boolean(info) || tableOrders.length > 0
    return {
      ...t,
      label: t.label ?? String(t.n),
      status: !open ? "libre" : info?.billRequested ? "cuenta" : "ocupada",
      openedAt: info?.openedAt ?? tableOrders[0]?.createdAt ?? null,
      waiter: info?.waiter ?? tableOrders[0]?.waiter ?? null,
      customer: info?.customer ?? "",
      orders: tableOrders,
      total: round2(tableOrders.reduce((a, o) => a + o.total, 0)),
      pendingItems: tableOrders.filter(o => o.status !== "entregado").length
    }
  })
}

export const requestBill = (n, requested = true) => {
  const all = readTables()
  if (!all[n]) return
  all[n].billRequested = requested
  saveData(KEYS.tables, all)
}

// Cobrar y cerrar la mesa (caja)
export const closeTable = (n, { method } = {}) => {
  const now = new Date().toISOString()
  writeOrders(readOrders().map(o =>
    o.type === "mesa" && o.mesa === n && !o.closed
      ? { ...o, closed: true, paymentStatus: o.status === "cancelado" ? o.paymentStatus : "confirmado",
          paymentMethod: o.paymentMethod ?? method ?? null, paidAt: now, updatedAt: now }
      : o))
  const all = readTables()
  delete all[n]
  saveData(KEYS.tables, all)
}

// ========================
// RESERVAS
// ========================

export const RESERVATION_STATUS = {
  pendiente: "🕓 Pendiente",
  confirmada: "✅ Confirmada",
  llego: "🍽 Llegó",
  novino: "🚫 No vino",
  cancelada: "✕ Cancelada"
}

export const getReservations = () => {
  const raw = getData(KEYS.reservations)
  return Array.isArray(raw) ? raw.filter(r => r && r.id && r.date && r.time) : []
}

export const createReservation = async (input, { delay = true } = {}) => {
  if (delay) await networkDelay()
  const name = clean(input.name, 60)
  const phone = clean(input.phone, 30)
  if (!name) throw new Error("Falta tu nombre.")
  if (phone.replace(/\D/g, "").length < 10) throw new Error("Falta tu teléfono.")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) throw new Error("Elige el día.")
  if (!/^\d{2}:\d{2}$/.test(input.time ?? "")) throw new Error("Elige la hora.")
  const reservation = {
    id: newId("res"), createdAt: new Date().toISOString(),
    name, phone, date: input.date, time: input.time,
    people: Math.max(1, Math.min(50, Number(input.people) || 2)),
    note: clean(input.note, 200), status: "pendiente", mesa: null
  }
  saveData(KEYS.reservations, [...getReservations(), reservation])
  return reservation
}

export const updateReservation = (id, changes) => {
  saveData(KEYS.reservations, getReservations().map(r => r.id === id ? { ...r, ...changes } : r))
}

// ========================
// RESEÑAS
// ========================

export const getReviews = () => {
  const raw = getData(KEYS.reviews)
  return Array.isArray(raw) ? raw.filter(r => r && r.id && Number.isFinite(r.stars)) : []
}

export const addReview = ({ orderNumber, stars, text, name }) => {
  const review = {
    id: newId("rev"), createdAt: new Date().toISOString(),
    orderNumber: Number(orderNumber) || null,
    stars: Math.max(1, Math.min(5, Number(stars) || 5)),
    text: clean(text, 300), name: clean(name, 60)
  }
  saveData(KEYS.reviews, [...getReviews(), review])
  return review
}

// ========================
// TIEMPO REAL (entre pestañas del mismo navegador)
// ========================

const ALL_KEYS = Object.values(KEYS)

// callback(nombre) con "orders", "settings", "reservations", "stamps", "reviews" o "tables"
export const subscribe = (callback) => {
  const handler = (e) => {
    if (e.key === null) return callback("all")
    const name = Object.keys(KEYS).find(k => KEYS[k] === e.key)
    if (name) callback(name)
  }
  window.addEventListener("storage", handler)
  return () => window.removeEventListener("storage", handler)
}

// Compatibilidad con la primera versión de la demo
export const subscribeToOrders = (callback) => subscribe((name) => {
  if (name === "orders" || name === "all") callback(readOrders())
})

// ========================
// DATOS DE EJEMPLO
// ========================

export const resetDemo = () => ALL_KEYS.forEach(removeData)

const isoDate = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 864e5)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

// Llena la demo con datos creíbles para presentar (solo si está vacía, salvo force)
export const seedDemo = ({ force = false } = {}) => {
  if (!force && (readOrders().length || getReservations().length)) return false
  if (force) resetDemo()

  const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString()
  const settings = getSettings()
  const mk = (data, minutes, extra = {}) => {
    const { lines, subtotal, deliveryFee, packaging, total } = computeTotals({ cart: data.items, type: data.type }, settings)
    const hasKitchen = lines.some(l => l.station === "cocina")
    const hasBar = lines.some(l => l.station === "barra")
    return {
      id: newId("ped"), number: nextOrderNumber(), createdAt: minutesAgo(minutes), source: data.source ?? "web",
      type: data.type, status: "entregado",
      stations: { cocina: hasKitchen ? "listo" : null, barra: hasBar ? "listo" : null },
      paymentStatus: "confirmado", paymentMethod: data.type === "mesa" ? null : data.paymentMethod ?? "pago-movil",
      paymentRef: "", cashPhoto: false,
      customer: { name: data.name, phone: data.phone ?? "", idDoc: "" },
      address: data.type === "delivery" ? data.address ?? "Av. 23 de Enero, Acarigua" : "", reference: "", mapLink: "",
      pickupTime: data.type === "pickup" ? "Lo antes posible" : "", mesa: data.mesa ?? null,
      waiter: data.waiter ?? null, notes: "", items: lines, subtotal, deliveryFee, packaging, stampDiscount: 0, total,
      stampUsed: false, stampKey: stampKey(data.phone ?? ""), stampApplied: true, closed: true,
      times: { ready: minutesAgo(minutes - 18) }, ...extra
    }
  }
  const TRAD = "Tradicional 28 cm"
  const P = (value, quantity = 1, size = TRAD, extras = []) => ({ value, quantity, size, extras, note: "" })
  const S = (value, quantity = 1) => ({ value, quantity, size: null, extras: [], note: "" })

  const history = [
    mk({ type: "delivery", name: "María Pérez", phone: "0414-5550101", items: [P("pepperoni", 2), P("coca-cola", 1, "1,5 L")] }, 290),
    mk({ type: "pickup", name: "José Rodríguez", phone: "0424-5550202", items: [P("la-capri"), P("margarita", 1, "Pizzetta 15 cm"), S("mamasitas")], paymentMethod: "zelle" }, 250),
    mk({ type: "mesa", name: "Mesa 3", mesa: 3, source: "mesero", waiter: { id: "ana", name: "Ana" }, items: [P("rustica"), P("cerveza", 3, "Solera verde"), S("dolce-nutella")] }, 210),
    mk({ type: "delivery", name: "Andreína Gómez", phone: "0412-5550303", items: [P("honey-spicy"), P("4-quesos")], paymentMethod: "binance" }, 170),
    mk({ type: "mesa", name: "Mesa 7", mesa: 7, source: "mesero", waiter: { id: "luis", name: "Luis" }, items: [P("quartetto-4-mini-pizzas", 1, "2 Gourmet 2 clásicas"), P("tobo-de-cervezas-9-unidades", 1, "Polarcita")] }, 130),
    mk({ type: "pickup", name: "Luis Hernández", phone: "0416-5550404", items: [P("pepperoni"), S("nestea", 2)], paymentMethod: "efectivo" }, 95)
  ]
  writeOrders(history)

  // Mesas abiertas ahora mismo (para /mesero, /cocina y /caja)
  const open1 = mk({ type: "mesa", name: "Mesa 4", mesa: 4, source: "mesero", waiter: { id: "ana", name: "Ana" },
    items: [P("chistorra"), P("pepperoni", 1, "Pizzetta 15 cm", ["extra-burrata"]), P("jugo-natural", 2, "Parchita")] }, 14,
    { status: "preparacion", stations: { cocina: "preparacion", barra: "listo" }, paymentStatus: "pendiente", closed: false, stampApplied: false, times: {} })
  const open2 = mk({ type: "mesa", name: "Mesa 9", mesa: 9, source: "mesero", waiter: { id: "luis", name: "Luis" },
    items: [P("risotto", 1, "Trufada"), P("vinos-del-restaurante", 2, "Copa vino Tempranillo Costa Azul")] }, 4,
    { status: "nuevo", stations: { cocina: "pendiente", barra: "pendiente" }, paymentStatus: "pendiente", closed: false, stampApplied: false, times: {} })
  writeOrders([...history, open1, open2])
  saveData(KEYS.tables, {
    4: { openedAt: minutesAgo(25), waiter: { id: "ana", name: "Ana" }, customer: "Carlos", billRequested: false },
    9: { openedAt: minutesAgo(6), waiter: { id: "luis", name: "Luis" }, customer: "", billRequested: false }
  })

  saveData(KEYS.reservations, [
    { id: newId("res"), createdAt: minutesAgo(600), name: "Familia Torres", phone: "0414-5551111", date: isoDate(0), time: "20:00", people: 6, note: "Cumpleaños 🎂", status: "confirmada", mesa: 6 },
    { id: newId("res"), createdAt: minutesAgo(300), name: "Daniela M.", phone: "0424-5552222", date: isoDate(0), time: "21:30", people: 2, note: "", status: "pendiente", mesa: null },
    { id: newId("res"), createdAt: minutesAgo(100), name: "Grupo oficina", phone: "0412-5553333", date: isoDate(1), time: "19:00", people: 10, note: "Celebración de fin de año", status: "pendiente", mesa: 10 }
  ])

  saveData(KEYS.stamps, {
    "04141234567": { count: 9, updatedAt: minutesAgo(3000) },
    "04245550202": { count: 4, updatedAt: minutesAgo(250) },
    "04145550101": { count: 7, updatedAt: minutesAgo(290) }
  })

  saveData(KEYS.reviews, [
    { id: newId("rev"), createdAt: minutesAgo(1500), orderNumber: 120, stars: 5, text: "La Mamasitas es otro nivel. Llegó calientica.", name: "María" },
    { id: newId("rev"), createdAt: minutesAgo(900), orderNumber: 131, stars: 4, text: "Muy buena, el delivery tardó un poquito.", name: "José" },
    { id: newId("rev"), createdAt: minutesAgo(200), orderNumber: 138, stars: 5, text: "La masa madre se nota. Volveremos.", name: "Andreína" }
  ])
  return true
}
