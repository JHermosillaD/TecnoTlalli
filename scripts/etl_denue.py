import os
import pandas as pd
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

def run_etl():
    load_dotenv()
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        print("Error: DATABASE_URL not found in .env")
        return

    # Use standard postgresql driver for SQLAlchemy
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql://", 1)

    engine = create_engine(db_url)

    # 1. Ensure PostGIS is enabled
    with engine.connect() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis;"))
        conn.commit()
    print("PostGIS extension ensured.")

    # 2. Find all DENUE CSVs in raw_data/
    import glob
    csv_paths = glob.glob("raw_data/denue_inegi_*.csv")
    if not csv_paths:
        print("Error: No CSV files found in raw_data/")
        return

    print(f"Found {len(csv_paths)} CSV files to process: {csv_paths}")

    cols_to_use = [
        "id", "nom_estab", "raz_social", "codigo_act", "nombre_act",
        "tipo_vial", "nom_vial", "numero_ext", "numero_int", "nomb_asent", "cod_postal",
        "cve_ent", "entidad", "cve_mun", "municipio", "cve_loc", "localidad",
        "latitud", "longitud"
    ]

    all_dfs = []
    
    for csv_path in csv_paths:
        print(f"Reading CSV: {csv_path}")
        try:
            df = pd.read_csv(csv_path, usecols=cols_to_use, encoding='latin-1', dtype=str)
        except UnicodeDecodeError:
            df = pd.read_csv(csv_path, usecols=cols_to_use, encoding='utf-8', dtype=str)
            
        print(f"Total rows in {csv_path}: {len(df)}")
        all_dfs.append(df)
        
    df_combined = pd.concat(all_dfs, ignore_index=True)
    print(f"Total combined rows across all sectors: {len(df_combined)}")
    
    # 3. No state filter - processing all 32 states!
    print("Processing all states across Mexico...")
    
    # 4. Clean coordinates
    df_combined['latitud'] = pd.to_numeric(df_combined['latitud'], errors='coerce')
    df_combined['longitud'] = pd.to_numeric(df_combined['longitud'], errors='coerce')
    df_combined = df_combined.dropna(subset=['latitud', 'longitud'])
    
    # Create WKT format for PostGIS
    df_combined['geom'] = df_combined.apply(
        lambda row: f"SRID=4326;POINT({row['longitud']} {row['latitud']})", axis=1
    )
    
    print(f"Rows after dropping invalid coordinates: {len(df_combined)}")
    
    # Rename columns to be database friendly
    df_combined = df_combined.rename(columns={
        'id': 'denue_id',
        'nom_estab': 'name',
        'raz_social': 'legal_name',
        'codigo_act': 'sector_code',
        'nombre_act': 'sector_name',
        'tipo_vial': 'street_type',
        'nom_vial': 'street_name',
        'numero_ext': 'ext_number',
        'numero_int': 'int_number',
        'nomb_asent': 'neighborhood',
        'cod_postal': 'zip_code',
        'cve_ent': 'state_code',
        'entidad': 'state_name',
        'cve_mun': 'mun_code',
        'municipio': 'mun_name',
        'cve_loc': 'loc_code',
        'localidad': 'loc_name',
        'latitud': 'latitude',
        'longitud': 'longitude'
    })
    
    # 5. Insert to DB
    print("Writing to 'denue_raw' database table...")
    
    # We will write without the 'geom' column first, then add the geometry column properly
    geom_data = df_combined[['denue_id', 'geom']]
    df_to_sql = df_combined.drop(columns=['geom'])
    
    df_to_sql.to_sql('denue_raw', engine, if_exists='replace', index=False)
    
    # Add geometry column and update it
    with engine.begin() as conn:
        conn.execute(text("SELECT AddGeometryColumn('public', 'denue_raw', 'geom', 4326, 'POINT', 2);"))
        
        print("Updating geometry column in denue_raw...")
        geom_data.to_sql('denue_raw_geom_temp', engine, if_exists='replace', index=False)
        conn.execute(text('''
            UPDATE denue_raw
            SET geom = ST_GeomFromEWKT(tmp.geom)
            FROM denue_raw_geom_temp tmp
            WHERE denue_raw.denue_id = tmp.denue_id;
        '''))
        conn.execute(text("DROP TABLE denue_raw_geom_temp;"))
        
        # Create Spatial Index
        conn.execute(text("CREATE INDEX idx_denue_raw_geom ON denue_raw USING GIST (geom);"))
        
    print("ETL complete! Nationwide raw data loaded into 'denue_raw' table.")

if __name__ == "__main__":
    run_etl()
