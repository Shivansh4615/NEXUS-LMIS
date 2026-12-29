/**
 * Approximate administrative headquarters coordinates for the 12 NEXUS LMIS pilot districts.
 *
 * IMPORTANT: These are point-marker reference coordinates ONLY — they are NOT official
 * Survey of India administrative boundaries or district polygons, and all official LGD codes
 * remain null / unverified in MongoDB until integrated with official master registries.
 *
 * Source: Public geographic reference coordinates (OpenStreetMap / GeoNames city centroids).
 * Retrieved: December 2026.
 * Map tiles: OpenStreetMap Standard (https://www.openstreetmap.org/copyright).
 */
export const INDIA_VIEW = Object.freeze({ center: [22.8, 79.0], zoom: 5 });
export const PILOT_VIEW = Object.freeze({ center: [29.8, 76.2], zoom: 7 });

export const STATE_CENTERS = Object.freeze({
  PB: { stateId: 'PB', state: 'Punjab', center: [31.1471, 75.3412], zoom: 8 },
  HR: { stateId: 'HR', state: 'Haryana', center: [29.0588, 76.0856], zoom: 8 },
  DL: { stateId: 'DL', state: 'Delhi', center: [28.6139, 77.209], zoom: 11 }
});

export const DISTRICT_COORDINATES = Object.freeze({
  'PB-AMR': { lat: 31.634, lng: 74.8723, note: 'Amritsar HQ (approx.)' },
  'PB-JAL': { lat: 31.326, lng: 75.5762, note: 'Jalandhar HQ (approx.)' },
  'PB-LDH': { lat: 30.901, lng: 75.8573, note: 'Ludhiana HQ (approx.)' },
  'PB-SAS': { lat: 30.7046, lng: 76.7179, note: 'SAS Nagar (Mohali) HQ (approx.)' },
  'HR-AMB': { lat: 30.3782, lng: 76.7767, note: 'Ambala HQ (approx.)' },
  'HR-FBD': { lat: 28.4089, lng: 77.3178, note: 'Faridabad HQ (approx.)' },
  'HR-GGM': { lat: 28.4595, lng: 77.0266, note: 'Gurugram HQ (approx.)' },
  'HR-PNP': { lat: 29.3909, lng: 76.9635, note: 'Panipat HQ (approx.)' },
  'DL-CDL': { lat: 28.646, lng: 77.216, note: 'Central Delhi (approx.)' },
  'DL-EDL': { lat: 28.628, lng: 77.295, note: 'East Delhi (approx.)' },
  'DL-SDL': { lat: 28.5245, lng: 77.2066, note: 'South Delhi (approx.)' },
  'DL-WDL': { lat: 28.6692, lng: 77.1, note: 'West Delhi (approx.)' }
});

export const COORDINATE_ATTRIBUTION =
  'Point markers denote approximate administrative headquarters (not official administrative boundaries). Base tiles © OpenStreetMap contributors.';
