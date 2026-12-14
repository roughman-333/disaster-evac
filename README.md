# 🛡️ Disaster Evac (v1.0.1) — CORS-Powered Emergency Evacuation System

**National AI Hackathon on CORS 2026 (IITTNiF) • Problem Statement #4: Disaster Preparedness for Schools**

**Disaster Evac** is an offline-resilient mobile and web evacuation platform powered by **Survey of India (SoI) CORS**, **AI-assisted safe-zone classification**, and **Uncertainty-Aware A\*** routing. Built for schools and university campuses, it dynamically reroutes students around live roadblocks to verified open-ground assembly zones, computes EGM2008 orthometric elevation for flood and tsunami safety, and coordinates live Squad and Medical SOS responses—scaling smoothly from budget No-ADR smartphones to dual-frequency L1+L5 RTK+ADR devices.

---

## 🔗 Live Deployments & Downloads

| Resource | Link |
|---|---|
| **Student Web App (Live)** | https://disaster-evac-map.vercel.app/ |
| **Admin Map & AI Safe-Spot Console** | https://disaster-evac-map.vercel.app/admin.html |
| **Standalone Android APK (`v1.0.1` — Expo EAS)** | https://expo.dev/accounts/karthik333p/projects/disaster-evac/builds/f9daf8a2-5fa6-4d5b-9f5e-dbd69d332d56 |
| **Demo Video, Technical Report & Backup APK (Google Drive)** | https://drive.google.com/drive/folders/1B3kofERmJ35eBxjsGpNk9fZP09FT0uKS?usp=drive_link |
| **Live Disaster Trigger & Hazard Console** | https://disaster-evac-map.vercel.app/demo_command.html |
---

## 🆕 Key Upgrades in v1.0.1 (Dec 13, 2026)

* **Empirically Validated Tier 1 (`RTK_ADR`) Field Performance:** Completed a 367-epoch Samsung S24 dual-frequency (`L1 + L5`) carrier-phase ADR field walk against SoI Region 3 `IVRS`, achieving **$0.114\text{ m}$ ($11.4\text{ cm}$)** stationary RMS (**96.8% reduction** vs. raw GPS), **$0.238\text{ m}$ ($23.8\text{ cm}$)** R95 (**96.0% reduction**), and **367 / 367** RTK-Kinematic Fix/Float epochs (`walk_summary.json`, `s24_walk/`).
* **v1.0.1 Android APK Release:** Published updated EAS build integrating S24 RTK+ADR calibration, **1 Hz GPS tracking**, tightened **$1.50\text{ m}$** A\* hazard buffering, and upgraded in-app **IVRS Replay** logic.
* **24/7 Cloud-Hosted SoI CORS Bridge:** Deployed `cors-bridge` to an always-on **Oracle Cloud Ubuntu VM** managed by **PM2** (with `pm2-logrotate`), streaming live SoI Region 3 `IVRS` RTCM3 corrections and syncing real-time `SoI IVRS LIVE • RTCM3` telemetry to Firebase without requiring a local laptop.
* **Path-Scoped Production Firebase Security Rules:** Replaced temporary Test Mode access with scoped Realtime Database rules governing `campus_index`, `campus_data`, `admin_auth`, `active_disaster`, `obstacles`, `sos_reports`, `squads`, `safe_spot_verifications`, and `cors_telemetry`.
* **Verified Multi-School Live Onboarding:** Onboarded and published **Accord School (Tirupati)** end-to-end via Overpass Turbo GeoJSON to `admin.html` to Firebase, syncing immediately to both the web app and Android APK alongside **SVU College of Engineering** and **IIT Tirupati** with zero code changes or redeployment.
### 🎛️ Using the Live Demo Trigger & Hazard Console (`demo_command.html`)

Open the live console at **https://disaster-evac-map.vercel.app/demo_command.html** (or `admin-console/demo_command.html` locally) and pick any published campus from the top dropdown to load its road network and safe spots. Broadcast emergencies to all connected student devices using the **Disaster Broadcast** buttons or hotkeys (**`1`** Earthquake, **`2`** Flash Flood, **`3`** Tsunami, **`4`** Fire, and **`0`** for **ALL CLEAR**). To test real-time Uncertainty-Aware A\* rerouting, choose an obstacle type and exclusion radius (`12m`–`60m` presets or slider), press **`H`** (or click **🎯 Drop Hazard**) to arm placement, and click any road to drop a roadblock—press **`Z`** (or **↩️ Undo Last**) to revert or click a hazard pin to remove it individually. Incoming student **Medical SOS** calls (with coordinates, fix tier, and orthometric elevation $H$) appear live in the triage panel to locate or resolve, and entering a 6-character **Squad Code** under **Live Squad Demo Overlay** lets you watch students reroute live on the map.
---

