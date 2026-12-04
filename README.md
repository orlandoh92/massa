# Massa Pizzería — demo de la nueva web y del sistema de pedidos

Propuesta de mejora para **Massa Pizzería** (pizzas napolitanas de masa madre,
Portuguesa, Venezuela). Es una **demo visual**: muestra cómo se verían y
funcionarían la página para clientes y las pantallas del personal, para
acordar los cambios antes de construir la versión real.

Está hecha con **HTML, CSS y JavaScript nativo (módulos ES)**, sin frameworks
ni paso de compilación.

> **Todo es simulado.** Los pedidos, reservas y sellos se guardan en el
> navegador (`localStorage`): solo se comparten entre pestañas del **mismo
> navegador y equipo**. Nada llega al local ni se cobra nada. Las páginas
> llevan `noindex` y un aviso de "Demo".

---

## Páginas

| Página | Para quién | Qué hace |
|--------|-----------|----------|
| `index.html` | Clientes | Carta con tamaños, extras y notas; buscador; promos y recomendados; pedido por **Delivery, Pick-Up o En el local**; formas de pago (Pago móvil, Efectivo con foto del billete, Binance, Zelle); **tarjeta de sellos**; **reservas**; seguimiento del pedido en vivo; reseña después de recibirlo; "¿Lo mismo de la otra vez?"; stickers, merch y Massa Skate. |
| `caja.html` | Recepción (PC fijo) | Pedidos web por estado (Nuevos → En cocina → Listos → En camino), confirmación de pago (suma sellos), cobro y cierre de **mesas**, reservas del día, ticket y comanda de 80 mm. |
| `cocina.html` | Pantalla de cocina | Comandas grandes con temporizador por color, vista **Cocina** o **Barra**, marcar platos, Empezar / ¡Listo!, deshacer, aviso sonoro. Sin precios. |
| `mesero.html` | Meseros (teléfono) | Entrar con código, plano de mesas, tomar pedidos por mesa, aviso cuando un plato está listo, pedir la cuenta, reservas. |
| `admin.html` | Encargado | Resumen del día, carta (precios, agotados, recomendados), pedidos, reservas, clientes y sellos, reseñas y ajustes (tema de temporada, costos, promos, pausar pedidos). |

Claves de la demo: meseros **Ana 1111** y **Luis 2222**; encargado **0000**.
Cliente de prueba con cena gratis: **0414-1234567**.

## Cómo presentarla

1. Sirve la carpeta con un servidor local (los módulos ES no funcionan con
   doble clic):
   ```bash
   python -m http.server 8000
   # o: npx serve .
   ```
2. Abre `index.html`, `caja.html`, `cocina.html`, `mesero.html` y `admin.html`
   en pestañas del **mismo navegador**. Los enlaces del aviso "Demo" abren
   cada una.
3. En la caja y la cocina pulsa **Activar sonido**: el navegador no deja
   sonar nada hasta que hagas un clic.
4. Haz un pedido en el sitio y sigue su camino: aparece en la caja y en la
   cocina; al marcarlo listo y despacharlo, el cliente lo ve avanzar.
5. En /admin marca un producto como agotado o cambia un precio: el sitio y la
   app de meseros se actualizan solos.

La demo arranca con datos de ejemplo: mesas abiertas, reservas, reseñas y
ventas del día. Para empezar de cero: /admin → Ajustes → **Restablecer datos
de ejemplo**.

### Tema navideño

Se puede mostrar **con y sin** tema en la misma presentación:

- Botón **🎄 Tema navideño** en el aviso "Demo" de cualquier página.
- /admin → Ajustes → Tema de temporada: *Automático* (del 1 de diciembre al
  6 de enero), *Siempre* o *Desactivado*.
- En la URL: `?tema=navidad` o `?tema=ninguno` (útil para mandar enlaces).

Con el tema activo cambian colores y adornos (luces, gorrito, nieve en el
sitio), aparece el saludo navideño y la carta suma los **productos de
temporada** (`seasonalItems` en `js/data/data.js`). La nieve se apaga si el
dispositivo pide "reducir movimiento".

---

## Estructura

Las páginas están en la raíz (así las direcciones son `/caja.html`,
`/cocina.html`…); estilos, scripts y datos van agrupados por tipo.

```
massa/
├── index.html          Sitio para clientes (tema oscuro)
├── caja.html           Caja (PC de recepción)
├── cocina.html         Pantalla de cocina y barra
├── mesero.html         App de meseros (teléfono)
├── admin.html          Panel del encargado
│
├── css/
│   ├── styles.css      Sitio para clientes
│   ├── theme.css       Temas de temporada (Navidad) e interruptor de la demo
│   ├── panel.css       Base común de los paneles del personal (tema claro)
│   └── cocina.css · mesero.css · admin.css   Estilos propios de cada panel
│
├── js/
│   ├── core/           Lógica compartida por todas las páginas
│   │   ├── api.js      "Servidor" simulado: carta, pedidos, mesas, pagos, reservas, sellos, reseñas, ajustes
│   │   ├── cart.js     Funciones puras del pedido en curso (tamaños, extras, notas)
│   │   ├── format.js   Formatos (precios, número de orden, horas) y escapeHTML
│   │   ├── storage.js  Lectura/escritura segura de localStorage
│   │   └── theme.js    Temas de temporada y su interruptor
│   ├── data/
│   │   ├── data.js     Identidad del negocio, horario, pagos, mesas, meseros, stickers, reglas
│   │   └── carta.js    Carta real (generada por el importador; no se edita a mano)
│   └── pages/          Un script por página: index.js · caja.js · cocina.js · mesero.js · admin.js
│
├── assets/img/         Logo (massa-logo.png original y massa-logo-640.png liviano para la web)
├── herramientas/
│   └── importar-carta.mjs   Convierte la carta real al formato de la demo
└── referencia/         Archivos de ejemplo del sitio actual (NO se suben: está en .gitignore)
```

