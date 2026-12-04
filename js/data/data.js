// data.js
// Única fuente de datos del negocio: identidad, horario, pagos, mesas, meseros y reglas.
// La CARTA (productos y extras) está en carta.js, generada con
// herramientas/importar-carta.mjs a partir de la carta real de Massa.

import { menuItems, pizzaExtras } from "./carta.js"
export { menuItems, pizzaExtras }

export const business = {
  name: "Massa",
  fullName: "Massa Pizzería",
  slogan: "Pizzas napolitanas de masa madre",
  tagline: "Pide aquí y te lo llevamos o lo buscas",
  region: "Portuguesa, Venezuela",
  // Ubicación para el mapa. Con la dirección exacta del local, cambiar este texto
  mapQuery: "Portuguesa, Venezuela",
  whatsapp: "+58 412-6442140",
  whatsappLink: "https://wa.me/584126442140",
  instagram: "@massapizzeria",
  instagramLink: "https://instagram.com/massapizzeria",
  logo: "assets/img/massa-logo-640.png",
  // Horario por día (0 = domingo). close <= open → cierra al día siguiente.
  // kitchen: hora en que cierra la cocina (el local sigue abierto un rato más)
  schedule: {
    0: { open: "11:00", close: "00:00", kitchen: "23:30" },
    1: { open: "11:00", close: "00:00", kitchen: "23:30" },
    2: { open: "11:00", close: "00:00", kitchen: "23:30" },
    3: { open: "11:00", close: "00:00", kitchen: "23:30" },
    4: { open: "11:00", close: "03:00", kitchen: "02:30" },
    5: { open: "11:00", close: "03:00", kitchen: "02:30" },
    6: { open: "11:00", close: "03:00", kitchen: "02:30" }
  },
  links: {
    game: "",               // URL de "Massa Skate" (vacía = "Próximamente")
    gameName: "Massa Skate"
  },
  // El pago NO se hace en la web: la caja lo confirma después
  paymentMethods: [
    { id: "pago-movil", name: "Pago móvil", needsRef: true },
    { id: "efectivo", name: "Efectivo ($ o Bs)", needsCashPhoto: true },
    { id: "binance", name: "Binance (USDT)", needsRef: true },
    { id: "zelle", name: "Zelle", needsRef: true }
  ],
  // DEMO: datos de pago de ejemplo (nunca poner los reales en la demo)
  paymentInfo: {
    "pago-movil": [["Banco", "Banco de ejemplo (0000)"], ["Cédula", "V-00000000"], ["Teléfono", "0000-0000000"]],
    "binance": [["Correo Binance", "pagos@ejemplo.com"]],
    "zelle": [["Correo Zelle", "pagos@ejemplo.com"]]
  },
  // Ventajas de la portada
  perks: [
    { icon: "🍕", title: "Masa madre", text: "Pizzas napolitanas hechas como se debe" },
    { icon: "🛵", title: "Delivery y Pick-Up", text: "Te lo llevamos o lo buscas" },
    { icon: "💳", title: "Paga como quieras", text: "Pago móvil, Zelle, Binance o efectivo" }
  ]
}

// Valores por defecto de lo que el encargado cambia en /admin (ver api.js → getSettings)
export const defaultSettings = {
  deliveryFee: 3,            // $ por pedido de delivery
  packagingFee: 1,           // $ por producto de cocina (delivery y pick-up)
  packagingDrinkFee: 0.5,    // $ por bebida (delivery y pick-up)
  exchangeRate: 935.48,      // Bs por $ (DEMO: tasa de ejemplo; 0 = no mostrar Bs)
  seasonalTheme: "auto",     // "auto" (por fecha) | "navidad" | "ninguno"
  priceOverrides: {},        // { productId: precio | { opción: precio } }
  soldOut: [],               // ids agotados
  recommended: null,         // null = los marcados en la carta; o lista de ids
  // days: días de la semana en que sale (0 = domingo); vacío = todos
  promos: [
    { id: "promo-cuba-libre", text: "Cuba Libre 2 × $5", days: [4, 5, 6], active: true },
    { id: "promo-mojitos", text: "Mojitos / Daiquiris 2 × $5", days: [4, 5, 6], active: true }
  ],
  ordersOpen: true           // pausar pedidos web (ej.: cocina llena)
}

// Tarjeta de sellos
export const stampCard = {
  goal: 9,                   // 9 sellos → la siguiente cena gratis
  minOrder: 20,              // pedidos de $20 o más suman 1 sello al pagarse
  prizeIds: ["pepperoni", "mamasitas"],
  prizeSize: "Tradicional",  // tope: el precio del tamaño Tradicional
  prizeText: "1 pizza Pepperoni (hasta la Tradicional) o unas Mamasitas, sin bebida"
}

