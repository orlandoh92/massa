// cart.js
// Funciones puras para el pedido en curso (sin DOM).
// Una línea es: { value, size, extras: [ids], note, quantity }
// Dos líneas del mismo producto con distinto tamaño, extras o nota son líneas distintas.
// Nombres y precios NO se guardan aquí: se calculan con el catálogo (api.js → priceLines).

export const MAX_QUANTITY = 30

export const lineKey = (line) =>
  [line.value, line.size ?? "", [...(line.extras ?? [])].sort().join("+"), (line.note ?? "").trim()].join("|")

// Agrega una línea; si ya hay una igual, suma la cantidad
export const addToCart = (cart, line) => {
  const newLine = {
    value: line.value,
    size: line.size ?? null,
    extras: [...(line.extras ?? [])],
    note: (line.note ?? "").trim().slice(0, 80),
    quantity: Math.max(1, Math.min(MAX_QUANTITY, line.quantity ?? 1))
  }
  const key = lineKey(newLine)
  const exists = cart.some(l => lineKey(l) === key)
  if (!exists) return [...cart, newLine]
  return cart.map(l => lineKey(l) === key
    ? { ...l, quantity: Math.min(MAX_QUANTITY, l.quantity + newLine.quantity) }
    : l)
}

// Cambia la cantidad de una línea en `delta`. Si llega a 0, la quita
export const changeQuantity = (cart, key, delta) =>
  cart
    .map(l => lineKey(l) === key ? { ...l, quantity: Math.min(MAX_QUANTITY, l.quantity + delta) } : l)
    .filter(l => l.quantity > 0)

export const removeFromCart = (cart, key) => cart.filter(l => lineKey(l) !== key)

export const countUnits = (cart) => cart.reduce((acc, l) => acc + l.quantity, 0)

// Limpia datos no confiables (localStorage): solo productos que existen,
// tamaños y extras válidos y cantidades enteras
export const sanitizeCart = (raw, findProduct, getExtrasFor) => {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(line => {
    if (!line || typeof line !== "object") return []
    const product = findProduct(line.value)
    if (!product || product.soldOut) return []
    if (!Number.isInteger(line.quantity) || line.quantity < 1) return []

    const sizes = product.sizes ?? []
    const size = sizes.length
      ? (sizes.some(s => s.name === line.size) ? line.size : null)
      : null
    if (sizes.length && !size) return []

    const allowed = getExtrasFor(product).map(e => e.id)
    const extras = Array.isArray(line.extras) ? line.extras.filter(id => allowed.includes(id)) : []

    return [{
      value: product.value,
      size,
      extras,
      note: typeof line.note === "string" ? line.note.trim().slice(0, 80) : "",
      quantity: Math.min(line.quantity, MAX_QUANTITY)
    }]
  })
}
