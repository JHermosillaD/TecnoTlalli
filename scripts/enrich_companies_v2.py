import os
import re
import pandas as pd
import torch
from sentence_transformers import SentenceTransformer, util
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

try:
    from categories import CATEGORY_PROTOTYPES, CATEGORY_LABELS, EXCLUSION_KEYWORDS, KNOWN_TECH_LEADERS
except ImportError:
    from scripts.categories import CATEGORY_PROTOTYPES, CATEGORY_LABELS, EXCLUSION_KEYWORDS, KNOWN_TECH_LEADERS

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT_DIR, "raw_data")

COMPILED_LEADERS = {
    cat: re.compile(r"\b(?:" + "|".join(re.escape(t.lower()) for t in terms) + r")\b")
    for cat, terms in KNOWN_TECH_LEADERS.items()
}


def match_known_leader(combined_lower: str):
    for cat, pattern in COMPILED_LEADERS.items():
        if pattern.search(combined_lower):
            return cat
    return None


def sector_prior_category(sector_code: str):
    code = str(sector_code or "").strip()
    if code.startswith(("3361", "3363", "3364")):
        return "automotriz-aeroespacial"
    if code.startswith(("3341", "3342", "3344", "3345")):
        return "electronica"
    if code.startswith(("333", "3353")):
        return "automatizacion-robotica"
    if code.startswith(("517", "522", "523")):
        return "fintech-telecom"
    if code.startswith(("488", "493")):
        return "logistica-retail"
    if code.startswith(("5415", "5132", "5112", "5182", "5192")):
        return "ia-datos"
    return None


