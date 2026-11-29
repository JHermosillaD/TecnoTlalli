import os
import re
import ssl
import json
import glob
import shutil
import zipfile
import urllib.request
import urllib.parse
from html.parser import HTMLParser
from concurrent.futures import ThreadPoolExecutor, as_completed
import pandas as pd

try:
    from categories import EXCLUSION_KEYWORDS
    from v4_gazetteer import (
        normalize_entity_name,
        evaluate_gazetteer,
        AUXILIARY_FACILITY_MARKERS,
        RD_OVERRIDE_MARKERS,
    )
    from etl_denue import ensure_reniecyt_sets, detect_csv_encoding, parse_min_size, SIZE_LABELS
except ImportError:
    from scripts.categories import EXCLUSION_KEYWORDS
    from scripts.v4_gazetteer import (
        normalize_entity_name,
        evaluate_gazetteer,
        AUXILIARY_FACILITY_MARKERS,
        RD_OVERRIDE_MARKERS,
    )
    from scripts.etl_denue import ensure_reniecyt_sets, detect_csv_encoding, parse_min_size, SIZE_LABELS

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT_DIR, "raw_data")

INEGI_ZIPS_V4 = {
    "31-33": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_31-33_csv.zip",
    "43": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_43_csv.zip",
    "48-49": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_48-49_csv.zip",
    "51": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_51_csv.zip",
    "52": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_52_csv.zip",
    "54": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_54_csv.zip",
    "55": "https://www.inegi.org.mx/contenidos/masiva/denue/denue_00_55_csv.zip",
}

TARGET_COLS_V4 = {
    "id", "clee", "nom_estab", "raz_social", "codigo_act", "nombre_act", "per_ocu",
    "tipo_vial", "nom_vial", "numero_ext", "numero_int", "tipo_asent", "nomb_asent",
    "tipocencom", "nom_cencom", "cod_postal", "cve_ent", "entidad", "cve_mun",
    "municipio", "cve_loc", "localidad", "correoelec", "www", "latitud", "longitud",
}

MALL_TYPES_TO_DROP = {
    "CENTRO Y PLAZA COMERCIAL",
    "MERCADO PUBLICO",
    "PASAJE Y ANDADOR COMERCIAL",
    "CENTRAL DE ABASTO",
    "TIANGUIS, BAZAR O PULGA",
}

INDUSTRIAL_CENCOM_TYPES = {
    "PARQUE INDUSTRIAL",
    "ZONA INDUSTRIAL",
    "CIUDAD INDUSTRIAL",
}

INDUSTRIAL_ASENT_TOKENS = [
    "parque industrial", "parque tecnologico", "parque tecnológico",
    "zona industrial", "ciudad industrial", "cluster", "tecnopolo", "corredor industrial",
]

FREE_WEBMAIL_DOMAINS = {
    "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.mx",
    "live.com", "live.com.mx", "icloud.com", "prodigy.net.mx", "telmexmail.com",
    "infinitummail.com", "aol.com", "msn.com", "gmx.com", "protonmail.com",
    "proton.me", "rocketmail.com", "ymail.com", "hotmail.es", "outlook.es",
}

ATS_DOMAINS = {
    "greenhouse.io": "greenhouse",
    "lever.co": "lever",
    "ashbyhq.com": "ashby",
    "workable.com": "workable",
    "myworkdayjobs.com": "workday",
    "smartrecruiters.com": "smartrecruiters",
    "bamboohr.com": "bamboohr",
}

TECH_LEXICAL_TOKENS = [
    "inteligencia artificial", "artificial intelligence", "machine learning", "data ", "datos",
    "analytics", "analitica", "cloud", "software", "labs", "laboratorio", "technologies",
    "technology", "engineering", "ingenieria", "robotics", "robot", "automatiz", "automation",
    "control", "vision", "mecatronic", "plc", "cnc", "scada", "industria 4", "autonomous",
    "autonom", "sensor", "lidar", "embebid", "embedded", "firmware", "semiconductor",
    "aeroespacial", "aerospace", "avionica", "dron", "uav", "algoritm", "cyber", "ciberseguridad",
    "fintech", "pagos electronicos", "pagos digitales", "payment", "blockchain", "cripto",
    "fulfillment", "supply chain", "logistica", "cadena de suministro",
]

