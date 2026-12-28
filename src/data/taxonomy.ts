// Taxonomía del cliente (Taxonomia_Categorias_y_Filtros_2.docx): 5 categorías + «Herramientas y varios» (ronda dic-2026) → subcategorías → filtros.
// `attr` = clave en products.attrs (scripts/reclassify.py la llena); `brand` es especial: usa la columna brand.
// `options` = vocabulario del docx (solo da el orden); la tienda muestra únicamente los valores presentes.

export type FilterKind = "check" | "button" | "swatch";
export interface TaxFilter { label: string; attr: string; kind: FilterKind; options?: string[] }
export interface TaxSubcategory { slug: string; name: string; description: string; filters: TaxFilter[] }
export interface TaxCategory { slug: string; name: string; description: string; icon: string; subcategories: TaxSubcategory[] }

const f = (label: string, attr: string, kind: FilterKind, options?: string[]): TaxFilter => ({ label, attr, kind, options });
const MARCA = f("Marca", "brand", "check");

// Iluminación (generales)
const POTENCIA = f("Potencia", "potencia", "check", ["3W", "5W", "7W", "9W", "12W", "15W", "18W", "24W", "36W", "50W", "100W"]);
const TEMPERATURA = f("Temperatura de color", "temperatura", "swatch", ["2200K Ámbar", "2700K Cálida", "3000K Cálida", "4000K Neutra", "5000K Blanca", "6500K Fría", "CCT seleccionable", "RGB"]);
const CONTROL = f("Control", "control", "check", ["Estándar", "Dimeable", "Smart"]);
const VOLTAJE = f("Voltaje", "voltaje", "check", ["127V", "220V", "Multivoltaje", "12V CD", "24V CD"]);
const LUZ = [MARCA, POTENCIA, TEMPERATURA, CONTROL, VOLTAJE];
const IP = (options: string[]) => f("Grado de protección (IP)", "ip", "button", options);

// Placas y contactos
const COLOR_PLACA = f("Color / acabado", "color", "swatch", ["Blanco", "Marfil/hueso", "Gris", "Negro", "Plata/aluminio", "Café", "Cava", "Dorado"]);

// Cables (generales)
const CABLE = [
  f("Calibre (AWG)", "calibre", "button", ["20", "18", "16", "14", "12", "10", "8", "6", "4", "2", "1/0", "2/0", "3/0", "4/0"]),
  f("Color", "color", "swatch", ["Blanco", "Negro", "Rojo", "Verde", "Azul", "Amarillo", "Gris"]),
  f("Material conductor", "material", "check", ["Cobre", "Aluminio", "Cobre estañado"]),
  f("Presentación", "presentacion", "check", ["Por metro (corte)", "Rollo 100m", "Carrete industrial"]),
  MARCA,
];

// Canalización (generales)
const CANAL = [
  f("Diámetro", "diametro", "button", ['3/8"', '1/2"', '3/4"', '1"', '1 1/4"', '1 1/2"', '2"', '3"', '4"']),
  f("Material", "material", "check", ["PVC", "Galvanizada", "Aluminio"]),
  MARCA,
];

// Herramientas y varios (generales): lo importante es encontrar cualquier artículo, así que pocos filtros y claros
const HV = (tipos: string[], ...extra: TaxFilter[]) => [MARCA, f("Tipo", "tipo", "check", tipos), ...extra];

// Control y distribución (generales)
const CONTROL_DIST = [f("Voltaje", "voltaje", "check", ["127V", "220V", "440V"]), MARCA];

