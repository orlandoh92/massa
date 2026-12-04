// data.js
// Única fuente de datos del negocio: información general, categorías,
// productos del menú y merch. Para cambiar precios, platos o enlaces
// solo hay que editar este archivo.

export const business = {
  name: "MASSA",
  slogan: "Pizza artesanal",
  schedule: {
    weekday: { open: 11, close: 23 },
    weekend: { open: 11, close: 2 }   // cierra al día siguiente a las 2am
  },
  links: {
    // URL del videojuego de la marca. Mientras esté vacía, el botón
    // se muestra como "Próximamente" y no lleva a ningún sitio.
    game: ""
  }
}

// Orden en que aparecen las pestañas del menú.
// "recomendados" es una categoría virtual: reúne los productos con recommended: true
export const menuCategories = [
  { id: "recomendados", name: "Recomendados", icon: "⭐", description: "Los favoritos de la casa. Si es tu primera vez en MASSA, empieza por aquí." },
  { id: "clasicas", name: "Clásicas", icon: "🍕", description: "Las de toda la vida, hechas como se debe. Pizza de 12\" (8 porciones)." },
  { id: "especialidad", name: "Especialidad", icon: "🔥", description: "Combinaciones de la casa con más carácter. Pizza de 12\" (8 porciones)." },
  { id: "gourmet", name: "Gourmet", icon: "✨", description: "Ingredientes importados y técnica de autor. Pizza de 12\" (8 porciones)." },
  { id: "pastas-risottos", name: "Pastas y Risottos", icon: "🍝", description: "Pasta al dente y risottos cremosos, preparados al momento." },
  { id: "sandwiches", name: "Sándwiches", icon: "🥪", description: "En focaccia de nuestra propia masa, horneada cada mañana." },
  { id: "combos", name: "Combos", icon: "🎁", description: "Para compartir (o no). Más sabor por menos." },
  { id: "bebidas", name: "Bebidas", icon: "🍋", description: "Bebidas de la casa preparadas a diario." },
  { id: "postres", name: "Postres", icon: "🍰", description: "Porque siempre hay espacio para el postre." }
]