## 🏗️ System Architecture

```text
┌────────────────────────────────────┐      ┌─────────────────────────────────────┐
│   Survey of India CORS (Region 3)  │      │   Admin Console (admin.html)        │
│   IVRS Mountpoint • RTCM3 Stream   │      │   • Admin Register/Login (SHA-256)  │
└─────────────────┬──────────────────┘      │   • Overpass GeoJSON Map Upload     │
                  │ NTRIP / RTCM3           │   • Gemini AI Safe-Spot Finder      │
                  ▼                         │   • Live Multi-Campus Publishing    │
┌────────────────────────────────────┐      └──────────────────┬──────────────────┘
│   Oracle Cloud VM (cors-bridge)    │                         │ /api/ai-spots
│   Node.js + PM2 + pm2-logrotate    │                         │ (Vercel Proxy)
│   Live Telemetry -> cors_telemetry │                         ▼
└─────────────────┬──────────────────┘      ┌─────────────────────────────────────┐
                  │ Realtime Sync           │   Firebase Realtime Database        │
                  ▼                         │   (Path-Scoped Security Rules)      │
┌────────────────────────────────────┐      │   • campus_index / campus_data      │
│   Student App (v1.0.1 Android APK  │◄────►│   • active_disaster / obstacles     │
│   & Vercel Web App • 1 Hz GNSS)    │      │   • sos_reports / squads            │
│   • 3-Tier Adaptive GNSS Engine    │      │   • safe_spot_verifications         │
│   • Uncertainty-Aware A* Routing   │      │   • cors_telemetry / admin_auth     │
│   • Nearest-5 Safe Spots & Replay  │      └──────────────────▲──────────────────┘
│   • Offline Cache & Survival Guide │                         │ Live Triggers &
│   • Squad Locator & Medical SOS    │      ┌──────────────────┴──────────────────┐
└────────────────────────────────────┘      │   Demo Console (demo_command.html)  │
                                            │   • Instant Disaster Broadcast      │
                                            │   • Click-to-Drop Roadblocks        │
                                            └─────────────────────────────────────┘
```

---

## ✨ Core Capabilities

* **All-Condition 3-Tier Adaptive Positioning:** Automatically scales A\* hazard exclusion buffers, GPS movement jitter filters, and reported hazard radii across **Tier 1 (`RTK_ADR`)**, **Tier 2 (`DGNSS_CORS`, No-ADR)**, and **Tier 3 (`STD_GPS`)** based on live horizontal uncertainty ($\sigma_h$).
* **AI Safe-Spot Finder (Gemini + Spatial AI Fallback):** Analyzes uploaded OpenStreetMap school GeoJSON files via a server-side Vercel proxy (`/api/ai-spots`) to identify optimal assembly zones—open grounds for earthquakes/fires and reinforced elevated structures for floods/tsunamis—with plain-language safety rationales (`aiReason`) and deterministic offline fallback.
* **Orthometric Elevation ($H$) for Flood & Tsunami Refuge:** Converts GNSS ellipsoidal altitude ($h$) to Mean Sea Level orthometric height using the local EGM2008 geoid undulation ($H = h - N$) and attaches $H$ to every Medical SOS beacon.
* **Nearest-5 Dynamic Safe Spots:** Ranks disaster-appropriate assembly zones continuously as the user moves, keeping the mobile viewport clear while A\* evaluates the full campus road graph underneath.
* **Offline-First Evacuation Resilience:** Caches published campus vector road networks (`svu.json` plus synced Firebase campuses), runs A\* routing client-side, bundles an offline Survival Guide (Earthquake, Flood, Tsunami, Fire), and queues SOS/hazard writes when cellular networks drop.
* **Native Mobile Guidance (`v1.0.1` APK):** Uses native Android Text-to-Speech voice turn cues (`expo-speech`), haptic alert patterns, compass/gyro heading beam, 1 Hz GPS tracking, and two-finger map rotation.
* **Opt-In Friends Squad & Medical SOS:** Private 6-character Squad rooms let students view live friend locations, route to squadmates, frame all members on screen, and receive audio/haptic alerts if any member triggers Medical SOS.
* **Dedicated Admin & Live Demo Consoles:**
  * `public/admin.html`: SHA-256 authenticated console to upload Overpass Turbo GeoJSON files, run AI safe-spot detection, fine-tune pins, edit published campuses in place, and monitor live SOS reports.
  * `admin-console/demo_command.html`: Live judge-demo controller to broadcast disasters, drop custom-radius roadblocks with live cursor preview, and monitor Squad movement.

