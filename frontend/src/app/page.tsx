"use client";

import Image from "next/image";
import { useState, useEffect, useRef, useMemo } from "react";
import MapGL, { Marker, NavigationControl, GeolocateControl, MapRef } from "react-map-gl/maplibre";
import useSupercluster from "use-supercluster";
import { Space_Grotesk, Inter, IBM_Plex_Mono } from "next/font/google";
import { Search, MapPin, Building2, Globe, ChevronRight, X, Compass, Layers, Info, AlertTriangle, Navigation, Filter, Check, Download, FileText, FileSpreadsheet } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const ALL_CATEGORIES = [
  "Software B2B y SaaS",
  "Desarrollo de Software a la Medida",
  "Desarrollo Web y Móvil",
  "Ciberseguridad",
  "Infraestructura Cloud y DevOps",
  "Ciencia de Datos",
  "Consultoría y Soporte TI",
  "Hardware e Internet de las Cosas (IoT)",
  "Tecnología Financiera (FinTech)",
  "Educación Tecnológica (EdTech)",
  "Tecnología en Salud (HealthTech)",
  "Comercio Electrónico (E-commerce)",
  "Automatización Industrial y Robótica",
  "Cripto y Blockchain",
  "Tecnología Legal (LegalTech)",
  "Tecnología Gubernamental (GovTech)",
  "AgriTech"
];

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
  if (!str || str === "Desconocido") return "#666666"; // Distinct gray for unknown sectors so they don't dominate with red
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return MEXICAN_PALETTE[Math.abs(hash) % MEXICAN_PALETTE.length];
};


