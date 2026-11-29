from sqlalchemy import Column, String, Float, DateTime
from geoalchemy2 import Geometry
from .database import Base

class Company(Base):
    __tablename__ = "companies"

    denue_id = Column(String, primary_key=True, index=True)
    name = Column(String)
    legal_name = Column(String)
    sector_code = Column(String)
    sector_name = Column(String)
    company_size = Column(String)
    street_type = Column(String)
    street_name = Column(String)
    ext_number = Column(String)
    int_number = Column(String)
    neighborhood = Column(String)
    zip_code = Column(String)
    state_code = Column(String)
    state_name = Column(String)
    mun_code = Column(String)
    mun_name = Column(String)
    loc_code = Column(String)
    loc_name = Column(String)
    latitude = Column(Float)
    longitude = Column(Float)
    
    geom = Column(Geometry('POINT', srid=4326))
    
    # Enrichment columns (V4)
    niche = Column(String)
    confidence_score = Column(Float)
    site_type = Column(String)
    tech_relevance = Column(String)
    confidence_tier = Column(String)
    why_included = Column(String)
