// herramientas/importar-carta.mjs
// Convierte la carta real de Massa (el JSON que descarga su página) al formato de esta demo.
//
// Uso (desde la carpeta del proyecto):
//   node herramientas/importar-carta.mjs referencia/temporal.json referencia/fotos.json
//
// Escribe js/data/carta.js con `menuItems` y `pizzaExtras`;
// data.js lo reexporta, así que la página usa la carta nueva al recargar.
// No descarga nada: solo lee los archivos que guardaste a mano.

import { readFile, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"

const [cartaPath, fotosPath] = process.argv.slice(2)
if (!cartaPath) {
  console.error("Uso: node herramientas/importar-carta.mjs referencia/temporal.json [referencia/fotos.json]")
  process.exit(1)
}

// Quita el BOM que algunos editores de Windows ponen al guardar
const readJSON = async (path) => JSON.parse((await readFile(path, "utf8")).replace(/^﻿/, ""))
const carta = await readJSON(cartaPath)
const fotos = fotosPath ? await readJSON(fotosPath) : { desc: {} }
if (!Array.isArray(carta.menu)) throw new Error("El archivo no tiene la lista `menu`: ¿es el JSON de la carta?")

// Mismo criterio que su página para buscar descripciones por nombre
const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
const findIn = (map, name) => {
  const k = plain(name)
  if (map[k] || map[k + "s"]) return map[k] || map[k + "s"]
  const c = Object.keys(map).find(x => x.length > 3 && (k.startsWith(x + " ") || x.startsWith(k + " ")))
  return c ? map[c] : ""
}
const slug = (s) => plain(s).replace(/\s+/g, "-") || "producto"

// Sus categorías → las de la demo (data.js → menuCategories)
const CATEGORY = {
  "Clásicas": "clasicas", "Especialidad": "especialidad", "Gourmet": "gourmet",
  "Pastas": "pastas-risottos", "Sandwiches": "sandwiches", "Sándwiches": "sandwiches",
  "Combos": "combos", "Bebidas": "bebidas", "Bar": "bar", "Barra": "bar",
  "Postres": "postres", "Promos": "promos"
}
const ICON = { clasicas: "🍕", especialidad: "🍕", gourmet: "🍕", "pastas-risottos": "🍝", sandwiches: "🥪", combos: "🍕", bebidas: "🥤", bar: "🍺", postres: "🍫", promos: "🔥" }
// Íconos por nombre (los que no coinciden usan el de su categoría)
const ICON_BY_NAME = [
  [/risotto/i, "🍚"], [/pizzadog/i, "🌭"], [/focaccia/i, "🥖"], [/^pan /i, "🍞"],
  [/jugo/i, "🧃"], [/nestea/i, "🧋"], [/agua/i, "💧"], [/milkshake/i, "🥤"], [/soda/i, "🫧"],
  [/tobo/i, "🪣"], [/whisk|ron|shot/i, "🥃"], [/daiquiri|mojito|caroreña/i, "🍹"], [/cóctel|coctel/i, "🍸"],
  [/vino/i, "🍷"], [/descorche/i, "🍾"], [/mamasitas/i, "🍩"], [/spicy/i, "🌶️"]
]
const iconFor = (name, category) => ICON_BY_NAME.find(([re]) => re.test(name))?.[1] ?? ICON[category]

const isPlus = (p) => /^\s*\+/.test(p.nombre)
const visible = carta.menu.filter(p => !p.cortesia && !p.cargo && !p.local && !["Cortesía", "Para llevar"].includes(p.cat))
const pizzaExtras = visible.filter(p => p.cat === "Extras")
  .map(p => ({ id: `extra-${slug(p.nombre)}`, name: p.nombre.replace(/^\+\s*/, ""), price: Number(p.precio) || 0 }))

const used = new Set()
const unique = (id) => { let v = id, n = 2; while (used.has(v)) v = `${id}-${n++}`; used.add(v); return v }
const skipped = []

const missingPhotos = []
const menuItems = visible.flatMap(p => {
  const category = CATEGORY[p.cat]
  if (!category || isPlus(p)) { if (p.cat !== "Extras" && !isPlus(p)) skipped.push(`${p.cat} · ${p.nombre}`); return [] }
  const item = {
    value: unique(slug(p.nombre)),
    name: p.nombre,
    category,
    icon: iconFor(p.nombre, category),
    description: p.desc || findIn(fotos.desc || {}, p.nombre) ||
      (Array.isArray(p.variantes) && p.variantes.length && !["clasicas", "especialidad", "gourmet"].includes(category) ? p.variantes.map(v => v.nombre).join(" · ") : "")
  }
  if (Array.isArray(p.variantes) && p.variantes.length) item.sizes = p.variantes.map(v => ({ name: v.nombre, price: Number(v.precio) || 0 }))
  else item.price = Number(p.precio) || 0
  // Foto: solo si el archivo ya está en assets/fotos/ (no se descarga nada)
  const photo = findIn(fotos.fotos || {}, p.nombre)
  if (photo) {
    if (existsSync(new URL(`../assets/fotos/${photo}`, import.meta.url))) item.image = `assets/fotos/${photo}`
    else missingPhotos.push(photo)
  }
  if (p.reco) item.recommended = true
  if ((carta.top || []).includes(p.nombre)) item.top = true
  if (p.barra || category === "bebidas" || category === "bar") item.station = "barra"
  // Los "+ algo" de la misma categoría son extras de ese producto (ej.: "+ Topping Pirulín" en Postres)
  const plus = visible.filter(x => x.cat === p.cat && isPlus(x))
  if (plus.length && !["clasicas", "especialidad", "gourmet"].includes(category)) {
    item.extras = plus.map(x => ({ id: `extra-${slug(x.nombre)}`, name: x.nombre.replace(/^\+\s*/, ""), price: Number(x.precio) || 0 }))
  }
  return [item]
})

const out = `// carta.js — GENERADO por herramientas/importar-carta.mjs el ${new Date().toLocaleString("es-VE")}
// desde ${cartaPath}. No lo edites a mano: vuelve a ejecutar el importador.

export const pizzaExtras = ${JSON.stringify(pizzaExtras, null, 2)}

export const menuItems = ${JSON.stringify(menuItems, null, 2)}
`
await writeFile(new URL("../js/data/carta.js", import.meta.url), out, "utf8")

console.log(`✓ ${menuItems.length} productos y ${pizzaExtras.length} extras → js/data/carta.js`)
console.log(`  Sin descripción: ${menuItems.filter(i => !i.description).length}`)
if (skipped.length) console.log(`  Categorías sin equivalente (no importadas): ${skipped.join("; ")}`)
console.log(`  Con foto: ${menuItems.filter(i => i.image).length}`)
if (missingPhotos.length) console.log(`  Fotos que faltan en assets/fotos/ (${missingPhotos.length}): ${missingPhotos.join(", ")}`)
