# MASSA — Pizza artesanal

Sitio web de **MASSA**, una pizzería artesanal ubicada en Caracas, Venezuela.
Es una página única (_one-page_) que presenta el menú completo, la tienda de
merch oficial, el acceso al videojuego de la marca, la historia del local, un
carrito con formulario de pedido y la información de contacto.

El proyecto está hecho con **HTML, CSS y JavaScript nativo (módulos ES)**, sin
frameworks, sin dependencias y sin paso de compilación.

> Nota: el proyecto se llamaba antes **NOSH** (comida rápida: burgers y hot
> dogs). Se renombró a **MASSA** y se reorientó a pizzería.

---

## Índice

1. [Cómo ejecutarlo](#cómo-ejecutarlo)
2. [Estructura del proyecto](#estructura-del-proyecto)
3. [Secciones de la página](#secciones-de-la-página)
4. [Datos: menú, merch y negocio](#datos-menú-merch-y-negocio)
5. [Funcionamiento del JavaScript](#funcionamiento-del-javascript)
6. [Estilos y diseño](#estilos-y-diseño)
7. [Accesibilidad](#accesibilidad)
8. [Datos guardados en el navegador](#datos-guardados-en-el-navegador)
9. [Tareas comunes](#tareas-comunes)
10. [Limitaciones y próximos pasos](#limitaciones-y-próximos-pasos)

---

## Cómo ejecutarlo

Como el JavaScript usa **módulos ES** (`<script type="module">` e `import`),
la página **no funciona abriendo `index.html` con doble clic** (`file://`):
el navegador bloquea los módulos por seguridad. Hay que servirla con un
servidor local. Cualquiera de estas opciones sirve:

```bash
# Opción 1: Node.js
npx serve .

# Opción 2: Python
python -m http.server 8000
```

O, en VS Code, con la extensión **Live Server** (clic derecho en
`index.html` → _Open with Live Server_).

Después, abre la URL que indique la terminal (por ejemplo
`http://localhost:3000` o `http://localhost:8000`).

---

## Estructura del proyecto

```
massa/
├── index.html   Estructura de la página y contenido estático
├── styles.css   Todos los estilos: variables, componentes y responsive
├── data.js      Datos del negocio: menú, categorías, merch, horario, enlaces
├── script.js    Lógica de la interfaz: render, pestañas, carrito, formulario
├── cart.js      Funciones puras para manejar el carrito
├── storage.js   Funciones para leer y guardar en localStorage
└── README.md    Este documento
```

### Responsabilidad de cada archivo

| Archivo      | Qué hace | Cuándo editarlo |
|--------------|----------|-----------------|
| `index.html` | Esqueleto de la página: header, hero, contenedores vacíos del menú y del merch, sección del juego, "Sobre nosotros", formulario y footer. | Para cambiar textos fijos (hero, "¿Qué es MASSA?", dirección, horario visible, redes). |
| `data.js`    | **Única fuente de datos.** Exporta `business`, `menuCategories`, `menuItems` y `merchItems`. | Para agregar, quitar o cambiar platos, precios, categorías, merch, horario o la URL del juego. |
| `script.js`  | Importa los datos y construye el menú y el merch, controla las pestañas, el carrito, la selección de productos, el formulario y los estados dinámicos (saludo, abierto/cerrado). | Para cambiar comportamiento. |
| `cart.js`    | Funciones **puras** (sin tocar el DOM): `addToCart`, `changeQuantity`, `removeFromCart`, `getCartTotal`, `sanitizeCart`. | Para cambiar reglas del carrito (máximo de unidades, etc.). |
| `storage.js` | `saveData`, `getData`, `removeData`: envoltorios de `localStorage` con manejo de errores y JSON. | Rara vez. |
| `styles.css` | Diseño completo, organizado por secciones y con variables CSS en `:root`. | Para cambiar colores, tipografías o el diseño. |

---

## Secciones de la página

El orden de las secciones (y el color de fondo de cada una, que alterna para
dar ritmo visual) es:

| # | Sección | Ancla | Fondo | Contenido |
|---|---------|-------|-------|-----------|
| 1 | **Header** | — | Oscuro | Logo "MASSA", eslogan, estado del local (Abierto/Cerrado ahora) y navegación. En móvil, menú hamburguesa. Es _sticky_ (queda fijo arriba). |
| 2 | **Hero** | `#hero` | Oscuro | Saludo dinámico según la hora ("¡Buenas tardes! Bienvenido a MASSA"), descripción y botón "Ver menú". |
| 3 | **Menú** | `#menu` | Gris claro | Menú dividido en **9 pestañas**: Recomendados, Clásicas, Especialidad, Gourmet, Pastas y Risottos, Sándwiches, Combos, Bebidas y Postres. |
| 4 | **Merch** | `#merch` | Blanco | Productos oficiales (camiseta, gorra, delantal, taza, tote bag, stickers) que también se pueden agregar al pedido. |
| 5 | **Juego** | `#game` | Amarillo de marca | Botón que lleva directamente al videojuego oficial de la marca, con una pantalla decorativa estilo arcade. |
| 6 | **¿Qué es MASSA?** | `#about-us` | Oscuro | Historia y propuesta de valor (masa madre de 48 h, horno de piedra, etc.). |
| 7 | **Haz tu pedido** | `#order` | Gris claro | Último pedido realizado, carrito ("Mi pedido") y formulario. |
| 8 | **Footer / Ubícanos** | `#contact` | Oscuro | Mapa, horario (resalta el día actual), redes sociales y copyright. |

### El menú en detalle

- Cada categoría es una **pestaña**. Al hacer clic en una pestaña se muestra
  solo su panel, con una pequeña animación de entrada. Cada pestaña muestra
  cuántos productos contiene.
- **Recomendados** es una categoría _virtual_: no tiene productos propios,
  sino que reúne todos los productos marcados con `recommended: true`, sean
  de la categoría que sean. En esta pestaña cada tarjeta indica su categoría
  de origen (por ejemplo "GOURMET").
- La última pestaña visitada se recuerda entre visitas.
- Cada **tarjeta de producto** muestra: ícono ilustrativo (con un fondo de
  color según la categoría), nombre, descripción, etiquetas (Vegetariana,
  Picante, Edición local), precio y botón **Agregar**.

**Efectos al pasar el mouse (hover):**

| Elemento | Efecto |
|----------|--------|
| Tarjeta de producto | Se eleva 4 px, gana sombra y un borde amarillo suave. |
| Ícono de la tarjeta | Crece y gira ligeramente. |
| Botón "Agregar" | Pasa de negro a amarillo de marca. |
| Pestaña de categoría | Se eleva, gana sombra y borde amarillo. |
| Botón del juego | Se eleva con sombra "3D"; al hacer clic se hunde como un botón arcade. |
| Pantalla del juego | Gira y crece levemente. |
| Enlaces de navegación y del footer | Cambian a amarillo. |

En dispositivos táctiles (`@media (hover: none)`) estos efectos se desactivan
para que no se queden "pegados" tras tocar un elemento.

### Contenido del menú (45 productos)

| Categoría | Productos | Rango de precios |
|-----------|-----------|------------------|
| Clásicas | Margherita, Pepperoni, Napolitana, Hawaiana, Jamón y Champiñones, Cuatro Quesos | $8.00 – $10.50 |
| Especialidad | MASSA Suprema, Criolla, Diavola, Pollo BBQ, Carbonara, Del Huerto | $11.00 – $12.50 |
| Gourmet | Prosciutto e Rúcula, Tartufo, Burrata, Pera y Gorgonzola, Frutti di Mare | $13.50 – $16.50 |
| Pastas y Risottos | Lasagna della Nonna, Spaghetti Bolognese, Fettuccine Alfredo, Penne all'Arrabbiata, Gnocchi al Pesto, Risotto ai Funghi, Risotto Frutti di Mare | $9.50 – $15.50 |
| Sándwiches | Panini Caprese, Panini Prosciutto, Pollo al Pesto, Albóndigas Parmigiana, Porchetta | $7.50 – $9.00 |
| Combos | Combo Personal, Combo Ejecutivo, Combo Pareja, Combo Familiar | $11.00 – $36.00 |
| Bebidas | Limonada de Hierbabuena, Limonada de Coco, Papelón con Limón, Té Frío de Durazno, Soda Italiana, Refresco, Agua Mineral | $1.50 – $4.00 |
| Postres | Tiramisú, Panna Cotta, Cannoli Siciliano, Pizza de Nutella, Gelato Artesanal | $4.50 – $8.00 |

**Recomendados (8):** Margherita, Pepperoni, MASSA Suprema, Criolla,
Prosciutto e Rúcula, Lasagna della Nonna, Combo Pareja y Tiramisú.

Las pizzas son de 12" (8 porciones), salvo la del Combo Personal (8").

> Los platos y precios son datos de ejemplo pensados para una pizzería real.
> Antes de publicar el sitio, ajústalos a la carta y a los precios del local.

### El videojuego

El botón "Jugar ahora" toma su URL de `business.links.game` en `data.js`:

- **Con URL configurada:** el botón abre el juego en una pestaña nueva.
- **Con la URL vacía (estado actual):** el botón muestra **"Próximamente"**,
  aparece atenuado, no lleva a ningún sitio y se anuncia como deshabilitado a
  los lectores de pantalla.

---

## Datos: menú, merch y negocio

Todo el contenido dinámico vive en `data.js`.

### `business`

```js
export const business = {
  name: "MASSA",
  slogan: "Pizza artesanal",
  schedule: {
    weekday: { open: 11, close: 23 },   // lunes a viernes, 11:00 a 23:00
    weekend: { open: 11, close: 2 }     // sábados y domingos, 11:00 a 02:00 del día siguiente
  },
  links: {
    game: ""                            // URL del videojuego
  }
}
```

El horario se usa para calcular el indicador **Abierto ahora / Cerrado ahora**
del header. Admite horarios que pasan de medianoche (si `close` es menor que
`open`, se entiende que cierra al día siguiente).

### `menuCategories`

Define las pestañas y su orden:

```js
{ id: "clasicas", name: "Clásicas", icon: "🍕", description: "Las de toda la vida…" }
```

- `id`: identificador interno, en minúsculas y sin espacios. Los productos lo
  usan en su campo `category`.
- El `id` especial `"recomendados"` funciona como categoría virtual.
- Una categoría sin productos no se muestra.

### `menuItems` y `merchItems`

Cada producto tiene esta forma:

```js
{
  value: "margherita",          // id único (lo usan el carrito y el formulario)
  name: "Margherita",           // nombre visible
  price: 8.00,                  // precio final en USD
  category: "clasicas",         // id de su categoría ("merch" en merchItems)
  icon: "🍕",                   // ilustración de la tarjeta
  description: "Salsa pomodoro…",
  tags: ["Vegetariana"],        // opcional
  recommended: true             // opcional: aparece también en "Recomendados"
}
```

**Reglas importantes:**

- `value` debe ser **único** entre todos los productos (menú y merch), porque
  es la clave del carrito.
- Las etiquetas con estilo propio son `Vegetariana` (verde) y `Picante`
  (rojo). Cualquier otra (por ejemplo `Edición local`) se muestra con el
  estilo amarillo por defecto.

---

## Funcionamiento del JavaScript

`script.js` está organizado en bloques comentados:

1. **Helpers puros**: `getGreeting`, `formatPrice`, `getProductByValue`,
   `getProductsByCategory`, `getBusinessStatus`, `slugify`.
2. **Plantillas**: `productCardHTML(item)` genera la tarjeta de un producto;
   el menú y el merch usan la misma.
3. **Estado del carrito**: la variable `cart` y la función `updateCart`, que
   es el **único punto de entrada** para modificarlo (actualiza, guarda en
   `localStorage` y vuelve a dibujar).
4. **Header y hero**: saludo según la hora, estado abierto/cerrado y menú
   hamburguesa.
5. **Menú por pestañas**: construye las pestañas y los paneles a partir de
   `menuCategories` y `menuItems`, y maneja los clics y el teclado.
6. **Merch** y **enlace del juego**.
7. **Selector del formulario**: se llena con `<optgroup>` por categoría
   (más un grupo "Merch").
8. **Selección de productos**: al hacer clic en una tarjeta (fuera del botón
   "Agregar"), queda resaltada y se elige en el selector del formulario. `Esc`
   quita la selección.
9. **Botones del carrito**: `−`, `+` y `Quitar`, mediante delegación de
   eventos.
10. **Último pedido** y **envío del formulario**.
11. **Footer**: resalta la fila del horario del día actual.

### Flujo de un pedido

1. El cliente agrega productos con **Agregar** (desde el menú o el merch) y
   ajusta cantidades en **Mi pedido**.
2. Opcionalmente elige un producto más en el selector **"¿Algo más?"** (o
   haciendo clic en una tarjeta). Si ese producto no está en el carrito, se
   suma como una unidad al enviar.
3. Al enviar, si no hay ningún producto se muestra un aviso. Si hay, se
   muestra la confirmación con el detalle y el total, se guarda como "último
   pedido" y se vacían el carrito y el formulario.

> El pedido **no se envía a ningún servidor**: el formulario solo funciona en
> el navegador. Ver [Limitaciones](#limitaciones-y-próximos-pasos).

### Seguridad de los datos guardados

Lo que viene de `localStorage` se trata como no confiable:

- `sanitizeCart` descarta líneas cuyo producto ya no existe y cantidades
  inválidas, y limita cada línea a 99 unidades.
- La pestaña y el producto seleccionado guardados solo se restauran si siguen
  existiendo.
- El "último pedido" se pinta con `textContent`, nunca con `innerHTML`.

---

## Estilos y diseño

### Paleta

| Variable | Valor | Uso |
|----------|-------|-----|
| `--color-accent` | `#e7bb10` | **Amarillo de marca**: botones, bordes, hovers, fondo de la sección del juego. |
| `--color-accent-dark` | `#c49f0e` | Hover/activo del amarillo. |
| `--color-accent-soft` | `rgba(231,187,16,.18)` | Fondos suaves (contadores, etiquetas, borde en hover). |
| `--color-dark` | `#1a1a1a` | Header, hero, "Sobre nosotros", footer, botones. |
| `--color-bg-light` | `#f9f9f9` | Fondo de menú y pedido. |

Para cambiar el color de marca basta con editar `--color-accent` (y
`--color-accent-dark`, `--color-accent-soft`) en `:root`.

El precio se muestra como una "pastilla" oscura con el texto en amarillo: el
amarillo sobre fondo blanco tiene muy poco contraste y sería difícil de leer.

### Tipografía

- **Oswald** (títulos, pestañas, botones): condensada, con presencia de marca.
- **Inter** (texto): muy legible en tamaños pequeños.

Ambas se cargan desde Google Fonts.

### Imágenes

Las tarjetas usan **emojis sobre fondos degradados** en lugar de fotos. Así
la página carga rápido, no depende de servicios externos y cada categoría se
distingue a simple vista. Ver [Próximos pasos](#limitaciones-y-próximos-pasos)
para pasar a fotografías reales.

### Responsive

Punto de quiebre principal: **768 px**.

- Header en columna y menú hamburguesa.
- Las pestañas del menú pasan a **una sola fila deslizable** horizontalmente.
- Productos del menú en una columna; merch en dos.
- La sección del juego se apila (texto arriba, pantalla abajo).
- "Sobre nosotros" y el footer pasan a una columna.

### Animaciones

Entradas suaves al cargar (`fade-in`, `fade-in-up`, `slide-in-left`), pizza
flotante y "PRESS START" parpadeante en la sección del juego. Todas se
desactivan si el usuario tiene activado **reducir movimiento**
(`prefers-reduced-motion`).

---

## Accesibilidad

- **Pestañas del menú** según el patrón WAI-ARIA _Tabs_: `role="tablist"`,
  `role="tab"`, `role="tabpanel"`, `aria-selected` y `aria-controls`.
  Navegación con teclado: `←` `→` para cambiar de pestaña, `Inicio` y `Fin`
  para ir a la primera o a la última.
- **Menú hamburguesa** con `aria-expanded` y `aria-controls`, y una etiqueta
  que cambia entre "Abrir" y "Cerrar".
- Botones con `aria-label` descriptivos ("Agregar Margherita al pedido").
- El total del carrito se anuncia al cambiar (`aria-live="polite"`).
- Tras modificar el carrito, el foco del teclado se conserva.
- Íconos decorativos marcados con `aria-hidden="true"`.
- Estados `:focus-visible` visibles en pestañas y botones.
- El botón del juego sin URL se marca con `aria-disabled="true"`.
- Campos con `autocomplete` (nombre y teléfono).

---

## Datos guardados en el navegador

| Clave de `localStorage` | Contenido |
|-------------------------|-----------|
| `cart` | Líneas del carrito: `[{ value, quantity }]`. |
| `selectedProduct` | `value` del producto resaltado. |
| `menuTab` | Última pestaña del menú visitada. |
| `lastOrder` | Último pedido: cliente, teléfono, `items`, total, notas y fecha. |

Para empezar de cero: DevTools → _Application_ → _Local Storage_ → borrar.

---

## Tareas comunes

**Configurar el enlace del videojuego**
En `data.js`: `links: { game: "https://url-del-juego" }`. El botón pasa de
"Próximamente" a "Jugar ahora" automáticamente.

**Agregar un plato**
Añade un objeto a `menuItems` en `data.js` con un `value` nuevo y único y la
`category` correspondiente. Aparece en su pestaña, en el contador y en el
selector del formulario sin tocar nada más.

**Destacar un plato en Recomendados**
Añade `recommended: true` al producto.

**Crear o reordenar categorías**
Edita `menuCategories`. El orden del array es el orden de las pestañas.
Para darle un fondo propio a los íconos de una categoría nueva, agrega una
regla `.product[data-category="mi-categoria"] .product__media` en
`styles.css`.

**Cambiar el horario**
Actualiza `business.schedule` en `data.js` **y** la tabla del footer en
`index.html` (la tabla es texto fijo).

---

## Limitaciones y próximos pasos

- **Pedidos sin backend**: el formulario no envía el pedido a ningún lado. Se
  puede conectar a WhatsApp (enlace `wa.me` con el detalle del pedido), a un
  servicio de formularios o a una API propia.
- **URL del videojuego pendiente** (`business.links.game`).
- **Fotos reales**: reemplazar los emojis por fotografías propias (por
  ejemplo, un campo `image` en cada producto, en formato WebP y con
  `loading="lazy"`).
- **Redes sociales y mapa**: los enlaces de Instagram y TikTok apuntan a las
  páginas genéricas, y el mapa muestra Caracas en general. Hay que poner los
  perfiles y la ubicación reales.
- **Horario duplicado**: está en `data.js` y en la tabla del footer; se
  podría generar la tabla desde los datos.
- **Variantes de producto**: tamaños de pizza, ingredientes extra o tallas
  de camiseta. Hoy cada producto tiene un único precio.