// tags reconocidos con estilo propio: "Vegetariana", "Picante", "Edición local"
export const menuItems = [
  // CLÁSICAS
  { value: "margherita", name: "Margherita", price: 8.00, category: "clasicas", icon: "🍕", recommended: true, tags: ["Vegetariana"],
    description: "Salsa pomodoro de tomates San Marzano, mozzarella fior di latte, albahaca fresca y aceite de oliva." },
  { value: "pepperoni", name: "Pepperoni", price: 9.50, category: "clasicas", icon: "🍕", recommended: true,
    description: "Pomodoro, mozzarella y doble pepperoni que se dora y encrespa en el horno de piedra." },
  { value: "napolitana", name: "Napolitana", price: 9.00, category: "clasicas", icon: "🍕",
    description: "Pomodoro, mozzarella, anchoas, alcaparras, aceitunas negras y orégano." },
  { value: "hawaiana", name: "Hawaiana", price: 9.50, category: "clasicas", icon: "🍍",
    description: "Pomodoro, mozzarella, jamón ahumado y piña asada a la brasa." },
  { value: "jamon-champinones", name: "Jamón y Champiñones", price: 9.50, category: "clasicas", icon: "🍄",
    description: "Pomodoro, mozzarella, jamón de pierna y champiñones salteados con ajo." },
  { value: "cuatro-quesos", name: "Cuatro Quesos", price: 10.50, category: "clasicas", icon: "🧀", tags: ["Vegetariana"],
    description: "Base blanca con mozzarella, gorgonzola, parmesano y queso de cabra." },

  // ESPECIALIDAD
  { value: "massa-suprema", name: "MASSA Suprema", price: 12.50, category: "especialidad", icon: "🍕", recommended: true,
    description: "Pepperoni, salchicha italiana, pimentón, cebolla morada, champiñones y aceitunas negras." },
  { value: "criolla", name: "Criolla", price: 12.00, category: "especialidad", icon: "🫓", recommended: true, tags: ["Edición local"],
    description: "Carne mechada, plátano maduro, queso de mano y un toque de ají dulce." },
  { value: "diavola", name: "Diavola", price: 11.50, category: "especialidad", icon: "🌶️", tags: ["Picante"],
    description: "Pomodoro, mozzarella, salami picante, chile en hojuelas y miel picante." },
  { value: "pollo-bbq", name: "Pollo BBQ", price: 11.50, category: "especialidad", icon: "🍗",
    description: "Pollo desmechado en salsa BBQ ahumada, cebolla caramelizada, maíz dulce y cilantro." },
  { value: "carbonara", name: "Carbonara", price: 12.00, category: "especialidad", icon: "🥓",
    description: "Base de crema y yema, panceta crujiente, pecorino romano y pimienta negra recién molida." },
  { value: "del-huerto", name: "Del Huerto", price: 11.00, category: "especialidad", icon: "🥬", tags: ["Vegetariana"],
    description: "Berenjena, calabacín y pimentón asados, tomates secos, mozzarella y pesto de albahaca." },

  // GOURMET
  { value: "prosciutto-rucula", name: "Prosciutto e Rúcula", price: 14.50, category: "gourmet", icon: "🥩", recommended: true,
    description: "Mozzarella, prosciutto di Parma, rúcula fresca, lascas de parmesano y reducción de balsámico." },
  { value: "tartufo", name: "Tartufo", price: 15.50, category: "gourmet", icon: "🍄",
    description: "Crema de trufa negra, mezcla de hongos silvestres, mozzarella fior di latte y huevo de corral." },
  { value: "burrata", name: "Burrata", price: 15.00, category: "gourmet", icon: "🍅", tags: ["Vegetariana"],
    description: "Pomodoro, burrata entera, tomates cherry confitados, pesto de albahaca y pistachos tostados." },
  { value: "pera-gorgonzola", name: "Pera y Gorgonzola", price: 13.50, category: "gourmet", icon: "🍐", tags: ["Vegetariana"],
    description: "Base blanca, gorgonzola dolce, pera caramelizada, nueces y un hilo de miel." },
  { value: "frutti-di-mare-pizza", name: "Frutti di Mare", price: 16.50, category: "gourmet", icon: "🦐",
    description: "Camarones, calamar y mejillones al ajillo sobre pomodoro, con perejil y ralladura de limón." },

  // PASTAS Y RISOTTOS
  { value: "lasagna", name: "Lasagna della Nonna", price: 12.50, category: "pastas-risottos", icon: "🍝", recommended: true,
    description: "Capas de pasta fresca, ragú de res, bechamel y parmesano gratinado al horno." },
  { value: "spaghetti-bolognese", name: "Spaghetti Bolognese", price: 10.50, category: "pastas-risottos", icon: "🍝",
    description: "Ragú de res cocinado a fuego lento durante 6 horas, parmesano y albahaca." },
  { value: "fettuccine-alfredo", name: "Fettuccine Alfredo", price: 10.00, category: "pastas-risottos", icon: "🍝", tags: ["Vegetariana"],
    description: "Fettuccine fresco en salsa de mantequilla, crema y parmigiano reggiano." },
  { value: "penne-arrabbiata", name: "Penne all'Arrabbiata", price: 9.50, category: "pastas-risottos", icon: "🌶️", tags: ["Vegetariana", "Picante"],
    description: "Salsa de tomate con ajo, guindilla y perejil fresco." },
  { value: "gnocchi-pesto", name: "Gnocchi al Pesto", price: 11.00, category: "pastas-risottos", icon: "🌿", tags: ["Vegetariana"],
    description: "Gnocchi de papa hechos en casa con pesto genovés, piñones y parmesano." },
  { value: "risotto-funghi", name: "Risotto ai Funghi", price: 13.00, category: "pastas-risottos", icon: "🍚",
    description: "Arroz arborio con hongos portobello y porcini, parmesano y aceite de trufa." },
  { value: "risotto-mare", name: "Risotto Frutti di Mare", price: 15.50, category: "pastas-risottos", icon: "🦑",
    description: "Arroz arborio con camarones, calamar y mejillones en fumet de mariscos." },

  // SÁNDWICHES
  { value: "panini-caprese", name: "Panini Caprese", price: 7.50, category: "sandwiches", icon: "🥪", tags: ["Vegetariana"],
    description: "Focaccia, mozzarella fresca, tomate, albahaca y pesto. Con papas rústicas." },
  { value: "panini-prosciutto", name: "Panini Prosciutto", price: 8.50, category: "sandwiches", icon: "🥪",
    description: "Focaccia, prosciutto, mozzarella, rúcula y tomates secos. Con papas rústicas." },
  { value: "pollo-pesto-sandwich", name: "Pollo al Pesto", price: 8.00, category: "sandwiches", icon: "🥪",
    description: "Pechuga de pollo a la plancha, pesto, provolone y pimentón asado. Con papas rústicas." },
  { value: "albondigas-parmigiana", name: "Albóndigas Parmigiana", price: 8.50, category: "sandwiches", icon: "🥖",
    description: "Albóndigas de res en salsa pomodoro, mozzarella gratinada y albahaca. Con papas rústicas." },
  { value: "porchetta", name: "Porchetta", price: 9.00, category: "sandwiches", icon: "🥖",
    description: "Cerdo asado lentamente con hierbas, salsa verde y cebolla encurtida. Con papas rústicas." },

  // COMBOS
  { value: "combo-personal", name: "Combo Personal", price: 11.00, category: "combos", icon: "🍕",
    description: "Pizza clásica personal de 8\" a elección + una bebida de la casa." },
  { value: "combo-ejecutivo", name: "Combo Ejecutivo", price: 13.50, category: "combos", icon: "💼",
    description: "Pasta o sándwich a elección + bebida de la casa + postre del día. Lunes a viernes, 11am a 3pm." },
  { value: "combo-pareja", name: "Combo Pareja", price: 22.00, category: "combos", icon: "💛", recommended: true,
    description: "Pizza de especialidad de 12\" + pan de ajo + dos bebidas de la casa." },
  { value: "combo-familiar", name: "Combo Familiar", price: 36.00, category: "combos", icon: "👨‍👩‍👧‍👦",
    description: "Dos pizzas clásicas de 12\" + una pasta para compartir + jarra de limonada (1 L)." },

  // BEBIDAS DE LA CASA
  { value: "limonada-hierbabuena", name: "Limonada de Hierbabuena", price: 3.50, category: "bebidas", icon: "🍋",
    description: "Limón recién exprimido, hierbabuena fresca y hielo frappé." },
  { value: "limonada-coco", name: "Limonada de Coco", price: 4.00, category: "bebidas", icon: "🥥",
    description: "Limonada cremosa con leche de coco. La favorita para el calor." },
  { value: "papelon-limon", name: "Papelón con Limón", price: 3.00, category: "bebidas", icon: "🧃", tags: ["Edición local"],
    description: "Papelón artesanal con limón, como en casa." },
  { value: "te-durazno", name: "Té Frío de Durazno", price: 3.00, category: "bebidas", icon: "🍑",
    description: "Té negro infusionado en casa con durazno natural, poco dulce." },
  { value: "soda-italiana", name: "Soda Italiana", price: 3.50, category: "bebidas", icon: "🫧",
    description: "Agua con gas y sirope artesanal: frutos rojos, maracuyá o limón." },
  { value: "refresco", name: "Refresco", price: 2.00, category: "bebidas", icon: "🥤",
    description: "Lata de 355 ml. Pregunta por los sabores disponibles." },
  { value: "agua", name: "Agua Mineral", price: 1.50, category: "bebidas", icon: "💧",
    description: "Con o sin gas, 500 ml." },

  // POSTRES
  { value: "tiramisu", name: "Tiramisú", price: 6.00, category: "postres", icon: "☕", recommended: true,
    description: "Bizcochos de soletilla en café espresso, crema de mascarpone y cacao amargo." },
  { value: "panna-cotta", name: "Panna Cotta", price: 5.50, category: "postres", icon: "🍮",
    description: "Crema de vainilla con coulis de frutos rojos." },
  { value: "cannoli", name: "Cannoli Siciliano", price: 5.00, category: "postres", icon: "🥐",
    description: "Dos unidades rellenas de ricotta dulce, chispas de chocolate y pistacho." },
  { value: "pizza-nutella", name: "Pizza de Nutella", price: 8.00, category: "postres", icon: "🍫",
    description: "Para compartir: masa dulce, Nutella, fresas y avellanas tostadas." },
  { value: "gelato", name: "Gelato Artesanal", price: 4.50, category: "postres", icon: "🍨",
    description: "Dos bolas a elección: pistacho, stracciatella o fior di latte." }
]

export const merchItems = [
  { value: "merch-camiseta", name: "Camiseta MASSA", price: 18.00, category: "merch", icon: "👕",
    description: "Algodón 100 %, logo serigrafiado al frente. Tallas S a XL." },
  { value: "merch-gorra", name: "Gorra Snapback", price: 15.00, category: "merch", icon: "🧢",
    description: "Bordado frontal en amarillo MASSA, ajustable." },
  { value: "merch-delantal", name: "Delantal Pizzaiolo", price: 22.00, category: "merch", icon: "🧑‍🍳",
    description: "Lona resistente con bolsillo frontal. El mismo que usa nuestro equipo." },
  { value: "merch-taza", name: "Taza de Cerámica", price: 10.00, category: "merch", icon: "☕",
    description: "350 ml, apta para lavavajillas y microondas." },
  { value: "merch-tote", name: "Tote Bag", price: 12.00, category: "merch", icon: "👜",
    description: "Bolso de lona para el mercado, la playa o lo que sea." },
  { value: "merch-stickers", name: "Pack de Stickers", price: 4.00, category: "merch", icon: "🏷️",
    description: "Seis diseños de vinilo resistentes al agua." }
]
