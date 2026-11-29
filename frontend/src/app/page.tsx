"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import MapGL, { Marker, NavigationControl, GeolocateControl, MapRef } from "react-map-gl/maplibre";
import useSupercluster from "use-supercluster";
import { Space_Grotesk, Inter, IBM_Plex_Mono } from "next/font/google";
import { Search, MapPin, Building2, Globe, ChevronRight, X, Compass, Layers, Box, Info, AlertTriangle, Navigation, Filter, Check, Download, FileText, FileSpreadsheet } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Hover3DInfo } from "../components/Deck3DOverlay";

const Deck3DOverlay = dynamic(() => import("../components/Deck3DOverlay"), { ssr: false });

const CATEGORY_LABELS: Record<string, string> = {
  "ia-datos": "IA, Datos y Software",
  "automatizacion-robotica": "Automatización y Robótica",
  "automotriz-aeroespacial": "Automotriz y Aeroespacial",
  "electronica": "Electrónica y Embebidos",
  "logistica-retail": "Logística y Retail Tech",
  "fintech-telecom": "FinTech y Telecom",
};

const CATEGORY_COLORS: Record<string, string> = {
  "ia-datos": "#8DB355",
  "automatizacion-robotica": "#FACC15",
  "automotriz-aeroespacial": "#EF4444",
  "electronica": "#10B981",
  "logistica-retail": "#F97316",
  "fintech-telecom": "#D946EF",
};

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS);

const getCategoryLabel = (str: string | undefined) => {
  if (!str) return "Desconocido";
  return CATEGORY_LABELS[str] || str;
};

// Type pairing: a geometric display face for the brand, a clean UI face for
// body copy, and a monospace face reserved for anything numeric — counts,
// sector codes, coordinates, IDs — so data reads as data.
const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display" });
const body = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

const INK = "#101010"; // Soft black
const PANEL = "#181818"; // Slightly lighter for elevated panels
const PANEL_RAISED = "#242424"; // Lighter Gray for active/hover states
const HAIRLINE = "#333333"; // Borders
const TEXT = "#FFFFFF";
const TEXT_MUTED = "#CCCCCC";
const TEXT_FAINT = "#999999";
const BRAND_PRIMARY = "#8DB355"; // Green for primary accents

// Expanded Mexican palette based on base colors: Red, Yellow, Green, White
const MEXICAN_PALETTE = [
  "#D90000", "#FF4D4D", "#E63946", // Reds
  "#FFEA93", "#FFD166", "#F4A261", // Yellows/Oranges
  "#8DB355", "#A8D066", "#2A9D8F", // Greens
  "#FFFFFF", "#E0E0E0", "#A8DADC"  // Whites/Cool tones
];

const getPaletteColor = (str: string | undefined) => {
  if (!str || str === "Desconocido") return "#666666";
  if (CATEGORY_COLORS[str]) return CATEGORY_COLORS[str];
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return MEXICAN_PALETTE[Math.abs(hash) % MEXICAN_PALETTE.length];
};


const SITE_TYPE_LABELS: Record<string, string> = {
  "design_rd": "Centro I+D / Diseño",
  "software_hub": "Hub de Software / Datos",
  "advanced_manufacturing": "Manufactura Avanzada",
  "tech_ops_fulfillment": "Operaciones Tech / Logística",
};

const PROVENANCE_LABELS: Record<string, string> = {
  "reniecyt_inscripcion": "RENIECYT Inscripción",
  "reniecyt_preinscripcion": "RENIECYT Preinscripción",
  "live_website_scraped": "Sitio Web Activo",
  "enterprise_rd_sibling": "Grupo con filial I+D",
  "industrial_or_tech_park": "Parque Industrial / Tech",
  "large_scale_101plus": "101+ Empleados",
  "llm_high_confidence": "Alta Confianza IA",
  "llm_medium_confidence": "Confianza Media IA",
};

function formatProvenanceTag(tag: string): string {
  if (PROVENANCE_LABELS[tag]) return PROVENANCE_LABELS[tag];
  if (tag.startsWith("gazetteer:")) return `Líder Verificado (${tag.split(":")[1]})`;
  if (tag.startsWith("public_ats:")) return `Vacantes ATS (${tag.split(":")[1]})`;
  return tag;
}

function parseWhyIncluded(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface Company {
  denue_id: string;
  name: string;
  legal_name?: string;
  company_size?: string;
  sector_code: string;
  sector_name: string;
  state_name: string;
  mun_name: string;
  latitude: number;
  longitude: number;
  niche?: string;
  site_type?: string;
  tech_relevance?: string;
  confidence_tier?: string;
  why_included?: string;
}

function deg2rad(deg: number) {
  return deg * (Math.PI/180);
}

function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);  
  const dLon = deg2rad(lon2 - lon1); 
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  return R * c; 
}