---

## 📡 3-Tier Adaptive Positioning & Uncertainty-Aware A\* Formulation

### Why a Single-Mode RTK App Fails in Real Schools

Centimeter-level RTK requires carrier-phase **Accumulated Delta Range (ADR)** measurements, which many budget and mid-range student smartphones lack or duty-cycle. In addition, cellular links to NTRIP casters can degrade during major disasters. **Disaster Evac** handles every hardware tier continuously using live horizontal accuracy $\sigma_h$ (meters):

| Operating Tier | Hardware & Signal Condition | Live Trigger | A\* Hazard Buffer $B(\sigma_h)$ | Jitter Filter $\tau_{\text{move}}$ | Reported Hazard Radius $R_{\text{rep}}$ |
|---|---|---|---|---|---|
| **Tier 1: `RTK_ADR`** | Dual-frequency `L1+L5` ADR phone (e.g., Samsung S24) or external RTK rover + SoI CORS | $\sigma_h \le 0.5\text{ m}$ | $\max(1.2,\; 2.5\,\sigma_h)$ *(v1.0.1 calibrated S24 floor: $1.50\text{ m}$)* | $0.25\text{ m}$ | $\operatorname{round}(8 + B(\sigma_h))$ |
| **Tier 2: `DGNSS_CORS` (No-ADR)** | Standard raw-GNSS phone without ADR + SoI `IVRS` DGNSS & RTS smoothing | $0.5\text{ m} \lt \sigma_h \le 2.5\text{ m}$ | $\min\!\big(B_{\text{raw}},\; \max(1.5,\; 2.5\,\sigma_h)\big)$ *(Dec 9 SVU mean: $1.82\text{ m}$)* | $0.60\text{ m}$ | $\operatorname{round}(8 + B(\sigma_h))$ |
| **Tier 3: `STD_GPS` (Offline / Basic)** | Basic phone without raw GNSS/CORS, heavy multipath, or caster offline | $\sigma_h \gt 2.5\text{ m}$ | $B_{\text{raw}} = \min\!\big(10,\; \max(4.5,\; 2.5\,\sigma_{\text{raw}})\big) = 6.35\text{ m}$ | $3.00\text{ m}$ | $\min\!\big(28,\; \max(18,\; \operatorname{round}(14 + \sigma_h))\big)$ |

### Uncertainty-Aware A\* Edge Pruning

Each reported hazard $o$ with base radius $R_{\text{base}}$ (default $18\text{ m}$) expands dynamically by the evacuee's active positioning buffer:

$$
R_{\text{eff}} = R_{\text{base}} + B(\sigma_h)
$$

For each road edge $(p_c, p_n)$ with midpoint $p_{\text{mid}} = \frac{p_c + p_n}{2}$, A\* prunes the edge as impassable if:

$$
\min\!\big(d(p_c, o),\; d(p_{\text{mid}}, o),\; d(p_n, o)\big) \le R_{\text{eff}}
$$

* **Statistical basis ($2.5\,\sigma_h$):** Under a 2D circular error model, scaling horizontal standard deviation by $\approx 2.45\text{--}2.5$ approximates a $95\%$ containment envelope.
* **Worked Corridor Example ($15\text{ m}$ debris hazard beside a $19\text{ m}$ school walkway):**
  * **Tier 1 (`RTK_ADR`, S24 calibrated):** $B = 1.50\text{ m} \implies R_{\text{eff}} = 16.50\text{ m}$ (safe walkway remains navigable).
  * **Tier 2 (`DGNSS_CORS` No-ADR, $\sigma_h = 0.704\text{ m}$):** $B = 1.82\text{ m} \implies R_{\text{eff}} = 16.82\text{ m}$ (walkway remains navigable even on No-ADR phones).
  * **Tier 3 (`STD_GPS`, $\sigma_{\text{raw}} = 2.539\text{ m}$):** $B_{\text{raw}} = 6.35\text{ m} \implies R_{\text{eff}} = 21.35\text{ m}$ (A\* conservatively closes the gap and detours around the block rather than risking GPS drift into debris).

