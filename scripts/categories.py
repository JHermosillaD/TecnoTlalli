# scripts/categories.py

# Las 6 verticales de industria privada de alta ingeniería en TecnoTlalli V3.
# Las llaves son los slugs canónicos almacenados en la columna `niche`.

CATEGORY_LABELS = {
    "ia-datos": "IA, Datos y Software",
    "automatizacion-robotica": "Automatización y Robótica",
    "automotriz-aeroespacial": "Automotriz y Aeroespacial",
    "electronica": "Electrónica y Embebidos",
    "logistica-retail": "Logística y Retail Tech",
    "fintech-telecom": "FinTech y Telecom",
}

CATEGORY_PROTOTYPES = {
    "ia-datos": (
        "Inteligencia artificial, machine learning, ciencia de datos, analítica avanzada, big data, "
        "desarrollo de software, arquitectura cloud, fábrica de software e ingeniería de sistemas computacionales."
    ),
    "automatizacion-robotica": (
        "Robótica industrial y móvil, automatización industrial, visión artificial por computadora, "
        "integración de robots, controladores PLC, mecatrónica, control automático e Industria 4.0."
    ),
    "automotriz-aeroespacial": (
        "Ingeniería automotriz y aeroespacial, vehículos autónomos, ADAS, movilidad eléctrica, "
        "electrónica automotriz, aviónica, aeronáutica, turbinas, drones y autopartes de alta tecnología."
    ),
    "electronica": (
        "Semiconductores, microelectrónica, circuitos integrados, tarjetas electrónicas PCB, sistemas embebidos, "
        "firmware, microcontroladores, sensores, instrumentación electrónica y hardware IoT."
    ),
    "logistica-retail": (
        "Tecnología para logística, cadena de suministro, transporte de carga inteligente, ruteo, almacenes automatizados, "
        "fulfillment, comercio electrónico, e-commerce y plataformas digitales de retail."
    ),
    "fintech-telecom": (
        "Tecnología financiera FinTech, pagos electrónicos, pasarela de pagos, banca digital, blockchain, criptomonedas, "
        "infraestructura de telecomunicaciones, redes inalámbricas, fibra óptica y conectividad."
    ),
}

# Palabras clave que descartan inmediatamente sucursales operativas, talleres, maquila textil/arneses, obra civil, academia o comercio tradicional
EXCLUSION_KEYWORDS = [
    # Talleres, reparación y comercio menor TI
    "reparacion", "reparación", "taller ", "mantenimiento de computadoras", "cibercafe", "cibercafé",
    "ciber ", "renta de internet", "papeleria", "papelería", "toner", "tóner", "copias", "fotocopiado",
    "imprenta", "serigrafia", "serigrafía", "rotulacion", "rotulación", "fotografia", "fotografía",
    # Sucursales bancarias tradicionales, cajeros, empeños y kioscos/puntos de venta telecom/retail
    "sucursal", " suc ", "suc.", " cis ", " cac ", "cajero automatico", "cajero automático",
    "institucion de banca multiple", "institución de banca múltiple", "banco nacional de mexico",
    "bbva bancomer", "banorte", "banco santander", "hsbc mexico", "scotiabank", "banco azteca", "bancoppel",
    "casa de empeño", "empeno", "caja popular", "caja solidaria", "casa de cambio", "centro cambiario",
    "centro de atencion a clientes", "atención a clientes", "punto de venta", "modulo de atencion",
    "módulo de atención", "caseta telefonica", "venta de celulares", "accesorios para celular",
    "telefonia por cable", "telefonía por cable", "megacable", "totalplay", "izzi ",
    "tienda de abarrotes", "minisuper", "minisúper", "supermercado", "farmacia", "gasolinera",
    # Maquila intensiva en mano de obra no ingenieril (arneses manuales, vestiduras, costura, troquelado básico)
    "arneses", "arnes ", "arnés", "vestiduras", "asientos automotrices", "tapiceria", "tapicería",
    "costura", "confeccion", "confección", "troquelados", "mofles", "escapes",
    # Agroquímicos / veterinaria / semillas en I+D privado que no son tech/ingeniería
    "semillas", "agroquimic", "agroquímic", "fertilizantes", "veterinari", "pecuari",
    # Obra civil, construcción, arquitectura, contabilidad y legal tradicional
    "obra civil", "constructora", "construccion de", "construcción de", "pavimentacion", "pavimentación",
    "arquitectura", "inmobiliaria", "topografia", "topografía", "instalaciones hidraulicas", "plomeria",
    "bufete juridico", "notaria", "notaría", "despacho contable", "contabilidad y auditoria",
    # Academia, gobierno y educación
    "escuela", "colegio", "universidad", "jardín de niños", "jardin de ninos", "primaria", "secundaria",
    "bachillerato", "preparatoria", "guarderia", "guardería", "sector publico", "sector público",
    "ayuntamiento", "secretaria de", "secretaría de", "ministerio publico",
]