ROBOTICS_AUTOMATION_TOKENS = [
    "robot", "automatiz", "automation", "control", "vision", "mecatronic", "plc", "cnc",
    "integracion", "scada", "industria 4", "motion", "servo", "autonomous", "autonom",
    "sensor", "lidar", "embebid", "embedded", "firmware", "semiconductor", "aeroespacial",
    "aerospace", "avionica", "dron", "uav", "algoritm", "instrumentacion",
]

SHORT_SCIAN_TAG = {
    "333": "Industrial Machinery & Automation",
    "3341": "Computers & Peripherals Mfg",
    "3342": "Communications Equipment Mfg",
    "3344": "Semiconductors & Electronic Components Mfg",
    "3345": "Navigation, Measurement & Control Instruments Mfg",
    "3353": "Electrical Control & Industrial Apparatus Mfg",
    "3361": "Motor Vehicle OEM Mfg",
    "3363": "Automotive Parts & Electronics (Tier-1) Mfg",
    "3364": "Aerospace Equipment Mfg",
    "3391": "Medical Equipment & Devices (MedTech) Mfg",
    "435": "Industrial/Electronic Machinery & Equipment Wholesale",
    "4885": "Freight & Supply-Chain Logistics Intermediation",
    "4921": "Express Parcel & Hub Operations",
    "4931": "Warehousing & Fulfillment Centers",
    "5112": "Software Publishing",
    "5132": "Software Publishing",
    "517": "Telecommunications Infrastructure",
    "5182": "Cloud, Hosting & Electronic Data Processing",
    "5192": "Web Portals & Digital Information Platforms",
    "522": "Non-Bank Financial & Electronic Payment Services",
    "5239": "Financial Transaction & Investment Tech",
    "54133": "Specialized Engineering Services",
    "54138": "Testing & Validation Laboratories",
    "5415": "Computer Systems Design & Custom Software",
    "54169": "Scientific & Technical Consulting",
    "541711": "Private R&D in Physical, Engineering & Life Sciences",
    "54199": "Specialized Scientific & Technical Services",
    "5511": "Corporate Headquarters & Management",
}


def get_short_scian_tag(code: str) -> str:
    c = str(code or "").strip()
    for pref in sorted(SHORT_SCIAN_TAG.keys(), key=len, reverse=True):
        if c.startswith(pref):
            return SHORT_SCIAN_TAG[pref]
    return "Other Industrial/Technical Activity"


def parse_clee(clee: str):
    """Extracts INEGI 6-digit parent enterprise group ID [20:26] and unit type M/S/U [26]."""
    if not isinstance(clee, str) or len(clee) < 27:
        return "", "U"
    ent_id = clee[20:26]
    unit_type = clee[26].upper() if clee[26].isalpha() else "U"
    if ent_id == "000000":
        return "", unit_type
    return ent_id, unit_type


def resolve_corporate_domain(www_raw: str, email_raw: str) -> str:
    # 1. Try www
    if isinstance(www_raw, str) and www_raw.strip():
        w = www_raw.strip().lower().split()[0].strip(",;/")
        w = re.sub(r"^https?://", "", w)
        w = w.split("/")[0].split("?")[0].strip(".")
        if w.startswith("www."):
            w = w[4:]
        if "." in w and len(w) >= 4 and "@" not in w and w not in FREE_WEBMAIL_DOMAINS:
            # Skip social media / generic directories
            if not any(s in w for s in ("facebook.com", "instagram.com", "linkedin.com", "twitter.com", "wixsite.com", "blogspot.")):
                return w

    # 2. Try correoelec
    if isinstance(email_raw, str) and "@" in email_raw:
        dom = email_raw.strip().lower().split("@")[-1].split()[0].strip(",;/>)")
        if dom.startswith("www."):
            dom = dom[4:]
        if "." in dom and len(dom) >= 4 and dom not in FREE_WEBMAIL_DOMAINS:
            return dom

    return ""


class HomepageMetaParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.in_heading = False
        self.title_parts = []
        self.meta_desc = ""
        self.og_desc = ""
        self.headings = []
        self._cur_heading = []
        self.ats_found = set()

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        attr_dict = {k.lower(): (v or "") for k, v in attrs if k}
        if t == "title":
            self.in_title = True
        elif t in ("h1", "h2") and len(self.headings) < 3:
            self.in_heading = True
            self._cur_heading = []
        elif t == "meta":
            name = attr_dict.get("name", "").lower()
            prop = attr_dict.get("property", "").lower()
            content = attr_dict.get("content", "").strip()
            if content:
                if name == "description" and not self.meta_desc:
                    self.meta_desc = content
                elif prop in ("og:description", "twitter:description") and not self.og_desc:
                    self.og_desc = content
        elif t == "a":
            href = attr_dict.get("href", "").lower()
            for ats_dom, ats_name in ATS_DOMAINS.items():
                if ats_dom in href:
                    self.ats_found.add(ats_name)

    def handle_endtag(self, tag):
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t in ("h1", "h2") and self.in_heading:
            self.in_heading = False
            txt = re.sub(r"\s+", " ", "".join(self._cur_heading)).strip()
            if txt and len(txt) >= 3 and txt not in self.headings:
                self.headings.append(txt[:120])

    def handle_data(self, data):
        if self.in_title and len(self.title_parts) < 10:
            self.title_parts.append(data)
        elif self.in_heading and len(self._cur_heading) < 20:
            self._cur_heading.append(data)


def fetch_single_domain(domain: str):
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) TecnoTlalliResearchBot/4.0",
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "es-MX,es;q=0.9,en;q=0.8",
    }

    last_status = "http_error"
    for scheme in ("https", "http"):
        url = f"{scheme}://{domain}/"
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, context=ctx, timeout=5.5) as resp:
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if "html" not in ctype and "text" not in ctype and ctype != "":
                    return domain, "http_error", "", []
                raw_bytes = resp.read(98304)  # Cap at 96 KB
                try:
                    html = raw_bytes.decode("utf-8")
                except UnicodeDecodeError:
                    html = raw_bytes.decode("latin-1", errors="ignore")

                parser = HomepageMetaParser()
                parser.feed(html)
                title = re.sub(r"\s+", " ", "".join(parser.title_parts)).strip()[:160]
                desc = re.sub(r"\s+", " ", (parser.meta_desc or parser.og_desc)).strip()[:260]
                h_str = " | ".join(parser.headings[:2])

                parts = [p for p in (title, desc, h_str) if p]
                snippet = " — ".join(parts)[:500]
                if snippet:
                    return domain, "ok", snippet, sorted(parser.ats_found)
                return domain, "empty_html", "", sorted(parser.ats_found)
        except TimeoutError:
            last_status = "timeout"
        except Exception as e:
            if "timed out" in str(e).lower():
                last_status = "timeout"
            else:
                last_status = "http_error"
    return domain, last_status, "", []


def ensure_v4_csvs():
    os.makedirs(RAW_DIR, exist_ok=True)
    for code, url in INEGI_ZIPS_V4.items():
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