### Geoid-Corrected Vertical Elevation

For vertical flood/tsunami evacuation and Medical SOS floor context, ellipsoidal altitude $h$ is converted to Mean Sea Level orthometric height $H$ using Tirupati's local EGM2008 geoid undulation ($N_{\text{EGM2008}} = -90.03\text{ m}$):

$$
H = h - N_{\text{EGM2008}}
$$

---

## 📊 Two-Tier Field Validation Results (SoI Region 3 `IVRS`)

Both hardware tiers were field-tested against live **Survey of India Region 3 (`IVRS`)** reference corrections, with processed datasets committed in this repository:

| Metric | Raw Smartphone GPS Baseline | Dec 9, 2026 — Tier 2 DGNSS + RTS (No-ADR) | Dec 13, 2026 — Tier 1 Samsung S24 (`L1+L5` + ADR RTK-Kinematic) |
|---|---|---|---|
| **Correction Mode** | Standalone GNSS | L1 Code-Only DGNSS + RTS Smoothing | RTK-Kinematic (GSDC-Tuned, Dual-Freq + ADR) |
| **Epochs Analyzed** | 163 epochs | 163 epochs | **367 / 367 epochs** (Fix / Float) |
| **Stationary 25 s RMS Error** | $3.668\text{ m}$ | $1.373\text{ m}$ *(63% reduction)* | **$0.114\text{ m}$ ($11.4\text{ cm}$)** *(96.8% reduction)* |
| **95% Horizontal Error (R95)** | Baseline | $2.382\text{ m}$ | **$0.238\text{ m}$ ($23.8\text{ cm}$)** *(96.0% reduction)* |
| **Mean Horizontal SD ($\sigma_h$)** | $2.539\text{ m}$ | $0.704\text{ m}$ *(72% reduction)* | Sub-decimeter kinematic spread |
| **A\* Routing Safety Buffer** | $6.35\text{ m}$ | $1.82\text{ m}$ | **$1.50\text{ m}$** *(calibrated buffer)* |
| **Dataset in Repo** | `walk_summary_dec9_dgnss.json` | `walk_summary_dec9_dgnss.json` | `walk_summary.json` & `s24_walk/` |

*Real-world smartphone GNSS accuracy varies with sky visibility, building multipath, and handset antenna quality; figures above reflect open-campus field walks under SoI Region 3 IVRS coverage.*

*(Judges can inspect the field walk live inside the app by long-pressing the top telemetry bar to unlock Demo mode and tapping **▶ IVRS REPLAY**.)*

---

## 🤖 AI Safe-Spot Classification & Zero-Code School Onboarding

Published live campuses currently include **SVU College of Engineering (Tirupati)**, **IIT Tirupati**, and **Accord School (Tirupati)**.

Adding any new school takes under 2 minutes with no code changes:

