export interface Company {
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
  website?: string;
}
