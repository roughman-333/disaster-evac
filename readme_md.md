# 🛡️ Disaster Evac — CORS-Powered Emergency Evacuation App

**IITTNiF CORS Hackathon • Problem Statement #4: Disaster Preparedness for Schools**

**Disaster Evac** is a high-precision, offline-resilient mobile and web evacuation platform powered by **Survey of India (SoI) CORS** positioning, **AI-assisted safe-zone classification**, and **Uncertainty-Aware A\*** routing. Designed for schools and university campuses, it dynamically routes students around active roadblocks to the nearest verified assembly points, tracks orthometric elevation for flood and tsunami refuge, and coordinates live Squad and Medical SOS responses.

## 🔗 Live Deployments & Downloads

* **Student Web App (Live):** <https://disaster-evac-map.vercel.app/>
* **Admin Map & AI Safe-Spot Console:** <https://disaster-evac-map.vercel.app/admin.html>
* **Standalone Android APK (Expo EAS):** <https://expo.dev/accounts/karthik333p/projects/disaster-evac/builds/4ad0eddf-2dcc-40f8-b293-166a5cba5c9b>
* **Demo Video, Technical Report & Backup APK (Google Drive):** <https://drive.google.com/drive/folders/1B3kofERmJ35eBxjsGpNk9fZP09FT0uKS?usp=drive_link>

## 🏗️ System Architecture

```
┌───────────────────────────┐        ┌───────────────────────────────────┐
│   Survey of India CORS    │        │   Admin Console (admin.html)      │
│   (IVRS Mountpoint / RTK) │        │   • Register/Login (SHA-256)      │
└─────────────┬─────────────┘        │   • Upload/Edit School GeoJSON    │
              │ RTCM3 (cors-bridge)  │   • Gemini AI Safe-Spot Finder    │
              ▼                      └─────────────────┬─────────────────┘
┌───────────────────────────┐                          │ /api/ai-spots
│   Student App (Android    │◄──── Realtime Sync ─────►│ (Vercel Proxy)
│   APK / Expo WebView)     │                          ▼
│   • 3-Tier Adaptive GNSS  │        ┌───────────────────────────────────┐
│   • Uncertainty-Aware A*  │◄──────►│   Firebase Realtime Database      │
│   • Nearest-5 Safe Spots  │        │   • campus_index / campus_data    │
│   • Offline Guide & Cache │        │   • active_disaster / obstacles   │
│   • Squad & Medical SOS   │        │   • sos_reports / squads          │
└───────────────────────────┘        │   • safe_spot_verifications       │
                                     └─────────────────▲─────────────────┘
                                                       │ Live Triggers &
                                     ┌─────────────────┴─────────────────┐
                                     │   Demo Console (demo_command.html)│
                                     │   • Instant Disaster Broadcast    │
                                     │   • Click-to-Drop Roadblocks      │
                                     └───────────────────────────────────┘
```

## ✨ Key Features

* **All-Condition 3-Tier Positioning & Uncertainty-Aware A\* Routing:** Adapts seamlessly across **RTK + ADR**, **No-ADR SoI CORS DGNSS**, and **Standard Standalone GPS** by dynamically scaling hazard exclusion buffers ($2.5 \times \sigma_h$), movement jitter filters, and reported hazard radii.
* **AI Safe-Spot Finder (Gemini + Spatial AI Fallback):** Automatically analyzes uploaded school/campus GeoJSON layers via a server-side Gemini proxy (`/api/ai-spots`) to identify and classify optimal assembly zones (open grounds for earthquakes/fire; multi-story reinforced buildings for floods/tsunamis) with human-readable safety rationales.
* **Orthometric Elevation ($H$) for Flood & Tsunami Safety:** Converts ellipsoidal altitude ($h$) to Mean Sea Level orthometric height using the local EGM2008 geoid undulation ($H = h - N$) and transmits elevation $H$ with every Medical SOS alert.
* **Nearest-5 Dynamic Safe Spots:** Ranks disaster-appropriate assembly zones in real time as the student moves, keeping the map clutter-free while A\* evaluates the full campus network behind the scenes.
* **Offline-First Resilience:** Local vector road networks (`svu.json` + cached Firebase campuses), client-side A\* routing, an offline Disaster Survival Guide (Earthquake, Flood, Tsunami, Fire), and automatic offline write-queuing for SOS and hazard reports.
* **Native Mobile Experience:** Compiled Android APK with native Android Text-to-Speech voice cues (`expo-speech`), haptic alert patterns, gyro/compass torch beam, and two-finger map rotation.
* **Friends Squad Locator & Shared SOS:** 6-character Squad rooms allow students to share live map pins, route to friends, fit all squad members on screen, and receive instant audio/haptic alerts if a squad member triggers Medical SOS.
* **Dedicated Admin & Live Demo Consoles:**
  * `disaster-evac/public/admin.html`: Protected by Admin Register/Login; lets school administrators upload any OpenStreetMap GeoJSON, auto-detect safe zones via AI, edit existing published maps without re-uploading, and monitor incoming SOS alerts.
  * `admin-console/demo_command.html`: Standalone live-demonstration console for triggering disasters, dropping custom-radius roadblocks with cursor preview, and tracking student Squads in real time.

