import os
import re
import ssl
import glob
import shutil
import zipfile
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
import pandas as pd

try:
    from categories import EXCLUSION_KEYWORDS, KNOWN_TECH_LEADERS
except ImportError:
    from scripts.categories import EXCLUSION_KEYWORDS, KNOWN_TECH_LEADERS

RAW_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "raw_data")

INEGI_ZIPS = {
    "31-33": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_31-33_csv.zip",
    "48-49": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_48-49_csv.zip",
    "51": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_51_csv.zip",
    "52": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_52_csv.zip",
    "54": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_54_csv.zip",
    "55": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_55_csv.zip",
}

RENIECYT_URL = "https://sisnai.secihti.mx/wp-content/uploads/Vinculacion/Enlaces_externos/organizaciones_empresas/2024/REPORTE_RENIECYT_MARZO_2024.xlsx"

TARGET_COLS = {
    "id", "nom_estab", "raz_social", "codigo_act", "nombre_act", "per_ocu", "www",
    "tipo_vial", "nom_vial", "numero_ext", "numero_int", "nomb_asent", "cod_postal",
    "cve_ent", "entidad", "cve_mun", "municipio", "cve_loc", "localidad",
    "latitud", "longitud",
}

SIZE_LABELS = {
    0: "0 a 5 personas",
    6: "6 a 10 personas",
    11: "11 a 30 personas",
    31: "31 a 50 personas",
    51: "51 a 100 personas",
    101: "101 a 250 personas",
    251: "251 y más personas",
}

SUFFIX_RE = re.compile(
    r"\b(s\.?\s*a\.?\s*p\.?\s*i\.?|s\.?\s*a\.?\s*b\.?|s\.?\s*a\.?|s\.?\s*de\s*r\.?\s*l\.?|s\.?\s*c\.?|de\s*c\.?\s*v\.?|m\.?\s*i\.?|s\.?\s*a\.?\s*s\.?)\b",
    re.IGNORECASE,
)

_ALL_TERMS = [re.escape(t.lower()) for terms in KNOWN_TECH_LEADERS.values() for t in terms]
LEADER_REGEX = re.compile(r"\b(?:" + "|".join(_ALL_TERMS) + r")\b")

HIGH_SIGNAL_AI_SW_TERMS = [
    "inteligencia artificial", "artificial intelligence", "machine learning", "data ", "datos",
    "analytics", "analitica", "analítica", "cloud", "software", "labs", "laboratorio",
    "technologies", "technology", "engineering", "ingenieria", "ingeniería", "robotics", "robot",
    "vision", "visión", "cyber", "ciberseguridad", "neural", "algoritm", "quantum", "ai ",
]

ROBOTICS_ENG_TERMS = [
    "robot", "automatiz", "automation", "control", "vision", "visión", "mecatronic", "mecatrónic",
    "plc", "cnc", "integracion", "integración", "scada", "industria 4.0", "motion", "servo",
    "autonomous", "autonom", "sensor", "lidar", "embebid", "embedded", "firmware", "semiconductor",
    "aeroespacial", "aerospace", "avionica", "aviónica", "dron", "uav", "algoritm",
]

FINTECH_TECH_TERMS = [
    "fintech", "pagos electronicos", "pagos digitales", "payment", "wallet", "bitso",
    "cripto", "crypto", "blockchain", "transacciones electronicas", "clearing", "prosa", "switch",
]

LOGISTICS_TECH_TERMS = [
    "fulfillment", "supply chain", "logistica", "logística", "cadena de suministro",
    "mercadolibre", "mercado libre", "amazon", "femsa", "kavak", "rappi", "dhl",
    "skydropx", "99 minutos", "centro de distribucion", "centro de distribución", "cedis",
    "almacen automatizado", "solistica", "ryder", "kuehne", "schenker", "ceva", "expeditors",
]


def norm_entity(name: str) -> str:
    if not isinstance(name, str) or not name:
        return ""
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"[.,;:\-\"/()&']", " ", s)
    s = SUFFIX_RE.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()