export const TAXONOMY: TaxCategory[] = [
  {
    slug: "iluminacion", name: "Iluminación", icon: "lightbulb",
    description: "Focos, tubos, luminarias, tiras LED y accesorios para interior, exterior, industria y emergencia",
    subcategories: [
      {
        slug: "focos", name: "Focos", description: "Focos LED y ahorradores en todos los casquillos y formas",
        filters: [...LUZ,
          f("Tipo de casquillo/base", "casquillo", "button", ["E27", "E14", "E12", "E40", "GU10", "GU5.3 (MR16)", "B22", "G9", "G4", "G5", "G13"]),
          f("Forma", "forma", "check", ["A19 (bulbo estándar)", "Vela", "Globo", "Reflector/PAR", "Espiral (CFL)", "Decorativo", "Alta potencia", "Circular", "Ampolleta"])],
      },
      {
        slug: "tubos-balastros-drivers", name: "Tubos, balastros y drivers", description: "Tubos T8/T5, balastros, drivers/fuentes LED y perfiles de aluminio para tira LED",
        filters: [...LUZ,
          f("Tipo", "tipo", "check", ["Tubo LED", "Tubo fluorescente", "Balastro", "Driver/fuente LED", "Perfil de aluminio", "Gabinete/luminario"]),
          f("Longitud (tubos)", "longitud", "button", ["2' (60cm)", "4' (120cm)", "8' (240cm)"]),
          f("Tamaño (tubos)", "tamano", "button", ["T8", "T5"]),
          f("Voltaje de salida (drivers)", "voltaje_salida", "button", ["12V", "24V", "48V"]),
          f("Uso (drivers)", "uso", "check", ["Interior", "Exterior"]),
          IP(["IP20", "IP65", "IP66", "IP67"]),
          f("Tipo de perfil", "tipo_perfil", "check", ["Empotrable", "Sobreponer", "Esquinero", "Colgante"]),
          f("Longitud de perfil", "longitud_perfil", "button", ["1m", "2m", "3m"]),
          f("Difusor (perfil)", "difusor", "check", ["Incluido", "Sin difusor"]),
          f("Material (perfil)", "material_perfil", "check", ["Aluminio anodizado", "Aluminio pintado"])],
      },
      {
        slug: "iluminacion-interior", name: "Interior", description: "Plafones, colgantes, empotrados de techo, spots/rieles y tiras LED",
        filters: [...LUZ, f("Tipo de luminaria", "tipo_luminaria", "check", ["Plafón/sobreponer", "Empotrado", "Colgante", "Riel/spot", "Tira LED", "Muro", "Lámpara de mesa/pie"])],
      },
      {
        slug: "iluminacion-exterior", name: "Exterior", description: "Reflectores, arbotantes, faroles, luces de jardín y mangueras LED",
        filters: [...LUZ,
          f("Tipo de luminaria", "tipo_luminaria", "check", ["Reflector", "Arbotante", "Farol", "Estaca de jardín", "Manguera LED", "Empotrado de piso/pared", "Alumbrado público", "Plafón/sobreponer", "Colgante"]),
          IP(["IP44", "IP54", "IP65", "IP66", "IP67", "IP68"])],
      },
      {
        slug: "industrial-comercial", name: "Industrial y comercial", description: "Luminarias highbay, lineales/suspendidas y paneles de oficina",
        filters: [...LUZ,
          f("Tipo de luminaria", "tipo_luminaria", "check", ["Highbay/campana", "Lineal/suspendida", "Panel de oficina", "Hermética/estanca"]),
          IP(["IP20", "IP65"])],
      },
      {
        slug: "emergencia-senalizacion", name: "Emergencia y señalización", description: "Lámparas de emergencia, letreros de salida y sensores de movimiento",
        filters: [...LUZ, f("Tipo", "tipo", "check", ["Lámpara de emergencia (2 cabezas)", "Lámpara de emergencia", "Letrero de salida LED", "Sensor de movimiento", "A prueba de explosión", "Linterna", "Seguridad/monitoreo"])],
      },
    ],
  },
  {
    slug: "placas-apagadores-contactos", name: "Apagadores, contactos y accesorios", icon: "switch",
    description: "Apagadores, contactos, clavijas (incluida la línea industrial), placas y sus versiones inteligentes",
    subcategories: [
      {
        slug: "apagadores-placas-contactos", name: "Apagadores, placas y contactos", description: "Todo el catálogo residencial de pared, incluidas las versiones inteligentes",
        filters: [MARCA, COLOR_PLACA,
          f("Línea", "linea", "check", ["Modus", "Modus Pro", "Living Light", "Living Now", "Línea 25", "Línea 26", "Línea 82", "Orión", "Alfa", "Zenit"]),
          f("Función", "funcion", "check", ["Apagador", "Contacto", "Placa", "Automatización", "Accesorio"]),
          f("Tipo de apagador", "tipo_apagador", "check", ["Sencillo (1 vía)", "Escalera/3 vías", "4 vías", "Dimmer", "Pulsador/timbre"]),
          f("Tipo de contacto", "tipo_contacto", "check", ["Sencillo", "Dúplex", "Con USB", "Con tierra física", "A prueba de agua", "Voz y datos"]),
          f("No. de módulos", "modulos", "button", ["1", "1.5", "2"]),
          f("Amperaje", "amperaje", "button", ["10A", "15A", "16A", "20A", "30A"]),
          f("No. de módulos/espacios (placa)", "modulos_placa", "button", ["1", "2", "3", "4", "5"]),
          f("Material (placa)", "material_placa", "check", ["Plástico/nylon", "Aluminio", "Acero inoxidable"]),
          f("Compatibilidad Smart", "smart", "check", ["Alexa", "Google Home", "Apple Home"])],
      },
      {
        slug: "contactos-clavijas-industriales", name: "Contactos y clavijas industriales", description: "Clavijas y conectores industriales rectos y de media vuelta (twist-lock), por configuración NEMA",
        filters: [MARCA, COLOR_PLACA,
          f("Configuración NEMA", "nema", "check", ["5-15", "5-20", "6-15", "6-20", "6-30", "6-50", "L5-20", "L5-30", "L6-20", "L6-30", "L14-30"]),
          f("Tipo de acople", "acople", "check", ["Recta", "Media vuelta (twist-lock)", "Tipo L (locking)"]),
          f("Amperaje", "amperaje", "check", ["10A", "15A", "20A", "30A"]),
          f("Voltaje", "voltaje", "check", ["127V", "220V"])],
      },
    ],
  },
  {
    slug: "cables-conductores", name: "Cables y conductores", icon: "cable",
    description: "Cable eléctrico y sus accesorios de terminación y conexión",
    subcategories: [
      { slug: "cable-thw-thhw", name: "Cable THW/THHW", description: "El de mayor rotación; uso residencial y comercial", filters: [...CABLE, f("Aislamiento", "aislamiento", "check", ["THW", "THHW-LS", "THW-LS"])] },
      { slug: "cable-uso-rudo", name: "Cable de uso rudo", description: "Para extensiones e instalaciones de mayor exigencia mecánica", filters: [...CABLE, f("No. de polos", "polos", "button", ["2", "3", "4"])] },
      { slug: "cable-duplex", name: "Cable dúplex (POT)", description: "Para lámparas, extensiones y aparatos", filters: [...CABLE, f("Tipo", "tipo", "check", ["POT plano", "Uso rudo dúplex"])] },
      { slug: "cable-desnudo", name: "Cable desnudo / tierra física", description: "Conductores sin aislamiento, para puesta a tierra", filters: CABLE },
      { slug: "cable-multiplex", name: "Cable multiplex (acometida)", description: "Cable con neutro desnudo para acometidas aéreas", filters: [...CABLE, f("Configuración", "configuracion", "check", ["2+1 (dúplex)", "3+1 (tríplex)"])] },
      {
        slug: "datos-telecom", name: "Datos y telecomunicaciones", description: "UTP, coaxial, cable de bocina y telefónico",
        filters: [...CABLE, f("Tipo", "tipo", "check", ["UTP", "Coaxial (RG6/RG59)", "Cable de bocina", "Telefónico"]), f("Categoría de red", "categoria_red", "button", ["Cat5e", "Cat6", "Cat6A"])],
      },
      {
        slug: "accesorios-cable", name: "Accesorios para cable", description: "Zapatas, terminales, conectores de empalme y cinta aislante",
        filters: [...CABLE, f("Tipo", "tipo", "check", ["Zapata/terminal", "Capuchón/conector de empalme", "Conector tipo resorte", "Cinta aislante", "Conector de compresión", "Herramienta"])],
      },
    ],
  },
  {
    slug: "canalizacion-tuberia", name: "Canalización y tubería", icon: "pipe",
    description: "Tubería, canaletas, charolas y todo lo necesario para alojar y proteger el cableado",
    subcategories: [
      { slug: "tuberia-conduit", name: "Tubería conduit", description: "Galvanizada y PVC, rígida", filters: [...CANAL, f("Tipo de pared", "tipo_pared", "check", ["Cédula 40", "Pared gruesa", "Pared delgada"])] },
      { slug: "poliductos-flexible", name: "Poliductos y tubería flexible", description: "Corrugado, tubo flexible metálico y Licuatite", filters: [...CANAL, f("Tipo", "tipo", "check", ["Corrugado flexible", "Tubo flexible (metálico)", "Licuatite"])] },
      {
        slug: "canaletas-ductos", name: "Canaletas y ductos", description: "Canaleta plástica y ducto cuadrado",
        filters: [...CANAL, f("Medida (ancho x alto)", "medida", "button", ["20x10mm", "20x12mm", "25x25mm", "40x25mm", "60x40mm", "100x60mm"]), f("Tipo", "tipo", "check", ["Canaleta plástica", "Ducto cuadrado"])],
      },
      {
        slug: "charolas-portacables", name: "Charolas portacables", description: "Charola tipo escalera, malla y sólida, con sus accesorios",
        filters: [...CANAL, f("Ancho", "ancho", "button", ["10cm", "15cm", "20cm", "30cm", "45cm", "60cm"]), f("Tipo", "tipo", "check", ["Escalera", "Malla (tipo canasta)", "Sólida/lámina perforada"])],
      },
      {
        slug: "cajas-condulets", name: "Cajas y condulets", description: "Cajas de conexión/registro y condulets",
        filters: [...CANAL,
          f("Forma/tipo", "forma", "check", ["Cuadrada (4x4)", "Octagonal", "Rectangular (chalupa)", "Condulet C", "Condulet LB", "Condulet T"]),
          f("Medida de entrada (KO)", "ko", "button", ['3/8"', '1/2"', '3/4"', '1"', '1 1/4"', '1 1/2"']),
          f("Profundidad", "profundidad", "button", ['1 1/2"', '2 1/8"', '4"']),
          f("Serie (condulet)", "serie", "button", ["Serie 3", "Serie 7", "Serie 9"])],
      },
      {
        slug: "conectores-accesorios", name: "Conectores y accesorios", description: "Coples, conectores, curvas y abrazaderas propios de la tubería",
        filters: [...CANAL,
          f("Tipo", "tipo", "check", ["Cople", "Conector recto", "Conector angular 90°", "Curva", "Abrazadera 1 orificio", "Abrazadera 2 orificios"]),
          f("Compatible con", "compatible", "check", ["PVC", "Galvanizada", "Flexible/Licuatite"])],
      },
      {
        slug: "soporteria-fijacion", name: "Soportería y fijación", description: "Pijas, varilla roscada, unicanal y demás elementos para soportar y fijar tubería, charolas y luminarios",
        filters: [...CANAL,
          f("Tipo", "tipo", "check", ["Pija de fijación", "Varilla roscada", "Unicanal", "Taquete/ancla", "Abrazadera", "Otro"]),
          f("Calibre (pijas)", "calibre_pija", "button", ["#6", "#8", "#10", "#12", "#14"]),
          f("Largo", "largo", "button", ['1/2"', '3/4"', '1"', '1 1/4"', '1 1/2"', '2"', '2 1/2"', "1 m", "3 m"])],
      },
    ],
  },
  {
    slug: "control-distribucion", name: "Control y distribución", icon: "shield",
    description: "Interruptores, tableros, medidores, transformadores y protección eléctrica",
    subcategories: [
      {
        slug: "interruptores-centros-carga", name: "Interruptores y centros de carga", description: "Interruptores termomagnéticos y centros de carga residenciales",
        filters: [...CONTROL_DIST,
          f("Amperaje", "amperaje", "button", ["15A", "20A", "25A", "30A", "40A", "50A", "60A", "70A", "100A", "125A", "150A", "200A"]),
          f("No. de polos", "polos", "button", ["1", "2", "3"]),
          f("No. de circuitos (centros de carga)", "circuitos", "button", ["4", "8", "12", "16", "24", "30", "42"]),
          f("Tipo", "tipo", "check", ["Termomagnético", "De seguridad (fusible)", "Fusible", "Diferencial (GFCI)", "Centro de carga", "Contactor"])],
      },
      {
        slug: "tableros-gabinetes", name: "Tableros y gabinetes", description: "Tableros de distribución y gabinetes eléctricos",
        filters: [...CONTROL_DIST,
          f("No. de espacios", "espacios", "button", ["4", "8", "12", "18", "24", "30", "42"]),
          f("Tipo de instalación", "instalacion", "check", ["Empotrar", "Sobreponer", "Intemperie (NEMA 3R)"]),
          f("Amperaje principal", "amperaje", "button", ["100A", "125A", "150A", "200A", "400A"])],
      },
      {
        slug: "bases-medidores", name: "Bases para medidores", description: "Bases para 1, 2, 4 o más medidores",
        filters: [...CONTROL_DIST, f("No. de medidores", "medidores", "button", ["1", "2", "4", "6"]), f("Amperaje", "amperaje", "button", ["100A", "200A", "320A"])],
      },
      {
        slug: "transformadores", name: "Transformadores", description: "De control, tipo seco, pedestal y sumergible",
        filters: [...CONTROL_DIST,
          f("Capacidad (kVA)", "capacidad", "button", ["5", "10", "15", "25", "37.5", "50", "75", "100", "112.5", "150"]),
          f("Tipo", "tipo", "check", ["Seco (interior)", "Pedestal (exterior)", "Sumergible", "De control", "Monofásico", "Trifásico"])],
      },
      {
        slug: "proteccion-electrica", name: "Protección eléctrica", description: "Supresores de picos, pararrayos, tierras físicas y no-breaks",
        filters: [...CONTROL_DIST, f("Tipo", "tipo", "check", ["Supresor de picos (TVSS)", "Pararrayos", "Varilla de tierra física", "No-break/UPS"])],
      },
    ],
  },
  {
    slug: "herramientas-varios", name: "Herramientas y varios", icon: "wrench",
    description: "Herramienta manual y eléctrica, medición, seguridad (EPP), pilas, escaleras, ventilación, timbres y ferretería en general",
    subcategories: [
      { slug: "herramientas-manuales", name: "Herramientas manuales", description: "Pinzas, desarmadores, pelacables, ponchadoras, llaves y portaherramientas",
        filters: HV(["Pinza", "Desarmador", "Pelacables/ponchadora", "Llave", "Martillo", "Segueta/arco", "Guía/pasacable", "Portaherramientas", "Otro"]) },
      { slug: "herramientas-electricas", name: "Herramientas eléctricas", description: "Taladros, rotomartillos, esmeriladoras, brocas y accesorios",
        filters: HV(["Taladro/rotomartillo", "Esmeriladora", "Brocas y accesorios", "Pistola calafateadora", "Otro"]) },
      { slug: "medicion-prueba", name: "Medición y prueba", description: "Multímetros, pinzas amperimétricas, detectores, probadores y medidores",
        filters: HV(["Multímetro", "Pinza amperimétrica", "Detector de tensión", "Probador", "Medidor de aislamiento/tierra", "Luxómetro/sonómetro", "Otro"]) },
      { slug: "epp-seguridad", name: "Seguridad y guantes (EPP)", description: "Guantes, arneses, líneas de vida, cinturones y equipo contra caídas",
        filters: HV(["Guantes", "Arnés", "Cable/línea contra caídas", "Cinturón y faja", "Accesorios de seguridad"], f("Talla", "talla", "button", ["CH", "M", "G", "EG"])) },
      { slug: "pilas-linternas", name: "Pilas y linternas", description: "Pilas alcalinas y recargables, baterías, cargadores y linternas",
        filters: HV(["Pila alcalina", "Pila recargable", "Batería", "Cargador", "Linterna"], f("Formato", "formato", "button", ["AA", "AAA", "C", "D", "9V"])) },
      { slug: "escaleras-peldanos", name: "Escaleras", description: "Escaleras de aluminio tijera, rectas y convertibles",
        filters: HV(["Tijera", "Recta", "Convertible", "Telescópica"], f("No. de peldaños", "peldanos", "button", ["4", "5", "6", "8", "9", "10", "12", "13", "15"])) },
      { slug: "ventiladores-extractores", name: "Ventiladores y extractores", description: "Extractores de aire para baño y cocina, ventiladores y extractores industriales",
        filters: HV(["Extractor", "Ventilador"]) },
      { slug: "timbres-alarmas", name: "Timbres y alarmas", description: "Timbres alámbricos e inalámbricos, campanas, zumbadores y detectores de humo",
        filters: HV(["Timbre alámbrico", "Timbre inalámbrico", "Campana/zumbador", "Detector de humo"]) },
      { slug: "ferreteria-varios", name: "Ferretería y varios", description: "Siliconas, selladores, cintas y demás artículos generales",
        filters: HV(["Silicón/sellador", "Cinta", "Otro"]) },
    ],
  },
];

export const findSubcategory = (cat: string, sub: string) =>
  TAXONOMY.find((c) => c.slug === cat)?.subcategories.find((s) => s.slug === sub);

/** Query param de un filtro en /productos (Marca va como ?marca=). */
export const filterParam = (attr: string) => (attr === "brand" ? "marca" : attr);
export const BRAND_FILTER = MARCA;
/** Productos por página en /productos (el botón "Ver más" suma otra página). */
export const PAGE_SIZE = 24;
export const MAX_LIMIT = 480; // tope de "Ver más"; después se pide afinar con filtros
