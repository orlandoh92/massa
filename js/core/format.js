// format.js
// Helpers de formato compartidos por la página pública y el panel de caja.

// 8 → "$8.00"
export const formatPrice = (price) => `$${Number(price).toFixed(2)}`

// 42 → "#0042"
export const formatOrderNumber = (number) => `#${String(number).padStart(4, "0")}`

// ISO → "19:42"
export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" })

// ISO → "hace 5 min"
export const formatElapsed = (iso, now = Date.now()) => {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return "ahora mismo"
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `hace ${hours} h ${minutes % 60} min`
}

// Escapa texto que escribió el cliente antes de meterlo en una plantilla HTML
export const escapeHTML = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char])
