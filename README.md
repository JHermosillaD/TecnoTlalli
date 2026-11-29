# TecnoTlalli

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
![Next.js](https://img.shields.io/badge/Next.js-black?style=for-the-badge&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)

En náhuatl, "Tlalli" se traduce como "tierra"; **TecnoTlalli** representa entonces la tierra de la tecnología. El proyecto es una plataforma de mapeo de código abierto enfocada específicamente en visualizar dónde ocurre realmente la **industria privada de alta ingeniería, inteligencia artificial, robótica, electrónica avanzada y desarrollo tecnológico de escala en México**, utilizando datos abiertos verificables y descartando micro-comercios, sucursales operativas, academia y servicios tradicionales.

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

### Base de Datos y Clasificación IA
* **Base de Datos:** PostgreSQL con la extensión PostGIS (Alojado en Neon)
* **Motor LLM Local (V4):** `Qwen/Qwen3-8B` (cuantizado a 4 bits NF4) fundamentado con metadatos web en vivo y reglas deterministas anti-alucinación.

## Fuentes de Datos

Referencias fundamentales para la extracción y clasificación de datos:

- **INEGI (Instituto Nacional de Estadística y Geografía):**
  - **DENUE** *(Directorio Estadístico Nacional de Unidades Económicas)*: Utilizado para mapear las unidades económicas activas en los 32 estados de México mediante archivos CSV masivos oficiales.
  - **SCIAN** *(Sistema de Clasificación Industrial de América del Norte)*: Estándar oficial de clasificación industrial utilizado para extraer clases específicas de los sectores **31-33, 48-49, 51, 52, 54 y 55** ([ver más](https://www.inegi.org.mx/app/scian/)).
- **SECIHTI / SISNAI (Sistema Nacional de Información):**
  - **RENIECYT** *(Registro Nacional de Instituciones y Empresas Científicas y Tecnológicas — Padrón vigente a marzo de 2024)*: Utilizado para cruzar razones sociales de empresas privadas con actividades formalmente acreditadas de Investigación, Desarrollo Tecnológico e Innovación (I+D+i), rescatando *startups* científicas y de alta ingeniería sin contaminar el mapa con micro-comercios ([ver más](https://sisnai.secihti.mx/acceso-abierto/enlaces-externos/organizaciones-y-empresas/)).

## Pipeline (Arquitectura V4)

### 1. Agrupación Empresarial, Cruce RENIECYT y Filtrado Censal (`scripts/v4_stages_0_to_4.py`)
El pipeline procesa los paquetes nacionales del DENUE (`31-33`, `43`, `48-49`, `51`, `52`, `54` y `55`), agrupa filiales de un mismo grupo corporativo mediante `clee[20:26]`, cruza razones sociales normalizadas contra el padrón vigente de empresas privadas del **RENIECYT (marzo 2024)**, aplica filtros por tamaño (`per_ocu`), bloquea centros comerciales (`tipoCenCom`), sucursales bancarias, obra civil, escuelas e instalaciones auxiliares (bodegas, comedores, deportivos), y extrae concurrentemente `<title>`, `<meta description>` y encabezados de los dominios corporativos (`www` y `correoelec`).

### 2. Clasificación con LLM Cuantizado (`notebooks/TecnoTlalli_V4_Stage5_Colab_T4.ipynb`)
Los candidatos enriquecidos (~4,268 unidades) se evalúan con **`Qwen/Qwen3-8B` (4-bit NF4)** produciendo un esquema JSON estricto con clases explícitas de abstención (`out_of_scope` y `unknown`) para descartar falsos positivos (laboratorios clínicos/alimentarios, ferreterías, comercializadoras) y asignar cada empresa válida a **6 verticales industriales** y **4 tipos de sitio (`site_type`)**:
- **`ia-datos`** *(IA, Datos y Software)*
- **`automatizacion-robotica`** *(Automatización y Robótica)*
- **`automotriz-aeroespacial`** *(Automotriz y Aeroespacial)*
- **`electronica`** *(Electrónica y Embebidos)*
- **`logistica-retail`** *(Logística y Retail Tech)*
- **`fintech-telecom`** *(FinTech y Telecom)*

### 3. Niveles de Confianza y Trazabilidad (`scripts/v4_stage6_finalize.py`)
Cada establecimiento validado recibe trazabilidad explícita (`why_included`) y se separa automáticamente en **`Tier 1 (Alta Confianza)`** (respaldado por $\ge 2$ señales independientes; visible por defecto en el mapa) y **`Tier 2 (Exploratoria)`** (activable opcionalmente desde el menú de filtros), indexándose en PostgreSQL/PostGIS (`SRID 4326`).

## Limitaciones Metodológicas

1. **Clasificación automatizada sin auditoría manual exhaustiva:** El filtrado y etiquetado operan mediante reglas deterministas censales, cruce con RENIECYT, metadatos de portadas web e inferencia LLM local; la certidumbre se comunica mediante niveles *Tier 1* vs. *Tier 2*.
2. **Sesgo frente a startups 100% remotas:** El DENUE contabiliza personal físico en sitio, por lo que equipos remotos pequeños (0–5 personas) pueden no figurar salvo que estén inscritos en RENIECYT.
3. **Tope censal de plantilla (`251 y más personas`):** El INEGI agrupa en el mismo estrato plantas de 300 empleados y campus de 5,000; se recomienda apoyarse en la etiqueta de tipo de sitio (*Centro I+D / Diseño*, *Hub de Software*, *Manufactura Avanzada*).
4. **Desfase temporal de registros:** Los datos reflejan cortes periódicos del DENUE y el corte público de marzo de 2024 del RENIECYT.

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
