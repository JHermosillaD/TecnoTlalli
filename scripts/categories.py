# scripts/categories.py

# This dictionary maps the exact Spanish categories to a "semantic prototype"
# (a 1-2 sentence description of what a company in this category does).
# The embedding model will compare each business against these prototypes.

CATEGORY_PROTOTYPES = {
    "Software B2B y SaaS": "Empresa especializada en el desarrollo de software como servicio (SaaS), plataformas en la nube, y soluciones tecnológicas empresariales B2B.",
    "Desarrollo de Software a la Medida": "Fábrica de software dedicada al desarrollo de software a la medida, sistemas computacionales, y aplicaciones informáticas bajo demanda.",
    "Desarrollo Web y Móvil": "Agencia de desarrollo web, diseño de páginas de internet, y creación de aplicaciones móviles para iOS y Android.",
    "Ciberseguridad": "Empresa de seguridad informática, ciberseguridad, protección de datos, y prevención de ataques cibernéticos.",
    "Infraestructura Cloud y DevOps": "Servicios de infraestructura en la nube, servidores, hospedaje web (hosting), bases de datos y arquitectura DevOps.",
    "Ciencia de Datos": "Consultoría especializada en ciencia de datos, inteligencia artificial, machine learning, análisis de big data y automatización inteligente.",
    "Consultoría y Soporte TI": "Consultoría en tecnologías de la información, soporte técnico de equipos de cómputo, mantenimiento de redes y sistemas informáticos.",
    "Hardware e Internet de las Cosas (IoT)": "Desarrollo de hardware, equipos electrónicos, circuitos, sensores, robótica e Internet de las Cosas (IoT).",
    "Tecnología Financiera (FinTech)": "Tecnología financiera, plataformas de pagos electrónicos, banca digital, y soluciones tecnológicas para finanzas.",
    "Educación Tecnológica (EdTech)": "Plataforma de educación tecnológica, escuela de programación, capacitación en software y cursos de informática (EdTech).",
    "Tecnología en Salud (HealthTech)": "Soluciones tecnológicas para el sector salud, software médico, telemedicina y dispositivos médicos inteligentes.",
    "Comercio Electrónico (E-commerce)": "Plataforma de comercio electrónico, tiendas en línea, ventas por internet y soluciones tecnológicas para e-commerce.",
    "Automatización Industrial y Robótica": "Automatización de procesos industriales, software para manufactura, robótica industrial y sistemas de control (Industry 4.0).",
    "Cripto y Blockchain": "Desarrollo de tecnología blockchain, criptomonedas, contratos inteligentes (smart contracts) y finanzas descentralizadas (DeFi).",
    "Tecnología Legal (LegalTech)": "Software para el sector legal, automatización de contratos, servicios jurídicos digitales y tecnología para abogados.",
    "Tecnología Gubernamental (GovTech)": "Software y plataformas digitales para el sector público, gobierno electrónico y digitalización de trámites gubernamentales.",
    "AgriTech": "Tecnología aplicada a la agricultura, software para el campo, monitoreo de cultivos y sensores agrícolas (AgriTech)."
}

EXCLUSION_KEYWORDS = [
    "reparación", "taller", "mantenimiento de computadoras", "cibercafé", "ciber", "renta de equipo",
    "venta de insumos", "papelería", "accesorios", "consumibles", "toner", "impresoras", 
    "refacciones", "clases de computación", "reparacion de celulares"
]
