import os
import sys
import pandas as pd
import torch
from sentence_transformers import SentenceTransformer, util
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

try:
    from categories import CATEGORY_PROTOTYPES, EXCLUSION_KEYWORDS
except ImportError:
    print("Could not import categories. Ensure categories.py exists in the same directory.")
    CATEGORY_PROTOTYPES = {}
    EXCLUSION_KEYWORDS = []

def run_enrichment():
    print("Loading environment variables...")
    load_dotenv()
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        print("Error: DATABASE_URL not found in .env")
        return
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql://", 1)

    engine = create_engine(db_url)

    # 1. Load the allowlist
    allowlist_path = os.path.join(os.path.dirname(__file__), 'sector_allowlist.csv')
    if not os.path.exists(allowlist_path):
        print(f"Error: {allowlist_path} not found.")
        return
        
    allowlist_df = pd.read_csv(allowlist_path)
    allowed_sectors = set(allowlist_df[allowlist_df['tag'].isin(['Tech', 'Ambiguous'])]['sector_name'].tolist())
    print(f"Loaded {len(allowed_sectors)} allowed sectors.")

    # 2. Fetch raw data from DB
    print("Fetching raw data from 'denue_raw'...")
    query = "SELECT * FROM denue_raw;"
    df_raw = pd.read_sql_query(query, engine)
    print(f"Total raw rows: {len(df_raw)}")

    # 3. Filter by allowlist
    df_filtered = df_raw[df_raw['sector_name'].isin(allowed_sectors)].copy()
    print(f"Rows after sector filter: {len(df_filtered)}")

    # 4. Load Embeddings Model
    print("Loading sentence-transformers model...")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Using device: {device}")
    model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2', device=device)

    # 5. Embed Prototypes
    print("Embedding prototypes...")
    categories = list(CATEGORY_PROTOTYPES.keys())
    prototypes = list(CATEGORY_PROTOTYPES.values())
    prototype_embeddings = model.encode(prototypes, convert_to_tensor=True, device=device)

    # 6. Prepare company texts and embed
    print("Embedding company profiles...")
    df_filtered['name'] = df_filtered['name'].fillna('')
    df_filtered['sector_name'] = df_filtered['sector_name'].fillna('')
    
    texts_to_embed = (df_filtered['name'] + " - " + df_filtered['sector_name']).tolist()
    
    print(f"Starting batched embedding for {len(texts_to_embed)} rows...")
    company_embeddings = model.encode(texts_to_embed, batch_size=256, convert_to_tensor=True, show_progress_bar=True, device=device)

    # 7. Compute Cosine Similarity
    print("Computing cosine similarities...")
    cosine_scores = util.cos_sim(company_embeddings, prototype_embeddings)

    # 8. Assign Categories
    print("Assigning categories...")
    cosine_scores_cpu = cosine_scores.cpu().numpy()
    
    assigned_categories = []
    assigned_scores = []
    SIMILARITY_THRESHOLD = 0.45
    
    for i in range(len(df_filtered)):
        scores = cosine_scores_cpu[i]
        best_score = float(scores.max())
        best_idx = int(scores.argmax())
        
        if best_score >= SIMILARITY_THRESHOLD:
            assigned_categories.append(categories[best_idx])
            assigned_scores.append(best_score)
        else:
            assigned_categories.append(None)
            assigned_scores.append(best_score)
            
    df_filtered['niche'] = assigned_categories
    df_filtered['confidence_score'] = assigned_scores

    # 9. Apply Exclusion Keywords (Hard overrides)
    print("Applying exclusion keywords...")
    def should_exclude(row):
        text = f"{row['name']} {row['sector_name']}".lower()
        for kw in EXCLUSION_KEYWORDS:
            if kw in text:
                return True
        return False
        
    df_filtered.loc[df_filtered.apply(should_exclude, axis=1), 'niche'] = None

    # Drop unclassified rows
    df_final = df_filtered.dropna(subset=['niche']).copy()
    print(f"Final classified Tech companies: {len(df_final)}")

    # 10. Write to DB (companies_v2)
    print("Writing to 'companies_v2' database table...")
    geom_data = df_final[['denue_id', 'geom']]
    df_to_sql = df_final.drop(columns=['geom'])
    
    df_to_sql.to_sql('companies_v2', engine, if_exists='replace', index=False)
    
    with engine.begin() as conn:
        conn.execute(text("SELECT AddGeometryColumn('public', 'companies_v2', 'geom', 4326, 'POINT', 2);"))
        geom_data.to_sql('companies_v2_geom_temp', engine, if_exists='replace', index=False)
        conn.execute(text('''
            UPDATE companies_v2
            SET geom = ST_GeomFromEWKT(tmp.geom)
            FROM companies_v2_geom_temp tmp
            WHERE companies_v2.denue_id = tmp.denue_id;
        '''))
        conn.execute(text("DROP TABLE companies_v2_geom_temp;"))
        conn.execute(text("CREATE INDEX idx_companies_v2_geom ON companies_v2 USING GIST (geom);"))
        
    print("ETL V2 complete!")

if __name__ == "__main__":
    run_enrichment()