## 📡 Hardware Reality & All-Condition 3-Tier Adaptive Positioning Formula

### The Core Limitation: Most School Smartphones Lack ADR

Centimeter-level RTK requires carrier-phase **Accumulated Delta Range (ADR)** measurements, which are unsupported or duty-cycled on most budget and mid-range Android smartphones used in schools. Furthermore, cellular links to NTRIP CORS casters can drop during major disasters. A rigid RTK-only system would fail for the majority of real evacuees.

### Our Solution: Continuous 3-Tier Uncertainty-Aware Formulation

Rather than failing without ADR, **Disaster Evac** inspects the live horizontal accuracy $\sigma_h$ (in meters) and adapts its A\* hazard clearance buffer $B(\sigma_h)$, GPS movement jitter filter $\tau_{\text{move}}$, and crowdsourced hazard radius $R_{\text{rep}}$ across three operating tiers with no abrupt cliff jumps:

| Operating Tier | Hardware & Signal Condition | Live Trigger | A\* Hazard Buffer $B(\sigma_h)$ | Jitter Filter $\tau_{\text{move}}$ | Reported Hazard Radius $R_{\text{rep}}$ |
| ----- | ----- | ----- | ----- | ----- | ----- |
| **Tier 1: `RTK_ADR`** | External RTK rover or ADR-capable dual-frequency phone + SoI CORS | $\sigma_h \le 0.5\text{ m}$ | $\max(1.2,\; 2.5\,\sigma_h)$ | $0.25\text{ m}$ | $\operatorname{round}(8 + B(\sigma_h))$ |
| **Tier 2: `DGNSS_CORS` (No-ADR)** | Standard raw-GNSS phone without ADR + SoI IVRS DGNSS & RTS smoothing | $0.5\text{ m} \lt \sigma_h \le 2.5\text{ m}$ | $\min\!\big(B_{\text{raw}},\; \max(1.5,\; 2.5\,\sigma_h)\big)$ *(SVU mean: $1.82\text{ m}$)* | $0.60\text{ m}$ | $\operatorname{round}(8 + B(\sigma_h))$ |
| **Tier 3: `STD_GPS` (Offline / Basic)** | Basic phone without raw GNSS/CORS, indoor multipath, or caster offline | $\sigma_h \gt 2.5\text{ m}$ | $B_{\text{raw}} = \min\!\big(10,\; \max(4.5,\; 2.5\,\sigma_{\text{raw}})\big) = 6.35\text{ m}$ | $3.00\text{ m}$ | $\min\!\big(28,\; \max(18,\; \operatorname{round}(14 + \sigma_h))\big)$ |

### Uncertainty-Aware A\* Edge Pruning

Every hazard $o$ with base radius $R_{\text{base}}$ (default $18\text{ m}$) is expanded dynamically by the evacuee's positioning buffer:

$$
R_{\text{eff}} = R_{\text{base}} + B(\sigma_h)
$$

For every road edge $(p_c, p_n)$ with midpoint $p_{\text{mid}} = \frac{p_c + p_n}{2}$, A\* prunes the edge as impassable if:

