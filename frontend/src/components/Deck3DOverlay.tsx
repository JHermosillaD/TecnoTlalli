"use client";

import { useMemo } from "react";
import { useControl } from "react-map-gl/maplibre";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ColumnLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";

export interface Company3DItem {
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

export interface Hover3DInfo {
  x: number;
  y: number;
  kind: "cluster" | "company";
  company?: Company3DItem;
  clusterCount?: number;
  topVerticals?: [string, number][];
}

interface Deck3DOverlayProps {
  clusters: any[];
  supercluster: any;
  zoom: number;
  selectedId?: string;
  onSelectCompany: (c: Company3DItem) => void;
  onExpandCluster: (clusterId: number, lng: number, lat: number) => void;
  onHoverChange: (info: Hover3DInfo | null) => void;
}

const VERTICAL_RGB: Record<string, [number, number, number]> = {
  "ia-datos": [141, 179, 85],                 // #8DB355 (Lime Green)
  "automatizacion-robotica": [250, 204, 21],  // #FACC15 (Solar Yellow)
  "automotriz-aeroespacial": [239, 68, 68],   // #EF4444 (Crimson Red)
  "electronica": [16, 185, 129],              // #10B981 (Emerald)
  "logistica-retail": [249, 115, 22],         // #F97316 (Tangerine Orange)
  "fintech-telecom": [217, 70, 239],          // #D946EF (Electric Orchid)
};

function getCompanyStepUnits(sizeStr?: string): number {
  if (!sizeStr) return 14;
  if (sizeStr.startsWith("251")) return 64;
  if (sizeStr.startsWith("101")) return 48;
  if (sizeStr.startsWith("51")) return 36;
  if (sizeStr.startsWith("31")) return 26;
  if (sizeStr.startsWith("11")) return 18;
  if (sizeStr.startsWith("6")) return 12;
  return 8;
}

function getClusterStepUnits(pointCount: number): number {
  // Capped around ~130 screen-pixel units (~100px vertical at 52° pitch) so even the largest
  // CDMX / Monterrey cluster stays comfortably inside the national Mexico viewport.
  return Math.min(135, 36 + Math.log2(pointCount + 1) * 10 + Math.sqrt(pointCount) * 1.4);
}

function getClusterRGB(pointCount: number): [number, number, number] {
  // Dedicated Pure-Blue sequential ramp (mutually exclusive from all 6 Verticals and Achromatic Confidence)
  if (pointCount > 500) return [219, 234, 254]; // #DBEAFE (Glacial Ice Blue)
  if (pointCount > 50) return [96, 165, 250];   // #60A5FA (Cornflower Sky Blue)
  return [37, 99, 235];                         // #2563EB (Cobalt Blue)
}

function getSiteHaloMultiplier(siteType?: string): number {
  switch (siteType) {
    case "advanced_manufacturing":
      return 2.7;
    case "tech_ops_fulfillment":
      return 2.4;
    case "design_rd":
      return 2.1;
    case "software_hub":
    default:
      return 1.7;
  }
}

export default function Deck3DOverlay({
  clusters,
  supercluster,
  zoom,
  selectedId,
  onSelectCompany,
  onExpandCluster,
  onHoverChange,
}: Deck3DOverlayProps) {
  // Web Mercator meters-per-pixel at Mexico's central latitude (~23.6° N),
  // keeping 3D cylinder widths and heights visually proportional across ALL zoom levels (4.5 -> 16+)
  const mpp = useMemo(() => {
    const clampedZoom = Math.max(3.5, Math.min(16.5, zoom));
    return (156543.03 * Math.cos((23.6 * Math.PI) / 180)) / Math.pow(2, clampedZoom);
  }, [zoom]);

  const { clusterFeatures, singleCompanies } = useMemo(() => {
    const cList: any[] = [];
    const sList: Company3DItem[] = [];
    for (const item of clusters) {
      if (item?.properties?.cluster) {
        cList.push(item);
      } else if (item?.properties?.company) {
        sList.push(item.properties.company as Company3DItem);
      }
    }
    return { clusterFeatures: cList, singleCompanies: sList };
  }, [clusters]);

  const companyRadiusMeters = Math.max(14, 4.2 * mpp);
  const clusterRadiusMeters = Math.max(36, 10.5 * mpp);

  const layers = useMemo(() => {
    return [
      // 1. Soft 2D ground halo for individual companies (footprint = site_type + DENUE coordinate uncertainty)
      new ScatterplotLayer<Company3DItem>({
        id: "tecnotlalli-3d-company-halo",
        data: singleCompanies,
        getPosition: (d) => [Number(d.longitude), Number(d.latitude)],
        getRadius: (d) => companyRadiusMeters * getSiteHaloMultiplier(d.site_type),
        radiusUnits: "meters",
        radiusMinPixels: 4,
        radiusMaxPixels: 32,
        stroked: true,
        filled: true,
        lineWidthMinPixels: 1,
        getFillColor: (d) => {
          const rgb = VERTICAL_RGB[d.niche || ""] || [141, 179, 85];
          const alpha = d.confidence_tier === "tier_2_exploratory" ? 20 : 45;
          return [rgb[0], rgb[1], rgb[2], alpha];
        },
        getLineColor: (d) => {
          if (d.denue_id === selectedId) return [255, 255, 255, 250];
          const rgb = VERTICAL_RGB[d.niche || ""] || [141, 179, 85];
          const alpha = d.confidence_tier === "tier_2_exploratory" ? 70 : 150;
          return [rgb[0], rgb[1], rgb[2], alpha];
        },
        updateTriggers: {
          getRadius: [companyRadiusMeters],
          getLineColor: [selectedId],
        },
        pickable: false,
      }),

      // 2. Soft 2D base ring under 3D cluster towers (proportional to point_count)
      new ScatterplotLayer<any>({
        id: "tecnotlalli-3d-cluster-halo",
        data: clusterFeatures,
        getPosition: (d) => d.geometry.coordinates,
        getRadius: (d) => clusterRadiusMeters * (1.45 + Math.min(1.4, Math.log10(d.properties.point_count + 1) * 0.45)),
        radiusUnits: "meters",
        stroked: true,
        filled: true,
        lineWidthMinPixels: 1.5,
        getFillColor: (d) => {
          const rgb = getClusterRGB(d.properties.point_count);
          return [rgb[0], rgb[1], rgb[2], 38];
        },
        getLineColor: (d) => {
          const rgb = getClusterRGB(d.properties.point_count);
          return [rgb[0], rgb[1], rgb[2], 140];
        },
        updateTriggers: {
          getRadius: [clusterRadiusMeters],
        },
        pickable: false,
      }),

      // 3. Individual 3D Company Cylinders (Color = Vertical, Height = per_ocu, Opacity = Tier 1 vs Tier 2)
      new ColumnLayer<Company3DItem>({
        id: "tecnotlalli-3d-company-columns",
        data: singleCompanies,
        diskResolution: 16,
        radius: companyRadiusMeters,
        extruded: true,
        elevationScale: mpp,
        getPosition: (d) => [Number(d.longitude), Number(d.latitude)],
        getElevation: (d) => getCompanyStepUnits(d.company_size),
        getFillColor: (d) => {
          if (d.denue_id === selectedId) return [255, 255, 255, 255];
          const rgb = VERTICAL_RGB[d.niche || ""] || [141, 179, 85];
          const alpha = d.confidence_tier === "tier_2_exploratory" ? 95 : 238;
          return [rgb[0], rgb[1], rgb[2], alpha];
        },
        pickable: true,
        autoHighlight: true,
        highlightColor: [255, 255, 255, 115],
        transitions: {
          getElevation: 350,
          getFillColor: 250,
        },
        updateTriggers: {
          getFillColor: [selectedId],
        },
        onHover: (info: any): boolean => {
          if (!info.picked || !info.object) {
            onHoverChange(null);
            return false;
          }
          onHoverChange({
            x: info.x,
            y: info.y,
            kind: "company",
            company: info.object as Company3DItem,
          });
          return true;
        },
        onClick: (info: any) => {
          if (info.picked && info.object) {
            onHoverChange(null);
            onSelectCompany(info.object as Company3DItem);
            return true;
          }
          return false;
        },
      }),

      // 4. Dynamic 3D Supercluster Towers (1-to-1 match with 2D clusters at EVERY zoom level!)
      new ColumnLayer<any>({
        id: "tecnotlalli-3d-cluster-towers",
        data: clusterFeatures,
        diskResolution: 20,
        radius: clusterRadiusMeters,
        extruded: true,
        elevationScale: mpp,
        getPosition: (d) => d.geometry.coordinates,
        getElevation: (d) => getClusterStepUnits(d.properties.point_count),
        getFillColor: (d) => {
          const rgb = getClusterRGB(d.properties.point_count);
          return [rgb[0], rgb[1], rgb[2], 235];
        },
        pickable: true,
        autoHighlight: true,
        highlightColor: [255, 255, 255, 115],
        onHover: (info: any): boolean => {
          if (!info.picked || !info.object) {
            onHoverChange(null);
            return false;
          }
          const cId = info.object.id;
          const ptCount = info.object.properties?.point_count || 0;
          let topVerticals: [string, number][] = [];
          if (supercluster && cId !== undefined) {
            try {
              const leaves = supercluster.getLeaves(cId, 250);
              const counts: Record<string, number> = {};
              for (const leaf of leaves) {
                const v = leaf?.properties?.niche || "ia-datos";
                counts[v] = (counts[v] || 0) + 1;
              }
              topVerticals = Object.entries(counts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3);
            } catch {
              // ignore if cluster id expired mid-zoom
            }
          }
          onHoverChange({
            x: info.x,
            y: info.y,
            kind: "cluster",
            clusterCount: ptCount,
            topVerticals,
          });
          return true;
        },
        onClick: (info: any) => {
          if (info.picked && info.object) {
            onHoverChange(null);
            const [lng, lat] = info.object.geometry.coordinates;
            onExpandCluster(info.object.id, lng, lat);
            return true;
          }
          return false;
        },
      }),

      // 5. Crisp 3D Floating Count Labels perched atop each Cluster Tower (matching 2D cluster counts!)
      new TextLayer<any>({
        id: "tecnotlalli-3d-cluster-labels",
        data: clusterFeatures,
        getPosition: (d) => [
          d.geometry.coordinates[0],
          d.geometry.coordinates[1],
          getClusterStepUnits(d.properties.point_count) * mpp + 8 * mpp,
        ],
        getText: (d) => String(d.properties.point_count),
        getSize: 13,
        sizeUnits: "pixels",
        getColor: [255, 255, 255, 255],
        background: true,
        getBackgroundColor: [16, 16, 16, 215],
        backgroundPadding: [5, 2, 5, 2],
        fontWeight: "bold",
        fontFamily: "monospace",
        billboard: true,
        getTextAnchor: "middle",
        getAlignmentBaseline: "center",
        pickable: false,
      }),
    ];
  }, [
    singleCompanies,
    clusterFeatures,
    companyRadiusMeters,
    clusterRadiusMeters,
    mpp,
    selectedId,
    supercluster,
    onSelectCompany,
    onExpandCluster,
    onHoverChange,
  ]);

  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay({ interleaved: false }));
  overlay.setProps({ layers });

  return null;
}