export default function Home() {

  const mapRef = useRef<MapRef>(null);

  // No onMapClick needed for clusters now, we will handle it directly on the Marker

  const [companies, setCompanies] = useState<Company[]>([]);
  const [availableCities, setAvailableCities] = useState<string[]>([]);

  const [cityFilter, setCityFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [sectorFilter, setSectorFilter] = useState<string[]>([]);
  const [includeExploratory, setIncludeExploratory] = useState(false);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [breakdownTab, setBreakdownTab] = useState<"sectors" | "cities">("sectors");
  const [isLegendOpen, setIsLegendOpen] = useState(true);
  const [is3DMode, setIs3DMode] = useState(false);
  const [hover3D, setHover3D] = useState<Hover3DInfo | null>(null);
  const [isExportarModalOpen, setIsExportarModalOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [selectedCompany, setSeleccionadoCompany] = useState<Company | null>(null);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [userLocation, setUserLocation] = useState<{lat: number, lng: number} | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setIsFilterMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const fetchCities = async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(`/api/cities`);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              setAvailableCities(data);
              return;
            }
          }
        } catch (err) {
          console.error("Failed to fetch cities", err);
        }
        await new Promise((r) => setTimeout(r, 4000));
      }
    };
    fetchCities();
  }, []);

  const fetchCompanies = async (city: string) => {
    setLoading(true);
    setSeleccionadoCompany(null);
    setSectorFilter([]);
    try {
      const url = city
        ? `/api/companies?city=${encodeURIComponent(city)}&limit=50000`
        : `/api/companies?limit=50000`;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              setCompanies(data);
              return;
            }
          }
        } catch (err) {
          console.error("Attempt failed:", err);
        }
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies(cityFilter);
  }, [cityFilter]);

  const filteredCities = availableCities.filter((c) => c.toLowerCase().includes(searchInput.toLowerCase()));

  const matchingCompanies = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (q.length < 2) return [];
    return companies
      .filter((c) => (c.name && c.name.toLowerCase().includes(q)) || (c.legal_name && c.legal_name.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [companies, searchInput]);

  const handleCitySelect = (city: string) => {
    setSearchInput(city);
    setCityFilter(city);
    setIsDropdownOpen(false);
  };

  const handleCompanySelect = useCallback((comp: Company) => {
    setSeleccionadoCompany(comp);
    setIsDropdownOpen(false);
    if (comp.longitude && comp.latitude) {
      mapRef.current?.easeTo({
        center: [Number(comp.longitude), Number(comp.latitude)],
        zoom: 14,
        duration: 600,
      });
    }
  }, []);

  const toggle3DMode = () => {
    const next = !is3DMode;
    setIs3DMode(next);
    setHover3D(null);
    mapRef.current?.easeTo({
      pitch: next ? 52 : 0,
      bearing: next ? -15 : 0,
      duration: 900,
    });
  };

  const visibleCompanies = useMemo(() => {
    return companies.filter((c) => {
      if (!includeExploratory && c.confidence_tier === "tier_2_exploratory") {
        return false;
      }
      if (sectorFilter.length > 0 && (!c.niche || !sectorFilter.includes(c.niche))) {
        return false;
      }
      return true;
    });
  }, [companies, sectorFilter, includeExploratory]);

  // Desglose por sector, derived from whatever's currently loaded — powers both
  // the quick-filter chips and the sector-breakdown widget.
  const sectorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    visibleCompanies.forEach((c) => {
      const sector = c.niche || "Desconocido";
      counts[sector] = (counts[sector] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [visibleCompanies]);

  const points = useMemo(() => {
    return visibleCompanies.filter(c => c.longitude && c.latitude).map(c => ({
      type: "Feature",
      properties: { cluster: false, company: c, niche: c.niche || "Desconocido" },
      geometry: { type: "Point", coordinates: [Number(c.longitude), Number(c.latitude)] }
    }));
  }, [visibleCompanies]);

  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);
  const [zoom, setZoom] = useState(4.5);

  const { clusters, supercluster } = useSupercluster({
    points: points as any,
    bounds: is3DMode ? [-180, -85, 180, 85] : (bounds || [-180, -85, 180, 85]),
    zoom,
    options: { radius: 40, maxZoom: 14, minPoints: 20 }
  });

  const handleExpand3DCluster = useCallback(
    (clusterId: number, lng: number, lat: number) => {
      if (!supercluster) return;
      const expansionZoom = Math.min(supercluster.getClusterExpansionZoom(clusterId), 14);
      mapRef.current?.easeTo({
        center: [lng, lat],
        zoom: expansionZoom,
        pitch: 52,
        bearing: -15,
        duration: 600,
      });
    },
    [supercluster]
  );

  const topSectors = sectorCounts.slice(0, 6);
  const maxSectorCount = topSectors[0]?.[1] ?? 1;

  const topMunicipalities = useMemo(() => {
    const map: Record<string, { label: string; count: number; sumLat: number; sumLng: number; secCounts: Record<string, number> }> = {};
    for (const c of visibleCompanies) {
      if (!c.mun_name || !c.latitude || !c.longitude) continue;
      const key = `${c.mun_name}|${c.state_name || ""}`;
      if (!map[key]) {
        map[key] = { label: c.mun_name, count: 0, sumLat: 0, sumLng: 0, secCounts: {} };
      }
      map[key].count += 1;
      map[key].sumLat += Number(c.latitude);
      map[key].sumLng += Number(c.longitude);
      if (c.niche) {
        map[key].secCounts[c.niche] = (map[key].secCounts[c.niche] || 0) + 1;
      }
    }
    return Object.entries(map)
      .map(([key, val]) => {
        let topSector = "ia-datos";
        let maxS = 0;
        for (const [s, cnt] of Object.entries(val.secCounts)) {
          if (cnt > maxS) {
            maxS = cnt;
            topSector = s;
          }
        }
        return {
          key,
          name: val.label,
          count: val.count,
          lat: val.sumLat / val.count,
          lng: val.sumLng / val.count,
          topSector,
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [visibleCompanies]);

  const maxMunCount = topMunicipalities[0]?.count ?? 1;

  
  const exportCSV = () => {
    const headers = ["Name", "Legal_Name", "Niche", "Size", "Municipality", "State", "Latitude", "Longitude"];
    const rows = visibleCompanies.map(c => [
      `"${(c.name || "").replace(/"/g, '""')}"`,
      `"${(c.legal_name || "").replace(/"/g, '""')}"`,
      `"${getCategoryLabel(c.niche).replace(/"/g, '""')}"`,
      `"${(c.company_size || "").replace(/"/g, '""')}"`,
      `"${(c.mun_name || "").replace(/"/g, '""')}"`,
      `"${(c.state_name || "").replace(/"/g, '""')}"`,
      c.latitude,
      c.longitude
    ].join(","));
    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `TecnoTlalli_Exportar_${cityFilter || "Mexico"}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setIsExportarModalOpen(false);
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("Datos exportados de TecnoTlalli", 14, 20);
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Filtro de Ciudad: ${cityFilter || "Todo México"}`, 14, 28);
    doc.text(`Sectores Activos: ${sectorFilter.length > 0 ? sectorFilter.length + " seleccionados" : "Todos"}`, 14, 34);
    doc.text(`Total de Empresas: ${visibleCompanies.length}`, 14, 40);

    const tableData = visibleCompanies.map(c => [
      c.name || "",
      getCategoryLabel(c.niche),
      c.company_size || "",
      `${c.mun_name || ""}, ${c.state_name || ""}`
    ]);

    autoTable(doc, {
      startY: 45,
      head: [["Nombre", "Categoría", "Tamaño", "Ubicación"]],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [141, 179, 85] }, // Green
      styles: { fontSize: 8 },
    });

    const pageCount = (doc as any).internal.getNumberOfPages();
    for(let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(
        "Reporte generado por TecnoTlalli · Atribución de DENUE incluida",
        doc.internal.pageSize.getWidth() / 2,
        doc.internal.pageSize.getHeight() - 10,
        { align: 'center' }
      );
    }
    
    doc.save(`TecnoTlalli_Exportar_${cityFilter || "Mexico"}.pdf`);
    setIsExportarModalOpen(false);
  };

  const mapStyle = useMemo(
    () => ({
      version: 8 as const,
      sources: {
        stadia_dark: {
          type: "raster" as const,
          tiles: [
            `https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}.png?api_key=${process.env.NEXT_PUBLIC_MAP_API_KEY || ''}`
          ],
          tileSize: 256,
          attribution: '&copy; Stadia Maps, &copy; OpenMapTiles &copy; OpenStreetMap contributors',
          maxzoom: 20,
        },
      },
      layers: [{ id: "stadia-dark", type: "raster" as const, source: "stadia_dark" }],
    }),
    []
  );

  return (
    <div
      className={`${display.variable} ${body.variable} ${mono.variable} flex flex-col h-screen w-full overflow-hidden`}
      style={{ backgroundColor: INK, color: TEXT }}
    >
      {/* TOP BAR */}
      <header
        className="w-full flex-shrink-0 z-20 backdrop-blur-xl"
        style={{ backgroundColor: `${PANEL}CC`, borderBottom: `1px solid ${HAIRLINE}` }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6 px-6 py-3.5 justify-between">
          {/* Brand */}
          <div className="flex items-center space-x-3 flex-shrink-0">
            <img src="/logo_bro.png" alt="TecnoTlalli Icon" className="w-14 h-14 object-contain" />
            <div>
              <h1
                className="text-3xl leading-tight tracking-tight"
                style={{ fontFamily: "var(--font-display)", fontWeight: 600, color: TEXT }}
              >
                TecnoTlalli
              </h1>
              <p className="text-sm hidden sm:block" style={{ color: TEXT_FAINT }}>
                Plataforma de código abierto para mapear la industria sobre inteligencia artificial, robótica, alta ingeniería, y desarrollo tecnológico en México.
              </p>
            </div>
          </div>

          {/* Search and Info */}
          <div className="flex items-center gap-4 flex-1 justify-end min-w-0">
            <div className="relative flex-1 max-w-sm" ref={searchRef}>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: TEXT_FAINT }} />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setIsDropdownOpen(true);
                }}
                onFocus={() => setIsDropdownOpen(true)}
                className="w-full text-sm rounded-sm pl-10 pr-8 py-2.5 outline-none transition-all shadow-sm placeholder:text-current"
                style={{
                  backgroundColor: PANEL_RAISED,
                  border: `1px solid ${HAIRLINE}`,
                  color: TEXT,
                }}
                onFocusCapture={(e) => (e.currentTarget.style.borderColor = BRAND_PRIMARY)}
                onBlurCapture={(e) => (e.currentTarget.style.borderColor = HAIRLINE)}
                placeholder="Buscar ciudad, estado o empresa..."
              />
              {searchInput && (
                <button
                  onClick={() => {
                    setSearchInput("");
                    if (cityFilter) setCityFilter("");
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: TEXT_FAINT }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isDropdownOpen && (filteredCities.length > 0 || matchingCompanies.length > 0) && (
              <ul
                className="absolute z-50 w-full mt-1.5 rounded-sm shadow-2xl max-h-72 overflow-y-auto"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
              >
                {matchingCompanies.map((comp) => (
                  <li
                    key={`comp-${comp.denue_id}`}
                    onClick={() => handleCompanySelect(comp)}
                    className="px-3.5 py-2.5 cursor-pointer flex items-center justify-between text-sm transition-colors"
                    style={{ color: TEXT, borderBottom: `1px solid ${HAIRLINE}` }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = PANEL)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      <Building2 className="w-3.5 h-3.5 flex-shrink-0" style={{ color: getPaletteColor(comp.niche) }} />
                      <span className="truncate">{comp.name}</span>
                    </div>
                    <span className="text-[11px] ml-2 flex-shrink-0" style={{ color: TEXT_FAINT }}>
                      {comp.mun_name}
                    </span>
                  </li>
                ))}
                {filteredCities.map((city) => (
                  <li
                    key={city}
                    onClick={() => handleCitySelect(city)}
                    className="px-3.5 py-2.5 cursor-pointer flex items-center space-x-2 text-sm transition-colors"
                    style={{ color: TEXT, borderBottom: `1px solid ${HAIRLINE}` }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = PANEL)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <MapPin className="w-3.5 h-3.5" style={{ color: BRAND_PRIMARY }} />
                    <span>{city}</span>
                  </li>
                ))}
              </ul>
            )}

            {isDropdownOpen && searchInput && filteredCities.length === 0 && matchingCompanies.length === 0 && (
              <div
                className="absolute z-50 w-full mt-1.5 rounded-sm p-3 text-center text-sm"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, color: TEXT_FAINT }}
              >
                No se encontraron municipios ni empresas.
              </div>
            )}
          </div>
          
          <button
            onClick={toggle3DMode}
            className="flex-shrink-0 flex items-center gap-2 px-3 py-2.5 rounded-sm transition-colors"
            style={{
              backgroundColor: is3DMode ? BRAND_PRIMARY : PANEL_RAISED,
              color: is3DMode ? INK : TEXT_MUTED,
              border: `1px solid ${is3DMode ? BRAND_PRIMARY : HAIRLINE}`,
            }}
            title="Activar o desactivar Vista 3D"
          >
            <div
              className="w-7 h-4 rounded-full relative transition-colors"
              style={{ backgroundColor: is3DMode ? "rgba(0,0,0,0.28)" : HAIRLINE }}
            >
              <div
                className="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform"
                style={{ left: "2px", transform: is3DMode ? "translateX(12px)" : "translateX(0)" }}
              />
            </div>
            <span className="text-xs font-semibold">Vista 3D</span>
          </button>

          <button
            onClick={() => setIsAboutOpen(true)}
            className="flex-shrink-0 flex items-center gap-2 px-3 py-2.5 rounded-sm transition-colors hover:brightness-110"
            style={{
              backgroundColor: PANEL_RAISED,
              color: TEXT_MUTED,
              border: `1px solid ${HAIRLINE}`,
            }}
            title="Conoce el objetivo, fuentes de datos y metodología de TecnoTlalli"
          >
            <Info className="w-4 h-4 flex-shrink-0" style={{ color: BRAND_PRIMARY }} />
            <span className="text-xs font-semibold sm:hidden">Acerca</span>
            <span className="text-xs font-semibold hidden sm:inline">Más Información</span>
          </button>
        </div>

        </div>
      </header>

      {/* MAIN MAP AREA */}
      <main className="flex-1 relative w-full z-0 min-h-0 bg-[#F8FAFC]" style={{ fontFamily: "var(--font-body)" }}>
        <div className="absolute inset-0 z-0">
          <MapGL
            ref={mapRef}
            initialViewState={{ longitude: -102.5528, latitude: 23.6345, zoom: 4.5 }}
            maxPitch={75}
            mapStyle={mapStyle}
            style={{ width: "100%", height: "100%" }}
            onMove={(evt) => {
              const mapB = evt.target.getBounds();
              setBounds([mapB.getWest(), mapB.getSouth(), mapB.getEast(), mapB.getNorth()]);
              setZoom(evt.viewState.zoom);
            }}
            onLoad={(evt) => {
              const mapB = evt.target.getBounds();
              setBounds([mapB.getWest(), mapB.getSouth(), mapB.getEast(), mapB.getNorth()]);
            }}
          >
            {is3DMode && (
              <Deck3DOverlay
                clusters={clusters}
                supercluster={supercluster}
                zoom={zoom}
                selectedId={selectedCompany?.denue_id}
                onSelectCompany={(c) => setSeleccionadoCompany(c)}
                onExpandCluster={handleExpand3DCluster}
                onHoverChange={setHover3D}
              />
            )}
            <NavigationControl position="top-right" />
            <GeolocateControl 
              position="top-right" 
              showAccuracyCircle={false} 
              onGeolocate={(e) => {
                if (e.coords) {
                  setUserLocation({ lat: e.coords.latitude, lng: e.coords.longitude });
                }
              }}
            />



            {!is3DMode && clusters.map((cluster: any) => {
              const [longitude, latitude] = cluster.geometry.coordinates;
              const { cluster: isCluster, point_count: pointCount } = cluster.properties;

              if (isCluster) {
                const size = Math.min(70, 30 + (pointCount / points.length) * 50);
                return (
                  <Marker
                    key={`cluster-${cluster.id}`}
                    latitude={latitude}
                    longitude={longitude}
                    anchor="center"
                    onClick={e => {
                      e.originalEvent.stopPropagation();
                      if (!supercluster) return;
                      const expansionZoom = Math.min(supercluster.getClusterExpansionZoom(cluster.id), 14);
                      mapRef.current?.easeTo({
                        center: [longitude, latitude],
                        zoom: expansionZoom,
                        duration: 500
                      });
                    }}
                  >
                    <div
                      className="flex items-center justify-center rounded-full font-bold cursor-pointer transition-transform hover:scale-110 shadow-md"
                      style={{
                        width: `${size}px`,
                        height: `${size}px`,
                        backgroundColor: pointCount > 500 ? '#DBEAFE' : pointCount > 50 ? '#60A5FA' : '#2563EB',
                        color: pointCount > 50 ? '#09090B' : '#FFFFFF',
                        fontSize: size > 40 ? '14px' : '11px',
                        border: '2px solid #101010'
                      }}
                    >
                      {pointCount}
                    </div>
                  </Marker>
                );
              }

              const company = cluster.properties.company;
              const isSeleccionado = selectedCompany?.denue_id === company.denue_id;
              const isTier2 = company.confidence_tier === "tier_2_exploratory";

              return (
                <Marker
                  key={`company-${company.denue_id}`}
                  latitude={latitude}
                  longitude={longitude}
                  anchor="center"
                  onClick={e => {
                    e.originalEvent.stopPropagation();
                    setSeleccionadoCompany(company);
                  }}
                >
                  <div
                    className="cursor-pointer transition-all duration-300 ease-out rounded-full shadow-sm hover:scale-125"
                    style={{
                      width: isSeleccionado ? 16 : 10,
                      height: isSeleccionado ? 16 : 10,
                      backgroundColor: isSeleccionado ? "#FFFFFF" : getPaletteColor(company.niche),
                      opacity: !isSeleccionado && isTier2 ? 0.38 : 1,
                      border: isSeleccionado
                        ? `2.5px solid ${INK}`
                        : isTier2
                        ? "1px dashed #E4E4E7"
                        : `1.5px solid ${INK}`,
                      boxShadow: isSeleccionado ? "0 0 0 2px #FFFFFF" : undefined,
                    }}
                    title={company.name}
                  />
                </Marker>
              );
            })}
          </MapGL>
        </div>

        {}

        {/* FLOATING 3D HOVER TOOLTIP */}
        {is3DMode && hover3D && (
          <div
            className="pointer-events-none absolute z-30 rounded-sm px-3.5 py-2.5 shadow-2xl backdrop-blur-xl max-w-xs"
            style={{
              left: Math.min(hover3D.x + 14, (typeof window !== "undefined" ? window.innerWidth - 290 : hover3D.x + 14)),
              top: Math.max(12, hover3D.y - 16),
              backgroundColor: `${PANEL}F2`,
              border: `1px solid ${HAIRLINE}`,
            }}
          >
            {hover3D.kind === "cluster" ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: "#60A5FA", fontFamily: "var(--font-mono)" }}>
                    Clúster 3D
                  </span>
                  <span className="text-xs font-semibold" style={{ color: TEXT, fontFamily: "var(--font-mono)" }}>
                    {hover3D.clusterCount} empresas
                  </span>
                </div>
                {hover3D.topVerticals && hover3D.topVerticals.length > 0 && (
                  <div className="flex flex-col gap-1 pt-1 border-t" style={{ borderColor: HAIRLINE }}>
                    {hover3D.topVerticals.map(([vert, cnt]) => (
                      <div key={vert} className="flex items-center justify-between text-[11px] gap-3">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: getPaletteColor(vert) }} />
                          <span className="truncate" style={{ color: TEXT_MUTED }}>{getCategoryLabel(vert)}</span>
                        </div>
                        <span style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>{cnt}</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[10px] pt-0.5" style={{ color: TEXT_FAINT }}>
                  Clic para desglosar clúster
                </p>
              </div>
            ) : hover3D.company ? (
              <div className="space-y-1">
                <p className="text-xs font-semibold leading-snug" style={{ color: TEXT }}>
                  {hover3D.company.name}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span
                    className="px-1.5 py-0.5 rounded-sm text-[10px] font-semibold"
                    style={{ backgroundColor: PANEL_RAISED, color: getPaletteColor(hover3D.company.niche), border: `1px solid ${HAIRLINE}` }}
                  >
                    {getCategoryLabel(hover3D.company.niche)}
                  </span>
                  {hover3D.company.site_type && SITE_TYPE_LABELS[hover3D.company.site_type] && (
                    <span className="text-[10px]" style={{ color: TEXT_MUTED }}>
                      {SITE_TYPE_LABELS[hover3D.company.site_type]}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] pt-0.5" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                  {hover3D.company.company_size && <span>{hover3D.company.company_size}</span>}
                  <span>·</span>
                  <span style={{ color: hover3D.company.confidence_tier === "tier_1_high" ? "#F4F4F5" : "#A1A1AA" }}>
                    {hover3D.company.confidence_tier === "tier_1_high" ? "Tier 1 (Sólido)" : "Tier 2 (Traslúcido)"}
                  </span>
                  {hover3D.company.why_included?.includes("reniecyt_inscripcion") && (
                    <>
                      <span>·</span>
                      <span style={{ color: "#E4E4E7" }}>RENIECYT</span>
                    </>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* VISUAL LEGEND / SIMBOLOGÍA CARD */}
        <div
          className="absolute bottom-6 left-4 sm:left-6 z-20 rounded-sm backdrop-blur-xl transition-all duration-200"
          style={{
            width: isLegendOpen ? "min(352px, calc(100vw - 2rem))" : "auto",
            backgroundColor: `${PANEL}E6`,
            border: `1px solid ${HAIRLINE}`,
          }}
        >
          <button
            onClick={() => setIsLegendOpen(!isLegendOpen)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/5 transition-colors"
            title={isLegendOpen ? "Minimizar simbología" : "Mostrar simbología del mapa"}
          >
            <div className="flex items-center gap-2.5">
              {is3DMode ? (
                <Box className="w-4 h-4 flex-shrink-0" style={{ color: "#E4E4E7" }} />
              ) : (
                <Layers className="w-4 h-4 flex-shrink-0" style={{ color: "#E4E4E7" }} />
              )}
              <span className="text-xs uppercase tracking-wider font-semibold" style={{ color: TEXT, fontFamily: "var(--font-mono)" }}>
                Código de Color de Vista {is3DMode ? "3D" : "2D"}
              </span>
            </div>
            <ChevronRight
              className="w-4 h-4 transition-transform duration-200"
              style={{
                color: TEXT_FAINT,
                transform: isLegendOpen ? "rotate(90deg)" : "rotate(-90deg)",
              }}
            />
          </button>

          {isLegendOpen && (
            <div className="px-4 pb-4 pt-2.5 space-y-3.5 border-t" style={{ borderColor: HAIRLINE }}>
              {/* 1. Cluster Color Scale (Exclusively Blue) */}
              <div>
                <span className="text-[11px] uppercase tracking-wider block mb-2" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                  {is3DMode ? "Torres Agrupadas" : "Clústeres"}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { bg: "#2563EB", fg: "#FFFFFF", label: "< 50" },
                    { bg: "#60A5FA", fg: "#09090B", label: "50–500" },
                    { bg: "#DBEAFE", fg: "#09090B", label: "500+" },
                  ].map((tier) => (
                    <div
                      key={tier.label}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-sm"
                      style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
                    >
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                        style={{ backgroundColor: tier.bg, color: tier.fg, border: "1px solid #101010" }}
                      >
                        #
                      </span>
                      <span className="text-xs font-medium whitespace-nowrap" style={{ color: TEXT_MUTED, fontFamily: "var(--font-mono)" }}>
                        {tier.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Individual Company Verticals (6 Exclusive Non-Blue Chromatic Hues) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] uppercase tracking-wider" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                    Sectores
                  </span>
                  {sectorFilter.length > 0 && (
                    <button
                      onClick={() => setSectorFilter([])}
                      className="text-xs hover:underline"
                      style={{ color: TEXT_MUTED }}
                    >
                      Todas
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {ALL_CATEGORIES.map((cat) => {
                    const isActive = sectorFilter.length === 0 || sectorFilter.includes(cat);
                    return (
                      <button
                        key={cat}
                        onClick={() => {
                          if (sectorFilter.includes(cat)) {
                            setSectorFilter(sectorFilter.filter((s) => s !== cat));
                          } else {
                            setSectorFilter([...sectorFilter, cat]);
                          }
                        }}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-sm text-left transition-all hover:bg-white/5"
                        style={{ opacity: isActive ? 1 : 0.35 }}
                        title="Clic para filtrar esta vertical"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: getPaletteColor(cat), boxShadow: `0 0 6px ${getPaletteColor(cat)}66` }}
                          />
                          <span className="text-[13px] truncate" style={{ color: TEXT_MUTED }}>
                            {getCategoryLabel(cat)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Confidence & 3D Geometry Indicators (Neutral Achromatic Opacity/Form) */}
              <div className="pt-2.5 border-t space-y-2.5" style={{ borderColor: HAIRLINE }}>
                {/* Opacity indicator (applies in both 2D & 3D) */}
                <div className="flex items-center justify-between text-xs" style={{ color: TEXT_MUTED }}>
                  <span style={{ color: TEXT_FAINT }}>Confianza (Opacidad):</span>
                  <div className="flex items-center gap-2.5">
                    <span className="flex items-center gap-1.5" title="Alta Confianza: color sólido al 100%">
                      <span className="w-3 h-3 rounded-xs inline-block" style={{ backgroundColor: "#F4F4F5", border: "1px solid #101010" }} />
                      Tier 1
                    </span>
                    <span className="flex items-center gap-1.5" title="Exploratoria: color traslúcido al 38%">
                      <span className="w-3 h-3 rounded-xs inline-block" style={{ backgroundColor: "rgba(244,244,245,0.2)", border: "1px dashed #A1A1AA" }} />
                      Tier 2
                    </span>
                    <span className="flex items-center gap-1.5" title="Empresa seleccionada actualmente">
                      <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: "#FFFFFF", border: "1.5px solid #101010", boxShadow: "0 0 0 1px #FFFFFF" }} />
                      Activa
                    </span>
                  </div>
                </div>

                {/* Extra 3D visual encoding cues */}
                {is3DMode && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs" style={{ color: TEXT_MUTED }}>
                      <span style={{ color: TEXT_FAINT }}>Altura cilindro:</span>
                      <div className="flex items-end gap-1">
                        <span className="text-[11px] mr-1" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>0–5</span>
                        <span className="w-2 h-2 rounded-t-xs" style={{ backgroundColor: "#D4D4D8" }} />
                        <span className="w-2 h-3 rounded-t-xs" style={{ backgroundColor: "#D4D4D8" }} />
                        <span className="w-2 h-4 rounded-t-xs" style={{ backgroundColor: "#D4D4D8" }} />
                        <span className="w-2 h-5 rounded-t-xs" style={{ backgroundColor: "#D4D4D8" }} />
                        <span className="text-[11px] ml-1" style={{ color: TEXT_MUTED, fontFamily: "var(--font-mono)" }}>251+</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs" style={{ color: TEXT_MUTED }}>
                      <span style={{ color: TEXT_FAINT }}>Halo en piso:</span>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center"
                          style={{ backgroundColor: "rgba(212,212,216,0.16)", border: "1px solid #A1A1AA" }}
                        >
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#E4E4E7" }} />
                        </span>
                        <span className="text-xs">Huella según tipo de sitio</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* SECTOR / MUNICIPALITY BREAKDOWN */}
        {topSectors.length > 0 && !selectedCompany && (
          <div
            className="absolute bottom-14 right-6 z-20 w-[340px] rounded-sm px-5 py-4 backdrop-blur-xl hidden md:block"
            style={{ backgroundColor: `${PANEL}E6`, border: `1px solid ${HAIRLINE}` }}
          >
            <div className="grid grid-cols-2 gap-2 pb-2.5 border-b" style={{ borderColor: HAIRLINE }}>
              <button
                onClick={() => setBreakdownTab("sectors")}
                className="text-xs uppercase tracking-wider font-semibold px-3 py-1.5 rounded-sm transition-colors text-center"
                style={{
                  fontFamily: "var(--font-mono)",
                  backgroundColor: breakdownTab === "sectors" ? PANEL_RAISED : "transparent",
                  color: breakdownTab === "sectors" ? BRAND_PRIMARY : TEXT_FAINT,
                }}
              >
                Sectores
              </button>
              <button
                onClick={() => setBreakdownTab("cities")}
                className="text-xs uppercase tracking-wider font-semibold px-3 py-1.5 rounded-sm transition-colors text-center"
                style={{
                  fontFamily: "var(--font-mono)",
                  backgroundColor: breakdownTab === "cities" ? PANEL_RAISED : "transparent",
                  color: breakdownTab === "cities" ? BRAND_PRIMARY : TEXT_FAINT,
                }}
              >
                Top Municipios
              </button>
            </div>

            {breakdownTab === "sectors" ? (
              <div className="mt-3.5 flex flex-col gap-3">
                {topSectors.map(([sector, count], i) => (
                  <div key={sector}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[13px] font-medium truncate pr-2" style={{ color: TEXT_MUTED }}>
                        {getCategoryLabel(sector)}
                      </span>
                      <span className="text-[13px] flex-shrink-0" style={{ fontFamily: "var(--font-mono)", color: TEXT_FAINT }}>
                        {count}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: HAIRLINE }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(count / maxSectorCount) * 100}%`,
                          backgroundColor: getPaletteColor(sector),
                          opacity: Math.max(1 - (i * 0.15), 0.25),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3.5 flex flex-col gap-3">
                {topMunicipalities.map((mun, i) => (
                  <button
                    key={mun.key}
                    onClick={() => {
                      mapRef.current?.flyTo({
                        center: [mun.lng, mun.lat],
                        zoom: 11.2,
                        pitch: is3DMode ? 52 : 0,
                        bearing: is3DMode ? -15 : 0,
                        duration: 900,
                      });
                    }}
                    className="text-left group transition-opacity hover:opacity-90"
                    title={`Volar a ${mun.name}`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[13px] font-medium truncate pr-2 group-hover:underline" style={{ color: TEXT_MUTED }}>
                        {mun.name}
                      </span>
                      <span className="text-[13px] flex-shrink-0" style={{ fontFamily: "var(--font-mono)", color: TEXT_FAINT }}>
                        {mun.count}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: HAIRLINE }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(mun.count / maxMunCount) * 100}%`,
                          backgroundColor: getPaletteColor(mun.topSector),
                          opacity: Math.max(1 - (i * 0.15), 0.25),
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* DETAILS OVERLAY PANEL */}
        {selectedCompany && (
          <div
            className="absolute top-4 left-4 md:left-auto md:right-4 w-[calc(100%-2rem)] md:w-[500px] rounded-sm z-30 animate-in fade-in slide-in-from-right-8 duration-300 p-5 flex flex-col backdrop-blur-xl"
            style={{ backgroundColor: `${PANEL}E8`, border: `1px solid ${HAIRLINE}` }}
          >
            <button
              onClick={() => setSeleccionadoCompany(null)}
              className="absolute top-4 right-4 transition-colors"
              style={{ color: TEXT_FAINT }}
            >
              <X className="w-4.5 h-4.5" />
            </button>

            <div className="flex items-center space-x-3 mb-3 pr-6">
              <div 
                className="w-10 h-10 rounded-sm flex items-center justify-center flex-shrink-0 shadow-sm"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
              >
                <Building2 className="w-4.5 h-4.5" style={{ color: getPaletteColor(selectedCompany.niche) }} />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-base leading-tight" style={{ color: TEXT }}>
                  {selectedCompany.name}
                </h3>
                {selectedCompany.legal_name && selectedCompany.legal_name !== selectedCompany.name && (
                  <p className="text-xs mt-0.5 truncate" style={{ color: TEXT_FAINT }} title={selectedCompany.legal_name}>
                    {selectedCompany.legal_name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-4">
              {selectedCompany.niche && (
                <span 
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide"
                  style={{ backgroundColor: PANEL_RAISED, color: getPaletteColor(selectedCompany.niche), border: `1px solid ${HAIRLINE}` }}
                >
                  {getCategoryLabel(selectedCompany.niche)}
                </span>
              )}
              {selectedCompany.site_type && SITE_TYPE_LABELS[selectedCompany.site_type] && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px]"
                  style={{ backgroundColor: PANEL_RAISED, color: TEXT, border: `1px solid ${HAIRLINE}` }}
                >
                  {SITE_TYPE_LABELS[selectedCompany.site_type]}
                </span>
              )}
              {selectedCompany.company_size && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px]"
                  style={{ backgroundColor: PANEL_RAISED, color: TEXT_MUTED, border: `1px solid ${HAIRLINE}`, fontFamily: "var(--font-mono)" }}
                >
                  {selectedCompany.company_size}
                </span>
              )}
              {selectedCompany.confidence_tier && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                  style={{
                    backgroundColor: selectedCompany.confidence_tier === "tier_1_high" ? PANEL_RAISED : "transparent",
                    color: selectedCompany.confidence_tier === "tier_1_high" ? "#F4F4F5" : "#A1A1AA",
                    border: selectedCompany.confidence_tier === "tier_1_high" ? "1px solid #71717A" : "1px dashed #71717A",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {selectedCompany.confidence_tier === "tier_1_high" ? "Tier 1 · Alta Confianza" : "Tier 2 · Exploratoria"}
                </span>
              )}
            </div>

            <div className="space-y-4">
              <div className="space-y-2.5 text-sm">
                <div className="flex items-start space-x-2" style={{ color: TEXT_MUTED }}>
                  <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: TEXT_FAINT }} />
                  <span>
                    {selectedCompany.mun_name}, {selectedCompany.state_name}
                  </span>
                </div>

                {userLocation && (
                  <div className="flex items-start space-x-2" style={{ color: TEXT_MUTED }}>
                    <Navigation className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: BRAND_PRIMARY }} />
                    <span style={{ color: TEXT }}>
                      {getDistanceFromLatLonInKm(
                        userLocation.lat, 
                        userLocation.lng, 
                        selectedCompany.latitude, 
                        selectedCompany.longitude
                      ).toFixed(1)} km de distancia
                    </span>
                  </div>
                )}

                <div className="flex items-start space-x-2" style={{ color: TEXT_MUTED }}>
                  <Layers className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: TEXT_FAINT }} />
                  <div className="flex flex-col">
                    <span style={{ color: TEXT, fontFamily: "var(--font-mono)", fontSize: "12px" }}>
                      {selectedCompany.sector_code}
                    </span>
                    <span className="text-xs">{selectedCompany.sector_name}</span>
                  </div>
                </div>
              </div>

              {parseWhyIncluded(selectedCompany.why_included).length > 0 && (
                <div className="pt-1">
                  <span className="text-[10px] uppercase tracking-wider block mb-1.5" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                    Señales de Validación
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {parseWhyIncluded(selectedCompany.why_included).map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-sm text-[11px]"
                        style={{ backgroundColor: PANEL_RAISED, color: TEXT_MUTED, border: `1px solid ${HAIRLINE}` }}
                      >
                        {formatProvenanceTag(tag)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between border-t" style={{ borderColor: HAIRLINE }}>
                <div>
                  <span className="text-[10px] uppercase tracking-wider block" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                    DENUE ID
                  </span>
                  <p className="text-xs" style={{ color: TEXT_MUTED, fontFamily: "var(--font-mono)" }}>
                    {selectedCompany.denue_id}
                  </p>
                </div>
                <a
                  href={`https://github.com/JHermosillaD/TecnoTlalli/issues/new?title=${encodeURIComponent(`[Corrección] ${selectedCompany.name} (${selectedCompany.denue_id})`)}&body=${encodeURIComponent(`**DENUE ID:** ${selectedCompany.denue_id}\n**Nombre:** ${selectedCompany.name}\n**Razón Social:** ${selectedCompany.legal_name || ""}\n**Categoría actual:** ${selectedCompany.niche || ""}\n\n**Cambio sugerido / Motivo:**\n`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs hover:underline"
                  style={{ color: BRAND_PRIMARY }}
                >
                  Reportar error / Sugerir ajuste
                </a>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* BOTTOM BAR */}
      <footer
        className="w-full flex-shrink-0 z-20 backdrop-blur-xl"
        style={{ backgroundColor: `${PANEL}CC`, borderTop: `1px solid ${HAIRLINE}` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between px-6 py-3">
          <div className="flex items-end gap-3">
          {/* Filter Button */}
          <div className="relative flex flex-col" ref={filterRef}>
            <span className="text-[10px] uppercase font-bold tracking-wider mb-1.5" style={{ color: TEXT_FAINT }}>Filtrar Datos</span>
            <button
              onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
              className="flex items-center gap-2 text-xs px-4 py-2 rounded-sm transition-colors shadow-sm"
              style={{
                backgroundColor: sectorFilter.length > 0 ? BRAND_PRIMARY : PANEL_RAISED,
                border: `1px solid ${sectorFilter.length > 0 ? BRAND_PRIMARY : HAIRLINE}`,
                color: sectorFilter.length > 0 ? INK : TEXT_MUTED,
              }}
            >
              <Filter className="w-4 h-4" />
              <span className="font-medium">
                {sectorFilter.length === 0 ? "Todos los Sectores" : `${sectorFilter.length} Sectores`}
              </span>
            </button>

            {/* Popover Menu */}
            {isFilterMenuOpen && (
              <div 
                className="absolute bottom-full left-0 mb-3 w-96 rounded-sm flex flex-col shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200"
                style={{ backgroundColor: `${PANEL}F2`, border: `1px solid ${HAIRLINE}`, backdropFilter: "blur(12px)" }}
              >
                <div className="p-3 border-b flex justify-between items-center" style={{ borderColor: HAIRLINE }}>
                  <h3 className="text-sm font-semibold" style={{ color: TEXT }}>Filtrar por Sector</h3>
                  {sectorFilter.length > 0 && (
                    <button 
                      onClick={() => setSectorFilter([])}
                      className="text-xs hover:underline"
                      style={{ color: BRAND_PRIMARY }}
                    >
                      Borrar todo
                    </button>
                  )}
                </div>
                <div className="p-2 max-h-[60vh] overflow-y-auto flex flex-col gap-1">
                  {ALL_CATEGORIES.map((sector) => {
                    const isSeleccionado = sectorFilter.includes(sector);
                    return (
                      <button
                        key={sector}
                        onClick={() => {
                          if (isSeleccionado) {
                            setSectorFilter(sectorFilter.filter(s => s !== sector));
                          } else {
                            setSectorFilter([...sectorFilter, sector]);
                          }
                        }}
                        className="flex items-center gap-3 px-3 py-2.5 rounded-sm text-left transition-colors hover:bg-white/5"
                        style={{ color: isSeleccionado ? TEXT : TEXT_MUTED }}
                      >
                        <div 
                          className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0 transition-colors"
                          style={{
                            backgroundColor: isSeleccionado ? BRAND_PRIMARY : 'transparent',
                            border: `1px solid ${isSeleccionado ? BRAND_PRIMARY : HAIRLINE}`
                          }}
                        >
                          {isSeleccionado && <Check className="w-3 h-3 text-white" />}
                        </div>
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: getPaletteColor(sector) }} />
                        <span className="text-xs truncate" title={getCategoryLabel(sector)}>{getCategoryLabel(sector)}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="p-2 border-t" style={{ borderColor: HAIRLINE }}>
                  <button
                    onClick={() => setIncludeExploratory(!includeExploratory)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-sm text-left transition-colors hover:bg-white/5"
                    style={{ color: includeExploratory ? TEXT : TEXT_MUTED }}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs font-medium">Mostrar Tier 2 (Exploratorias)</span>
                      <span className="text-[10px]" style={{ color: TEXT_FAINT }}>Empresas con 1 sola señal censal sin sitio web activo</span>
                    </div>
                    <div
                      className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0 transition-colors"
                      style={{
                        backgroundColor: includeExploratory ? "#F4F4F5" : "transparent",
                        border: includeExploratory ? "1px solid #F4F4F5" : "1px dashed #A1A1AA",
                      }}
                    >
                      {includeExploratory && <Check className="w-3 h-3 text-black" />}
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
          {/* Exportar Button */}
          <div className="flex flex-col ml-3">
            <span className="text-[10px] uppercase font-bold tracking-wider mb-1.5" style={{ color: TEXT_FAINT }}>Exportar</span>
            <button
              onClick={() => setIsExportarModalOpen(true)}
              className="flex items-center gap-2 text-xs px-4 py-2 rounded-sm transition-colors shadow-sm"
              style={{ backgroundColor: BRAND_PRIMARY, border: `1px solid ${BRAND_PRIMARY}`, color: INK }}
            >
              <Download className="w-4 h-4" />
              <span className="font-semibold hidden sm:block">Descargar</span>
            </button>
          </div>
          </div>

          {/* FOOTNOTE (Centered in Footer) */}
          <div className="hidden xl:flex flex-1 items-center justify-center px-4">
            <p className="text-sm tracking-wide text-center" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
              "Explora el panorama de la industria tecnológica en México" &mdash; <a href="https://github.com/JHermosillaD" target="_blank" rel="noreferrer" className="hover:underline transition-colors" style={{ color: BRAND_PRIMARY }}>JHermosillaD</a>
            </p>
          </div>

          {/* Status */}
          <div
            className="flex-shrink-0 flex items-center gap-3 px-4 py-2 rounded-sm"
            style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
          >
            <div className="flex items-center space-x-2">
              <div
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: BRAND_PRIMARY, animation: loading ? "pulse 1s ease-in-out infinite" : "none" }}
              />
              <span
                className="text-xs uppercase tracking-wider font-semibold"
                style={{ color: BRAND_PRIMARY, fontFamily: "var(--font-mono)" }}
              >
                {loading ? "Cargando" : "Listo"}
              </span>
            </div>
            <div className="w-px h-4" style={{ backgroundColor: HAIRLINE }} />
            <div className="text-sm font-medium whitespace-nowrap" style={{ color: TEXT, fontFamily: "var(--font-mono)" }}>
              {visibleCompanies.length}
              <span className="ml-1.5 text-xs font-normal" style={{ color: TEXT_MUTED, fontFamily: "var(--font-body)" }}>
                empresas
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* EXPORT MODAL OVERLAY */}
      {isExportarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div 
            className="relative w-full max-w-lg rounded-sm flex flex-col animate-in fade-in zoom-in-95 duration-200"
            style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, boxShadow: `0 25px 50px -12px rgba(0,0,0,0.5)` }}
          >
            <div className="flex items-center justify-between p-5 border-b" style={{ borderColor: HAIRLINE }}>
              <h2 className="text-lg font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-display)", color: TEXT }}>
                <Download className="w-5 h-5" style={{ color: BRAND_PRIMARY }} />
                Exportar Datos
              </h2>
              <button onClick={() => setIsExportarModalOpen(false)} className="p-1 rounded-sm transition-colors hover:bg-white/10" style={{ color: TEXT_FAINT }}>
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6">
              <div className="mb-6">
                <span className="text-xs uppercase tracking-wider block mb-2" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                  Selección Actual
                </span>
                <div className="flex flex-col gap-1 text-sm">
                  <div className="flex items-center gap-2">
                    <span style={{ color: TEXT_MUTED }}>Ciudad:</span>
                    <span style={{ color: TEXT }}>{cityFilter}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span style={{ color: TEXT_MUTED }}>Sectores:</span>
                    <span style={{ color: TEXT }}>{sectorFilter.length > 0 ? `${sectorFilter.length} seleccionados` : "Todos los sectores"}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span style={{ color: TEXT_MUTED }}>Total de Empresas:</span>
                    <span style={{ color: BRAND_PRIMARY, fontFamily: "var(--font-mono)" }}>{visibleCompanies.length}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={exportCSV}
                  className="flex flex-col items-center justify-center gap-3 p-4 rounded-sm transition-colors border hover:bg-white/5"
                  style={{ borderColor: HAIRLINE, color: TEXT }}
                >
                  <FileSpreadsheet className="w-8 h-8" style={{ color: BRAND_PRIMARY }} />
                  <span className="text-sm font-medium">Descargar CSV</span>
                  <span className="text-xs text-center" style={{ color: TEXT_FAINT }}>Datos sin procesar para Excel o análisis</span>
                </button>
                
                <button
                  onClick={exportPDF}
                  className="flex flex-col items-center justify-center gap-3 p-4 rounded-sm transition-colors border hover:bg-white/5"
                  style={{ borderColor: HAIRLINE, color: TEXT }}
                >
                  <FileText className="w-8 h-8" style={{ color: BRAND_PRIMARY }} />
                  <span className="text-sm font-medium">Descargar PDF</span>
                  <span className="text-xs text-center" style={{ color: TEXT_FAINT }}>Reporte con marca y resumen</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABOUT MODAL OVERLAY */}
      {isAboutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div 
            className="relative w-full max-w-3xl rounded-sm flex flex-col max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200"
            style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, boxShadow: `0 25px 50px -12px rgba(0,0,0,0.5)` }}
          >
            <div className="sticky top-0 flex items-center justify-between p-5 border-b backdrop-blur-xl z-10" style={{ borderColor: HAIRLINE, backgroundColor: `${PANEL}E8` }}>
              <h2 className="text-lg font-semibold flex items-center gap-2" style={{ fontFamily: "var(--font-display)", color: TEXT }}>
                <img src="/logo_bro.png" alt="TecnoTlalli" className="w-10 h-10 object-contain" />
                  TecnoTlalli
              </h2>
              <button onClick={() => setIsAboutOpen(false)} className="p-1 rounded-sm transition-colors hover:bg-white/10" style={{ color: TEXT_FAINT }}>
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 space-y-6 text-sm leading-relaxed" style={{ color: TEXT_MUTED }}>
              <section>
                <h3 className="text-base font-medium mb-2" style={{ color: TEXT }}>Objetivo</h3>
                <p>
                  En náhuatl, "Tlalli" se traduce como "tierra", <strong style={{ color: TEXT }}>TecnoTlalli</strong> representa la tierra de la tecnología. La plataforma busca mapear con datos abiertos y verificables dónde ocurre la inteligencia artificial, ingeniería avanzada, robótica, electrónica, y desarrollo tecnológico en la industria privada de México.
                </p>
                <a 
                  href="https://github.com/jhermosillad/TecnoTlalli" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-2 mt-3 px-4 py-2 rounded-sm font-medium transition-colors"
                  style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, color: TEXT }}
                >
                  <Globe className="w-4 h-4" />
                  <span>Ver en GitHub</span>
                </a>
              </section>

              <section>
                <h3 className="text-base font-medium mb-2" style={{ color: TEXT }}>Metodología</h3>
                <p>
                  Los datos base provienen del <strong style={{ color: TEXT }}>DENUE</strong> (<strong style={{ color: TEXT }}>INEGI</strong>: <code style={{ color: TEXT }}>31-33</code>, <code style={{ color: TEXT }}>43</code>, <code style={{ color: TEXT }}>48-49</code>, <code style={{ color: TEXT }}>51</code>, <code style={{ color: TEXT }}>52</code>, <code style={{ color: TEXT }}>54</code> y <code style={{ color: TEXT }}>55</code>) cruzados con el padrón de empresas privadas del <strong style={{ color: TEXT }}>RENIECYT</strong> (<strong style={{ color: TEXT }}>SECIHTI</strong>, marzo 2024).
                </p>
                <p className="mt-2">
                  El pipeline agrupa empresas mediante <code style={{ color: TEXT }}>CLEE</code>, descartando centros comerciales y demás sucursales operativas, extrae metadatos de portadas web y clasifica cada establecimiento mediante un modelo de lenguaje (<code style={{ color: TEXT }}>Qwen3-8B</code>) con medidas para mitigar las alucinaciones y establecer niveles de confianza (<strong style={{ color: TEXT }}>Tier 1 Alta Confianza</strong> visible por defecto y <strong style={{ color: TEXT }}>Tier 2 Exploratoria</strong> opcional).
                </p>
              </section>

              <section>
                <h3 className="text-base font-medium mb-2" style={{ color: TEXT }}>Limitaciones Metodológicas</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-xs" style={{ color: TEXT_MUTED }}>
                  <li><strong style={{ color: TEXT }}>Clasificación automatizada:</strong> No se emplea auditoría manual.</li>
                  <li><strong style={{ color: TEXT }}>Trabajo remoto:</strong> El DENUE mide personal físico en sitio, equipos remotos pequeños (0-5 personas) pueden no aparecer salvo que cuenten con registro RENIECYT.</li>
                  <li><strong style={{ color: TEXT }}>Tope censal:</strong> El INEGI agrupa en un mismo estrato plantas de 300 personas y campus de 5,000 personas.</li>
                  <li><strong style={{ color: TEXT }}>Desfase temporal:</strong> Sólo se consideraron cortes recientes del DENUE y el corte de marzo de 2024 del RENIECYT.</li>
                </ul>
              </section>

              <section className="p-4 rounded-sm space-y-3" style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}>
                <div className="flex items-center space-x-2" style={{ color: BRAND_PRIMARY }}>
                  <AlertTriangle className="w-5 h-5" />
                  <h3 className="font-semibold tracking-wide">AVISO LEGAL</h3>
                </div>
                <p style={{ color: TEXT_MUTED }}>
                  Este proyecto es completamente independiente y de código abierto. No está afiliado, respaldado ni relacionado con el Gobierno de México o el INEGI.
                </p>
                <p style={{ color: TEXT_MUTED }}>
                  TecnoTlalli es una iniciativa independiente sin fines de lucro. No está financiada por ninguna organización y no genera ingresos monetarios de esta plataforma ni de sus datos.
                </p>
              </section>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.35; }
        }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${HAIRLINE}; border-radius: 3px; }
      `}</style>
    </div>
  );
}