$$
\min\!\big(d(p_c, o),\; d(p_{\text{mid}}, o),\; d(p_n, o)\big) \le R_{\text{eff}}
$$

* **Why $2.5\,\sigma_h$:** Under a 2D circular error distribution, scaling horizontal standard deviation by $\approx 2.45\text{--}2.5$ approximates a $95\%$ confidence containment envelope.
* **Worked Comparison (15 m Debris Hazard Next to a 19 m School Corridor):**
  * **Tier 1 (`RTK_ADR`, $\sigma_h = 0.20\text{ m}$):** $B = 1.20\text{ m} \implies R_{\text{eff}} = 16.20\text{ m}$ (corridor stays safely open).
  * **Tier 2 (`DGNSS_CORS` No-ADR, $\sigma_h = 0.704\text{ m}$):** $B = 1.82\text{ m} \implies R_{\text{eff}} = 16.82\text{ m}$ (corridor stays safely open even without ADR hardware).
  * **Tier 3 (`STD_GPS`, $\sigma_{\text{raw}} = 2.539\text{ m}$):** $B_{\text{raw}} = 6.35\text{ m} \implies R_{\text{eff}} = 21.35\text{ m}$ (A\* conservatively closes the narrow gap and detours around the block rather than risking GPS drift into debris).

### Geoid-Corrected Vertical Elevation

For flood/tsunami vertical evacuation and Medical SOS floor identification, GNSS ellipsoidal altitude $h$ is converted to Mean Sea Level orthometric height $H$ using the local EGM2008 geoid undulation ($N_{\text{EGM2008}} = -90.03\text{ m}$ for Tirupati):

$$
H = h - N_{\text{EGM2008}}
$$

## 🤖 AI Safe-Spot Classification Pipeline

When a school administrator uploads a campus GeoJSON file in `admin.html`, Disaster Evac runs a two-stage spatial + generative AI workflow:

1. **Spatial Feature Extraction:** Parses OpenStreetMap polygons, buildings, and road graphs to extract candidate assembly zones (scoring area in $\text{m}^2$, building floor levels, emergency tags, and distance to the nearest routable road).
2. **Gemini AI Classification (`/api/ai-spots`):** Sends compact candidate metadata to a server-side Google Gemini proxy, which selects the safest non-overlapping zones, assigns disaster suitability tags (`earthquake`, `fire`, `flood`, `tsunami`), and generates a concise justification (`aiReason`) displayed to students on the map.
3. **Automatic Spatial AI Fallback:** If the cloud AI endpoint is unreachable or offline, a deterministic Spatial AI heuristic automatically ranks and classifies open grounds and elevated shelters so school onboarding never stalls.

## 📊 Field Validation Results (SVU Campus IVRS Walk)

Evaluated using real smartphone GNSS observations processed against the **Survey of India CORS (`IVRS`)** mountpoint (`walk_summary.json`, 163 epochs):

| Metric | Raw Smartphone GPS | SoI IVRS (DGNSS + RTS, No-ADR) | Improvement |
| ----- | ----- | ----- | ----- |
| **Mean Horizontal SD ($\sigma_h$)** | $2.539\text{ m}$ | $0.704\text{ m}$ | **72% reduction** |
| **Stationary 25s RMS Error** | $3.668\text{ m}$ | $1.373\text{ m}$ | **63% reduction** |
| **Mean Correction Shift** | — | $4.189\text{ m}$ | True path alignment |
| **A\* Hazard Buffer ($2.5 \times \sigma_h$)** | $6.35\text{ m}$ | $1.82\text{ m}$ | Preserves narrow escape lanes |

*(Built-in **IVRS Replay** mode inside the app allows judges to replay all 163 epochs side-by-side on the live map by long-pressing the top telemetry bar to unlock Demo mode, then tapping **▶ IVRS REPLAY**.)*

## 🌐 Coordinate Reference Systems (CRS) & Interoperable Output Formats

