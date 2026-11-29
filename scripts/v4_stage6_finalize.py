import os
import json
import pandas as pd
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

try:
    from v4_stages_0_to_4 import MALL_TYPES_TO_DROP
    from v4_gazetteer import AUXILIARY_FACILITY_MARKERS, RD_OVERRIDE_MARKERS
except ImportError:
    from scripts.v4_stages_0_to_4 import MALL_TYPES_TO_DROP
    from scripts.v4_gazetteer import AUXILIARY_FACILITY_MARKERS, RD_OVERRIDE_MARKERS

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT_DIR, "raw_data")

VALID_VERTICALS = {
    "ia-datos",
    "automatizacion-robotica",
    "automotriz-aeroespacial",
    "electronica",
    "logistica-retail",
    "fintech-telecom",
}

CORE_TIER1_LARGE_SCIAN = {
    "541510", "513210", "511210", "518210",
    "334410", "334519", "336410", "336320", "339111",
}

FINTECH_TELECOM_EVIDENCE_TOKENS = [
    "fintech", "pago", "payment", "pay", "financ", "banc", "bank", "credito", "crédito",
    "prestamo", "préstamo", "wallet", "cripto", "crypto", "blockchain", "factur", "cfdi",
    "bursatil", "bursátil", "insurtech", "seguros", "transaccion", "clearing", "prosa",
    "telecom", "telefoni", "telefoní", "fibra optica", "fibra óptica", "wireless",
    "antena", "5g", "carrier", "voip", "radiofrecuencia", "satelital",
]

DESIGN_RD_EVIDENCE_TOKENS = [
    "investigacion", "investigación", "centro de diseno", "centro de diseño",
    "design center", "engineering center", "centro de ingenieria", "centro de ingeniería",
    "centro tecnologico", "centro tecnológico", "r&d", "i+d", "research center",
]


def scian_domain_prior(code: str):
    c = str(code or "").strip()
    if c.startswith(("3361", "3363", "3364")):
        return "automotriz-aeroespacial"
    if c.startswith(("3341", "3342", "3344", "3345", "3391")):
        return "electronica"
    if c.startswith(("333", "3353")):
        return "automatizacion-robotica"
    if c.startswith(("517", "522", "523")):
        return "fintech-telecom"
    if c.startswith(("488", "492", "493")):
        return "logistica-retail"
    if c.startswith(("5415", "5132", "5112", "5182", "5192")):
        return "ia-datos"
    return None