def parse_min_size(val: str) -> int:
    if not isinstance(val, str):
        return 0
    m = re.match(r"\s*(\d+)", val)
    return int(m.group(1)) if m else 0


def detect_csv_encoding(filepath: str) -> str:
    with open(filepath, "rb") as f:
        sample = f.read(65536)
    try:
        sample.decode("utf-8")
        return "utf-8"
    except UnicodeDecodeError:
        return "latin-1"


def ensure_reniecyt_sets():
    """Downloads and parses official SECIHTI March 2024 RENIECYT XLSX without requiring openpyxl."""
    os.makedirs(RAW_DIR, exist_ok=True)
    csv_path = os.path.join(RAW_DIR, "reniecyt_2024.csv")
    xlsx_path = os.path.join(RAW_DIR, "REPORTE_RENIECYT_MARZO_2024.xlsx")

    if not os.path.exists(csv_path):
        if not os.path.exists(xlsx_path):
            print(f"Downloading RENIECYT March 2024 from {RENIECYT_URL} ...")
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            req = urllib.request.Request(RENIECYT_URL, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, context=ctx, timeout=60) as resp, open(xlsx_path, "wb") as out:
                shutil.copyfileobj(resp, out)

        ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        with zipfile.ZipFile(xlsx_path, "r") as z:
            shared = []
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("main:si", ns):
                shared.append("".join(t.text or "" for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")))
            sroot = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
            rows_data = []
            for row in sroot.findall(".//main:sheetData/main:row", ns):
                vals = {}
                for c in row.findall("main:c", ns):
                    ref = c.attrib.get("r", "")
                    col_idx = 0
                    for ch in ref:
                        if ch.isalpha():
                            col_idx = col_idx * 26 + (ord(ch.upper()) - ord("A") + 1)
                    col_idx -= 1
                    v_el = c.find("main:v", ns)
                    if c.attrib.get("t") == "s" and v_el is not None and v_el.text is not None:
                        val = shared[int(v_el.text)]
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    else:
                        val = ""
                    vals[col_idx] = val
                if vals:
                    rows_data.append([vals.get(i, "").strip() for i in range(8)])
        df_ren = pd.DataFrame(rows_data[3:], columns=[
            "registro_id", "nombre", "sector", "clase", "fecha_registro", "estatus", "entidad", "tipo"
        ])
        df_ren.to_csv(csv_path, index=False, encoding="utf-8")

    df_ren = pd.read_csv(csv_path, dtype=str)
    emp = df_ren[df_ren["tipo"] == "Empresa"].copy()
    emp["norm"] = emp["nombre"].apply(norm_entity)
    emp = emp[emp["norm"].str.len() >= 5]

    inscripcion_set = set(emp[emp["estatus"] == "Inscripción"]["norm"])
    preinscripcion_set = set(emp[emp["estatus"] != "Inscripción"]["norm"]) - inscripcion_set
    print(f"Loaded RENIECYT 2024 private companies: Inscripción={len(inscripcion_set)} | Preinscripción={len(preinscripcion_set)}")
    return inscripcion_set, preinscripcion_set


def ensure_csvs():
    os.makedirs(RAW_DIR, exist_ok=True)
    for code, url in INEGI_ZIPS.items():
        if glob.glob(os.path.join(RAW_DIR, f"denue_inegi_{code}_*.csv")):
            continue
        zip_path = os.path.join(RAW_DIR, f"denue_00_{code}_csv.zip")
        print(f"Downloading sector {code} from {url} ...")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=180) as resp, open(zip_path, "wb") as out:
            shutil.copyfileobj(resp, out)
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.namelist():
                if "conjunto_de_datos/denue_inegi_" in member and member.endswith(".csv"):
                    target_path = os.path.join(RAW_DIR, os.path.basename(member))
                    with zf.open(member) as src, open(target_path, "wb") as dst:
                        shutil.copyfileobj(src, dst)
        os.remove(zip_path)


def run_etl():
    ensure_csvs()
    ren_inscripcion, ren_preinscripcion = ensure_reniecyt_sets()

    ALLOWED_PREFIXES = (
        "333", "334", "3353", "3361", "3363", "3364",
        "4885", "4921", "4931",
        "5112", "5132", "517", "5182", "5192",
        "5223", "5224", "5225", "5239",
        "54133", "54138", "5415", "54169", "541711", "54199",
        "5511",
    )

    def passes_gate(row) -> bool:
        code = str(row["codigo_act"] or "").strip()
        min_emp = row["min_emp"]
        ren_status = row["reniecyt_status"]
        is_ren_ins = ren_status == "Inscripción"
        is_ren_any = bool(ren_status)
        combined = f" {row['nom_estab']} {row['raz_social']} ".lower()

        # 1. Hard exclusions always apply (no retail branches, harness maquilas, civil construction, food/agro, schools)
        for kw in EXCLUSION_KEYWORDS:
            if kw in combined:
                return False

        is_leader = bool(LEADER_REGEX.search(combined))

        # 2. Broad scientific/technical consulting (541690, 541990) ONLY admitted if formally inscribed in RENIECYT + tech signal
        if code in {"541690", "541990"}:
            return is_ren_ins and any(t in combined for t in (HIGH_SIGNAL_AI_SW_TERMS + ROBOTICS_ENG_TERMS))

        # 3. Core Software, AI, Data & Private Scientific R&D
        if code == "541711":
            return min_emp >= 6 or is_leader or is_ren_any
        if code in {"513210", "511210"}:
            return min_emp >= 11 or is_leader or is_ren_any or (min_emp >= 6 and any(t in combined for t in HIGH_SIGNAL_AI_SW_TERMS))
        if code in {"541510", "518210", "519290"}:
            if min_emp >= 31 or is_leader or is_ren_ins:
                return True
            if is_ren_any and min_emp >= 6:
                return True
            if min_emp >= 11 and any(t in combined for t in HIGH_SIGNAL_AI_SW_TERMS):
                return True
            return False

        # 4. Electronics, Semiconductors, Comms Hardware & Navigation/Control Instruments
        if code in {"334110", "334210", "334220", "334290", "334410", "334519"}:
            return min_emp >= 11 or is_leader or is_ren_ins

        # 5. Aerospace & Automotive Engineering / Electronics
        if code == "336410":
            return min_emp >= 11 or is_leader or is_ren_any
        if code in {"336110", "336120", "336320"}:
            return min_emp >= 51 or is_leader or is_ren_ins
        if code in {"336310", "336330", "336340", "336350", "336390"}:
            return (min_emp >= 101 and (is_leader or is_ren_any)) or min_emp >= 251

        # 6. Industrial Machinery, Robotics, Automation & Engineering Services
        if code in {"333249", "333319", "333510", "333920", "333992", "333999", "335311", "335312", "541330", "541380"}:
            if (is_leader and min_emp >= 11) or is_ren_ins:
                return True
            if min_emp >= 11 and any(t in combined for t in ROBOTICS_ENG_TERMS):
                return True
            return False

        # 7. Telecom Engineering & Large Operations
        if code in {"517311", "517312", "517410", "517910"}:
            if (is_leader and min_emp >= 11) or (is_ren_ins and min_emp >= 11):
                return True
            return min_emp >= 101

        # 8. FinTech & Electronic Financial Infrastructure
        if code in {"522320", "522390", "522460", "522490", "522510", "523990"}:
            if (is_leader and min_emp >= 11) or is_ren_ins:
                return True
            if min_emp >= 31 and any(t in combined for t in FINTECH_TECH_TERMS):
                return True
            return False

        # 9. Logistics / Fulfillment Tech & Corporate HQs
        if code in {"488519", "492110", "493111", "493119", "493190"}:
            if is_leader and min_emp >= 51:
                return True
            if min_emp >= 101 and any(t in combined for t in LOGISTICS_TECH_TERMS):
                return True
            return False

        if code in {"551111", "551112"}:
            if is_leader and min_emp >= 11:
                return True
            if min_emp >= 51 and any(t in combined for t in (HIGH_SIGNAL_AI_SW_TERMS + ROBOTICS_ENG_TERMS + FINTECH_TECH_TERMS + LOGISTICS_TECH_TERMS)):
                return True
            return False

        return False

    kept_chunks = []
    csv_files = sorted(glob.glob(os.path.join(RAW_DIR, "denue_inegi_*.csv")))

    for path in csv_files:
        fname = os.path.basename(path)
        if "_61_" in fname or "_56_" in fname:
            continue
        enc = detect_csv_encoding(path)
        print(f"Scanning {fname} (encoding={enc})...")
        file_kept = 0

        for chunk in pd.read_csv(
            path,
            usecols=lambda c: c.strip().strip("\ufeff").strip('"').lower() in TARGET_COLS,
            encoding=enc,
            dtype=str,
            chunksize=100000,
            on_bad_lines="skip",
        ):
            chunk.columns = [c.strip().strip("\ufeff").strip('"').lower() for c in chunk.columns]
            sub = chunk[chunk["codigo_act"].str.startswith(ALLOWED_PREFIXES, na=False)].copy()
            if sub.empty:
                continue

            sub["nom_estab"] = sub["nom_estab"].fillna("").str.strip()
            sub["raz_social"] = sub["raz_social"].fillna("").str.strip()
            sub["min_emp"] = sub["per_ocu"].apply(parse_min_size)
            sub["company_size"] = sub["min_emp"].map(SIZE_LABELS).fillna("Desconocido")

            norm_l = sub["raz_social"].apply(norm_entity)
            norm_n = sub["nom_estab"].apply(norm_entity)
            is_ins = norm_l.isin(ren_inscripcion) | norm_n.isin(ren_inscripcion)
            is_pre = (~is_ins) & (norm_l.isin(ren_preinscripcion) | norm_n.isin(ren_preinscripcion))
            sub["reniecyt_status"] = ""
            sub.loc[is_pre, "reniecyt_status"] = "Preinscripción"
            sub.loc[is_ins, "reniecyt_status"] = "Inscripción"

            mask = sub.apply(passes_gate, axis=1)
            filtered = sub[mask].copy()
            if not filtered.empty:
                file_kept += len(filtered)
                kept_chunks.append(filtered)

        print(f"  -> Kept {file_kept} candidate rows from {fname}")

    df = pd.concat(kept_chunks, ignore_index=True)
    df = df.drop_duplicates(subset=["id"])

    df["latitud"] = pd.to_numeric(df["latitud"], errors="coerce")
    df["longitud"] = pd.to_numeric(df["longitud"], errors="coerce")
    df = df.dropna(subset=["latitud", "longitud"])

    df = df.rename(columns={
        "id": "denue_id",
        "nom_estab": "name",
        "raz_social": "legal_name",
        "codigo_act": "sector_code",
        "nombre_act": "sector_name",
        "tipo_vial": "street_type",
        "nom_vial": "street_name",
        "numero_ext": "ext_number",
        "numero_int": "int_number",
        "nomb_asent": "neighborhood",
        "cod_postal": "zip_code",
        "cve_ent": "state_code",
        "entidad": "state_name",
        "cve_mun": "mun_code",
        "municipio": "mun_name",
        "cve_loc": "loc_code",
        "localidad": "loc_name",
        "latitud": "latitude",
        "longitud": "longitude",
    })

    out_csv = os.path.join(RAW_DIR, "v3_candidates.csv")
    df.to_csv(out_csv, index=False, encoding="utf-8")
    print(f"\nSaved {len(df)} clean V3 candidates to {out_csv}")
    print("RENIECYT breakdown among V3 candidates:")
    print(df["reniecyt_status"].replace("", "DENUE Only").value_counts())


if __name__ == "__main__":
    run_etl()