export const menuCategories = [
  { id: "recomendados", name: "Recomendados", icon: "⭐", description: "Los favoritos de la casa. Si es tu primera vez en Massa, empieza por aquí." },
  { id: "promos", name: "Promos del día", icon: "🔥", description: "Solo por hoy." },
  { id: "clasicas", name: "Clásicas", icon: "🍕", description: "Las de nuestros inicios. Pizzetta 15 cm, Tradicional 28 cm o Familiar 40 cm." },
  { id: "especialidad", name: "Especialidad", icon: "🍕", description: "Con su ingrediente estrella. Pizzetta, Tradicional o Familiar." },
  { id: "gourmet", name: "Gourmet", icon: "🍕", description: "Combinaciones de la casa con ingredientes especiales." },
  { id: "pastas-risottos", name: "Pastas y Risottos", icon: "🍝", description: "Fettuccine al huevo o risotto, con la salsa que elijas." },
  { id: "sandwiches", name: "Sándwiches y panes", icon: "🥪", description: "Panuozzo, pizzadogs y focaccia de nuestra masa madre." },
  { id: "combos", name: "Combos", icon: "🍕", description: "Para compartir." },
  { id: "bebidas", name: "Bebidas", icon: "🥤", description: "Jugos naturales, refrescos y milkshakes." },
  { id: "bar", name: "Bebidas del restaurante", icon: "🍺", description: "Cervezas, cócteles y más. Solo mayores de edad." },
  { id: "postres", name: "Postres", icon: "🍫", description: "Siempre hay espacio para el postre." }
]

const PIZZA_CATEGORIES = ["clasicas", "especialidad", "gourmet"]
export const isPizza = (item) => PIZZA_CATEGORIES.includes(item?.category)

// Cómo se llama la elección del producto: tamaño en pizzas, opción en el resto (sabor, marca...)
export const optionLabel = (item) => isPizza(item) ? "Tamaño" : "Elige"

// Opción preseleccionada: la Tradicional en las pizzas; la primera en el resto
export const defaultSize = (item) =>
  item?.sizes?.find(s => /^tradicional/i.test(s.name)) ?? item?.sizes?.[0] ?? null

// Productos de temporada: solo aparecen con el tema navideño activo.
// DEMO: son ejemplos para mostrar la idea; el encargado definiría los reales.
const PIZZA_SIZES = (pizzetta, tradicional, familiar) => [
  { name: "Pizzetta 15 cm", price: pizzetta },
  { name: "Tradicional 28 cm", price: tradicional },
  { name: "Familiar 40 cm", price: familiar }
]

export const seasonalItems = {
  navidad: [
    { value: "pizza-pernil", name: "Pizza de Pernil Navideña", category: "gourmet", icon: "🎄", seasonal: "navidad",
      sizes: PIZZA_SIZES(12, 17, 24), description: "Salsa napolitana · Mozzarella · Pernil horneado · Cebolla caramelizada · Piña asada" },
    { value: "ponche-crema", name: "Ponche Crema", price: 4, category: "bar", icon: "🥛", station: "barra", seasonal: "navidad",
      description: "El clásico de diciembre, bien frío." },
    { value: "panettone-nutella", name: "Panettone con Nutella", price: 6, category: "postres", icon: "🎁", seasonal: "navidad",
      description: "Porción tibia de panettone con Nutella." }
  ]
}

export const merchItems = [
  { value: "merch-camiseta", name: "Camiseta Massa", price: 18, category: "merch", icon: "👕",
    description: "Algodón 100 %, logo al frente. Tallas S a XL." },
  { value: "merch-gorra", name: "Gorra", price: 15, category: "merch", icon: "🧢",
    description: "Bordada, ajustable." },
  { value: "merch-taza", name: "Taza", price: 10, category: "merch", icon: "☕",
    description: "Cerámica, 350 ml." },
  { value: "merch-tote", name: "Tote Bag", price: 12, category: "merch", icon: "👜",
    description: "Lona resistente." }
]

// Stickers (calcomanías) que el restaurante regala en la sede.
// DEMO: ilustraciones de ejemplo; reemplazar por las fotos reales en assets/stickers/
export const stickers = [
  { id: "porcion", name: "La Porción", icon: "🍕" },
  { id: "horno", name: "Horno de piedra", icon: "🔥" },
  { id: "skate", name: "Massa Skate", icon: "🛹" },
  { id: "masa", name: "Masa madre", icon: "🫓" },
  { id: "pepperoni", name: "Pepperoni lover", icon: "❤️" },
  { id: "noche", name: "Pizza de noche", icon: "🌙" }
]

// Plano del local (pisos y mesas del sistema actual de Massa)
export const floors = [
  { id: "planta-baja", name: "Planta baja" },
  { id: "planta-alta", name: "Planta alta" },
  { id: "karaoke", name: "Salón Karaoke" }
]

const mesa = (n, floor, seats = 4) => ({ n, floor, seats })
const barra = (n) => ({ n: 100 + n, floor: "planta-baja", seats: 1, bar: true, label: `B${n}` })

export const tables = [
  ...[1, 2, 3, 4, 5].map(n => mesa(n, "planta-baja")),
  ...[6, 7, 8, 9, 10].map(n => mesa(n, "planta-alta")),
  ...[11, 12, 13, 14, 15].map(n => mesa(n, "karaoke")),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(barra)
]

// Meseros de la demo (el código lo da el encargado en /admin)
export const waiters = [
  { id: "ana", name: "Ana", code: "1111" },
  { id: "luis", name: "Luis", code: "2222" }
]

// Formas de entrega
export const fulfillmentTypes = {
  delivery: { name: "Delivery", icon: "🛵" },
  pickup: { name: "Pick-Up", icon: "🥡" },
  mesa: { name: "En el local", icon: "🍽" }
}