Regla de dependencias: `pages/` usa `core/` y `data/`; `core/` usa `data/`;
`data/` no depende de nadie.

### La pieza clave: `js/core/api.js`

Todas las páginas leen y escriben **solo** a través de `api.js`
(`submitOrder`, `setStationStatus`, `confirmPayment`, `closeTable`,
`createReservation`, `getMenu`, `updateSettings`…). Esa capa ya hace lo que
haría el servidor: valida los datos, **recalcula precios, delivery, empaque y
descuentos** con la carta (no confía en el navegador) y aplica las reglas de
los sellos.

En la versión real se reemplaza este archivo por llamadas a una API con base
de datos y tiempo real, sin cambiar las páginas.

### Reglas del negocio incluidas

- **Delivery** $3 por pedido; **empaque** $1 por producto de cocina y $0,50
  por bebida (delivery y pick-up). Se cambian en /admin.
- **Sellos**: cada pedido de $20 o más suma 1 sello al confirmar el pago; con
  9, la siguiente cena es gratis (1 pizza Pepperoni hasta la Tradicional, o
  unas Mamasitas, sin bebida). La caja gasta los sellos al cobrar.
- **Saludo**: el sitio saluda según la hora ("¡Buenas tardes!") y, si el
  cliente ya pidió antes, por su nombre.
- **Cocina y barra**: las bebidas van a la barra; el pedido queda "listo"
  cuando terminan las dos.
- **Horario** (domingo a miércoles 11 am–12 de la noche, cocina hasta las
  11:30 pm; jueves a sábado 11 am–3 am, cocina hasta las 2:30 am): la barra
  muestra "Abierto · hasta las…", "Cocina cerrada…" o "Cerrado · abierto hoy
  desde las 11 am". Si está cerrado, el sitio acepta el pedido para atenderlo
  al abrir.
- **Efectivo**: pide la foto del billete para llevar el vuelto justo.

---

## La carta real

`js/data/carta.js` tiene la **carta real de Massa** (50 productos y 25 extras),
generada desde `referencia/temporal.json` (el JSON que descarga su página). Incluye los
tamaños reales (Pizzetta 15 cm, Tradicional 28 cm, Familiar 40 cm), las
opciones de pastas, jugos, cervezas y tragos, los recomendados y "lo más
pedido". Las cortesías (cotufas, tostones) y el cargo de empaque no salen en
la carta, igual que en su página.

Para actualizarla, guarda el JSON nuevo y ejecuta:

```bash
node herramientas/importar-carta.mjs referencia/temporal.json referencia/fotos.json
```

`fotos.json` (de `https://massa.pizza/pedir/fotos/fotos.json`) trae las
descripciones que faltan y el nombre de la foto de cada producto. Las fotos
se muestran si el archivo está en `assets/fotos/` (por ejemplo
`assets/fotos/pepperoni.jpg`); el importador avisa cuáles faltan. Sin foto,
la tarjeta usa el ícono.

De `temporal.json` también salen el horario (con la hora de cierre de la
cocina), los pisos y mesas (Planta baja, Planta alta, Salón Karaoke y 9
puestos de barra), las promos por día (Cuba Libre y Mojitos 2 × $5 de jueves
a sábado), el delivery y el empaque. La tasa BCV es un valor de ejemplo
editable en /admin.

Los **productos navideños** (`seasonalItems` en `js/data/data.js`) son ejemplos para
mostrar la idea del tema de temporada.

## Pendientes antes de la versión real

- Fotos de los productos y de los **stickers** (`assets/stickers/`).
- URL de **Massa Skate** (`business.links.game` en `js/data/data.js`).
- Datos de pago reales: en la demo son de ejemplo **a propósito**, para que
  nadie pague un pedido que no existe.
- Servidor, base de datos, tiempo real entre dispositivos, usuarios del
  personal, hosting, dominio y HTTPS.
- El ticket es una **orden interna, no una factura fiscal**.

## Accesibilidad

Pestañas con el patrón WAI-ARIA y navegación con flechas, ventanas con
`<dialog>` que se cierran con Esc, avisos con `aria-live`, estados que no
dependen solo del color, foco visible, enlace "Saltar a la carta", textos de
los clientes siempre escapados y animaciones que se desactivan con
"reducir movimiento".