1. **Export from Overpass Turbo:** Open [overpass-turbo.eu](https://overpass-turbo.eu/), frame the school campus and connecting roads, run a `{{bbox}}` query exporting `highway`, `building`, `amenity="school"`, and open-ground (`leisure` / `landuse`) features, and click **Export -> GeoJSON**.
2. **Upload & Classify in `admin.html`:** Open `/admin.html`, click **New Map**, enter the school name and city, and upload the `.geojson` file. Spatial extraction scores open grounds and building attributes, then `/api/ai-spots` (Gemini API with deterministic Spatial AI fallback) selects non-overlapping safe zones tagged for `earthquake`, `fire`, `flood`, and `tsunami`.
3. **Verify & Publish:** Fine-tune pins if needed and click **Publish**. Firebase writes compact road graphs and safe spots to `campus_data/{id}` and `campus_index/{id}`, syncing immediately to both web and Android clients.

---

## 🌐 Coordinate Reference Systems (CRS) & Interoperable Formats

| Data Layer / Artifact | Format | Coordinate Reference System (CRS) |
|---|---|---|
| Campus Road Graphs & Safe Spots (`svu.json`, `iit tirupati.json`, `campus_paths.json`, Firebase campuses) | GeoJSON (`.geojson` / `.json`) | WGS84 (`EPSG:4326`) |
| SoI IVRS Field Validation (`walk_summary.json`, `walk_summary_dec9_dgnss.json`, `s24_walk/`) | Structured JSON / Tabular Metrics | WGS84 (`EPSG:4326`) + EGM2008 Vertical Datum ($H = h - N$) |
| Client Deliverables | Android `.apk` (`v1.0.1`) & Web Bundle | Expo / React Native + Leaflet |

---

## 🔐 Security, Privacy & Anti-Spam Architecture

* **Server-Side Secret Isolation:** `GEMINI_API_KEY` is stored in Vercel server-side environment variables for `/api/ai-spots`, and SoI NTRIP credentials live strictly in local/Oracle Cloud VM `.env` files outside version control.
* **Path-Scoped Firebase RTDB Rules:** Database access is scoped by node (`campus_index`, `campus_data`, `active_disaster`, `obstacles`, `sos_reports`, `squads`, `safe_spot_verifications`, `cors_telemetry`, `admin_auth`) rather than open Test Mode.
* **Admin Authentication:** `admin.html` hashes admin credentials with SHA-256 and enforces confirm-password registration (`admin_auth/accounts`).
* **Anti-Spam & Opt-In Privacy:** Student-reported obstacles auto-expire after **15 minutes** with **1-tap Undo**, and Squad location sharing requires an opt-in 6-character code with a live pause toggle.

---

## 📁 Repository Structure & Firebase Schema

```text
disaster-evac/
├── assets/                       # Adaptive Android app icons & splash assets
├── public/
│   ├── api/                      # Vercel serverless proxy (/api/ai-spots for Gemini AI)
│   └── admin.html                # Admin Login, GeoJSON Map Builder, AI Safe-Spot Editor & SOS Console
├── s24_walk/                     # Dec 13 Samsung S24 L1+L5 ADR RTK-Kinematic validation dataset
├── App.js                        # Core Expo React Native & Web app (1 Hz GNSS, A*, Replay, Squads, SOS)
├── app.json                      # Expo & Android APK configuration (v1.0.1)
├── campus_paths.json             # Campus routing pathway geometry (GeoJSON)
├── eas.json                      # Expo EAS Android APK build profiles
├── iit tirupati.json             # IIT Tirupati campus vector map (GeoJSON)
├── index.js                      # Application entry point
├── svu.json                      # Bundled offline SVU campus road graph (GeoJSON)
├── vercel.json                   # Vercel web & serverless routing config
├── walk_summary.json             # Active Dec 13 S24 RTK-Kinematic calibration summary (367 epochs)
├── walk_summary_dec9_dgnss.json  # Archived Dec 9 No-ADR DGNSS + RTS baseline summary (163 epochs)
├── package.json                  # Dependencies and scripts
└── LICENSE                       # Project license
```

*(Companion services—`cors-bridge` running under PM2 on Oracle Cloud and `admin-console/demo_command.html`—connect to the same Firebase Realtime Database. Local secrets such as `.env` files, `node_modules/`, `dist/`, `.expo/`, and `.vercel/` are excluded via `.gitignore`.)*

**Firebase Realtime Database Nodes:**
* `campus_index/{id}` & `campus_data/{id}` — Published school metadata, compact GeoJSON road graphs, and verified AI safe spots (SVU, IIT Tirupati, Accord School).
* `cors_telemetry` — Live Oracle Cloud SoI Region 3 `IVRS` stream health (`SoI IVRS LIVE • RTCM3`).
* `active_disaster` — Active alert mode (`none`, `earthquake`, `flood`, `tsunami`, `fire`).
* `obstacles/{id}` — Admin and student-reported roadblocks with radius, fix source, and 15-minute TTL.
* `sos_reports/{id}` — Medical SOS beacons with coordinates, positioning tier, and orthometric elevation $H$.
* `squads/{code}/members/{deviceId}` — Opt-in Squad member pins and shared SOS alerts.
* `safe_spot_verifications/{campusId}/{spotKey}/{deviceId}` — On-site verification check-ins.
* `admin_auth/accounts` — SHA-256 hashed administrator credentials.

---

## 🚀 Installation, Configuration & Deployment

### Prerequisites

* [Node.js](https://nodejs.org/) (v18+ LTS recommended)
* Global CLIs: `npm install -g eas-cli vercel`

### 1. Clone & Install

```bash
git clone https://github.com/roughman-333/disaster-evac.git
cd disaster-evac
npm install
```

### 2. Environment Configuration

* **Vercel Serverless Proxy (`/api/ai-spots`):** Configure `GEMINI_API_KEY` in Vercel Project Settings -> Environment Variables.
* **Oracle Cloud CORS Bridge (`cors-bridge/.env`):** Set `CORS_HOST`, `CORS_PORT`, `CORS_MOUNTPOINT=IVRS`, `CORS_USERNAME`, `CORS_PASSWORD`, `FIREBASE_DB_URL`, `DEFAULT_LAT`, `DEFAULT_LNG`, and `PORT` locally on the VM and manage the process with `pm2 start index.js --name cors-bridge`.

### 3. Run Locally

```bash
npx expo start
```

Press `w` to open the web build in your browser, or scan the QR code in Expo Go on Android.

### 4. Deploy Web Bundle (Vercel)

```bash
npx expo export --platform web
vercel dist --prod
```

*(Because the installed Android APK loads the live Vercel bundle inside its WebView, web deployments reach installed devices immediately without requiring an APK reinstall.)*

### 5. Build Standalone Android APK (EAS Cloud)

```bash
eas login
eas build -p android --profile preview
```

---

## 🧪 Judge & Live Demo Walkthrough

1. **Confirm Live SoI CORS Stream:** Open https://disaster-evac-map.vercel.app/ (or the `v1.0.1` Android APK) and check the top bar for **`SoI IVRS LIVE • RTCM3`**, fed continuously from the Oracle Cloud `cors-bridge`.
2. **Switch Between Published Campuses:** Toggle between **SVU College of Engineering**, **IIT Tirupati**, and **Accord School (Tirupati)** to confirm instant road-graph loading and A\* routing to open-ground assembly zones.
3. **Zero-Code School Onboarding (`/admin.html`):** Sign into `/admin.html`, load an existing campus (**✏️ Edit**) or upload any Overpass Turbo `.geojson` file, click **🤖 Run AI Finder**, and publish to Firebase.
4. **Live Disaster Broadcast & Dynamic Rerouting (`demo_command.html`):** Press **`1`** (Earthquake) to broadcast an emergency alert to connected phones, then press **`H`** and click a road ahead of the evacuee to trigger an immediate Uncertainty-Aware A\* reroute.
5. **Inspect Field Validation Replay:** Long-press the top telemetry bar in the student app to unlock Demo controls and tap **▶ IVRS REPLAY** to visualize the validated SoI `IVRS` walk against raw GPS.
6. **Verify Squad & Medical SOS:** Join a 6-character Squad code under **👥 Squad** on two phones, tap **🗺️ Fit All on Map**, and trigger **🚨 SOS Medical** to view live coordinates, positioning tier, and orthometric elevation $H$ across Squad devices and `admin.html`.

---

## ⚠️ Limitations & Future Scope

* **Smartphone GNSS Variability:** Carrier-phase ADR availability and multipath rejection vary widely across consumer Android devices; the 3-tier adaptive buffer mitigates lower-grade hardware safely, while `L1+L5` ADR phones (validated on Samsung S24) and external Bluetooth RTK rovers unlock decimeter-level Tier 1 performance.
* **Cellular Outages During Disasters:** Live RTCM3 streaming requires internet reachability to the SoI CORS caster; during outages, the app degrades gracefully to Tier 3 (`STD_GPS`) using locally cached campus vector maps and the offline Survival Guide.
* **Future Scope:** Multi-floor 3D indoor stair/corridor routing, BLE mesh peer-to-peer SOS relay during total cellular blackouts, and automated NDMA/CAP early-warning ingestion.

---

## 📚 Third-Party Datasets, Libraries & Credits

* **GNSS / CORS Reference Data:** Survey of India (SoI) National CORS Network (Region 3 `IVRS` mountpoint) & EGM2008 Geoid Model.
* **Geospatial Vector Data:** OpenStreetMap contributors (exported via [Overpass Turbo](https://overpass-turbo.eu/) in GeoJSON format).
* **AI & Cloud Infrastructure:** [Google Gemini API](https://ai.google.dev/) (via Vercel `/api/ai-spots`), [Firebase Realtime Database](https://firebase.google.com/), [Vercel](https://vercel.com/), and [Oracle Cloud Infrastructure](https://www.oracle.com/cloud/) (PM2-managed `cors-bridge`).
* **Core Frameworks:** [Expo](https://expo.dev/) & [React Native](https://reactnative.dev/) (`expo-location`, `expo-speech`, `expo-av`, `expo-keep-awake`, `react-native-webview`), [Leaflet](https://leafletjs.com/), [React-Leaflet](https://react-leaflet.js.org/), OpenStreetMap tiles, and Esri World Imagery tiles.
