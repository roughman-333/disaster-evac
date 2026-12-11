import fs from 'fs';
const walk = JSON.parse(fs.readFileSync('C:/src/disaster-evac/walk_summary.json', 'utf8'));
const svu = JSON.parse(fs.readFileSync('C:/src/disaster-evac/svu.json', 'utf8'));
const GEOID_N = -90.03; // Tirupati EGM2008 geoid undulation (m)
const BASE_ELLIPSOID_H = 66.37;
const BASE_ORTHO_H = Number((BASE_ELLIPSOID_H - GEOID_N).toFixed(2)); // 156.40 m AMSL
const raw = Array.isArray(walk.raw_track) ? walk.raw_track : [];
const cors = Array.isArray(walk.cors_track) ? walk.cors_track : [];
const pts = Array.isArray(walk.cors_points) ? walk.cors_points : [];
const rawSD = walk.mean_horiz_sd_raw_m ?? 2.539;
const corsSD = walk.mean_horiz_sd_cors_rts_m ?? 0.704;
const corsBufMean = walk.mean_astar_hazard_buffer_m ?? 1.82;
const rawBuf = Number(Math.min(10, Math.max(4.5, 2.5 * rawSD)).toFixed(2));
const haversine = (a, b) => {
  const R = 6371000;
  const r = Math.PI / 180;
  const dp = (b[0] - a[0]) * r;
  const dl = (b[1] - a[1]) * r;
  const x = Math.sin(dp / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};
// 1. Epoch-by-Epoch Validation CSV
const csvRows = [
  'epoch,phase,raw_lat,raw_lon,cors_ivrs_lat,cors_ivrs_lon,correction_shift_m,raw_sd_m,cors_sd_m,raw_astar_buffer_m,cors_astar_buffer_m,ortho_height_egm2008_m'
];
cors.forEach((c, i) => {
  const rIdx = raw.length
    ? Math.min(raw.length - 1, Math.round((i / Math.max(1, cors.length - 1)) * (raw.length - 1)))
    : 0;
  const r = raw[rIdx] || c;
  const shift = haversine(r, c).toFixed(3);
  const cBuf = Number((pts[i]?.hazard_buffer_m ?? corsBufMean).toFixed(2));
  const ellipH = pts[i]?.height_m ?? pts[i]?.alt ?? BASE_ELLIPSOID_H;
  const orthoH = (Number(ellipH) - GEOID_N).toFixed(2);
  const phase = i < 25 ? '25s_standstill' : 'campus_walk';
  csvRows.push([i + 1, phase, r[0], r[1], c[0], c[1], shift, rawSD, corsSD, rawBuf, cBuf, orthoH].join(','));
});
fs.writeFileSync('C:/src/docs/svu_cors_validation.csv', csvRows.join('\n'), 'utf8');
// 2. CORS-Anchored Evacuation Plan GeoJSON (Roads + Control Anchors + EGM2008 Assembly Points)
const controlIndices = cors.length >= 3 ? [0, Math.floor(cors.length / 2), cors.length - 1] : [];
const controlNames = ['CORS Control CP-1 (Walk Start)', 'CORS Control CP-2 (Mid-Corridor)', 'CORS Control CP-3 (Walk End)'];
const controlFeatures = controlIndices.map((idx, k) => ({
  type: 'Feature',
  properties: {
    feature_role: 'cors_control_point',
    id: `CP-${k + 1}`,
    name: controlNames[k],
    crs: 'EPSG:4326',
    vertical_datum: 'EGM2008',
    ortho_height_m: BASE_ORTHO_H,
    source: 'SoI_IVRS_DGNSS_RTS',
    horiz_sd_m: corsSD
  },
  geometry: { type: 'Point', coordinates: [cors[idx][1], cors[idx][0]] }
}));
// Bundled SVU site estimates (replace with surveyed measurements if recorded directly)
const safeSpots = [
  { name: 'Cricket Ground', coords: [79.4080, 13.6293], ortho_height_m: 156.2, open_area_sqm: 4800, building_clearance_m: 38, is_elevated_refuge: false, ideal_for: ['earthquake', 'fire'] },
  { name: 'Auditorium Lawn', coords: [79.4060, 13.6280], ortho_height_m: 156.8, open_area_sqm: 2200, building_clearance_m: 22, is_elevated_refuge: false, ideal_for: ['earthquake', 'fire'] },
  { name: 'Main Block Roof', coords: [79.4065, 13.6298], ortho_height_m: 168.4, open_area_sqm: 1400, building_clearance_m: 4, is_elevated_refuge: true, ideal_for: ['flood', 'tsunami'] }
].map(s => ({
  type: 'Feature',
  properties: { feature_role: 'safe_assembly_point', vertical_datum: 'EGM2008', ...s },
  geometry: { type: 'Point', coordinates: s.coords }
}));
const planGeoJson = {
  type: 'FeatureCollection',
  metadata: {
    campus: 'Sri Venkateswara University (SVU)',
    crs: 'EPSG:4326 (WGS84)',
    vertical_datum: 'EGM2008 (Geoid N = -90.03 m)',
    cors_benchmark: {
      epochs: cors.length,
      raw_sd_m: rawSD,
      cors_sd_m: corsSD,
      raw_buffer_m: rawBuf,
      cors_buffer_m: corsBufMean
    }
  },
  features: [...(svu.features || []), ...controlFeatures, ...safeSpots]
};
fs.writeFileSync('C:/src/docs/svu_cors_evacuation_plan.geojson', JSON.stringify(planGeoJson, null, 2), 'utf8');
console.log(`OK: Exported ${cors.length} epochs -> docs/svu_cors_validation.csv & docs/svu_cors_evacuation_plan.geojson`);
