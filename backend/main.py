from fastapi import FastAPI, Depends, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func, cast, text
from pydantic import BaseModel
from typing import List, Optional
from geoalchemy2 import Geography
import geojson

from .database import get_db, engine
from .models import Company, Base

# Create tables if they don't exist
# Base.metadata.create_all(bind=engine)

app = FastAPI(title="TecnoTlalli API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class CompanyResponse(BaseModel):
    denue_id: str
    name: Optional[str] = None
    legal_name: Optional[str] = None
    company_size: Optional[str] = None
    sector_code: Optional[str] = None
    sector_name: Optional[str] = None
    state_name: Optional[str] = None
    mun_name: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    niche: Optional[str] = None
    confidence_score: Optional[float] = None
    site_type: Optional[str] = None
    tech_relevance: Optional[str] = None
    confidence_tier: Optional[str] = None
    why_included: Optional[str] = None

    class Config:
        from_attributes = True

class PolygonRequest(BaseModel):
    coordinates: List[List[List[float]]] # GeoJSON Polygon coordinates

@app.get("/companies", response_model=List[CompanyResponse])
def get_companies(
    response: Response,
    sector_code: Optional[str] = None,
    city: Optional[str] = None,
    name: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    if response is not None and hasattr(response, "headers"):
        response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=86400"
    query = db.query(Company)
    
    if sector_code:
        query = query.filter(Company.sector_code.startswith(sector_code))
    if city:
        from sqlalchemy import or_
        query = query.filter(
            or_(
                Company.mun_name.ilike(f"%{city}%"),
                Company.state_name.ilike(f"%{city}%")
            )
        )
    if name:
        from sqlalchemy import or_
        query = query.filter(
            or_(
                Company.name.ilike(f"%{name}%"),
                Company.legal_name.ilike(f"%{name}%")
            )
        )
        
    return query.limit(limit).all()

@app.get("/cities", response_model=List[str])
def get_cities(response: Response, db: Session = Depends(get_db)):
    if response is not None and hasattr(response, "headers"):
        response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=86400"
    mun_names = db.query(Company.mun_name).distinct().filter(Company.mun_name.isnot(None)).all()
    state_names = db.query(Company.state_name).distinct().filter(Company.state_name.isnot(None)).all()
    
    locations = set([m[0] for m in mun_names] + [s[0] for s in state_names])
    return sorted(list(locations))

@app.get("/companies/radius", response_model=List[CompanyResponse])
def get_companies_radius(
    lat: float,
    lng: float,
    radius_km: float = 5.0,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    # ST_DWithin uses meters for geography, but geom is geometry. 
    # Casting to geography for accurate distance calculation in meters.
    radius_meters = radius_km * 1000
    
    point = f'SRID=4326;POINT({lng} {lat})'
    
    query = db.query(Company).filter(
        text(f"ST_DWithin(geom::geography, ST_GeomFromEWKT('{point}')::geography, {radius_meters})")
    )
    
    return query.limit(limit).all()

@app.post("/companies/polygon", response_model=List[CompanyResponse])
def get_companies_polygon(
    polygon: PolygonRequest,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    # Constructing WKT Polygon
    # polygon.coordinates is [[[lng, lat], [lng, lat], ...]]
    rings = []
    for ring in polygon.coordinates:
        points = [f"{p[0]} {p[1]}" for p in ring]
        rings.append(f"({','.join(points)})")
    
    wkt_polygon = f"SRID=4326;POLYGON({','.join(rings)})"
    
    query = db.query(Company).filter(
        func.ST_Contains(
            func.ST_GeomFromEWKT(wkt_polygon),
            Company.geom
        )
    )
    
    return query.limit(limit).all()