| Data Layer / Output | Format | Coordinate Reference System (CRS) |
| ----- | ----- | ----- |
| Campus Road Networks & Safe Zones (`svu.json`, `iit tirupati.json`, `campus_paths.json`) | GeoJSON (`.geojson` / `.json`) | WGS84 (`EPSG:4326`) |
| GNSS / SoI IVRS Field Validation (`walk_summary.json`) | Structured JSON / Tabular Metrics | WGS84 (`EPSG:4326`) + EGM2008 Vertical Datum ($H = h - N$) |
| Mobile & Web Executables | Android `.apk` (EAS) & Web Bundle (Vercel) | Cross-platform Expo / React Native + Leaflet |

## 🏫 Practical Applicability for Schools & Security

* **Zero-Code School Onboarding (< 2 Minutes):** Any school principal or safety officer can export their school grounds from Overpass Turbo, upload the `.geojson` in `admin.html`, let Gemini AI mark safe assembly points, drag pins to fine-tune, and publish—all student phones sync immediately.
* **Security & Anti-Spam Safeguards:**
  * `GEMINI_API_KEY` is isolated server-side in Vercel (`/api/ai-spots`) and never exposed in client bundles.
  * Admin accounts use SHA-256 credential hashing with Confirm Password registration (`admin_auth/accounts`).
  * Student-reported hazards automatically expire after **15 minutes** and support **1-tap Undo** to prevent accidental map clutter.
  * Squad location sharing is strictly opt-in via private 6-character codes with a live pause toggle.

## 📁 Project Structure & Firebase Schema

```
src/
├── admin-console/
│   └── demo_command.html         # Standalone Live Demo Disaster Trigger & Obstacle Console
├── cors-bridge/
│   ├── index.js                  # SoI CORS NTRIP / RTCM3 telemetry bridge to Firebase
│   └── package.json              # Bridge dependencies (uses local .env, gitignored)
└── disaster-evac/
    ├── assets/                   # Adaptive Android app icons & splash assets
    ├── public/
    │   ├── api/                  # Vercel serverless proxy (/api/ai-spots for Gemini AI)
    │   └── admin.html            # Admin Register/Login, Map Builder, AI Safe-Spot Editor & SOS Console
    ├── App.js                    # Main Expo React Native & Web evacuation application
    ├── app.json                  # Expo & Android APK configuration (icons, permissions)
    ├── campus_paths.json         # Campus routing pathway dataset (GeoJSON)
    ├── eas.json                  # EAS Build cloud compilation profiles
    ├── iit tirupati.json         # IIT Tirupati campus vector map (GeoJSON)
    ├── index.js                  # Expo application entry point
    ├── LICENSE                   # Project license
    ├── package.json              # App dependencies & scripts
    ├── svu.json                  # Bundled offline SVU campus vector road network (GeoJSON)
    └── walk_summary.json         # Verified SoI IVRS vs. Raw GPS 163-epoch field walk dataset
```

*(Note: Local secrets such as `cors-bridge/.env` and `admin-console/firebase_key.json`, along with `node_modules/`, `dist/`, `.expo/`, and `.vercel/`, are excluded from version control via `.gitignore`.)*

**Firebase Realtime Database Nodes:**

* `campus_index/{id}` & `campus_data/{id}` — Published school/campus metadata, compact GeoJSON roads, and AI safe spots.
* `active_disaster` — Live disaster state (`none`, `earthquake`, `flood`, `tsunami`, `fire`).
* `obstacles/{id}` — Admin and student-reported roadblocks with radius, precision source, and TTL.
* `sos_reports/{id}` — Active Medical SOS beacons with coordinates, fix tier, and orthometric elevation $H$.
* `squads/{code}/members/{deviceId}` — Opt-in live Squad member pins and shared SOS status.
* `safe_spot_verifications/{campusId}/{spotKey}/{deviceId}` — On-site crowd verification check-ins.
* `cors_telemetry` & `admin_auth/accounts` — Live SoI IVRS caster telemetry and hashed admin accounts.

## 🚀 Installation, Configuration & Deployment

### Prerequisites

