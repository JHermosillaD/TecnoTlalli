# TecnoTlalli

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Next.js](https://img.shields.io/badge/Next.js-black?style=for-the-badge&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)

En náhuatl, "Tlalli" se traduce como "tierra", **TecnoTlalli** entonces representa la tierra de la tecnología. El nombre refleja la intención del proyecto de explorar el panorama tecnológico mexicano con datos reales y verificables, en lugar de en percepciones o narrativas subjetivas. TecnoTlalli es un proyecto de mapeo de código abierto que busca poner al alcance de todos una visualización clara del panorama tecnológico actual de México. Filtrando los datos oficiales, el proyecto identifica dónde están ocurriendo realmente las actividades de desarrollo tecnológico en el país y qué tipo de empresas están involucradas.

## Tecnologías empleadas

### Frontend
* **Framework:** Next.js (React)
* **Estilos:** TailwindCSS
* **Motor de Mapas:** MapLibre GL JS
* **Iconos:** Lucide React

### Backend
* **API Framework:** FastAPI
* **Servidor:** Uvicorn
* **ORM:** SQLAlchemy con GeoAlchemy2 
* **Validación de Datos:** Pydantic

### Base de Datos
* **Base de Datos:** PostgreSQL con la extensión PostGIS (Alojado en Neon)
* **NLP:** `sentence-transformers` utilizando el modelo `paraphrase-multilingual-MiniLM-L12-v2`.

## Fuentes de Datos

Referencias fundamentales para la extracción y clasificación de datos:

- **INEGI (Instituto Nacional de Estadística y Geografía):**
  - **DENUE** *(Directorio Estadístico Nacional de Unidades Económicas)*: Utilizado para mapear todas las unidades económicas registradas en México. Descargado mediante CSV/shapefiles masivos desde el portal del INEGI.
  - **SCIAN** *(Sistema de Clasificación Industrial de América del Norte)*: Estándar oficial de clasificación utilizado por el INEGI. Específicamente los Sectores 51, 54, 56 y 61 correspondientes a servicios tecnológicos y profesionales ([ver más](https://www.inegi.org.mx/app/scian/)).

## Pipeline

### 1. Extracción
Los datos sin procesar se extraen del DENUE filtrando los siguientes sectores:
- **Sector 51:** Información en medios masivos (Procesamiento de datos, alojamiento web, software).
- **Sector 54:** Servicios profesionales, científicos y técnicos (Diseño de sistemas de cómputo, consultoría).
- **Sector 56:** Servicios de apoyo a los negocios y manejo de residuos.
- **Sector 61:** Servicios educativos (Escuelas de computación y capacitación de sistemas).

### 2. Carga
Un script (`scripts/etl_denue.py`) limpia los archivos y sube los datos a PostgreSQL. Transforma las coordenadas en objetos de PostGIS para permitir consultas geográficas.

### 3. Categorización
Las clasificaciones oficiales del SCIAN suelen ser ambiguas para comprender los nichos modernos. Por ello, se ejecuta un script de categorización (`scripts/enrich_companies_v2.py`):
1. Utilizando el modelo `paraphrase-multilingual-MiniLM-L12-v2`, se analiza el nombre de la empresa y la descripción de su actividad económica, convirtiéndolos en *embeddings*.
2. Las empresas extraídas son filtradas y re-clasificadas dentro de un catálogo definido:
   - *Consultoría y Soporte TI*
   - *Desarrollo de Software a la Medida*
   - *Software B2B y SaaS*
   - *Automatización Industrial y Robótica*
   - *Educación Tecnológica (EdTech)*
   - *Tecnología Gubernamental (GovTech)*
   - *(Se descartan los falsos positivos comerciales como cibercafés, fotocopiadoras o marketing general).*
3. Sólo se presentan las empresas que superan un umbral de confianza.

### 4. Despliegue
El frontend de Next.js consulta los datos pre-categorizados a través del backend de FastAPI. A medida que el usuario navega por el mapa, decenas de miles de empresas se agrupan de forma dinámica, permitiendo identificar rápidamente las zonas de innovación, como clústeres.

## Ejecutar el Proyecto de Forma Local

Las siguientes instrucciones lanzan el Frontend y Backend de manera independiente.

### Requisitos Previos
* **Python 3.10+**
* **Node.js 18+**
* Instancia de **PostgreSQL** con PostGIS instalado (o usar un servicio serverless como Neon).
* Un **API Key** para los mapas base (por ejemplo, Stadia Maps, o Mapbox).

### Clonar el Repositorio
```bash
git clone https://github.com/jhermosillad/TecnoTlalli.git
cd TecnoTlalli
```

### Configurar Variables de Entorno
Crea un archivo `.env` en la raíz del proyecto:
```ini
# /TecnoTlalli/.env
DATABASE_URL=postgresql://usuario:password@host/nombre_db?sslmode=require
```

Crea un archivo `.env.local` dentro de la carpeta `frontend`:
```ini
# /TecnoTlalli/frontend/.env.local
NEXT_PUBLIC_MAP_API_KEY=tu_clave_de_api_aqui
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

### Iniciar el Backend
```bash

python3 -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt

uvicorn backend.main:app --reload
```
La API estará corriendo en: `http://127.0.0.1:8000`.

### Iniciar el Frontend
```bash
cd frontend

npm install

npm run dev
```
La interfaz estará disponible en `http://localhost:3000`.

## Aviso Legal

Este proyecto es completamente independiente y de código abierto. No está afiliado, respaldado ni relacionado de ninguna forma con el Gobierno de México, el INEGI, ni con ninguna otra institución oficial.

TecnoTlalli es una iniciativa personal sin fines de lucro. No cuenta con financiamiento de ninguna organización, empresa o gobierno, y no genera ingresos monetarios, ni de la plataforma, ni del uso de los datos que presenta.

Los datos utilizados en TecnoTlalli provienen del INEGI (DENUE) y se rigen por los [Términos de Uso de Datos Abiertos del INEGI](https://www.inegi.org.mx/app/api/denue/terminos.html). TecnoTlalli no reclama derechos de propiedad sobre los datos originales, únicamente sobre el código, el pipeline de procesamiento y las transformaciones generadas a partir de ellos.
