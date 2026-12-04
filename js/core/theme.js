// theme.js
// Temas de temporada (por ahora: Navidad). Lo usan el sitio y todos los paneles.
// - Se activa desde /admin (Automático por fecha / Siempre / Nunca) o con ?tema=navidad|ninguno
// - Con el interruptor de la demo se puede mostrar con y sin tema en la misma presentación
// - Si el encargado lo cambia en /admin, las demás pestañas abiertas se actualizan solas

import { getSettings, updateSettings, getActiveSeason, subscribe } from "./api.js"

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches
let current = undefined
let snowLayer = null

const startSnow = () => {
  if (snowLayer || reducedMotion) return
  snowLayer = document.createElement("div")
  snowLayer.className = "nieve"
  snowLayer.setAttribute("aria-hidden", "true")
  snowLayer.innerHTML = Array.from({ length: 28 }, () => {
    const size = (6 + Math.random() * 10).toFixed(1)
    return `<i style="left:${(Math.random() * 100).toFixed(2)}%;--s:${size}px;--d:${(7 + Math.random() * 9).toFixed(1)}s;--r:${(-Math.random() * 16).toFixed(1)}s;--x:${((Math.random() - 0.5) * 80).toFixed(0)}px">❄</i>`
  }).join("")
  document.body.appendChild(snowLayer)
}

const stopSnow = () => {
  snowLayer?.remove()
  snowLayer = null
}

// Aplica el tema activo. options.snow: si esta página muestra nieve
export const applySeason = ({ snow = false } = {}) => {
  const season = getActiveSeason()
  document.documentElement.classList.toggle("tema-navidad", season === "navidad")
  if (season === "navidad" && snow) startSnow(); else stopSnow()
  if (season !== current) {
    const previous = current
    current = season
    if (previous !== undefined) document.dispatchEvent(new CustomEvent("seasonchange", { detail: { season } }))
  }
  updateToggles()
  return season
}

export const getSeason = () => current ?? getActiveSeason()

const updateToggles = () => {
  const on = getActiveSeason() === "navidad"
  document.querySelectorAll("[data-season-toggle]").forEach(button => {
    button.setAttribute("aria-pressed", String(on))
    button.innerHTML = on ? "🎄 Tema navideño: <b>activado</b>" : "🎄 Tema navideño: <b>desactivado</b>"
  })
}

// Botón de la demo para encender/apagar el tema (se guarda como hace /admin)
export const mountSeasonToggle = (container) => {
  if (!container) return
  const button = document.createElement("button")
  button.type = "button"
  button.className = "season-toggle"
  button.dataset.seasonToggle = ""
  button.addEventListener("click", () => {
    const on = getActiveSeason() === "navidad"
    // Si la URL forzaba el tema, se quita para que el botón mande
    const url = new URL(location.href)
    if (url.searchParams.has("tema")) { url.searchParams.delete("tema"); history.replaceState(null, "", url) }
    updateSettings({ seasonalTheme: on ? "ninguno" : "navidad" })
    applySeason(lastOptions)
  })
  container.appendChild(button)
  updateToggles()
}

let lastOptions = {}

// Punto de entrada para cada página
export const initSeason = (options = {}) => {
  lastOptions = options
  applySeason(options)
  subscribe((name) => { if (name === "settings" || name === "all") applySeason(lastOptions) })
  return getSeason()
}

export { getSettings }