* [Node.js](https://nodejs.org/) (v18+ LTS recommended)
* Global CLIs: `npm install -g eas-cli vercel`

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git
cd disaster-evac
npm install
```

*(Optional — to run the SoI CORS telemetry bridge locally:)*

```bash
cd ../cors-bridge
npm install
node index.js
```

### 2. Configuration

* **Firebase Realtime Database:** Configured in `disaster-evac/App.js`, `disaster-evac/public/admin.html`, and `admin-console/demo_command.html`.
* **Gemini AI Proxy (`disaster-evac/public/api/`):** Set your `GEMINI_API_KEY` as a server-side environment variable in your Vercel project settings (never committed to client code).
* **CORS Bridge (`cors-bridge/.env`):** Store your Survey of India NTRIP caster credentials locally in `.env`.

### 3. Run Locally (Web / Expo Go)

```bash
cd disaster-evac
npx expo start
```

* Press `w` to launch in a browser, or scan the QR code with Expo Go on Android.

### 4. Export & Deploy Web App (Vercel)

```bash
cd disaster-evac
npx expo export --platform web
vercel dist --prod
```

*(Because the installed Android APK loads the live Vercel web bundle inside its WebView, web updates reach all installed phones immediately without rebuilding the APK.)*

### 5. Build Standalone Android APK (EAS Cloud)

```bash
cd disaster-evac
eas login
eas build -p android --profile preview
```

## 🧪 Judge & Demo Walkthrough

1. **Admin Onboarding (`admin.html`):** Open `/admin.html`, register an admin account (with confirm-password validation), sign in, and either load an existing published campus (**✏️ Edit**) or upload any school's Overpass Turbo `.geojson` to run **🤖 Run AI Finder** and publish safe spots.
2. **Trigger Disaster & Dynamic Rerouting (`admin-console/demo_command.html`):** Open `demo_command.html` on a laptop, press **`1`** (Earthquake) to broadcast an alert to all phones, then press **`H`** to arm obstacle placement and click any road ahead of a student to force an immediate Uncertainty-Aware A\* reroute.
3. **Verify CORS vs. Raw GPS Proof:** In the student app, long-press the top telemetry bar to reveal Demo controls and tap **▶ IVRS REPLAY** to watch the 163-epoch SVU Campus walk compare SoI IVRS DGNSS+RTS against raw smartphone GPS.
4. **Test Squad & Medical SOS:** Create/join a 6-character Squad code under **👥 Squad** on two phones, tap **🗺️ Fit All on Map**, and trigger **🚨 SOS Medical** to see exact coordinates, fix tier, and orthometric elevation $H$ appear live on both the squad phones and the Admin Console.

## ⚠️ Limitations & Future Scope

* **Smartphone GNSS Hardware Constraints:** Most consumer phones lack carrier-phase ADR; our 3-tier adaptive formula mitigates this safely, while external Bluetooth RTK rovers automatically unlock Tier 1 (`RTK_ADR`).
* **NTRIP Caster Availability:** Live RTCM3 streaming depends on cellular/internet reachability to the SoI CORS caster; during outages, the app degrades gracefully to Tier 3 (`STD_GPS`) with local vector maps and an offline Survival Guide.
* **Future Scope:** Multi-floor indoor 3D stair/corridor routing, BLE mesh peer-to-peer SOS relay during total cellular blackouts, and automated CAP/NDMA alert ingestion.

## 📚 Third-Party Datasets, Libraries & Declarations

* **GNSS / CORS Reference Data:** Survey of India (SoI) National CORS Network (`IVRS` mountpoint) & EGM2008 Geoid Model.
* **Geospatial Vector Data:** OpenStreetMap contributors (exported via [Overpass Turbo](https://overpass-turbo.eu/) in GeoJSON format).
* **AI & Cloud Services:**
  * [Google Gemini API](https://ai.google.dev/) (via Vercel serverless proxy `/api/ai-spots`) for automated evacuation safe-spot classification and safety reasoning.
  * [Firebase Realtime Database](https://firebase.google.com/) for real-time disaster alerts, hazard syncing, Squads, and multi-campus storage.
  * [Vercel](https://vercel.com/) for web hosting and serverless API proxying.
* **Core Frameworks & Libraries:**
  * [Expo](https://expo.dev/) & [React Native](https://reactnative.dev/) (`expo-location`, `expo-speech`, `expo-av`, `expo-keep-awake`, `react-native-webview`).
  * [Leaflet](https://leafletjs.com/), [React-Leaflet](https://react-leaflet.js.org/), OpenStreetMap tiles, and Esri World Imagery tiles.