interface Company {
  denue_id: string;
  name: string;
  sector_code: string;
  sector_name: string;
  state_name: string;
  mun_name: string;
  latitude: number;
  longitude: number;
  niche?: string;
  ai_summary?: string;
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


function computeConvexHull(points: {latitude: number, longitude: number}[]) {
  const uniquePts: any[] = [];
  const seen = new Set();
  for (const p of points) {
    const key = `${p.longitude},${p.latitude}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniquePts.push(p);
    }
  }

  const generateDiamond = () => {
    const cLat = points.reduce((sum, p) => sum + p.latitude, 0) / points.length;
    const cLng = points.reduce((sum, p) => sum + p.longitude, 0) / points.length;
    const offset = 0.005; 
    return [
      [cLng, cLat + offset],
      [cLng + offset, cLat],
      [cLng, cLat - offset],
      [cLng - offset, cLat],
      [cLng, cLat + offset]
    ];
  };

  if (uniquePts.length < 3) return generateDiamond();

  const pts = [...uniquePts].sort((a, b) => a.longitude === b.longitude ? a.latitude - b.latitude : a.longitude - b.longitude);
  
  const cross = (o: any, a: any, b: any) => {
    return (a.longitude - o.longitude) * (b.latitude - o.latitude) - (a.latitude - o.latitude) * (b.longitude - o.longitude);
  };

  const lower = [];
  for (let i = 0; i < pts.length; i++) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) {
      lower.pop();
    }
    lower.push(pts[i]);
  }

  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) {
      upper.pop();
    }
    upper.push(pts[i]);
  }

  upper.pop();
  lower.pop();
  const hull = lower.concat(upper).map((p: any) => [p.longitude, p.latitude]);
  
  if (hull.length < 3) return generateDiamond();
  
  function closeRing(points: number[][]): number[][] {
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      return [...points, first];
    }
    return points;
  }
  
  const closedHull = closeRing(hull);
  if (closedHull.length < 4) return generateDiamond();
  return closedHull;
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
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const [isCorridorLayerActive, setIsCorridorLayerActive] = useState(false);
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
      try {
        const res = await fetch(`/api/cities`);
        if (res.ok) setAvailableCities(await res.json());
      } catch (err) {
        console.error("Failed to fetch cities", err);
      }
    };
    fetchCities();
  }, []);

  const fetchCompanies = async (city: string) => {
    setLoading(true);
    setSeleccionadoCompany(null);
    setSectorFilter([]);
    try {
      const url = city ? `/api/companies?city=${city}&limit=50000` : `/api/companies?limit=50000`;
      const res = await fetch(url);
      setCompanies(await res.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies(cityFilter);
  }, [cityFilter]);

  const filteredCities = availableCities.filter((c) => c.toLowerCase().includes(searchInput.toLowerCase()));

  const handleCitySelect = (city: string) => {
    setSearchInput(city);
    setCityFilter(city);
    setIsDropdownOpen(false);
  };

  const visibleCompanies = useMemo(
    () => (sectorFilter.length > 0 ? companies.filter((c) => c.niche && sectorFilter.includes(c.niche)) : companies),
    [companies, sectorFilter]
  );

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
    bounds: bounds || [-180, -85, 180, 85],
    zoom,
    options: { radius: 40, maxZoom: 14, minPoints: 20 }
  });

  const topSectors = sectorCounts.slice(0, 6);
  const maxSectorCount = topSectors[0]?.[1] ?? 1;

  interface CorridorCluster {
    id: string;
    centroid: [number, number];
    name: string;
    count: number;
    polygon: number[][];
    topSector?: string;
  }

  const corridors = useMemo(() => {
    if (!isCorridorLayerActive || visibleCompanies.length === 0) return [];
    
    // Grid binning: ~5.5km
    const GRID_SIZE = 0.05; 
    const bins: Record<string, typeof visibleCompanies> = {};
    
    visibleCompanies.forEach(c => {
      const gridLat = Math.round(c.latitude / GRID_SIZE) * GRID_SIZE;
      const gridLng = Math.round(c.longitude / GRID_SIZE) * GRID_SIZE;
      const key = `${gridLat.toFixed(3)},${gridLng.toFixed(3)}`;
      if (!bins[key]) bins[key] = [];
      bins[key].push(c);
    });

    const clusters: CorridorCluster[] = [];
    
    Object.entries(bins).forEach(([key, comps]) => {
      if (comps.length >= 10) {
        const avgLat = comps.reduce((sum, c) => sum + c.latitude, 0) / comps.length;
        const avgLng = comps.reduce((sum, c) => sum + c.longitude, 0) / comps.length;
        
        const munCounts: Record<string, number> = {};
        comps.forEach(c => {
          if (c.mun_name) {
            munCounts[c.mun_name] = (munCounts[c.mun_name] || 0) + 1;
          }
        });
        let topMun = "Tech";
        let maxMun = 0;
        Object.entries(munCounts).forEach(([m, cnt]) => {
          if (cnt > maxMun) { maxMun = cnt; topMun = m; }
        });
        
        const secCounts: Record<string, number> = {};
        comps.forEach(c => {
          if (c.niche) secCounts[c.niche] = (secCounts[c.niche] || 0) + 1;
        });
        let topSec = "";
        let maxSec = 0;
        Object.entries(secCounts).forEach(([s, cnt]) => {
          if (cnt > maxSec) { maxSec = cnt; topSec = s; }
        });
        
        clusters.push({
          id: key,
          centroid: [avgLat, avgLng],
          name: `${topMun} Hub`,
          count: comps.length,
          polygon: computeConvexHull(comps),
          topSector: topSec
        });
      }
    });

    return clusters.sort((a, b) => b.count - a.count);
  }, [visibleCompanies, isCorridorLayerActive]);

  
  const exportCSV = () => {
    const headers = ["Name", "Niche", "Municipality", "State", "Latitude", "Longitude"];
    const rows = visibleCompanies.map(c => [
      `"${(c.name || "").replace(/"/g, '""')}"`,
      `"${(c.niche || "").replace(/"/g, '""')}"`,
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
    link.download = `TecnoTlalli_Exportar_${cityFilter}.csv`;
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
    doc.text(`Filtro de Ciudad: ${cityFilter}`, 14, 28);
    doc.text(`Sectores Activos: ${sectorFilter.length > 0 ? sectorFilter.length + " seleccionados" : "Todos"}`, 14, 34);
    doc.text(`Total de Empresas: ${visibleCompanies.length}`, 14, 40);

    const tableData = visibleCompanies.map(c => [
      c.name || "",
      c.niche || "",
      c.mun_name || ""
    ]);