# Expresiones exactas (se evalúan con límites de palabra \b...\b para evitar falsos positivos como 'uber' en 'neuber')
KNOWN_TECH_LEADERS = {
    "automotriz-aeroespacial": [
        "continental automotive", "robert bosch", "bosch mexico", "aptiv", "harman",
        "visteon", "valeo", "zf suspension", "zf mexico", "borgwarner", "magna",
        "hella", "denso", "ford motor", "general motors", "nissan mexicana", "volkswagen de mexico",
        "audi mexico", "bmw", "toyota motor", "stellantis", "teslamex", "tesla",
        "ge aerospace", "general electric", "safran", "bombardier", "honeywell aeroespacial",
        "honeywell aerospace", "collins aerospace", "airbus", "industria de turbo propulsores",
        "nemak", "brose", "faurecia", "forvia",
    ],
    "electronica": [
        "intel tecnologia", "intel guadalajara", "nxp semiconductors", "freescale", "texas instruments",
        "infineon", "stmicroelectronics", "microchip technology", "analog devices", "skyworks",
        "foxconn", "fih mexico", "jabil", "flextronics", "sanmina", "celestica", "pegatron",
        "wistron", "inventec", "quanta computer", "compal", "hisense", "samsung electronics",
        "lg electronics", "panasonic", "honeywell", "keysight", "national instruments", "garmin", "trimble",
    ],
    "automatizacion-robotica": [
        "fanuc", "kuka", "abb electrical", "abb mexico", "yaskawa", "universal robots", "omron",
        "keyence", "cognex", "festo", "bosch rexroth", "rockwell automation", "allen-bradley",
        "siemens", "schneider electric", "mitsubishi electric", "beckhoff", "balluff",
        "ifm efector", "pilz", "turck", "pepperl", "smc corporation", "hiwin", "schunk",
        "dematic", "vanderlande", "daifuku", "swisslog", "introid",
    ],
    "ia-datos": [
        "oracle de mexico", "oracle", "wizeline", "globant", "luxoft", "epam", "encora",
        "softtek", "global hitss", "hitss", "kio networks", "tata consultancy", "infosys",
        "cognizant", "accenture", "ibm de mexico", "microsoft mexico", "google mexico", "google operaciones",
        "nvidia", "snowflake", "databricks", "palantir", "neoris", "bairesdev", "unosquare",
        "improving", "itjuana", "apex systems", "thoughtworks", "endava", "ntt data", "capgemini",
    ],
    "logistica-retail": [
        "mercadolibre", "mercado libre", "deremate", "amazon mexico", "servicios comerciales amazon",
        "amazon", "nueva wal mart", "walmart corporativo", "femsa", "digital@femsa",
        "kavak", "rappi", "uber mexico", "didi mobility", "99 minutos", "skydropx", "envia.com",
        "dhl supply chain", "dhl express", "maersk", "fedex", "ups", "blue yonder",
        "solistica", "ryder", "kuehne", "ceva logistics", "db schenker", "schenker",
        "expeditors", "estafeta", "paquetexpress", "traxion", "gxo",
    ],
    "fintech-telecom": [
        "nu mexico", "nubank", "payclip", "bitso", "konfio", "kueski", "stori",
        "credijusto", "covalto", "albo", "conekta", "openpay", "stripe payments", "paypal mexico",
        "mercadopago", "promocion y operacion", "prosa", "e-global",
        "ericsson", "nokia", "huawei technologies", "cisco systems", "qualcomm", "ciena", "amdocs",
    ],
}