def run_stages_0_to_4():
    ensure_v4_csvs()
    ren_inscripcion_raw, ren_preinscripcion_raw = ensure_reniecyt_sets()

    # Re-normalize RENIECYT sets using V4 abbreviation-expanded normalizer
    df_ren_full = pd.read_csv(os.path.join(RAW_DIR, "reniecyt_2024.csv"), dtype=str)
    emp_ren = df_ren_full[df_ren_full["tipo"] == "Empresa"].copy()
    emp_ren["norm_v4"] = emp_ren["nombre"].apply(lambda x: normalize_entity_name(x, expand_abbrevs=True))
    emp_ren = emp_ren[emp_ren["norm_v4"].str.len() >= 5]
    ren_ins = set(emp_ren[emp_ren["estatus"] == "Inscripción"]["norm_v4"])
    ren_pre = set(emp_ren[emp_ren["estatus"] != "Inscripción"]["norm_v4"]) - ren_ins

    # Also build Public Research Center set for optional separate layer (Stage 0.3)
    pub_ren = df_ren_full[df_ren_full["tipo"] == "Centro de Investigación"].copy()
    pub_ren_norms = set(pub_ren["nombre"].apply(lambda x: normalize_entity_name(x, expand_abbrevs=True)))
    public_research_rows = []

    CORE_SCIAN_PREFIXES = (
        "333249", "333319", "333510", "333920", "333992", "333999",
        "334110", "334210", "334220", "334290", "334410", "334519",
        "335311", "335312",
        "336110", "336120", "336310", "336320", "336330", "336340", "336350", "336390", "336410",
        "339111",
        "435",
        "488519", "492110", "4931",
        "511210", "513210", "517", "518210", "519290",
        "522320", "522390", "522460", "522490", "522510", "523990",
        "541330", "541380", "541510", "541690", "541711", "541990",
        "551111", "551112",
    )

    # Enterprise Roll-Up trackers across ALL scanned rows (Stage 0.2)
    rd_clee_groups = set()
    rd_raz_roots = set()
    ren_clee_groups = set()
    ren_raz_roots = set()

    stage1_chunks = []
    csv_files = sorted(glob.glob(os.path.join(RAW_DIR, "denue_inegi_*.csv")))

    print("\n=== STAGE 0 & STAGE 1: Streaming DENUE + Cross-Sector RENIECYT + Enterprise Roll-Up ===")
    for path in csv_files:
        fname = os.path.basename(path)
        if "_61_" in fname or "_56_" in fname:
            continue
        enc = detect_csv_encoding(path)
        print(f"Scanning {fname} (encoding={enc})...")

        for chunk in pd.read_csv(
            path,
            usecols=lambda c: c.strip().strip("\ufeff").strip('"').lower() in TARGET_COLS_V4,
            encoding=enc,
            dtype=str,
            chunksize=100000,
            on_bad_lines="skip",
        ):
            chunk.columns = [c.strip().strip("\ufeff").strip('"').lower() for c in chunk.columns]
            chunk["codigo_act"] = chunk["codigo_act"].fillna("").str.strip()
            chunk["nom_estab"] = chunk["nom_estab"].fillna("").str.strip()
            chunk["raz_social"] = chunk["raz_social"].fillna("").str.strip()

            # Capture Public Research Centers (541712 or matched CPI) into separate layer before dropping
            is_541712 = chunk["codigo_act"] == "541712"
            if is_541712.any():
                sub_pub = chunk[is_541712].copy()
                sub_pub["norm_raz"] = sub_pub["raz_social"].apply(lambda x: normalize_entity_name(x, True))
                sub_pub["norm_nom"] = sub_pub["nom_estab"].apply(lambda x: normalize_entity_name(x, True))
                cpi_hit = sub_pub["norm_raz"].isin(pub_ren_norms) | sub_pub["norm_nom"].isin(pub_ren_norms)
                for _, pr in sub_pub[cpi_hit].iterrows():
                    public_research_rows.append({
                        "denue_id": pr.get("id"),
                        "name": pr.get("nom_estab"),
                        "legal_name": pr.get("raz_social"),
                        "state_name": pr.get("entidad"),
                        "mun_name": pr.get("municipio"),
                        "latitude": pr.get("latitud"),
                        "longitude": pr.get("longitud"),
                    })

            # Normalize for RENIECYT cross-sector check & roll-up
            norm_r = chunk["raz_social"].apply(lambda x: normalize_entity_name(x, True))
            norm_n = chunk["nom_estab"].apply(lambda x: normalize_entity_name(x, True))
            is_ren_ins = norm_r.isin(ren_ins) | norm_n.isin(ren_ins)
            is_ren_pre = (~is_ren_ins) & (norm_r.isin(ren_pre) | norm_n.isin(ren_pre))

            clee_parsed = chunk["clee"].fillna("").apply(parse_clee)
            chunk["clee_group"] = [p[0] for p in clee_parsed]
            chunk["clee_unit_type"] = [p[1] for p in clee_parsed]
            chunk["norm_raz"] = norm_r
            chunk["norm_nom"] = norm_n
            chunk["reniecyt_status"] = ""
            chunk.loc[is_ren_pre, "reniecyt_status"] = "Preinscripcion"
            chunk.loc[is_ren_ins, "reniecyt_status"] = "Inscripcion"

            # Record enterprise-level R&D and RENIECYT signals before row filtering
            is_rd_code = chunk["codigo_act"].isin({"541711", "541330"})
            for cg in chunk.loc[is_rd_code & (chunk["clee_group"] != ""), "clee_group"]:
                rd_clee_groups.add(cg)
            for nr in chunk.loc[is_rd_code & (chunk["norm_raz"].str.len() >= 6), "norm_raz"]:
                rd_raz_roots.add(nr)

            for cg in chunk.loc[is_ren_ins & (chunk["clee_group"] != ""), "clee_group"]:
                ren_clee_groups.add(cg)
            for nr in chunk.loc[is_ren_ins & (chunk["norm_raz"].str.len() >= 6), "norm_raz"]:
                ren_raz_roots.add(nr)

            # Stage 1.1 Allowlist OR Cross-Sector RENIECYT Inscripcion (excluding non-STEM mfg 31-32, retail banks 522110, public R&D 541712, schools 61*)
            hard_blocked_code = chunk["codigo_act"].str.startswith(("31", "32", "522110", "541712", "61"))
            in_allowlist = chunk["codigo_act"].str.startswith(CORE_SCIAN_PREFIXES)
            keep_stage1 = (~hard_blocked_code) & (in_allowlist | is_ren_ins)

            sub = chunk[keep_stage1].copy()
            if not sub.empty:
                stage1_chunks.append(sub)

    # Save separate optional Public Research Layer
    pub_layer_path = os.path.join(RAW_DIR, "public_research_layer.json")
    with open(pub_layer_path, "w", encoding="utf-8") as f:
        json.dump(public_research_rows, f, ensure_ascii=False, indent=2)
    print(f"Saved {len(public_research_rows)} matched Public Research Centers to {pub_layer_path}")

    df = pd.concat(stage1_chunks, ignore_index=True).drop_duplicates(subset=["id"]).copy()
    print(f"Total rows entering Stage 1.2 (after SCIAN allowlist + cross-sector RENIECYT): {len(df)}")

    # Propagate Stage 0 Sibling Signals
    df["has_rd_sibling"] = (
        ((df["clee_group"] != "") & df["clee_group"].isin(rd_clee_groups))
        | ((df["norm_raz"].str.len() >= 6) & df["norm_raz"].isin(rd_raz_roots))
    )
    df["parent_rd_verified"] = (
        (df["reniecyt_status"] == "Inscripcion")
        | ((df["clee_group"] != "") & df["clee_group"].isin(ren_clee_groups))
        | ((df["norm_raz"].str.len() >= 6) & df["norm_raz"].isin(ren_raz_roots))
    )

    print("\n=== STAGE 2 & STAGE 3: Mall Guard, Gazetteer + Auxiliary Guard & Adaptive Headcount ===")
    df["min_emp"] = df["per_ocu"].apply(parse_min_size)
    df["company_size"] = df["min_emp"].map(SIZE_LABELS).fillna("Desconocido")
    df["tipocencom_clean"] = df["tipocencom"].fillna("").str.strip().str.upper()

    asent_combined = (df["tipo_asent"].fillna("") + " " + df["nomb_asent"].fillna("") + " " + df["nom_cencom"].fillna("")).str.lower()
    df["is_industrial_or_tech_park"] = (
        df["tipocencom_clean"].isin(INDUSTRIAL_CENCOM_TYPES)
        | asent_combined.apply(lambda s: any(tok in s for tok in INDUSTRIAL_ASENT_TOKENS))
    )

    df["resolved_domain"] = df.apply(lambda r: resolve_corporate_domain(r.get("www", ""), r.get("correoelec", "")), axis=1)
    df["has_corporate_domain"] = df["resolved_domain"] != ""

    kept_rows = []
    stats_drop = {"mall": 0, "lexical_blacklist": 0, "auxiliary_guard": 0, "headcount_gate": 0}

    for _, row in df.iterrows():
        code = row["codigo_act"]
        min_emp = int(row["min_emp"])
        combined_low = f" {row['nom_estab']} {row['raz_social']} {row['norm_nom']} {row['norm_raz']} ".lower()
        nom_low = f" {row['nom_estab'].lower()} "

        # 1. Hard Lexical Blacklist (universal)
        if any(kw in combined_low for kw in EXCLUSION_KEYWORDS):
            stats_drop["lexical_blacklist"] += 1
            continue

        # 2. Universal Auxiliary Facility Guard (unless explicit R&D marker)
        has_rd_marker = any(m in nom_low for m in RD_OVERRIDE_MARKERS)
        if any(m in nom_low for m in AUXILIARY_FACILITY_MARKERS) and not has_rd_marker:
            stats_drop["auxiliary_guard"] += 1
            continue

        # 3. Stage 3 Constrained Gazetteer Evaluation
        gaz_brand, gaz_vert, gaz_aux_rejected = evaluate_gazetteer(
            row["nom_estab"], row["raz_social"], code, min_emp
        )
        if gaz_aux_rejected:
            stats_drop["auxiliary_guard"] += 1
            continue

        # 4. Shopping Mall Guard (drop retail malls unless 5511* HQ or valid Gazetteer hub)
        if row["tipocencom_clean"] in MALL_TYPES_TO_DROP and not code.startswith("5511") and not gaz_brand:
            stats_drop["mall"] += 1
            continue

        # 5. Stage 2 Adaptive Headcount & RENIECYT Rules
        is_ren_ins = row["reniecyt_status"] == "Inscripcion"
        is_ren_pre = row["reniecyt_status"] == "Preinscripcion"
        has_tech_tok = any(tok in combined_low for tok in TECH_LEXICAL_TOKENS)
        has_robo_tok = any(tok in combined_low for tok in ROBOTICS_AUTOMATION_TOKENS)

        # Preinscripcion secondary signal check (Stage 2.2)
        pre_qualified = is_ren_pre and min_emp >= 6 and (
            bool(row["has_corporate_domain"]) or has_tech_tok or bool(row["is_industrial_or_tech_park"])
        )

        passed = False
        if gaz_brand or is_ren_ins:
            # Wholesale 435* or catch-all 541690/541990 still require tech/robotics relevance or gazetteer
            if code.startswith(("435", "54169", "54199")) and not gaz_brand and not has_tech_tok:
                passed = False
            else:
                passed = True
        elif code == "541711":
            passed = min_emp >= 6 or pre_qualified
        elif code in {"541510", "513210", "511210", "518210", "519290"}:
            passed = (
                min_emp >= 31
                or (min_emp >= 11 and (has_tech_tok or bool(row["has_corporate_domain"])))
                or pre_qualified
            )
        elif code in {"334110", "334210", "334220", "334290", "334410", "334519", "336410", "339111"}:
            passed = min_emp >= 11 or pre_qualified
        elif code in {"336110", "336120", "336320"}:
            passed = min_emp >= 51 or (pre_qualified and min_emp >= 11)
        elif code in {"336310", "336330", "336340", "336350", "336390"}:
            passed = min_emp >= 251 or (min_emp >= 101 and (bool(row["has_rd_sibling"]) or bool(row["parent_rd_verified"])))
        elif code.startswith(("333", "3353", "54133", "54138")):
            passed = min_emp >= 11 and has_robo_tok
        elif code.startswith("435"):
            passed = min_emp >= 31 and has_robo_tok and bool(row["has_corporate_domain"])
        elif code.startswith(("517", "488", "492", "493")):
            passed = min_emp >= 101 and (has_tech_tok or code.startswith("517"))
        elif code.startswith(("522", "523", "5511")):
            floor = 31 if code.startswith("52") else 51
            passed = min_emp >= floor and has_tech_tok

        if not passed:
            stats_drop["headcount_gate"] += 1
            continue

        r_dict = row.to_dict()
        r_dict["gazetteer_brand"] = gaz_brand or ""
        r_dict["gazetteer_vertical"] = gaz_vert or ""
        r_dict["scian_short_tag"] = get_short_scian_tag(code)
        kept_rows.append(r_dict)

    df_s3 = pd.DataFrame(kept_rows)
    df_s3["latitud"] = pd.to_numeric(df_s3["latitud"], errors="coerce")
    df_s3["longitud"] = pd.to_numeric(df_s3["longitud"], errors="coerce")
    df_s3 = df_s3.dropna(subset=["latitud", "longitud"]).copy()

    print(f"Drop diagnostics: {stats_drop}")
    print(f"Survivors after Stage 3: {len(df_s3)}")
    print(f"  - With Gazetteer match: {(df_s3['gazetteer_brand'] != '').sum()}")
    print(f"  - With RENIECYT Inscripcion: {(df_s3['reniecyt_status'] == 'Inscripcion').sum()}")
    print(f"  - With RENIECYT Preinscripcion: {(df_s3['reniecyt_status'] == 'Preinscripcion').sum()}")
    print(f"  - With has_rd_sibling: {df_s3['has_rd_sibling'].sum()}")
    print(f"  - With Industrial/Tech Park: {df_s3['is_industrial_or_tech_park'].sum()}")
    print(f"  - With Corporate Domain (www or email): {df_s3['has_corporate_domain'].sum()}")

    # === STAGE 4: Zero-Cost Concurrent Homepage Metadata + Passive ATS Scraping ===
    unique_domains = sorted(set(d for d in df_s3["resolved_domain"].tolist() if d))
    print(f"\n=== STAGE 4: Fetching homepage metadata for {len(unique_domains)} unique corporate domains (50 workers) ===")

    domain_results = {}
    with ThreadPoolExecutor(max_workers=50) as pool:
        futures = {pool.submit(fetch_single_domain, dom): dom for dom in unique_domains}
        done_cnt = 0
        for fut in as_completed(futures):
            dom, status, snippet, ats_list = fut.result()
            domain_results[dom] = (status, snippet, ats_list)
            done_cnt += 1
            if done_cnt % 250 == 0 or done_cnt == len(unique_domains):
                print(f"  Scraped {done_cnt}/{len(unique_domains)} unique domains...")

    def map_web_status(dom):
        if not dom:
            return "no_domain"
        return domain_results.get(dom, ("http_error", "", []))[0]

    def map_web_snippet(dom):
        if not dom:
            return ""
        return domain_results.get(dom, ("http_error", "", []))[1]

    def map_ats(dom):
        if not dom:
            return []
        return domain_results.get(dom, ("http_error", "", []))[2]

    df_s3["web_fetch_status"] = df_s3["resolved_domain"].apply(map_web_status)
    df_s3["scraped_web_snippet"] = df_s3["resolved_domain"].apply(map_web_snippet)
    df_s3["ats_detected"] = df_s3["resolved_domain"].apply(map_ats)

    print("\nStage 4 Web Fetch Status across establishments:")
    print(df_s3["web_fetch_status"].value_counts())
    ats_hits = df_s3["ats_detected"].apply(lambda x: len(x) > 0).sum()
    print(f"Establishments with public ATS career link passively detected on homepage: {ats_hits}")

    # Export clean JSONL for Colab Pro Stage 5
    export_cols = [
        "id", "clee", "clee_group", "clee_unit_type",
        "nom_estab", "raz_social", "norm_raz",
        "codigo_act", "scian_short_tag", "per_ocu", "company_size", "min_emp",
        "tipo_vial", "nom_vial", "numero_ext", "numero_int", "nomb_asent", "cod_postal",
        "cve_ent", "entidad", "cve_mun", "municipio", "cve_loc", "localidad",
        "latitud", "longitud",
        "is_industrial_or_tech_park", "has_corporate_domain", "resolved_domain",
        "reniecyt_status", "has_rd_sibling", "parent_rd_verified",
        "gazetteer_brand", "gazetteer_vertical",
        "web_fetch_status", "scraped_web_snippet", "ats_detected",
    ]
    for c in export_cols:
        if c not in df_s3.columns:
            df_s3[c] = ""
        elif df_s3[c].dtype == object and c != "ats_detected":
            df_s3[c] = df_s3[c].fillna("").astype(str).str.strip()

    jsonl_path = os.path.join(RAW_DIR, "v4_stage4_for_colab.jsonl")
    with open(jsonl_path, "w", encoding="utf-8") as f:
        for rec in df_s3[export_cols].to_dict(orient="records"):
            f.write(json.dumps(rec, ensure_ascii=False, allow_nan=False) + "\n")

    size_mb = os.path.getsize(jsonl_path) / (1024 * 1024)
    print(f"\nSUCCESS! Exported {len(df_s3)} enriched V4 candidates to {jsonl_path} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    run_stages_0_to_4()