    autoTable(doc, {
      startY: 45,
      head: [["Nombre", "Nicho", "Municipio"]],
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
    
    doc.save(`TecnoTlalli_Exportar_${cityFilter}.pdf`);
    setIsExportarModalOpen(false);
  };

  const mapStyle = {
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
  };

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
            <img src="/logo.svg" alt="TecnoTlalli Icon" className="w-14 h-14 object-contain" />
            <div>
              <h1
                className="text-3xl leading-tight tracking-tight"
                style={{ fontFamily: "var(--font-display)", fontWeight: 600, color: TEXT }}
              >
                TecnoTlalli
              </h1>
              <p className="text-sm hidden sm:block" style={{ color: TEXT_FAINT }}>
                Un proyecto de código abierto que busca mapear el panorama tecnológico en México usando datos oficiales del INEGI.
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
                  onClick={() => setSearchInput("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: TEXT_FAINT }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isDropdownOpen && filteredCities.length > 0 && (
              <ul
                className="absolute z-50 w-full mt-1.5 rounded-sm shadow-2xl max-h-60 overflow-y-auto"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
              >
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

            {isDropdownOpen && searchInput && filteredCities.length === 0 && (
              <div
                className="absolute z-50 w-full mt-1.5 rounded-sm p-3 text-center text-sm"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, color: TEXT_FAINT }}
              >
                No se encontraron municipios.
              </div>
            )}
          </div>
          
          <div className="flex flex-col items-center sm:items-start hidden sm:flex">
            <span className="text-[10px] uppercase font-bold tracking-wider mb-1" style={{ color: TEXT_FAINT }}>Activar Capa</span>
            <button
              onClick={() => setIsCorridorLayerActive(!isCorridorLayerActive)}
              className="flex-shrink-0 flex items-center gap-2 px-3 py-2 rounded-sm transition-colors"
              style={{
                backgroundColor: isCorridorLayerActive ? BRAND_PRIMARY : PANEL_RAISED,
                color: isCorridorLayerActive ? INK : TEXT_MUTED,
                border: `1px solid ${isCorridorLayerActive ? BRAND_PRIMARY : HAIRLINE}`
              }}
              title="Alternar Clusters Tecnológicos"
            >
              <div 
                className="w-7 h-4 rounded-full relative transition-colors"
                style={{ backgroundColor: isCorridorLayerActive ? BRAND_PRIMARY : HAIRLINE }}
              >
                <div 
                  className="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform"
                  style={{ left: "2px", transform: isCorridorLayerActive ? "translateX(12px)" : "translateX(0)" }}
                />
              </div>
              <span className="text-xs font-semibold">Ver Clusters Tecnológicos</span>
            </button>
          </div>
          
          <button
            onClick={() => setIsAboutOpen(true)}
            className="flex-shrink-0 p-2 rounded-sm transition-colors hover:bg-white/10"
            style={{ color: TEXT_MUTED }}
            title="Acerca de TecnoTlalli"
          >
            <Info className="w-5 h-5" />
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



            {isCorridorLayerActive && corridors.map((cluster) => (
              <Marker
                key={cluster.id}
                latitude={cluster.centroid[0]}
                longitude={cluster.centroid[1]}
                anchor="center"
              >
                <div className="relative flex items-center justify-center cursor-default pointer-events-none">
                  {/* Dynamic CSS Glow */}
                  <div 
                    className="absolute rounded-full pointer-events-none"
                    style={{
                      width: Math.min(600, 100 + (cluster.count * 8)) + 'px',
                      height: Math.min(600, 100 + (cluster.count * 8)) + 'px',
                      backgroundColor: getPaletteColor(cluster.topSector),
                      opacity: Math.min(0.35, 0.15 + (cluster.count / 150)),
                      filter: 'blur(25px)'
                    }}
                  />
                  <div 
                    className="relative z-10 px-3 py-1.5 rounded-full flex items-center space-x-2 shadow-xl backdrop-blur-md"
                    style={{ backgroundColor: `${PANEL}E8`, border: `1px solid ${HAIRLINE}` }}
                  >
                    <Layers className="w-3.5 h-3.5" style={{ color: getPaletteColor(cluster.topSector) }} />
                    <span className="text-[11px] font-medium whitespace-nowrap" style={{ color: TEXT }}>
                      {cluster.name} <span style={{ color: TEXT_FAINT }}>({cluster.count})</span>
                    </span>
                  </div>
                </div>
              </Marker>
            ))}

            {clusters.map((cluster: any) => {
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
                      className="flex items-center justify-center rounded-full text-white font-bold cursor-pointer transition-transform hover:scale-110 shadow-md"
                      style={{
                        width: `${size}px`,
                        height: `${size}px`,
                        backgroundColor: pointCount > 500 ? '#f28cb1' : pointCount > 50 ? '#f1f075' : '#8DB355',
                        color: '#000000',
                        fontSize: size > 40 ? '14px' : '11px',
                        border: '2px solid #000000'
                      }}
                    >
                      {pointCount}
                    </div>
                  </Marker>
                );
              }

              const company = cluster.properties.company;
              const isSeleccionado = selectedCompany?.denue_id === company.denue_id;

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
                      backgroundColor: isSeleccionado ? "#000000" : getPaletteColor(company.niche),
                      border: `1.5px solid ${INK}`,
                    }}
                    title={company.name}
                  />
                </Marker>
              );
            })}
          </MapGL>
        </div>

        {}

        {/* LEYENDA */}
        <div
          className="absolute bottom-6 left-6 z-20 rounded-sm px-3.5 py-3 backdrop-blur-xl hidden sm:block"
          style={{ backgroundColor: `${PANEL}D9`, border: `1px solid ${HAIRLINE}` }}
        >
          <div className="flex items-center gap-1.5 mb-2">
            <Layers className="w-3 h-3" style={{ color: TEXT_FAINT }} />
            <span className="text-[10px] uppercase tracking-wider" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
              Etiquetas
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs" style={{ color: TEXT_MUTED }}>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: BRAND_PRIMARY }} />
              Empresas
            </div>
            <div className="flex items-center gap-2 text-xs" style={{ color: TEXT_MUTED }}>
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: "#000000", border: `1px solid ${INK}` }} />
              Selección
            </div>
          </div>
        </div>

        {/* SECTOR BREAKDOWN */}
        {topSectors.length > 0 && !selectedCompany && (
          <div
            className="absolute bottom-14 right-6 z-20 w-64 rounded-sm px-4 py-3.5 backdrop-blur-xl hidden md:block"
            style={{ backgroundColor: `${PANEL}D9`, border: `1px solid ${HAIRLINE}` }}
          >
            <span className="text-[10px] uppercase tracking-wider" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
              Desglose por sector
            </span>
            <div className="mt-2.5 flex flex-col gap-2">
              {topSectors.map(([sector, count], i) => (
                <div key={sector}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs truncate pr-2" style={{ color: TEXT_MUTED }}>
                      {sector}
                    </span>
                    <span className="text-xs flex-shrink-0" style={{ fontFamily: "var(--font-mono)", color: TEXT_FAINT }}>
                      {count}
                    </span>
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: HAIRLINE }}>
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
          </div>
        )}

        {/* CORRIDOR RANKED PANEL */}
        {isCorridorLayerActive && corridors.length > 0 && !selectedCompany && (
          <div
            className="absolute top-24 right-6 z-20 w-64 rounded-sm px-4 py-3.5 backdrop-blur-xl hidden md:block animate-in fade-in slide-in-from-right-4 duration-300"
            style={{ backgroundColor: `${PANEL}D9`, border: `1px solid ${HAIRLINE}` }}
          >
            <span className="text-[10px] uppercase tracking-wider" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
              Corredores Tecnológicos Detectados
            </span>
            <div className="mt-2.5 flex flex-col gap-2 max-h-60 overflow-y-auto">
              {corridors.slice(0, 8).map((cluster, i) => (
                <div key={cluster.id}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs truncate pr-2" style={{ color: TEXT_MUTED }}>
                      {cluster.name}
                    </span>
                    <span className="text-xs flex-shrink-0" style={{ fontFamily: "var(--font-mono)", color: TEXT_FAINT }}>
                      {cluster.count}
                    </span>
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: HAIRLINE }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(cluster.count / (corridors[0]?.count || 1)) * 100}%`,
                        backgroundColor: getPaletteColor(cluster.topSector),
                        opacity: Math.max(1 - (i * 0.15), 0.25),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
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

            <div className="flex items-center space-x-3 mb-4 pr-6">
              <div 
                className="w-10 h-10 rounded-sm flex items-center justify-center flex-shrink-0 shadow-sm"
                style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}
              >
                <Building2 className="w-4.5 h-4.5" style={{ color: BRAND_PRIMARY }} />
              </div>
              <h3 className="font-semibold text-base leading-tight" style={{ color: TEXT }}>
                {selectedCompany.name}
              </h3>
            </div>

            {selectedCompany.niche && (
              <div className="mb-4">
                  <span 
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide truncate max-w-[200px]"
                    style={{ backgroundColor: PANEL_RAISED, color: BRAND_PRIMARY, border: `1px solid ${HAIRLINE}` }}
                  >
                  {selectedCompany.niche}
                </span>
              </div>
            )}

            <div className="space-y-4">
              {selectedCompany.ai_summary && (
                <div className="p-3 rounded-sm" style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}>
                  <p className="text-sm leading-relaxed italic" style={{ color: TEXT_MUTED }}>
                    &ldquo;{selectedCompany.ai_summary}&rdquo;
                  </p>
                </div>
              )}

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

              <div className="pt-1">
                <span className="text-[10px] uppercase tracking-wider block mb-1" style={{ color: TEXT_FAINT, fontFamily: "var(--font-mono)" }}>
                  DENUE ID
                </span>
                <p className="text-xs" style={{ color: TEXT_MUTED, fontFamily: "var(--font-mono)" }}>
                  {selectedCompany.denue_id}
                </p>
              </div>
            </div>

            <button
              className="mt-5 w-full py-2.5 rounded-sm text-sm font-medium transition-colors flex items-center justify-center space-x-2 group"
              style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}`, color: TEXT }}
            >
              <span>Ver perfil completo</span>
              <ChevronRight className="w-4 h-4 transition-colors" style={{ color: TEXT_FAINT }} />
            </button>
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
                        <span className="text-xs truncate" title={sector}>{sector}</span>
                      </button>
                    );
                  })}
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
              "Observa cómo se ve realmente la industria tecnológica en México" &mdash; <a href="https://github.com/JHermosillaD" target="_blank" rel="noreferrer" className="hover:underline transition-colors" style={{ color: BRAND_PRIMARY }}>JHermosillaD</a>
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
                <img src="/logo.svg" alt="TecnoTlalli" className="w-10 h-10 object-contain" />
                Acerca de TecnoTlalli
              </h2>
              <button onClick={() => setIsAboutOpen(false)} className="p-1 rounded-sm transition-colors hover:bg-white/10" style={{ color: TEXT_FAINT }}>
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 space-y-6 text-sm leading-relaxed" style={{ color: TEXT_MUTED }}>
              <section>
                <h3 className="text-base font-medium mb-2" style={{ color: TEXT }}>Objetivo</h3>
                <p>
                  En náhuatl, "Tlalli" se traduce como "tierra", TecnoTlalli entonces representa la tierra de la tecnología. El nombre refleja la intención del proyecto de explorar el panorama tecnológico mexicano con datos reales y verificables, en lugar de en percepciones o narrativas subjetivas.  
                  TecnoTlalli es un proyecto de mapeo de código abierto que busca poner al alcance de todos una visualización clara del panorama tecnológico actual de México. Filtrando los datos oficiales, el proyecto identifica dónde están ocurriendo realmente las actividades de desarrollo tecnológico en el país y qué tipo de empresas están involucradas.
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
                  Los datos provienen del <strong style={{ color: TEXT }}>DENUE</strong> (Directorio Estadístico Nacional de Unidades Económicas), proveniente del <strong style={{ color: TEXT }}>INEGI</strong> (Instituto Nacional de Estadística y Geografía). 
                  Sin embargo, el INEGI clasifica las actividades económicas mediante códigos SCIAN, un esquema que termina agrupando empresas tecnológicas junto con servicios tradicionales muy distintos, como despachos contables, servicios fotográficos, o veterinarias, bajo las mismas categorías.
                </p>
                <p className="mt-2">
                  TecnoTlalli aplica heurísticas de Procesamiento de Lenguaje Natural (NLP) para limpiar, clasificar y resumir automáticamente miles de registros, separando el panorama tecnológico real del ruido o información no relevante.
                </p>
              </section>

              <section className="p-4 rounded-sm space-y-3" style={{ backgroundColor: PANEL_RAISED, border: `1px solid ${HAIRLINE}` }}>
                <div className="flex items-center space-x-2" style={{ color: BRAND_PRIMARY }}>
                  <AlertTriangle className="w-5 h-5" />
                  <h3 className="font-semibold tracking-wide">AVISO LEGAL</h3>
                </div>
                <p style={{ color: TEXT_MUTED }}>
                  Este proyecto es completamente independiente y de código abierto. No está <strong style={{ color: TEXT }}>afiliado</strong>, respaldado ni relacionado con el Gobierno de México o el INEGI.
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

