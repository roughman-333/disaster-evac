import fs from 'fs';
const filePath = 'C:/src/disaster-evac/App.js';
const raw = fs.readFileSync(filePath, 'utf8');
const hadCRLF = raw.includes('\r\n');
let code = raw.replace(/\r\n/g, '\n');
if (code.includes('function scoreSafeSpotAI')) {
  console.log('App.js already contains scoreSafeSpotAI. Restore App.js.bak first if you want to re-run.');
  process.exit(0);
}
fs.writeFileSync(`${filePath}.bak`, raw, 'utf8');
const U = {
  pm: '\u00B1',
  dot: '\u2022',
  sq: '\u00B2',
  play: '\u25B6',
  stop: '\u23F9',
  sat: '\u{1F4E1}',
  lab: '\u{1F9EA}',
  orb: '\u{1F6F0}\uFE0F',
  pin: '\u{1F4CD}',
  bot: '\u{1F916}',
  broom: '\u{1F9F9}'
};
function replaceRegex(label, regex, replacer) {
  if (!regex.test(code)) {
    throw new Error(`Anchor not found for [${label}]. Aborting without saving so App.js stays untouched.`);
  }
  code = code.replace(regex, replacer);
  console.log(`  [OK] ${label}`);
}
// 1. EGM2008 constants + CORS Control Points + SVU Spot metadata
replaceRegex(
  'EGM2008 constants + CORS Control Points + SVU Spot metadata',
  /const DEFAULT_SVU_CENTER\s*=\s*\[[^\]]+\];\s*const DEFAULT_SVU_SPOTS\s*=\s*\[[\s\S]*?\];/,
  () => `const TIRUPATI_GEOID_N = -90.03; // EGM2008 geoid undulation for Tirupati (m)
const CAMPUS_BASELINE_ORTHO_H = 156.4; // Reference SVU ground elevation (m AMSL)
const CORS_CONTROL_POINTS = CORS_WALK_TRACK.length >= 3
  ? [
      { id: 'CP-1', label: 'CORS Control CP-1 (Walk Start)', coords: CORS_WALK_TRACK[0], orthoHeightM: CAMPUS_BASELINE_ORTHO_H },
      { id: 'CP-2', label: 'CORS Control CP-2 (Mid-Corridor)', coords: CORS_WALK_TRACK[Math.floor(CORS_WALK_TRACK.length / 2)], orthoHeightM: CAMPUS_BASELINE_ORTHO_H },
      { id: 'CP-3', label: 'CORS Control CP-3 (Walk End)', coords: CORS_WALK_TRACK[CORS_WALK_TRACK.length - 1], orthoHeightM: CAMPUS_BASELINE_ORTHO_H }
    ]
  : [];
const DEFAULT_SVU_CENTER = [13.6288, 79.4071];
const DEFAULT_SVU_SPOTS = [
  {
    name: 'Cricket Ground',
    coords: [13.6293, 79.4080],
    idealFor: ['earthquake', 'fire', 'none'],
    orthoHeightM: 156.2,
    openAreaSqM: 4800,
    buildingClearanceM: 38,
    isElevatedRefuge: false,
    corsAnchored: true,
    aiReason: 'Large open sports ground (~4,800 m${U.sq}) with wide structural clearance.'
  },
  {
    name: 'Auditorium Lawn',
    coords: [13.6280, 79.4060],
    idealFor: ['earthquake', 'fire', 'none'],
    orthoHeightM: 156.8,
    openAreaSqM: 2200,
    buildingClearanceM: 22,
    isElevatedRefuge: false,
    corsAnchored: true,
    aiReason: 'Central open lawn with direct campus road access.'
  },
  {
    name: 'Main Block Roof',
    coords: [13.6298, 79.4065],
    idealFor: ['flood', 'tsunami', 'none'],
    orthoHeightM: 168.4,
    openAreaSqM: 1400,
    buildingClearanceM: 4,
    isElevatedRefuge: true,
    corsAnchored: true,
    aiReason: 'Elevated reinforced concrete roof (+12.0m AMSL gain) for vertical flood refuge.'
  }
];`
);
// 2. Add MapTapPlacer right after PopupAutoCloser
replaceRegex(
  'Add MapTapPlacer component',
  /function PopupAutoCloser\(\)\s*\{[\s\S]*?return null;\s*\}/,
  (m) => `${m}
function MapTapPlacer({ enabled, onPick }) {
  useMapEvents({
    click: (e) => {
      if (!enabled || !e?.latlng) return;
      onPick([e.latlng.lat, e.latlng.lng]);
    }
  });
  return null;
}`
);
// 3. Upgrade calculateAStarRoute + scoreSafeSpotAI + computeBestSafeRoute
replaceRegex(
  'Risk-Weighted A* + 0-100 AI Safe-Spot Scorer',
  /function calculateAStarRoute\([\s\S]*?return\s*\{\s*path:\s*bestRoute,\s*cost:\s*lowestCost,\s*targetName:[^}]+\};\s*\}/,
  () => `function calculateAStarRoute(graph, startId, goalId, activeDisaster, obstacles = [], userHazardBufferM = 1.82) {
  if (!graph[startId] || !graph[goalId]) return { path: [], cost: Infinity, riskPenalty: Infinity };
  let openSet = [startId];
  let cameFrom = {};
  let gScore = {};
  let fScore = {};
  let penaltyScore = {};
  const [goalLat, goalLng] = graph[goalId].coords;
  Object.keys(graph).forEach(node => {
    gScore[node] = Infinity;
    fScore[node] = Infinity;
    penaltyScore[node] = 0;
  });
  gScore[startId] = 0;
  const [startLat, startLng] = graph[startId].coords;
  fScore[startId] = getDistanceInMeters(startLat, startLng, goalLat, goalLng);
  while (openSet.length > 0) {
    let current = openSet.reduce((a, b) => fScore[a] < fScore[b] ? a : b);
    if (current === goalId) {
      let path = [graph[current].coords];
      let walkDist = 0;
      let cursor = current;
      while (cameFrom[cursor]) {
        const prev = cameFrom[cursor];
        const [aLat, aLng] = graph[prev].coords;
        const [bLat, bLng] = graph[cursor].coords;
        walkDist += getDistanceInMeters(aLat, aLng, bLat, bLng);
        cursor = prev;
        path.unshift(graph[cursor].coords);
      }
      return { path, cost: walkDist, weightedCost: gScore[current], riskPenalty: penaltyScore[current] };
    }
    openSet = openSet.filter(node => node !== current);
    graph[current].edges.forEach(edge => {
      let neighbor = edge.to;
      let [cLat, cLng] = graph[current].coords;
      let [nLat, nLng] = graph[neighbor].coords;
      let midLat = (cLat + nLat) / 2;
      let midLng = (cLng + nLng) / 2;
      let edgeRiskPenalty = 0;
      let isBlocked = false;
      for (const obs of obstacles) {
        const effectiveRadius = (obs.radius || 18) + userHazardBufferM;
        const dMin = Math.min(
          getDistanceInMeters(nLat, nLng, obs.lat, obs.lng),
          getDistanceInMeters(midLat, midLng, obs.lat, obs.lng),
          getDistanceInMeters(cLat, cLng, obs.lat, obs.lng)
        );
        if (dMin <= effectiveRadius) {
          isBlocked = true;
          break;
        }
        const cautionBandM = 18;
        if (dMin < effectiveRadius + cautionBandM) {
          const proximityRatio = 1 - (dMin - effectiveRadius) / cautionBandM;
          edgeRiskPenalty += edge.distance * (1.6 * proximityRatio);
        }
      }
      if (isBlocked) return;
      let tentative_gScore = gScore[current] + edge.distance + edgeRiskPenalty;
      if (tentative_gScore < gScore[neighbor]) {
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentative_gScore;
        penaltyScore[neighbor] = penaltyScore[current] + edgeRiskPenalty;
        fScore[neighbor] = tentative_gScore + getDistanceInMeters(nLat, nLng, goalLat, goalLng);
        if (!openSet.includes(neighbor)) openSet.push(neighbor);
      }
    });
  }
  return { path: [], cost: Infinity, riskPenalty: Infinity };
}
function scoreSafeSpotAI(spot, graph, goalNodeId, disasterType, obstacles, bufferM, verifyCount = 0, routeCost = Infinity, routeRiskPenalty = 0, baselineOrthoH = CAMPUS_BASELINE_ORTHO_H) {
  const isVerticalThreat = disasterType === 'flood' || disasterType === 'tsunami';
  const matchesDisaster = Array.isArray(spot.idealFor) && spot.idealFor.includes(disasterType);
  const escapeExits = goalNodeId && graph[goalNodeId] ? graph[goalNodeId].edges.length : 1;
  const nameLower = String(spot.name || '').toLowerCase();
  const inferredElevated = spot.isElevatedRefuge ?? /roof|block|floor|tower|hill|terrace|building/.test(nameLower);
  const spotOrthoH = Number.isFinite(Number(spot.orthoHeightM))
    ? Number(spot.orthoHeightM)
    : Number((baselineOrthoH + (inferredElevated ? 9.5 : 0.4)).toFixed(1));
  const deltaH = Number((spotOrthoH - baselineOrthoH).toFixed(1));
  if (routeCost === Infinity) {
    return {
      score: 0,
      escapeExits,
      orthoHeightM: spotOrthoH,
      deltaH,
      summary: 'Blocked under current safety buffer'
    };
  }
  let minMargin = 60;
  obstacles.forEach(obs => {
    const d = getDistanceInMeters(spot.coords[0], spot.coords[1], obs.lat, obs.lng);
    const margin = d - ((obs.radius || 18) + bufferM);
    if (margin < minMargin) minMargin = margin;
  });
  const clearancePts = minMargin <= 0 ? 0 : Math.min(15, Math.round((minMargin / 45) * 15));
  const distDeduct = Math.min(9, routeCost / 60);
  const riskDeduct = Math.min(6, routeRiskPenalty / 25);
  const routePts = Math.max(0, Math.round(15 - distDeduct - riskDeduct));
  const crowdPts = Math.min(10, verifyCount * 4);
  let sitePts = 0;
  let summary = '';
  if (isVerticalThreat) {
    const elevPts = deltaH <= 0 ? 4 : Math.min(35, Math.round((deltaH / 10) * 35));
    const refugePts = (inferredElevated || matchesDisaster) ? 15 : 4;
    const exitPts = Math.min(10, escapeExits * 3);
    sitePts = elevPts + refugePts + exitPts;
    summary = \`EGM2008 H:\${spotOrthoH}m (\${deltaH >= 0 ? '+' : ''}\${deltaH}m) ${U.dot} \${escapeExits} exits\`;
  } else {
    const openArea = Number(spot.openAreaSqM) || (matchesDisaster ? 2000 : 800);
    const clearance = Number(spot.buildingClearanceM) || (matchesDisaster ? 20 : 6);
    const areaPts = Math.min(25, Math.round((openArea / 4000) * 25));
    const bldgPts = Math.min(15, Math.round((clearance / 30) * 15));
    const exitPts = Math.min(20, escapeExits * 6);
    sitePts = areaPts + bldgPts + exitPts;
    summary = \`\${openArea}m${U.sq} open ${U.dot} \${clearance}m gap ${U.dot} \${escapeExits} exits\`;
  }
  return {
    score: Math.max(1, Math.min(100, sitePts + clearancePts + routePts + crowdPts)),
    escapeExits,
    orthoHeightM: spotOrthoH,
    deltaH,
    summary
  };
}
function computeBestSafeRoute(graph, originCoords, disasterType, obstacles, bufferM, safeSpotsList, lockedSpotName = null, spotStatsMap = {}, baselineOrthoH = CAMPUS_BASELINE_ORTHO_H) {
  if (!originCoords || !disasterType || disasterType === 'none' || !Array.isArray(safeSpotsList) || safeSpotsList.length === 0) {
    return { path: [], cost: Infinity, targetName: null, aiScore: 0, spotScores: {} };
  }
  const startNode = getNearestNode(graph, originCoords[0], originCoords[1]);
  if (!startNode) return { path: [], cost: Infinity, targetName: null, aiScore: 0, spotScores: {} };
  const matchingSpots = safeSpotsList.filter(spot => Array.isArray(spot.idealFor) && spot.idealFor.includes(disasterType));
  const validSpots = matchingSpots.length > 0 ? matchingSpots : safeSpotsList;
  let bestRoute = [];
  let bestWalkCost = Infinity;
  let bestAiScore = -1;
  let bestName = validSpots[0]?.name || null;
  const spotScores = {};
  validSpots.forEach((spot) => {
    const origIdx = Math.max(0, safeSpotsList.indexOf(spot));
    const goalNode = getNearestNode(graph, spot.coords[0], spot.coords[1]);
    const res = calculateAStarRoute(graph, startNode, goalNode, disasterType, obstacles, bufferM);
    const spotKey = getSpotKey(spot.name, origIdx);
    const verifyCount = spotStatsMap?.[spotKey]?.count || 0;
    const aiMeta = scoreSafeSpotAI(
      spot, graph, goalNode, disasterType, obstacles, bufferM, verifyCount, res.cost, res.riskPenalty, baselineOrthoH
    );
    spotScores[spot.name] = { ...aiMeta, cost: res.cost };
    if (lockedSpotName && spot.name !== lockedSpotName) return;
    if (res.path.length > 0 && res.cost !== Infinity) {
      const isBetter = aiMeta.score > bestAiScore || (aiMeta.score === bestAiScore && res.cost < bestWalkCost);
      if (isBetter) {
        bestAiScore = aiMeta.score;
        bestWalkCost = res.cost;
        bestRoute = res.path;
        bestName = spot.name;
      }
    }
  });
  const target = validSpots.find(s => s.name === (lockedSpotName || bestName)) || safeSpotsList.find(s => s.name === (lockedSpotName || bestName));
  if (bestRoute.length > 0 && target && bestWalkCost !== Infinity) {
    bestRoute = [originCoords, ...bestRoute.slice(1), target.coords];
  }
  return {
    path: bestRoute,
    cost: bestWalkCost,
    targetName: target?.name || bestName,
    aiScore: bestAiScore > 0 ? bestAiScore : 0,
    spotScores
  };
}`
);
// 4. Add aiSpotScores state
replaceRegex(
  'Add aiSpotScores state',
  /const \[autoSpotName,\s*setAutoSpotName\]\s*=\s*useState\([^)]+\);/,
  (m) => `${m}\n  const [aiSpotScores, setAiSpotScores] = useState({});`
);
// 5. Remove duplicate TIRUPATI_GEOID_N inside App() and unhide isFieldReplayOpen
replaceRegex(
  'Reuse shared TIRUPATI_GEOID_N',
  /const TIRUPATI_GEOID_N\s*=\s*-90\.03;[^\n]*\n(\s*const orthoHeight)/,
  (_, g1) => g1
);
replaceRegex(
  'Unhide isFieldReplayOpen',
  /const isFieldReplayOpen\s*=\s*demoMode\s*&&\s*showFieldProof\s*&&\s*TOTAL_REPLAY_EPOCHS\s*>\s*1;/,
  () => 'const isFieldReplayOpen = showFieldProof && TOTAL_REPLAY_EPOCHS > 1;'
);
// 6. Replace cycleNavMode with same-spot tap-to-place comparator
replaceRegex(
  'Same-spot cycleNavMode',
  /const cycleNavMode\s*=\s*\(\)\s*=>\s*\{[\s\S]*?(?=\n\s*const manualMove\s*=)/,
  () => `const cycleNavMode = () => {
    const order = ['gps', 'sim', 'cors'];
    const nextMode = order[(order.indexOf(navModeRef.current) + 1) % order.length];
    navModeRef.current = nextMode;
    setNavMode(nextMode);
    triggerHaptic('tap');
    const distFromCampus = getDistanceInMeters(
      userLocation[0], userLocation[1],
      activeCampusCenter[0], activeCampusCenter[1]
    );
    if (nextMode === 'sim') {
      if (distFromCampus > 2000) setUserLocation(activeCampusCenter);
      setGpsAccuracy(VERIFIED_RAW_SD_M);
      setEllipsoidalAlt(66.37);
      notifyUser('${U.lab} Test: Raw GPS', \`A* buffer ${U.pm}\${VERIFIED_RAW_BUFFER_M}m - tap anywhere on the map to move pin.\`, 'warn');
    } else if (nextMode === 'cors') {
      if (distFromCampus > 2000) setUserLocation(activeCampusCenter);
      setGpsAccuracy(VERIFIED_CORS_SD_M);
      setEllipsoidalAlt(66.37);
      notifyUser('${U.sat} Test: SoI CORS', \`Same pin tightened to ${U.pm}\${VERIFIED_CORS_BUFFER_M}m A* buffer - tap map to test corridors.\`, 'safe');
    } else {
      hasRealFixRef.current = false;
      setGpsAccuracy(null);
      if (typeof window !== 'undefined' && window.__pendingNativeGps) {
        const g = window.__pendingNativeGps;
        setUserLocation([g.latitude, g.longitude]);
        setGpsAccuracy(g.accuracy ?? null);
        if (g.altitude != null) setEllipsoidalAlt(g.altitude);
        hasRealFixRef.current = true;
      }
      notifyUser('${U.orb} Live GNSS Active', 'Tracking live OS location (auto-switches to RTK/CORS if fed via Mock Location).', 'info');
    }
  };\n`
);
// 7. Wire safeSpotStats, orthoHeight, and aiSpotScores into route useEffect
replaceRegex(
  'Clear aiSpotScores when not emergency',
  /if\s*\(!isEmergency\)\s*\{\s*\n\s*setCurrentRoute\(\[\]\);/,
  (m) => `${m}\n      setAiSpotScores({});`
);
replaceRegex(
  'Pass safeSpotStats and orthoHeight into computeBestSafeRoute',
  /const best\s*=\s*computeBestSafeRoute\(\s*campusGraph,\s*userLocation,\s*activeDisaster,\s*activeObstacles,\s*userHazardBufferM,\s*activeSafeSpots,\s*selectedSpotName\s*\);\s*\n\s*setCurrentRoute\(best\.path\);/,
  () => `const best = computeBestSafeRoute(
      campusGraph,
      userLocation,
      activeDisaster,
      activeObstacles,
      userHazardBufferM,
      activeSafeSpots,
      selectedSpotName,
      safeSpotStats,
      Number(orthoHeight) || CAMPUS_BASELINE_ORTHO_H
    );
    setAiSpotScores(best.spotScores || {});
    setCurrentRoute(best.path);`
);
replaceRegex(
  'Update route useEffect dependency array',
  /\},\s*\[campusGraph,\s*activeSafeSpots,\s*START_NODE,\s*activeDisaster,\s*activeObstacles,\s*selectedSpotName,\s*userLocation,\s*isRecalculating,\s*userHazardBufferM\]\);/,
  () => '}, [campusGraph, activeSafeSpots, START_NODE, activeDisaster, activeObstacles, selectedSpotName, userLocation, isRecalculating, userHazardBufferM, safeSpotStats, orthoHeight]);'
);
// 8. Update accuracyLabel for Test Raw GPS
replaceRegex(
  'Update accuracyLabel',
  /:\s*navMode\s*===\s*'sim'\s*\n\s*\?\s*`SIM GPS[^`]*`/,
  () => `: navMode === 'sim'\n      ? \`TEST RAW GPS (${U.pm}\${(gpsAccuracy ?? VERIFIED_RAW_SD_M).toFixed(2)}m SD)\``
);
// 9. Sort emergency spots by AI score first
replaceRegex(
  'Sort emergency spots by AI score',
  /const sortedEmergencySpots\s*=\s*\[\.\.\.eligibleEmergencySpots\]\.sort\(\(a,\s*b\)\s*=>\s*a\.dist\s*-\s*b\.dist\);/,
  () => `const sortedEmergencySpots = [...eligibleEmergencySpots].sort((a, b) => {
    const scoreA = aiSpotScores[a.name]?.score ?? -1;
    const scoreB = aiSpotScores[b.name]?.score ?? -1;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.dist - b.dist;
  });`
);
// 10. Display AI Score & EGM2008 H inside Safe Spot Popup
replaceRegex(
  'Show AI Score + EGM2008 H in Safe Spot Popup',
  /<b style=\{\{ color: '#4ade80' \}\}>[^<]*\{spot\.name\}<\/b><br \/>/,
  (m) => `${m}
                        <span style={{ color: '#00d2d3', fontSize: '10.5px', fontWeight: 'bold' }}>
                          ${U.bot} AI Suitability: {aiSpotScores[spot.name]?.score ?? '--'}/100 ${U.dot} H:{aiSpotScores[spot.name]?.orthoHeightM ?? spot.orthoHeightM ?? CAMPUS_BASELINE_ORTHO_H}m AMSL
                        </span><br />
                        {aiSpotScores[spot.name]?.summary && (
                          <>
                            <span style={{ color: '#facc15', fontSize: '10px' }}>{aiSpotScores[spot.name].summary}</span><br />
                          </>
                        )}`
);
// 11. Render MapTapPlacer + CORS Control Point anchors inside MapContainer
replaceRegex(
  'Render MapTapPlacer + CORS Control Point pins',
  /<PopupAutoCloser\s*\/>/,
  () => `<PopupAutoCloser />
            <MapTapPlacer
              enabled={isSimulating && !isFieldReplayOpen}
              onPick={(latlng) => {
                setUserLocation(latlng);
                triggerHaptic('tap');
              }}
            />
            {(activeCampusId === BUNDLED_SVU_META.id || isFieldReplayOpen) && CORS_CONTROL_POINTS.map((cp) => (
              <Marker
                key={cp.id}
                position={cp.coords}
                icon={L.divIcon({
                  className: '',
                  html: \`<div style="width:18px;height:18px;border-radius:4px;transform:rotate(45deg);background:#0ea5e9;border:2px solid #e0f2fe;display:flex;align-items:center;justify-content:center;box-shadow:0 0 8px rgba(14,165,233,0.85);"><span style="transform:rotate(-45deg);color:#082f49;font-size:8px;font-weight:900;">C</span></div>\`,
                  iconSize: [18, 18],
                  iconAnchor: [9, 9]
                })}
              >
                <Popup autoPan={false}>
                  <div style={{ fontFamily: 'sans-serif', fontSize: '11px', lineHeight: 1.4 }}>
                    <b style={{ color: '#38bdf8' }}>${U.pin} {cp.label}</b><br />
                    <span style={{ color: '#e2e8f0' }}>WGS84: {cp.coords[0].toFixed(6)}, {cp.coords[1].toFixed(6)}</span><br />
                    <span style={{ color: '#00d2d3', fontWeight: 'bold' }}>EGM2008 H: {cp.orthoHeightM}m AMSL</span><br />
                    <span style={{ color: '#94a3b8' }}>SoI IVRS DGNSS (${U.pm}{VERIFIED_CORS_SD_M.toFixed(2)}m SD)</span>
                  </div>
                </Popup>
              </Marker>
            ))}`
);
// 12. Show AI score in Nearest 5 Safe Spots sidebar
replaceRegex(
  'Show AI score in sidebar buttons',
  /\{isSelected\s*\n\s*\?\s*`\$\{selectedSpotName\s*\?\s*'LOCKED'\s*:\s*'AUTO'\}[^`]*`\s*\n\s*:\s*`\$\{Math\.round\(spot\.dist\)\}m AWAY`\}/,
  () => `AI {aiSpotScores[spot.name]?.score ?? '--'}/100 ${U.dot} {Math.round(spot.dist)}m{isSelected ? (selectedSpotName ? ' ${U.dot} LOCKED' : ' ${U.dot} BEST') : ''}`
);
// 13. Unhide IVRS REPLAY button
replaceRegex(
  'Unhide IVRS REPLAY button',
  /\{\/\*\s*Hidden Demo Controls[\s\S]*?(?=\n\s*\{\/\*\s*Quick Utility Dock)/,
  () => `{/* Always-visible real SVU IVRS Field Validation Replay button */}
      {TOTAL_REPLAY_EPOCHS > 1 && (
        <TouchableOpacity
          style={[
            styles.fieldProofBtn,
            showFieldProof && { backgroundColor: 'rgba(0, 210, 211, 0.22)', borderColor: '#00d2d3' }
          ]}
          onPress={toggleFieldReplayPanel}
          activeOpacity={0.85}
        >
          <Text selectable={false} style={{ color: showFieldProof ? '#00d2d3' : '#d1d0c5', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>
            {showFieldProof ? '${U.stop} STOP REPLAY' : '${U.play} IVRS REPLAY'}
          </Text>
        </TouchableOpacity>
      )}
      {/* Hidden Demo Cleanup (visible only after holding top bar) */}
      {demoMode && obstacles.length > 0 && (
        <TouchableOpacity
          style={styles.clearHazardsDemoBtn}
          onPress={clearAllHazards}
          activeOpacity={0.85}
        >
          <Text selectable={false} style={{ color: '#feca57', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>
            ${U.broom} CLEAR HAZARDS
          </Text>
        </TouchableOpacity>
      )}\n`
);
// 14. Update bottom-right mode button labels
replaceRegex(
  'Update bottom-right mode button labels',
  /\{navMode\s*===\s*'cors'[\s\S]*?LIVE GPS'\}/,
  () => `{navMode === 'cors'
              ? '${U.sat} TEST: SoI CORS'
              : navMode === 'sim'
                ? '${U.lab} TEST: RAW GPS'
                : fixTier === 'RTK_ADR'
                  ? '${U.sat} LIVE RTK'
                  : isCorsFix
                    ? '${U.sat} LIVE CORS'
                    : '${U.orb} LIVE GNSS'}`
);
const finalOutput = hadCRLF ? code.replace(/\n/g, '\r\n') : code;
fs.writeFileSync(filePath, finalOutput, 'utf8');
console.log('\nSUCCESS: App.js upgraded cleanly (backup saved to App.js.bak).');