def run_enrichment(target_table: str = "companies_v3"):
    load_dotenv(os.path.join(ROOT_DIR, ".env"))
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        raise RuntimeError("DATABASE_URL not found in .env")
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql://", 1)

    candidates_path = os.path.join(RAW_DIR, "v3_candidates.csv")
    if not os.path.exists(candidates_path):
        raise FileNotFoundError(f"{candidates_path} not found. Run scripts/etl_denue.py first.")

    df = pd.read_csv(candidates_path, dtype=str)
    df["latitude"] = pd.to_numeric(df["latitude"], errors="coerce")
    df["longitude"] = pd.to_numeric(df["longitude"], errors="coerce")
    df = df.dropna(subset=["latitude", "longitude"]).copy()
    print(f"Loaded {len(df)} candidate companies from {candidates_path}")

    df["name"] = df["name"].fillna("").str.strip()
    df["legal_name"] = df["legal_name"].fillna("").str.strip()
    df["sector_name"] = df["sector_name"].fillna("").str.strip()

    def is_excluded(row):
        txt = f" {row['name']} {row['legal_name']} {row['sector_name']} ".lower()
        return any(kw in txt for kw in EXCLUSION_KEYWORDS)

    df = df[~df.apply(is_excluded, axis=1)].copy()
    print(f"Candidates after safety exclusion check: {len(df)}")

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading SentenceTransformer on {device}...")
    model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2", device=device)

    categories = list(CATEGORY_PROTOTYPES.keys())
    prototypes = list(CATEGORY_PROTOTYPES.values())
    proto_emb = model.encode(prototypes, convert_to_tensor=True, device=device)

    # Embed company name + legal_name primarily (adding sector_name only for non-generic sectors like R&D 541711 / Eng 541330)
    def build_embed_text(row):
        code = str(row["sector_code"] or "")
        base = f"{row['name']} - {row['legal_name']}".strip(" -")
        if code.startswith(("5417", "5413", "5511")):
            return f"{base} ({row['sector_name']})"
        return base

    profile_texts = df.apply(build_embed_text, axis=1).tolist()

    print(f"Encoding {len(profile_texts)} company profiles...")
    comp_emb = model.encode(
        profile_texts,
        batch_size=256,
        convert_to_tensor=True,
        show_progress_bar=True,
        device=device,
    )
    sim_matrix = util.cos_sim(comp_emb, proto_emb).cpu().numpy()

    SIMILARITY_THRESHOLD = 0.38
    assigned_niches = []
    assigned_scores = []

    for idx, (_, row) in enumerate(df.iterrows()):
        combined_lower = f"{row['name']} {row['legal_name']}".lower()
        ren_status = str(row.get("reniecyt_status") or "").strip()
        ren_boost = 0.88 if ren_status == "Inscripción" else (0.75 if ren_status == "Preinscripción" else 0.0)
        scores = sim_matrix[idx]
        best_idx = int(scores.argmax())
        best_score = float(scores[best_idx])
        best_sem_cat = categories[best_idx]

        # 1. Ground-truth known tech leader (word-boundary regex)
        leader_cat = match_known_leader(combined_lower)
        if leader_cat:
            assigned_niches.append(leader_cat)
            assigned_scores.append(max(best_score, 0.95))
            continue

        # 2. Sector prior with semantic override when company name strongly indicates a specific vertical
        prior_cat = sector_prior_category(row["sector_code"])
        if prior_cat:
            prior_idx = categories.index(prior_cat)
            prior_score = float(scores[prior_idx])
            margin_needed = 0.08 if prior_cat == "ia-datos" else 0.14
            min_override = 0.46 if prior_cat == "ia-datos" else 0.52
            if best_sem_cat != prior_cat and (best_score - prior_score >= margin_needed) and best_score >= min_override:
                assigned_niches.append(best_sem_cat)
                assigned_scores.append(max(best_score, ren_boost))
            else:
                assigned_niches.append(prior_cat)
                assigned_scores.append(max(prior_score, 0.55, ren_boost))
            continue

        # 3. Pure semantic classification for R&D (541711), Consulting (541690/541990), Engineering (541330) & HQs (5511)
        effective_thresh = 0.34 if ren_status == "Inscripción" else SIMILARITY_THRESHOLD
        if best_score >= effective_thresh:
            assigned_niches.append(best_sem_cat)
            assigned_scores.append(max(best_score, ren_boost))
        else:
            assigned_niches.append(None)
            assigned_scores.append(best_score)

    df["niche"] = assigned_niches
    df["confidence_score"] = assigned_scores

    df_final = df.dropna(subset=["niche"]).copy()
    generic_names = {"", "SIN NOMBRE", "S/N", "OFICINA", "CORPORATIVO", "PLANTA"}
    df_final["name"] = df_final.apply(
        lambda r: r["legal_name"] if r["name"].upper() in generic_names and r["legal_name"] else r["name"],
        axis=1,
    )

    print(f"\n=== V3 CLASSIFICATION SUMMARY ({len(df_final)} total companies) ===")
    print(df_final["niche"].value_counts())
    print("\nBreakdown by company_size:")
    print(df_final["company_size"].value_counts())
    if "reniecyt_status" in df_final.columns:
        print("\nBreakdown by RENIECYT 2024 status:")
        print(df_final["reniecyt_status"].fillna("").replace("", "DENUE Only").value_counts())

    for cat in categories:
        sub = df_final[df_final["niche"] == cat].sort_values("confidence_score", ascending=False).head(6)
        print(f"\n--- Sample [{cat}] ({CATEGORY_LABELS[cat]}) ---")
        for _, r in sub.iterrows():
            print(f"  * {r['name']} ({r['legal_name'][:45]}) | {r['mun_name']}, {r['state_name']} | {r['company_size']} | score={r['confidence_score']:.2f}")

    db_cols = [
        "denue_id", "name", "legal_name", "sector_code", "sector_name",
        "company_size", "street_type", "street_name", "ext_number", "int_number",
        "neighborhood", "zip_code", "state_code", "state_name", "mun_code",
        "mun_name", "loc_code", "loc_name", "latitude", "longitude",
        "niche", "confidence_score",
    ]
    for c in db_cols:
        if c not in df_final.columns:
            df_final[c] = None

    df_out = df_final[db_cols].copy()

    engine = create_engine(db_url)
    print(f"\nUploading {len(df_out)} rows to staging table '{target_table}' in Neon PostgreSQL...")
    df_out.to_sql(target_table, engine, if_exists="replace", index=False, method="multi", chunksize=1000)

    with engine.connect() as conn:
        conn.execute(text(f'ALTER TABLE "{target_table}" ADD PRIMARY KEY (denue_id);'))
        conn.execute(text(f'ALTER TABLE "{target_table}" ADD COLUMN geom geometry(Point, 4326);'))
        conn.execute(text(f'UPDATE "{target_table}" SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326);'))
        conn.execute(text(f'CREATE INDEX idx_{target_table}_geom ON "{target_table}" USING GIST (geom);'))
        conn.execute(text(f'CREATE INDEX idx_{target_table}_niche ON "{target_table}" (niche);'))
        conn.commit()

    print(f"Staging table '{target_table}' successfully created and indexed!")


if __name__ == "__main__":
    run_enrichment()
