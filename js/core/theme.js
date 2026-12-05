// theme.js
// Temas de temporada (por ahora: Navidad). Lo usan el sitio y todos los paneles.
// - Se activa desde /admin (Automático por fecha / Siempre / Nunca) o con ?tema=navidad|ninguno
// - Con el interruptor de la demo se puede mostrar con y sin tema en la misma presentación
// - Si el encargado lo cambia en /admin, las demás pestañas abiertas se actualizan solas

import { getSettings, updateSettings, getActiveSeason, subscribe } from "./api.js"

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches
let current = undefined

// Efecto ambiental de fondo: nieve que cae (Navidad) o brasas que suben del horno (modo normal).
// Solo decorativo: no se puede tocar y no se muestra si el dispositivo pide "reducir movimiento"
let ambient = null   // { kind: "nieve" | "brasas", layer }

const AMBIENTS = {
  nieve: {
    count: 28,
    particle: () => {
      const size = (6 + Math.random() * 10).toFixed(1)
      return `<i style="left:${(Math.random() * 100).toFixed(2)}%;--s:${size}px;--d:${(7 + Math.random() * 9).toFixed(1)}s;--r:${(-Math.random() * 16).toFixed(1)}s;--x:${((Math.random() - 0.5) * 80).toFixed(0)}px">❄</i>`
    }
  },
  brasas: {
    count: 22,
    particle: () => {
      const size = (2.5 + Math.random() * 4.5).toFixed(1)
      return `<i style="left:${(Math.random() * 100).toFixed(2)}%;--s:${size}px;--d:${(7 + Math.random() * 8).toFixed(1)}s;--r:${(-Math.random() * 15).toFixed(1)}s;--x:${((Math.random() - 0.5) * 140).toFixed(0)}px;--f:${(0.6 + Math.random() * 0.9).toFixed(2)}s"></i>`
    }
  }
}

const setAmbient = (kind) => {
  if (ambient?.kind === kind) return
  ambient?.layer.remove()
  ambient = null
  if (!kind || reducedMotion) return
  const layer = document.createElement("div")
  layer.className = kind
  layer.setAttribute("aria-hidden", "true")
  layer.innerHTML = Array.from({ length: AMBIENTS[kind].count }, AMBIENTS[kind].particle).join("")
  document.body.appendChild(layer)
  ambient = { kind, layer }
}

// Aplica el tema activo. options.effects: si esta página muestra el efecto de fondo
// (nieve en Navidad, brasas el resto del año). Se acepta también el nombre anterior, options.snow
export const applySeason = ({ effects = false, snow = false } = {}) => {
  const season = getActiveSeason()
  document.documentElement.classList.toggle("tema-navidad", season === "navidad")
  setAmbient(effects || snow ? (season === "navidad" ? "nieve" : "brasas") : null)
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
