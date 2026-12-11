<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Disaster-Evac | Admin Map & AI Safe-Spot Portal</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    body { background: #141619; color: #e2e8f0; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
    header {
      background: #111315; border-bottom: 1.5px solid #00d2d3; padding: 10px 18px;
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
    }
    header h1 { font-size: 15px; color: #00d2d3; letter-spacing: 0.4px; }
    header span { font-size: 11px; color: #94a3b8; }
    .layout { flex: 1; display: grid; grid-template-columns: 390px 1fr; min-height: 0; }
    .sidebar {
      background: #1b1e23; border-right: 1px solid #2d323b; padding: 14px;
      overflow-y: auto; display: flex; flex-direction: column; gap: 12px;
    }
    .card {
      background: #22262d; border: 1px solid #323842; border-radius: 10px; padding: 12px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .card h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.6px; color: #e2b714; }
    label { font-size: 11px; color: #94a3b8; display: block; margin-bottom: 3px; }
    input[type="text"], input[type="file"] {
      width: 100%; background: #141619; color: #f1f5f9; border: 1px solid #3c4350;
      border-radius: 7px; padding: 8px 10px; font-size: 12.5px;
    }
    input:focus { outline: none; border-color: #00d2d3; }
    .row { display: flex; gap: 8px; }
    .row > * { flex: 1; }
    button {
      border: none; border-radius: 7px; padding: 9px 12px; font-size: 12px; font-weight: 700;
      cursor: pointer; transition: opacity 0.15s;
    }
    button:hover { opacity: 0.9; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-cyan { background: #00d2d3; color: #111; }
    .btn-gold { background: #e2b714; color: #111; }
    .btn-green { background: #2ed573; color: #111; }
    .btn-dark { background: #2d333d; color: #e2e8f0; border: 1px solid #475569; }
    .btn-red { background: rgba(255,71,87,0.18); color: #ff6b6b; border: 1px solid #ff4757; padding: 4px 8px; font-size: 11px; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .stat { background: #16191e; border: 1px solid #2e343e; border-radius: 7px; padding: 7px; text-align: center; }
    .stat .v { font-size: 14px; font-weight: 800; color: #00d2d3; }
    .stat .k { font-size: 9.5px; color: #94a3b8; margin-top: 2px; }
    .status {
      font-size: 11.5px; padding: 8px 10px; border-radius: 7px; background: #141619;
      border-left: 3px solid #00d2d3; color: #cbd5e1; line-height: 1.4;
    }
    .status.err { border-left-color: #ff4757; color: #fca5a5; }
    .status.ok { border-left-color: #2ed573; color: #86efac; }
    .spot-list, .db-list { display: flex; flex-direction: column; gap: 7px; max-height: 230px; overflow-y: auto; }
    .spot-item, .db-item {
      background: #16191e; border: 1px solid #303742; border-radius: 8px; padding: 8px;
      display: flex; flex-direction: column; gap: 5px;
    }
    .spot-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .spot-head input { padding: 4px 7px; font-size: 12px; font-weight: 700; }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; }
    .tag-btn {
      font-size: 10px; padding: 3px 6px; border-radius: 5px; background: #262b33;
      color: #94a3b8; border: 1px solid #3e4552;
    }
    .tag-btn.active { background: rgba(0,210,211,0.2); color: #00d2d3; border-color: #00d2d3; }
    .reason { font-size: 10.5px; color: #94a3b8; line-height: 1.35; }
    .map-wrap { position: relative; }
    #map { width: 100%; height: 100%; background: #1c1e21; }
    .leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%); }
    .map-banner {
      position: absolute; top: 12px; right: 12px; z-index: 900;
      background: rgba(17, 19, 21, 0.92); border: 1px solid #334155; border-radius: 8px;
      padding: 8px 12px; font-size: 11.5px; color: #cbd5e1;
    }
    .safe-pin {
      width: 26px; height: 26px; border-radius: 50%; background: #2ed573; color: #111;
      border: 2.5px solid #111; font-size: 12px; font-weight: 900;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 2px 10px rgba(46,213,115,0.65);
    }
    .safe-pin.flood { background: #38bdf8; box-shadow: 0 2px 10px rgba(56,189,248,0.65); }
    .helper-link { font-size: 11px; color: #38bdf8; text-decoration: none; cursor: pointer; }
    .helper-link:hover { text-decoration: underline; }
    @media (max-width: 860px) {
      body { overflow: auto; height: auto; }
      .layout { grid-template-columns: 1fr; }
      .map-wrap { height: 420px; }
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>📡 DISASTER-EVAC • ADMIN MAP &amp; AI SAFE-SPOT PORTAL</h1>
      <span>Upload any GeoJSON campus map → AI identifies evacuation zones → Publish live to all student apps</span>
    </div>
    <a href="/" style="color:#e2b714; font-size:12px; font-weight:700; text-decoration:none;">← Open Student App</a>
  </header>

  <div class="layout">
    <aside class="sidebar">
      <div class="card">
        <h2>1. Upload GeoJSON Map</h2>
        <div>
          <label for="fileInput">Select .geojson or .json file (roads + grounds/buildings)</label>
          <input id="fileInput" type="file" accept=".geojson,.json,application/geo+json,application/json" />
        </div>
        <div class="row">
          <div>
            <label for="campusName">Campus / Area Name</label>
            <input id="campusName" type="text" placeholder="e.g. IIT Tirupati" />
          </div>
          <div>
            <label for="campusCity">City</label>
            <input id="campusCity" type="text" placeholder="e.g. Tirupati" value="Tirupati" />
          </div>
        </div>
        <div class="stats">
          <div class="stat"><div class="v" id="statRoads">0</div><div class="k">Road Paths</div></div>
          <div class="stat"><div class="v" id="statCands">0</div><div class="k">AI Candidates</div></div>
          <div class="stat"><div class="v" id="statSize">0 KB</div><div class="k">Compact Size</div></div>
        </div>
        <span class="helper-link" id="copyOverpassBtn">📋 Copy ready-made Overpass Turbo query (for any campus)</span>
      </div>

      <div class="card">
        <h2>2. AI Safe-Spot Finder</h2>
        <div style="font-size:11px; color:#94a3b8; line-height:1.4;">
          Powered by server-side Gemini proxy (<code>/api/ai-spots</code>) with automatic Spatial AI fallback.
        </div>
        <div class="row">
          <button id="analyzeBtn" class="btn-cyan" disabled>🤖 Run AI Safe-Spot Finder</button>
          <button id="addSpotModeBtn" class="btn-dark" disabled>📍 + Click Map</button>
        </div>
        <div id="statusBox" class="status">Upload a GeoJSON file to start.</div>
      </div>

      <div class="card">
        <h2>3. Review Safe Spots (<span id="spotCount">0</span>)</h2>
        <div id="spotList" class="spot-list">
          <div style="font-size:11px; color:#64748b;">No safe spots detected yet.</div>
        </div>
        <button id="publishBtn" class="btn-green" disabled>🚀 Publish Map &amp; Safe Spots to Firebase</button>
      </div>

      <div class="card">
        <h2>4. Live Maps in Database (<span id="dbCount">0</span>)</h2>
        <div id="dbList" class="db-list">
          <div style="font-size:11px; color:#64748b;">Loading published campuses...</div>
        </div>
      </div>
    </aside>

    <main class="map-wrap">
      <div id="map"></div>
      <div class="map-banner" id="mapBanner">Preview Map • Upload a GeoJSON to inspect roads &amp; AI safe zones</div>
    </main>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
  <script type="module">
    import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
    import { getDatabase, ref, set, remove, onValue } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

    const firebaseConfig = {
      apiKey: "AIzaSyBs9ujONnKxT_Gz2qd4em6HEodEKMCqI0s",
      authDomain: "disaster-evac.firebaseapp.com",
      databaseURL: "https://disaster-evac-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "disaster-evac",
      storageBucket: "disaster-evac.firebasestorage.app",
      messagingSenderId: "606683499940",
      appId: "1:606683499940:web:1a63c3c475cac76c254531"
    };

    const app = initializeApp(firebaseConfig);
    const db = getDatabase(app);

    const map = L.map("map", { zoomControl: true }).setView([13.6288, 79.4071], 16);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
    let roadLayer = null;
    const spotMarkersLayer = L.layerGroup().addTo(map);

    let optimizedGeoJson = null;
    let roadNodes = [];
    let spatialCandidates = [];
    let safeSpots = [];
    let mapCenter = [13.6288, 79.4071];
    let lastAiEngine = "Spatial AI";
    let addSpotMode = false;

    const fileInput = document.getElementById("fileInput");
    const campusNameInput = document.getElementById("campusName");
    const campusCityInput = document.getElementById("campusCity");
    const analyzeBtn = document.getElementById("analyzeBtn");
    const addSpotModeBtn = document.getElementById("addSpotModeBtn");
    const publishBtn = document.getElementById("publishBtn");
    const statusBox = document.getElementById("statusBox");
    const spotListEl = document.getElementById("spotList");
    const spotCountEl = document.getElementById("spotCount");
    const dbListEl = document.getElementById("dbList");
    const dbCountEl = document.getElementById("dbCount");
    const mapBanner = document.getElementById("mapBanner");

    function setStatus(msg, type = "") {
      statusBox.textContent = msg;
      statusBox.className = "status" + (type ? " " + type : "");
    }

    function distM(lat1, lon1, lat2, lon2) {
      const R = 6371e3;
      const p1 = lat1 * Math.PI / 180;
      const p2 = lat2 * Math.PI / 180;
      const dp = (lat2 - lat1) * Math.PI / 180;
      const dl = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function slugify(text) {
      return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || ("campus-" + Date.now());
    }

    function polygonCentroidAndArea(ring) {
      if (!Array.isArray(ring) || ring.length < 3) return null;
      let latSum = 0;
      let lngSum = 0;
      ring.forEach(c => { lngSum += c[0]; latSum += c[1]; });
      const cLat = latSum / ring.length;
      const cLng = lngSum / ring.length;
      const mPerLat = 111320;
      const mPerLng = 111320 * Math.cos(cLat * Math.PI / 180);
      let area2 = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const x1 = (ring[i][0] - cLng) * mPerLng;
        const y1 = (ring[i][1] - cLat) * mPerLat;
        const x2 = (ring[i + 1][0] - cLng) * mPerLng;
        const y2 = (ring[i + 1][1] - cLat) * mPerLat;
        area2 += (x1 * y2 - x2 * y1);
      }
      return { coords: [Number(cLat.toFixed(6)), Number(cLng.toFixed(6))], areaM2: Math.round(Math.abs(area2) / 2) };
    }

    function nearestRoadDistance(lat, lng) {
      if (roadNodes.length === 0) return 0;
      let best = Infinity;
      const step = Math.max(1, Math.floor(roadNodes.length / 400));
      for (let i = 0; i < roadNodes.length; i += step) {
        const d = distM(lat, lng, roadNodes[i][0], roadNodes[i][1]);
        if (d < best) best = d;
      }
      return Math.round(best);
    }

    function processGeoJson(raw) {
      if (!raw || raw.type !== "FeatureCollection" || !Array.isArray(raw.features)) {
        throw new Error("Invalid GeoJSON: expected a FeatureCollection.");
      }

      const compactRoadFeatures = [];
      const nodeDegree = new Map();
      const candidates = [];
      let minLat = 90;
      let maxLat = -90;
      let minLng = 180;
      let maxLng = -180;

      const pushLine = (coords) => {
        if (!Array.isArray(coords) || coords.length < 2) return;
        const clean = coords.map(c => [Number(c[0].toFixed(6)), Number(c[1].toFixed(6))]);
        compactRoadFeatures.push({
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: clean }
        });
        clean.forEach(c => {
          const lng = c[0];
          const lat = c[1];
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          const key = lat + "," + lng;
          nodeDegree.set(key, (nodeDegree.get(key) || 0) + 1);
        });
      };

      raw.features.forEach(f => {
        if (!f || !f.geometry) return;
        const g = f.geometry;
        const p = f.properties || {};
        const isExplicitNonRoad = (p.waterway || p.building || p.natural || p.barrier) && !p.highway;
        if (g.type === "LineString" && !isExplicitNonRoad) {
          pushLine(g.coordinates);
        } else if (g.type === "MultiLineString" && !isExplicitNonRoad) {
          g.coordinates.forEach(pushLine);
        }
      });

      if (compactRoadFeatures.length === 0) {
        throw new Error("No LineString roads found in this GeoJSON. Export roads (highway) so A* can route.");
      }

      roadNodes = Array.from(nodeDegree.keys()).map(k => k.split(",").map(Number));
      mapCenter = [Number(((minLat + maxLat) / 2).toFixed(6)), Number(((minLng + maxLng) / 2).toFixed(6))];

      raw.features.forEach((f, idx) => {
        if (!f || !f.geometry) return;
        const p = f.properties || {};
        const g = f.geometry;
        const name = p.name || p["name:en"] || p.description || "";
        const leisure = (p.leisure || "").toLowerCase();
        const landuse = (p.landuse || "").toLowerCase();
        const amenity = (p.amenity || "").toLowerCase();
        const emergency = (p.emergency || "").toLowerCase();
        const building = (p.building || "").toLowerCase();
        const levels = Number(p["building:levels"] || 0);

        let info = null;
        if (g.type === "Polygon" && g.coordinates && g.coordinates[0]) {
          info = polygonCentroidAndArea(g.coordinates[0]);
        } else if (g.type === "MultiPolygon" && g.coordinates && g.coordinates[0] && g.coordinates[0][0]) {
          info = polygonCentroidAndArea(g.coordinates[0][0]);
        } else if (g.type === "Point" && Array.isArray(g.coordinates)) {
          info = { coords: [Number(g.coordinates[1].toFixed(6)), Number(g.coordinates[0].toFixed(6))], areaM2: 0 };
        }
        if (!info) return;

        const isOpenGround =
          emergency === "assembly_point" ||
          ["pitch", "park", "stadium", "track", "playground", "common", "garden"].includes(leisure) ||
          ["grass", "recreation_ground", "meadow", "village_green"].includes(landuse) ||
          amenity === "parking" ||
          /ground|lawn|stadium|field|park|quad|assembly|open/i.test(name);

        const isHighShelter =
          levels >= 2 ||
          ["university", "college", "school", "academic", "public", "civic", "hospital"].includes(building) ||
          /main block|academic|auditorium|library|admin|hostel|block/i.test(name);

        if (!isOpenGround && !isHighShelter) return;

        const roadDist = nearestRoadDistance(info.coords[0], info.coords[1]);
        if (roadDist > 260) return;

        let score = 0;
        if (emergency === "assembly_point") score += 60;
        if (isOpenGround) score += 30 + Math.min(35, info.areaM2 / 120);
        if (isHighShelter) score += 22 + Math.min(20, levels * 5);
        if (name) score += 14;
        score -= roadDist * 0.12;

        candidates.push({
          id: "C" + idx,
          name: name || (isOpenGround ? ("Open Ground (" + info.areaM2 + "m²)") : "Sturdy Block"),
          category: isOpenGround ? "open_ground" : "elevated_building",
          coords: info.coords,
          areaM2: info.areaM2,
          levels: levels,
          roadDistM: roadDist,
          tags: [emergency, leisure, landuse, amenity, building].filter(Boolean).join(", "),
          score: Number(score.toFixed(1))
        });
      });

      if (candidates.length === 0) {
        const hubs = Array.from(nodeDegree.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([k, deg]) => ({ coords: k.split(",").map(Number), deg }));
        const picked = [];
        for (const h of hubs) {
          if (picked.every(p => distM(p.coords[0], p.coords[1], h.coords[0], h.coords[1]) > 140)) {
            picked.push(h);
          }
          if (picked.length >= 6) break;
        }
        picked.forEach((h, i) => {
          candidates.push({
            id: "H" + i,
            name: "Campus Assembly Junction " + (i + 1),
            category: i === picked.length - 1 ? "elevated_building" : "open_ground",
            coords: h.coords,
            areaM2: 0,
            levels: 0,
            roadDistM: 0,
            tags: "road_junction (degree " + h.deg + ")",
            score: 40 + h.deg * 5
          });
        });
      }

      candidates.sort((a, b) => b.score - a.score);
      const uniqueCands = [];
      for (const c of candidates) {
        if (uniqueCands.every(u => distM(u.coords[0], u.coords[1], c.coords[0], c.coords[1]) > 65)) {
          uniqueCands.push(c);
        }
        if (uniqueCands.length >= 20) break;
      }

      optimizedGeoJson = { type: "FeatureCollection", features: compactRoadFeatures };
      spatialCandidates = uniqueCands;

      const sizeKB = Math.round(JSON.stringify(optimizedGeoJson).length / 1024);
      document.getElementById("statRoads").textContent = compactRoadFeatures.length;
      document.getElementById("statCands").textContent = spatialCandidates.length;
      document.getElementById("statSize").textContent = sizeKB + " KB";

      if (roadLayer) map.removeLayer(roadLayer);
      roadLayer = L.geoJSON(optimizedGeoJson, { style: { color: "#38bdf8", weight: 2.5, opacity: 0.75 } }).addTo(map);
      map.fitBounds(roadLayer.getBounds(), { padding: [30, 30] });

      analyzeBtn.disabled = false;
      addSpotModeBtn.disabled = false;
      setStatus("Loaded " + compactRoadFeatures.length + " road segments (" + sizeKB + " KB) and " + spatialCandidates.length + " spatial candidates. Click \"Run AI Safe-Spot Finder\".", "ok");
    }

    function runSpatialFallback() {
      const openSpots = spatialCandidates.filter(c => c.category === "open_ground").slice(0, 3);
      const highSpots = spatialCandidates.filter(c => c.category === "elevated_building").slice(0, 2);
      const selected = [];

      openSpots.forEach((c, idx) => {
        selected.push({
          name: c.name || ("Open Safe Zone " + (idx + 1)),
          coords: c.coords,
          idealFor: ["earthquake", "fire", "none"],
          aiReason: c.areaM2 > 0
            ? ("Open ground (~" + c.areaM2 + " m²), " + c.roadDistM + "m from campus road — low collapse/smoke risk.")
            : ("High-connectivity campus open junction (" + c.tags + ") for rapid evacuation.")
        });
      });

      highSpots.forEach((c) => {
        selected.push({
          name: c.name.includes("Roof") ? c.name : (c.name + " (Upper Floor)"),
          coords: c.coords,
          idealFor: ["flood", "tsunami", "none"],
          aiReason: c.levels >= 2
            ? (c.levels + "-story reinforced structure (" + c.roadDistM + "m from road) suitable for vertical flood/tsunami refuge.")
            : "Elevated campus structure selected for vertical flood/tsunami shelter."
        });
      });

      if (!selected.some(s => s.idealFor.includes("flood")) && selected.length > 0) {
        selected[selected.length - 1].idealFor = ["earthquake", "fire", "flood", "tsunami", "none"];
      }
      return selected;
    }

    async function runAiSafeSpotFinder() {
      if (!spatialCandidates.length) return;
      analyzeBtn.disabled = true;
      setStatus("Calling server-side Gemini AI (/api/ai-spots) to classify evacuation zones...");

      try {
        const campusName = campusNameInput.value.trim() || "this campus";
        const compactList = spatialCandidates.map(c => ({
          id: c.id,
          name: c.name,
          category: c.category,
          areaM2: c.areaM2,
          levels: c.levels,
          roadDistM: c.roadDistM,
          tags: c.tags
        }));

        const resp = await fetch("/api/ai-spots", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ campusName: campusName, candidates: compactList })
        });

        let data = {};
        try {
          data = await resp.json();
        } catch (parseErr) {
          data = {};
        }

        if (!resp.ok) {
          throw new Error((data && data.error) || ("HTTP " + resp.status));
        }

        const byId = new Map(spatialCandidates.map(c => [c.id, c]));
        const mapped = (data.spots || [])
          .filter(s => byId.has(s.id))
          .map(s => ({
            name: String(s.name || byId.get(s.id).name).slice(0, 42),
            coords: byId.get(s.id).coords,
            idealFor: Array.isArray(s.idealFor) && s.idealFor.length ? s.idealFor : ["earthquake", "fire", "none"],
            aiReason: String(s.aiReason || ("Selected by " + (data.model || "Gemini") + " for safe evacuation."))
          }));

        if (mapped.length === 0) throw new Error("Proxy returned no matching candidate IDs.");

        safeSpots = mapped;
        lastAiEngine = (data.model || "Gemini") + " + Spatial";
        renderSafeSpots();
        setStatus("✅ " + (data.model || "Gemini") + " selected " + safeSpots.length + " optimal evacuation spots. Inspect pins on map, then Publish!", "ok");
      } catch (err) {
        safeSpots = runSpatialFallback();
        lastAiEngine = "Spatial AI Fallback";
        renderSafeSpots();
        setStatus("AI proxy fallback (" + err.message + ") → Spatial AI selected " + safeSpots.length + " safe spots automatically.", "err");
      } finally {
        analyzeBtn.disabled = false;
      }
    }

    function renderSafeSpots() {
      spotMarkersLayer.clearLayers();
      spotCountEl.textContent = safeSpots.length;
      publishBtn.disabled = !(optimizedGeoJson && safeSpots.length > 0);

      if (safeSpots.length === 0) {
        spotListEl.innerHTML = '<div style="font-size:11px; color:#64748b;">No safe spots yet. Run AI Finder or click "+ Click Map".</div>';
        return;
      }

      spotListEl.innerHTML = "";
      safeSpots.forEach((spot, idx) => {
        const isFloodOnly = spot.idealFor.includes("flood") && !spot.idealFor.includes("earthquake");
        const icon = L.divIcon({
          className: "",
          html: '<div class="safe-pin ' + (isFloodOnly ? "flood" : "") + '">' + (idx + 1) + "</div>",
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        L.marker(spot.coords, { icon })
          .bindPopup("<b>" + spot.name + "</b><br/><small>" + spot.idealFor.filter(x => x !== "none").join(", ") + "</small><br/><small>" + (spot.aiReason || "") + "</small>")
          .addTo(spotMarkersLayer);

        const item = document.createElement("div");
        item.className = "spot-item";
        const disasters = ["earthquake", "fire", "flood", "tsunami"];
        const tagsHtml = disasters.map(d => {
          const activeClass = spot.idealFor.includes(d) ? " active" : "";
          return '<button class="tag-btn' + activeClass + '" data-tag="' + d + '" data-idx="' + idx + '">' + d + "</button>";
        }).join("");

        item.innerHTML =
          '<div class="spot-head">' +
            '<input type="text" value="' + spot.name.replace(/"/g, "&quot;") + '" data-idx="' + idx + '" />' +
            '<button class="btn-red" data-del="' + idx + '">✕</button>' +
          "</div>" +
          '<div class="tags">' + tagsHtml + "</div>" +
          '<div class="reason">🤖 ' + (spot.aiReason || "Manual admin spot") + "</div>";
        spotListEl.appendChild(item);
      });

      spotListEl.querySelectorAll("input[data-idx]").forEach(inp => {
        inp.addEventListener("input", e => {
          safeSpots[Number(e.target.dataset.idx)].name = e.target.value;
        });
      });
      spotListEl.querySelectorAll("button[data-del]").forEach(btn => {
        btn.addEventListener("click", e => {
          safeSpots.splice(Number(e.target.dataset.del), 1);
          renderSafeSpots();
        });
      });
      spotListEl.querySelectorAll("button[data-tag]").forEach(btn => {
        btn.addEventListener("click", e => {
          const i = Number(e.target.dataset.idx);
          const tag = e.target.dataset.tag;
          const list = new Set(safeSpots[i].idealFor);
          if (list.has(tag)) list.delete(tag); else list.add(tag);
          list.add("none");
          safeSpots[i].idealFor = Array.from(list);
          renderSafeSpots();
        });
      });
    }

    addSpotModeBtn.addEventListener("click", () => {
      addSpotMode = !addSpotMode;
      addSpotModeBtn.textContent = addSpotMode ? "✅ Done Clicking" : "📍 + Click Map";
      addSpotModeBtn.className = addSpotMode ? "btn-gold" : "btn-dark";
      mapBanner.textContent = addSpotMode
        ? "CLICK ANYWHERE ON THE MAP to drop a custom Safe Spot"
        : "Preview Map • Inspect roads & AI safe zones";
    });

    map.on("click", (e) => {
      if (!addSpotMode) return;
      safeSpots.push({
        name: "Safe Zone " + (safeSpots.length + 1),
        coords: [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))],
        idealFor: ["earthquake", "fire", "flood", "tsunami", "none"],
        aiReason: "Verified and placed manually by campus administrator."
      });
      renderSafeSpots();
    });

    fileInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (!campusNameInput.value.trim()) {
        campusNameInput.value = file.name.replace(/\.(geo)?json$/i, "").replace(/[_-]+/g, " ").toUpperCase();
      }
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        processGeoJson(json);
        safeSpots = [];
        renderSafeSpots();
      } catch (err) {
        setStatus("Upload error: " + err.message, "err");
      }
    });

    analyzeBtn.addEventListener("click", runAiSafeSpotFinder);

    publishBtn.addEventListener("click", async () => {
      const name = campusNameInput.value.trim();
      const city = campusCityInput.value.trim() || "India";
      if (!name) {
        setStatus("Enter a Campus / Area Name before publishing.", "err");
        return;
      }
      const id = slugify(name);
      const geojsonStr = JSON.stringify(optimizedGeoJson);
      const sizeKB = Math.round(geojsonStr.length / 1024);
      if (sizeKB > 8500) {
        setStatus("Map is " + sizeKB + " KB (too large for a single mobile payload). Export a tighter campus area.", "err");
        return;
      }

      publishBtn.disabled = true;
      setStatus('Publishing "' + name + '" (' + sizeKB + " KB) to Firebase...");
      try {
        const now = Date.now();
        await set(ref(db, "campus_data/" + id), {
          id: id,
          name: name,
          city: city,
          center: mapCenter,
          safeSpots: safeSpots,
          geojsonStr: geojsonStr,
          aiEngine: lastAiEngine,
          updatedAt: now
        });
        await set(ref(db, "campus_index/" + id), {
          id: id,
          name: name,
          city: city,
          center: mapCenter,
          spotCount: safeSpots.length,
          roadCount: optimizedGeoJson.features.length,
          aiEngine: lastAiEngine,
          sizeKB: sizeKB,
          updatedAt: now
        });
        setStatus('✅ Published "' + name + '" (ID: ' + id + ")! It is now live in campus_index and ready for the student app.", "ok");
      } catch (err) {
        setStatus("Firebase write failed: " + err.message + ". Check Firebase Realtime Database rules.", "err");
      } finally {
        publishBtn.disabled = false;
      }
    });

    onValue(ref(db, "campus_index"), (snap) => {
      const data = snap.val() || {};
      const entries = Object.values(data).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      dbCountEl.textContent = entries.length;
      if (entries.length === 0) {
        dbListEl.innerHTML = '<div style="font-size:11px; color:#64748b;">No maps uploaded yet.</div>';
        return;
      }
      dbListEl.innerHTML = "";
      entries.forEach(c => {
        const row = document.createElement("div");
        row.className = "db-item";
        row.innerHTML =
          '<div class="spot-head">' +
            '<strong style="font-size:12px; color:#00d2d3;">' + c.name + "</strong>" +
            '<button class="btn-red" data-rm="' + c.id + '">Delete</button>' +
          "</div>" +
          '<div class="reason">' + (c.city || "") + " • " + (c.roadCount || 0) + " roads • " + (c.spotCount || 0) + " safe spots • " + (c.sizeKB || 0) + " KB (" + (c.aiEngine || "AI") + ")</div>";
        dbListEl.appendChild(row);
      });
      dbListEl.querySelectorAll("button[data-rm]").forEach(btn => {
        btn.addEventListener("click", async (e) => {
          const id = e.target.dataset.rm;
          if (!confirm('Delete campus "' + id + '" from Firebase?')) return;
          await remove(ref(db, "campus_index/" + id));
          await remove(ref(db, "campus_data/" + id));
        });
      });
    });

    document.getElementById("copyOverpassBtn").addEventListener("click", async () => {
      const query = [
        "[out:json][timeout:25];",
        "(",
        '  way["highway"]({{bbox}});',
        '  way["leisure"~"pitch|park|stadium|track|playground"]({{bbox}});',
        '  way["landuse"~"grass|recreation_ground"]({{bbox}});',
        '  node["emergency"="assembly_point"]({{bbox}});',
        '  way["building"]({{bbox}});',
        ");",
        "out body;",
        ">;",
        "out skel qt;"
      ].join("\n");
      try {
        await navigator.clipboard.writeText(query);
        setStatus("📋 Copied Overpass Turbo query! Open overpass-turbo.eu, zoom to any campus, paste, click Run → Export → GeoJSON.", "ok");
      } catch (err) {
        prompt("Copy this Overpass Turbo query:", query);
      }
    });
  </script>
</body>
</html>