def finalize_stage6(
    classified_jsonl: str = os.path.join(RAW_DIR, "v4_qwen3_classified.jsonl"),
    target_table: str = "companies_v4",
):
    if not os.path.exists(classified_jsonl):
        raise FileNotFoundError(
            f"Missing {classified_jsonl}. Run notebooks/TecnoTlalli_V4_Stage5_Colab_T4.ipynb in Colab and place the output file in raw_data/."
        )

    rows = []
    with open(classified_jsonl, "r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line))
    df = pd.DataFrame(rows)
    print(f"Loaded {len(df)} LLM-classified records from {classified_jsonl}")

    final_verticals = []
    final_site_types = []
    final_tiers = []
    final_provenance = []

    for _, r in df.iterrows():
        code = str(r.get("codigo_act") or "").strip()
        gaz_brand = str(r.get("gazetteer_brand") or "").strip()
        gaz_vert = str(r.get("gazetteer_vertical") or "").strip()
        web_status = str(r.get("web_fetch_status") or "no_domain")
        ren_status = str(r.get("reniecyt_status") or "")
        min_emp = int(r.get("min_emp") or 0)
        has_rd_sib = bool(r.get("has_rd_sibling"))
        parent_rd = bool(r.get("parent_rd_verified"))
        ind_park = bool(r.get("is_industrial_or_tech_park"))
        ats_list = r.get("ats_detected") or []

        is_valid = bool(r.get("is_valid_stem_employer"))
        llm_vert = str(r.get("primary_vertical") or "unknown")
        llm_conf = str(r.get("llm_confidence") or "low")
        llm_site = str(r.get("site_type") or "unknown")

        evidence_blob = (
            f"{r.get('nom_estab', '')} {r.get('raz_social', '')} "
            f"{r.get('resolved_domain', '')} {r.get('scraped_web_snippet', '')}"
        ).lower()

        # --- Mandatory Anti-Hallucination Post-Processing (Stage 5.2) ---
        prior = scian_domain_prior(code)
        if gaz_brand and gaz_vert in VALID_VERTICALS:
            eff_vert = gaz_vert
            eff_valid = True
        else:
            if not is_valid or llm_vert in {"out_of_scope", "unknown"} or llm_vert not in VALID_VERTICALS:
                eff_vert = llm_vert
                eff_valid = False
            elif web_status != "ok" and prior is not None and llm_vert != prior:
                # Rule 2: Without a live website or Gazetteer match, LLM CANNOT override a strong SCIAN prior
                eff_vert = prior
                eff_valid = True
            elif prior == "ia-datos" and llm_vert == "fintech-telecom" and not any(t in evidence_blob for t in FINTECH_TELECOM_EVIDENCE_TOKENS):
                # Prevent general software/cybersecurity/ERP firms in 5415/5132/5182 from drifting into fintech-telecom
                eff_vert = "ia-datos"
                eff_valid = True
            else:
                eff_vert = llm_vert
                eff_valid = True

        # --- Calibrate `site_type` (upgrade explicit R&D centers & resolve 'unknown') ---
        nom_raz_low = f"{r.get('nom_estab', '')} {r.get('raz_social', '')}".lower()
        if code == "541711" or any(tok in nom_raz_low for tok in DESIGN_RD_EVIDENCE_TOKENS):
            eff_site = "design_rd"
        elif llm_site in {"design_rd", "software_hub", "advanced_manufacturing", "tech_ops_fulfillment"}:
            eff_site = llm_site
        else:
            if code.startswith(("33", "435")):
                eff_site = "advanced_manufacturing"
            elif code.startswith(("48", "49", "517")):
                eff_site = "tech_ops_fulfillment"
            else:
                eff_site = "software_hub"

        # --- Build Traceable Provenance Array (`why_included`) ---
        reasons = []
        if gaz_brand:
            reasons.append(f"gazetteer:{gaz_brand}")
        if ren_status == "Inscripcion":
            reasons.append("reniecyt_inscripcion")
        elif ren_status == "Preinscripcion":
            reasons.append("reniecyt_preinscripcion")
        if web_status == "ok":
            reasons.append("live_website_scraped")
        if ats_list:
            reasons.append(f"public_ats:{','.join(ats_list)}")
        if has_rd_sib or parent_rd:
            reasons.append("enterprise_rd_sibling")
        if ind_park:
            reasons.append("industrial_or_tech_park")
        if min_emp >= 101:
            reasons.append("large_scale_101plus")
        if eff_valid and llm_conf == "high":
            reasons.append("llm_high_confidence")
        elif eff_valid and llm_conf == "medium":
            reasons.append("llm_medium_confidence")

        # --- Stage 6 Automated Confidence Tiering ---
        if not eff_valid or eff_vert not in VALID_VERTICALS:
            tier = "discarded"
        elif (
            bool(gaz_brand)
            or (ren_status == "Inscripcion" and eff_valid)
            or (web_status == "ok" and eff_valid and llm_conf == "high")
            or (min_emp >= 101 and code in CORE_TIER1_LARGE_SCIAN and (has_rd_sib or ind_park) and eff_valid)
        ):
            tier = "tier_1_high"
        elif eff_valid and llm_conf in {"high", "medium"}:
            tier = "tier_2_exploratory"
        else:
            tier = "discarded"

        final_verticals.append(eff_vert)
        final_site_types.append(eff_site)
        final_tiers.append(tier)
        final_provenance.append(json.dumps(reasons, ensure_ascii=False))

    df["niche"] = final_verticals
    df["site_type"] = final_site_types
    df["confidence_tier"] = final_tiers
    df["why_included"] = final_provenance

    kept = df[df["confidence_tier"].isin({"tier_1_high", "tier_2_exploratory"})].copy()

    # --- Section 5.2 Automated CI Sanity Assertions ---
    assert not kept["codigo_act"].astype(str).str.startswith(("522110", "61")).any(), "CI FAIL: Bank or school SCIAN leaked!"
    for _, kr in kept.iterrows():
        nom_low = f" {str(kr.get('nom_estab') or '').lower()} "
        has_rd = any(m in nom_low for m in RD_OVERRIDE_MARKERS)
        assert not (any(m in nom_low for m in AUXILIARY_FACILITY_MARKERS) and not has_rd), f"CI FAIL: Auxiliary leak on {kr.get('nom_estab')}"

    print("\n=== STAGE 6 AUTOMATED AUDIT & DISTRIBUTION ===")
    print("Confidence Tiers (all candidates):")
    print(df["confidence_tier"].value_counts())
    print(f"\nSurviving Map Nodes: {len(kept)} (Tier 1: {(kept['confidence_tier']=='tier_1_high').sum()} | Tier 2: {(kept['confidence_tier']=='tier_2_exploratory').sum()})")
    print("\nVertical Breakdown (Tier 1 + Tier 2):")
    print(kept["niche"].value_counts())
    print("\nSite Type Breakdown:")
    print(kept["site_type"].value_counts())
    print("\nTech Relevance Breakdown:")
    print(kept["tech_relevance"].value_counts())

    # Rename to DB schema & upload to staging table in Neon
    kept = kept.rename(columns={
        "id": "denue_id",
        "nom_estab": "name",
        "raz_social": "legal_name",
        "codigo_act": "sector_code",
        "scian_short_tag": "sector_name",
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
    kept["latitude"] = pd.to_numeric(kept["latitude"], errors="coerce")
    kept["longitude"] = pd.to_numeric(kept["longitude"], errors="coerce")
    kept = kept.dropna(subset=["latitude", "longitude"]).copy()
    kept["confidence_score"] = kept["confidence_tier"].map({"tier_1_high": 0.95, "tier_2_exploratory": 0.70})

    generic_names = {"", "SIN NOMBRE", "S/N", "OFICINA", "CORPORATIVO", "PLANTA"}
    kept["name"] = kept.apply(
        lambda r: r["legal_name"] if str(r["name"]).upper() in generic_names and r["legal_name"] else r["name"],
        axis=1,
    )

    db_cols = [
        "denue_id", "name", "legal_name", "sector_code", "sector_name",
        "company_size", "street_type", "street_name", "ext_number", "int_number",
        "neighborhood", "zip_code", "state_code", "state_name", "mun_code",
        "mun_name", "loc_code", "loc_name", "latitude", "longitude",
        "niche", "confidence_score", "site_type", "tech_relevance",
        "confidence_tier", "why_included",
    ]
    for col in db_cols:
        if col not in kept.columns:
            kept[col] = None

    load_dotenv(os.path.join(ROOT_DIR, ".env"))
    db_url = os.getenv("DATABASE_URL")
    if db_url and db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql://", 1)

    engine = create_engine(db_url)
    print(f"\nUploading {len(kept)} V4 nodes to staging table '{target_table}' in Neon PostgreSQL...")
    kept[db_cols].to_sql(target_table, engine, if_exists="replace", index=False, method="multi", chunksize=1000)

    with engine.connect() as conn:
        conn.execute(text(f'ALTER TABLE "{target_table}" ADD PRIMARY KEY (denue_id);'))
        conn.execute(text(f'ALTER TABLE "{target_table}" ADD COLUMN geom geometry(Point, 4326);'))
        conn.execute(text(f'UPDATE "{target_table}" SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326);'))
        conn.execute(text(f'CREATE INDEX idx_{target_table}_geom ON "{target_table}" USING GIST (geom);'))
        conn.execute(text(f'CREATE INDEX idx_{target_table}_niche ON "{target_table}" (niche);'))
        conn.execute(text(f'CREATE INDEX idx_{target_table}_tier ON "{target_table}" (confidence_tier);'))
        conn.commit()

    print(f"SUCCESS! Staging table '{target_table}' is live and indexed in Neon PostgreSQL!")


if __name__ == "__main__":
    finalize_stage6()
