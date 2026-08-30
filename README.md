# TecnoTlalli

This project consists of a FastAPI backend using PostgreSQL (Neon) and a Next.js frontend using MapLibre GL.

## Requirements
- Python 3.12+ (managed by `uv`)
- Node.js 18+ (managed by `npm`)

---

## 1. How to run the Backend
The backend serves the API and connects to the Neon PostgreSQL database. It must be running for the frontend map to load data.

1. Open a new terminal.
2. Navigate to the project root:
   ```bash
   cd /home/jhermosilla/Projects/TecnoTlalli
   ```
3. Activate the Python virtual environment:
   ```bash
   source .venv/bin/activate
   ```
4. Start the FastAPI server:
   ```bash
   uvicorn backend.main:app --reload
   ```
*The backend will now be running at http://localhost:8000.*

---

## 2. How to run the Frontend
The frontend is the web application map interface.

1. Open a **second** terminal window.
2. Navigate to the frontend directory:
   ```bash
   cd /home/jhermosilla/Projects/TecnoTlalli/frontend
   ```
3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
*The frontend will now be running at http://localhost:3000.*

---

## 3. How to run the Database Scripts
If you ever need to re-run the ETL pipeline or the AI Enrichment scripts:

1. Open a terminal in the project root.
2. Activate the virtual environment: `source .venv/bin/activate`
3. Run the scripts using Python:
   - `python scripts/import_denue.py` (To import raw data)
   - `python scripts/enrich_companies.py` (To classify companies)
