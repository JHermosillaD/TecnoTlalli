# TecnoTlalli

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)
![Next.js](https://img.shields.io/badge/Next.js-101010?style=flat-square&logo=next.js&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=flat-square&logo=fastapi)
![PostgreSQL](https://img.shields.io/badge/PostGIS-316192?style=flat-square&logo=postgresql&logoColor=white)

> En náhuatl, *tlalli* significa tierra, **TecnoTlalli** es la tierra de la tecnología.

Cuando buscas dónde hay industria tecnológica en México dentro de fuentes públicas, todo aparece mezclado: un taller de reparación de celulares o una sucursal bancaria pueden compartir categoría con un centro de diseño aeroespacial. TecnoTlalli nació para separar ese ruido y mostrar en un mapa de código abierto dónde están las empresas privadas que desarrollan software, inteligencia artificial, electrónica, automatización e ingeniería avanzada en el país.

Puedes explorar el mapa en vivo en **[tecnotlalli.vercel.app](https://tecnotlalli.vercel.app)**.

---

## Cómo funciona

<p align="center">
  <img src="docs/pipeline.svg" alt="Proceso de datos de TecnoTlalli" width="100%" />
</p>

Todo parte de dos fuentes públicas mexicanas: el directorio [DENUE](https://www.inegi.org.mx/app/mapa/denue/) del INEGI (tomando únicamente ramas industriales y tecnológicas del catálogo [SCIAN](https://www.inegi.org.mx/app/scian/)) y el padrón [RENIECYT](https://sisnai.secihti.mx/acceso-abierto/enlaces-externos/organizaciones-y-empresas/) de la SECIHTI, que registra empresas con actividad acreditada de investigación y desarrollo. A partir de esos registros en crudo, se descartan comercios minoristas, escuelas, plazas comerciales y oficinas administrativas, además de agrupar filiales de un mismo grupo empresarial y consultar los sitios web disponibles para recuperar contexto real sobre qué hace cada lugar.

Con esa información, un modelo de lenguaje abierto (`Qwen3-8B`) clasifica cada establecimiento en uno de seis sectores: IA y software, automatización y robótica, automotriz y aeroespacial, electrónica y embebidos, logística/retail tech, o fintech y telecomunicaciones. Según cuántas señales independientes respaldan a cada empresa, el mapa las muestra por defecto como **Tier 1** (mayor certeza) o permite activar las **Tier 2** como capa exploratoria desde los filtros.

Respecto a la plataforma web, los datos viven en PostgreSQL con PostGIS y se sirven mediante una API ligera en FastAPI. El mapa está construido con Next.js, Tailwind CSS, MapLibre GL y deck.gl, permitiendo alternar entre una vista plana en 2D y una vista 3D donde la altura y el color reflejan la concentración regional, el sector y el tamaño de cada planta o instalaciones.

## Alcance y limitaciones

Como el proceso es automatizado y no una revisión manual empresa por empresa, hay limitaciones claras para interpretar el mapa correctamente. El DENUE registra personal físico en cada domicilio, así que las startups pequeñas que trabajan de forma remota rara vez aparecen a menos que cuenten con registro en RENIECYT. Además, el INEGI agrupa el estrato más grande simplemente como "251 y más personas", por lo que una planta de 300 empleados y un campus de 4,000 tienen el mismo tipo de tamaño. Por último, el mapa refleja los cortes publicados por ambas instituciones y no cambios en tiempo real. Si detectas algún dato incorrecto, desde la tarjeta de cualquier empresa puedes abrir un reporte directo en GitHub.

## Correr el proyecto en local

Necesitas **Python 3.10+**, **Node.js 18+**, una base de datos **PostgreSQL con PostGIS** (local o en un servicio como Neon) y una clave gratuita de mapas base (por ejemplo, de Stadia Maps).

Clona el repositorio y configura las variables de entorno:

```bash
git clone https://github.com/jhermosillad/TecnoTlalli.git
cd TecnoTlalli
```

En la raíz del proyecto crea un archivo `.env` para el backend:

```ini
DATABASE_URL=postgresql://usuario:password@host/nombre_db?sslmode=require
```

Y dentro de `frontend/` crea un archivo `.env.local`:

```ini
NEXT_PUBLIC_MAP_API_KEY=tu_clave_de_api
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

Para levantar la API en una terminal:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Y en otra terminal levanta la interfaz web:

```bash
cd frontend
npm install
npm run dev
```

La aplicación abrirá en `http://localhost:3000` conectada a `http://127.0.0.1:8000`.

## Aviso legal

TecnoTlalli es un proyecto personal, independiente, de código abierto y sin fines de lucro. No tiene afiliación ni respaldo del Gobierno de México, del INEGI ni de ninguna institución pública o privada, y no genera ingresos por la plataforma ni por los datos mostrados.

Los registros originales provienen de fuentes abiertas del INEGI y se utilizan conforme a los [Términos de Libre Uso de Datos Abiertos del INEGI](https://www.inegi.org.mx/app/api/denue/terminos.html). El repositorio únicamente comparte el código y el procesamiento aplicado sobre dichos datos públicos.
