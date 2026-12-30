import { WebView } from 'react-native-webview';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, Pressable,
  SafeAreaView, Platform, ActivityIndicator, Animated, Easing,
  TextInput, ScrollView, Vibration, StatusBar
} from 'react-native';
import { BlurView } from 'expo-blur';

let MapContainer, TileLayer, GeoJSON, Polyline, Circle, Marker, Popup, useMap, useMapEvents, L;

if (Platform.OS === 'web') {
  const rl = require('react-leaflet');
  MapContainer = rl.MapContainer;
  TileLayer = rl.TileLayer;
  GeoJSON = rl.GeoJSON;
  Polyline = rl.Polyline;
  Circle = rl.Circle;
  Marker = rl.Marker;
  Popup = rl.Popup;
  useMap = rl.useMap;
  useMapEvents = rl.useMapEvents;
  L = require('leaflet');
}

import { Audio } from 'expo-av';
import * as Location from 'expo-location';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Speech from 'expo-speech';
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, onValue, push, get, set, remove } from 'firebase/database';
import campusData from './svu.json';
import walkSummary from './walk_summary.json';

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

const OFFLINE_CACHE_KEY = 'disaster_evac_offline_cache_v1';
const OFFLINE_QUEUE_KEY = 'disaster_evac_offline_queue_v1';
const CAMPUS_INDEX_CACHE_KEY = 'disaster_evac_campus_index_v1';
const CAMPUS_DATA_CACHE_PREFIX = 'disaster_evac_campus_data_';
const LAST_CAMPUS_ID_KEY = 'disaster_evac_last_campus_id_v1';
const SPOT_VERIFY_CACHE_PREFIX = 'disaster_evac_spot_verify_';
const DEVICE_ID_KEY = 'disaster_evac_device_id_v1';
const VOICE_PREF_KEY = 'disaster_evac_voice_pref_v1';
const SQUAD_PREF_KEY = 'disaster_evac_squad_v1';

// Timers & thresholds
const HAZARD_TTL_MS = 15 * 60 * 1000; // User-reported hazards auto-clear after 15 minutes
const SAFE_SPOT_VERIFY_RADIUS_M = 35; // Student must be within 35m of a safe spot to verify it
const SAFE_SPOT_VERIFY_TTL_MS = 6 * 60 * 60 * 1000; // Crowd verifications stay valid for 6 hours
const SQUAD_MEMBER_TTL_MS = 2 * 60 * 60 * 1000; // Squad member pins stay visible for 2 hours
const SQUAD_SOS_ALERT_WINDOW_MS = 30 * 60 * 1000; // Auto-announce fresh SOS alerts within 30 minutes

// Offline Disaster Survival Guides (zero network required)
const DISASTER_GUIDES = {
  earthquake: {
    id: 'earthquake',
    label: 'Earthquake',
    icon: '🏚️',
    color: '#ff4757',
    headline: 'Drop, Cover, Hold On during shaking — then evacuate to open ground.',
    doNow: [
      'If indoors during shaking, DROP to hands and knees, take COVER under a sturdy desk, and HOLD ON until shaking stops.',
      'Once shaking stops, evacuate calmly via staircases to the nearest green open ground shown on the map.',
      'Stay clear of glass facades, brick boundary walls, tall trees, and overhead electric lines.',
      'Expect strong aftershocks — remain in the open assembly zone until campus authorities declare All Clear.'
    ],
    avoid: [
      'Do NOT use elevators or crowd narrow staircases while the building is actively shaking.',
      'Do NOT light matches or switches if you smell gas or see sparking wires.',
      'Do NOT re-enter cracked buildings to collect bags or laptops.'
    ],
    speechSummary: 'Earthquake survival guide. Drop, cover, and hold on while shaking lasts. Once shaking stops, use stairs, avoid glass and power lines, and move to the nearest open assembly ground.'
  },
  flood: {
    id: 'flood',
    label: 'Flood',
    icon: '🌊',
    color: '#1e90ff',
    headline: 'Move immediately to upper floors or high ground — never wade through moving water.',
    doNow: [
      'Move vertically to the 2nd floor or higher of a reinforced concrete building (check your orthometric height H on the top bar).',
      'Follow the highlighted route toward elevated campus buildings before low-lying roads submerge.',
      'Keep your phone dry and in power-saving mode; use SOS Medical with elevation H if trapped by rising water.',
      'Disconnect electrical appliances only if you are standing on dry ground.'
    ],
    avoid: [
      'Do NOT walk through moving water deeper than 15 cm — fast flow can knock you off your feet.',
      'Do NOT touch wet electrical poles, transformers, or submerged cables.',
      'Do NOT enter basements, underpasses, or open storm drains.'
    ],
    speechSummary: 'Flood survival guide. Move to upper floors or higher ground immediately. Never walk through moving water or near submerged power lines. Use SOS Medical with your elevation if trapped.'
  },
  tsunami: {
    id: 'tsunami',
    label: 'Tsunami',
    icon: '🌊',
    color: '#3742fa',
    headline: 'Evacuate inland or climb to the highest reinforced floor immediately — waves arrive in series.',
    doNow: [
      'If you feel a strong coastal quake or see sudden sea recession, evacuate inland and uphill immediately without waiting for sirens.',
      'If inland routes are blocked, climb vertically to the 3rd floor or rooftop of a sturdy reinforced concrete building.',
      'Stay on high ground for several hours — the first wave is often not the largest.',
      'Monitor official NDMA / INCOIS advisories before returning to low ground.'
    ],
    avoid: [
      'Do NOT go toward the coast or river mouths to watch incoming waves.',
      'Do NOT rely on cars if roads are gridlocked — evacuating on foot to high ground is faster.',
      'Do NOT assume danger has passed after the first surge recedes.'
    ],
    speechSummary: 'Tsunami survival guide. Move inland and uphill immediately, or climb to the highest reinforced concrete floor. Stay on high ground because multiple waves can follow.'
  },
  fire: {
    id: 'fire',
    label: 'Fire',
    icon: '🔥',
    color: '#ff7f50',
    headline: 'Stay low under smoke, exit upwind, and never use elevators.',
    doNow: [
      'Stay low (crawl if smoke is dense) where cleaner, cooler air remains near the floor.',
      'Check closed doors with the back of your hand before opening — if hot, use an alternate exit.',
      'Cover your nose and mouth with a damp cloth and evacuate upwind to an open assembly ground.',
      'If trapped in a room, close the door, seal gaps with wet cloth, stay near a window, and tap SOS Medical.'
    ],
    avoid: [
      'Do NOT use elevators — fire can disable power or open doors onto a burning floor.',
      'Do NOT open doors that feel hot or have smoke pouring from underneath.',
      'Do NOT stop to gather belongings or go back inside for any reason.'
    ],
    speechSummary: 'Fire survival guide. Stay low below the smoke, test doors with the back of your hand, never use elevators, and evacuate upwind to open ground.'
  }
};

// Cross-platform haptic feedback (Native Android/iOS, WebView bridge -> Native, and Mobile Browser)
const HAPTIC_PATTERNS = {
  tap: [25],
  hazard: [0, 120, 80, 120],
  disaster: [0, 260, 120, 260, 120, 320],
  arrived: [0, 80, 70, 160],
  sos: [0, 120, 80, 120, 80, 120, 160, 300]
};

const triggerHaptic = (kind = 'tap') => {
  const pattern = HAPTIC_PATTERNS[kind] || HAPTIC_PATTERNS.tap;
  try {
    if (Platform.OS !== 'web') {
      Vibration.vibrate(pattern);
      return;
    }
    if (typeof window !== 'undefined' && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'VIBRATE', pattern }));
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (e) {}
};

const getCardinalDirection = (deg) => {
  const dirs = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
};

const readStorage = (key, fallback) => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
};

const writeStorage = (key, value) => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
};

const getOrCreateDeviceId = () => {
  const existing = readStorage(DEVICE_ID_KEY, null);
  if (existing && typeof existing === 'string') return existing;
  const created = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  writeStorage(DEVICE_ID_KEY, created);
  return created;
};

const generateSquadCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
};

const sanitizeSquadCode = (raw) => {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
};

const getInitials = (name) => {
  const clean = String(name || 'FR').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'FR';
};

const escapeHtmlText = (str) => {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const formatAgeShort = (ts, nowMs) => {
  if (!ts) return 'live';
  const sec = Math.max(0, Math.floor((nowMs - Number(ts)) / 1000));
  if (sec < 45) return 'live';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  return `${Math.floor(sec / 3600)}h ago`;
};

const getSpotKey = (name, idx) => {
  const slug = String(name || `spot-${idx}`)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `spot-${idx}`;
};

// Progressive light-green -> dark-green styling as more students verify a safe spot
const getSafeSpotVisual = (count) => {
  if (count >= 4) {
    return {
      pinBg: '#14532d',
      pinBorder: '#86efac',
      pinText: '#ffffff',
      pinGlow: 'rgba(20, 83, 45, 0.95)',
      circleColor: '#14532d',
      circleFill: '#15803d',
      fillOpacity: 0.48,
      radius: 19,
      size: 27
    };
  }
  if (count >= 2) {
    return {
      pinBg: '#15803d',
      pinBorder: '#4ade80',
      pinText: '#ffffff',
      pinGlow: 'rgba(21, 128, 61, 0.85)',
      circleColor: '#15803d',
      circleFill: '#16a34a',
      fillOpacity: 0.38,
      radius: 18,
      size: 26
    };
  }
  if (count === 1) {
    return {
      pinBg: '#22c55e',
      pinBorder: '#166534',
      pinText: '#052e16',
      pinGlow: 'rgba(34, 197, 94, 0.75)',
      circleColor: '#22c55e',
      circleFill: '#4ade80',
      fillOpacity: 0.30,
      radius: 17,
      size: 25
    };
  }
  return {
    pinBg: '#86efac',
    pinBorder: '#16a34a',
    pinText: '#052e16',
    pinGlow: 'rgba(134, 239, 172, 0.55)',
    circleColor: '#86efac',
    circleFill: '#bbf7d0',
    fillOpacity: 0.22,
    radius: 15,
    size: 24
  };
};

// Field-calibrated smartphone benchmarks from Survey of India IVRS walk_summary.json (S24 L1+L5 RTK / DGNSS adaptive)
const VERIFIED_RAW_SD_M = walkSummary?.mean_horiz_sd_raw_m ?? 1.708;
const VERIFIED_CORS_SD_M = walkSummary?.mean_horiz_sd_cors_rts_m ?? 0.153;
const VERIFIED_RAW_RMS_M = walkSummary?.stationary_25s_rms_raw_m ?? 3.575;
const VERIFIED_CORS_RMS_M = walkSummary?.stationary_25s_rms_rts_m ?? 0.114;
const VERIFIED_RAW_R95_M = walkSummary?.stationary_25s_r95_raw_m ?? 5.889;
const VERIFIED_CORS_R95_M = walkSummary?.stationary_25s_r95_rts_m ?? 0.238;
const VERIFIED_SHIFT_M = walkSummary?.mean_correction_shift_m ?? 3.046;
const VERIFIED_CORS_BUFFER_M = walkSummary?.mean_astar_hazard_buffer_m ?? 1.5;
const VERIFIED_RAW_BUFFER_M = Number(Math.min(10, Math.max(4.5, 2.5 * VERIFIED_RAW_SD_M)).toFixed(2));
const SD_REDUCTION_PCT = Math.round(((VERIFIED_RAW_SD_M - VERIFIED_CORS_SD_M) / VERIFIED_RAW_SD_M) * 100);
const RMS_REDUCTION_PCT = Math.round(((VERIFIED_RAW_RMS_M - VERIFIED_CORS_RMS_M) / VERIFIED_RAW_RMS_M) * 100);
const R95_REDUCTION_PCT = Math.round(((VERIFIED_RAW_R95_M - VERIFIED_CORS_R95_M) / VERIFIED_RAW_R95_M) * 100);
const VERIFIED_ADR_PCT = walkSummary?.adr_valid_pct ?? 69.75;
const VERIFIED_Q1_FIX = walkSummary?.quality_breakdown?.Q1_RTK_Fix ?? 0;
const VERIFIED_Q2_FLOAT = walkSummary?.quality_breakdown?.Q2_RTK_Float ?? 0;
const VERIFIED_Q4_DGNSS = walkSummary?.quality_breakdown?.Q4_DGNSS ?? 0;
const VERIFIED_IS_RTK = walkSummary?.mode_selected === 'RTK_KINEMATIC_GSDC' || (VERIFIED_Q1_FIX + VERIFIED_Q2_FLOAT) > 0;
const VERIFIED_FIX_TIER = VERIFIED_IS_RTK ? 'RTK_ADR' : 'DGNSS_CORS';
const VERIFIED_SOURCE_TAG = VERIFIED_IS_RTK ? 'CORS_RTK_ADR' : 'CORS_DGNSS_RTS';
const VERIFIED_MODE_LABEL = VERIFIED_IS_RTK ? 'RTK+ADR' : 'DGNSS+RTS';
const VERIFIED_LOCK_SHORT = VERIFIED_IS_RTK ? 'Q1/Q2 RTK' : 'Q4 Lock';
const VERIFIED_QUALITY_SUMMARY = VERIFIED_IS_RTK
  ? `${VERIFIED_Q1_FIX + VERIFIED_Q2_FLOAT}/${walkSummary?.epochs_cors ?? 367} Q1/Q2 (${VERIFIED_Q1_FIX} Fix, ${VERIFIED_Q2_FLOAT} Float)`
  : `${VERIFIED_Q4_DGNSS}/${walkSummary?.epochs_cors ?? 163} Q4`;

const RAW_WALK_TRACK = Array.isArray(walkSummary?.raw_track) ? walkSummary.raw_track : [];
const CORS_WALK_TRACK = Array.isArray(walkSummary?.cors_track) ? walkSummary.cors_track : [];
const CORS_WALK_POINTS = Array.isArray(walkSummary?.cors_points) ? walkSummary.cors_points : [];
const TOTAL_REPLAY_EPOCHS = CORS_WALK_TRACK.length;

const TIRUPATI_GEOID_N = -90.03; // EGM2008 geoid undulation for Tirupati (m)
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
    aiReason: 'Large open sports ground (~4,800 m²) with wide structural clearance.'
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
];

const BUNDLED_SVU_META = {
  id: 'svu-bundled',
  name: 'SVU Campus (Offline Default)',
  city: 'Tirupati',
  center: DEFAULT_SVU_CENTER,
  spotCount: DEFAULT_SVU_SPOTS.length,
  roadCount: Array.isArray(campusData?.features) ? campusData.features.length : 0,
  aiEngine: 'Bundled Verified',
  isBundled: true
};

const hazardConfig = {
  fire: { icon: '🔥', color: '#ff4757', tip: 'Stay low to avoid smoke inhalation.' },
  debris: { icon: '🚧', color: '#ff9f43', tip: 'Watch for falling objects & unstable ground.' },
  flood: { icon: '🌊', color: '#1e90ff', tip: 'Do not enter moving water. Seek high ground.' },
  powerline: { icon: '⚡', color: '#feca57', tip: 'Keep 35ft away. Do NOT touch puddles.' },
  user_reported: { icon: '⚠️', color: '#ff4757', tip: 'User-reported hazard (auto-clears after 15 min).' }
};

function PopupAutoCloser() {
  const map = useMapEvents({
    popupopen: (e) => { setTimeout(() => { map.closePopup(e.popup); }, 3800); }
  });
  return null;
}
function MapTapPlacer({ enabled, onPick }) {
  useMapEvents({
    click: (e) => {
      if (!enabled || !e?.latlng) return;
      onPick([e.latlng.lat, e.latlng.lng]);
    }
  });
  return null;
}

const OPTIMAL_ZOOM = 17;

function MapRecenter({ coords, isSimulating, hasLiveFix, recenterTrigger, campusSwitchKey, activeCampusCenter, onGtaFlash, focusTarget, fitBoundsRequest }) {
  const map = useMap();
  const hasCenteredRef = useRef(false);
  const isGtaAnimatingRef = useRef(false);
  const handledSwitchKeyRef = useRef(0);
  const gtaTimersRef = useRef([]);

  const clearGtaTimers = () => {
    gtaTimersRef.current.forEach(t => clearTimeout(t));
    gtaTimersRef.current = [];
  };

  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 300);
    return () => {
      clearTimeout(t);
      clearGtaTimers();
    };
  }, [map]);

  useEffect(() => {
    const switchPending = campusSwitchKey !== handledSwitchKeyRef.current;
    if (!isGtaAnimatingRef.current && !switchPending) {
      hasCenteredRef.current = false;
    }
  }, [isSimulating, campusSwitchKey]);

  useEffect(() => {
    if (recenterTrigger > 0 && !isGtaAnimatingRef.current) {
      hasCenteredRef.current = true;
      map.flyTo(coords, OPTIMAL_ZOOM, { duration: 0.55 });
    }
  }, [recenterTrigger]);

  useEffect(() => {
    const switchPending = campusSwitchKey !== handledSwitchKeyRef.current;
    if (hasCenteredRef.current || isGtaAnimatingRef.current || switchPending) return;
    if (isSimulating) {
      hasCenteredRef.current = true;
      map.setView(coords, OPTIMAL_ZOOM);
    } else if (hasLiveFix) {
      hasCenteredRef.current = true;
      map.flyTo(coords, OPTIMAL_ZOOM, { duration: 0.55 });
    }
  }, [coords, isSimulating, hasLiveFix, campusSwitchKey, map]);

  // Fly smoothly to a specific Squad friend or SOS location
  useEffect(() => {
    if (focusTarget && focusTarget.trigger > 0 && Array.isArray(focusTarget.coords) && !isGtaAnimatingRef.current) {
      map.flyTo(focusTarget.coords, focusTarget.zoom || 18, { duration: 0.7 });
    }
  }, [focusTarget]);

  // Fit bounds to show user + all Squad friends simultaneously
  useEffect(() => {
    if (fitBoundsRequest && fitBoundsRequest.trigger > 0 && Array.isArray(fitBoundsRequest.points) && fitBoundsRequest.points.length >= 2 && !isGtaAnimatingRef.current) {
      map.fitBounds(fitBoundsRequest.points, { padding: [70, 70], maxZoom: 17, animate: true });
    }
  }, [fitBoundsRequest]);

  // Smooth GTA V-style transition: 3 distinct zoom-out beats -> aerial glide -> 3 distinct zoom-in beats
  useEffect(() => {
    if (campusSwitchKey <= 0 || campusSwitchKey === handledSwitchKeyRef.current || !Array.isArray(activeCampusCenter)) {
      return;
    }

    handledSwitchKeyRef.current = campusSwitchKey;
    clearGtaTimers();
    isGtaAnimatingRef.current = true;
    hasCenteredRef.current = true;

    const currentCenter = map.getCenter();
    const startZoom = Math.max(12, Math.min(18, Math.round(map.getZoom() || 16)));
    const dist = getDistanceInMeters(
      currentCenter.lat, currentCenter.lng,
      activeCampusCenter[0], activeCampusCenter[1]
    );

    const distSkyZoom = dist > 200000 ? 6 : dist > 35000 ? 8 : dist > 3000 ? 10 : 13;
    const skyZoom = Math.min(distSkyZoom, Math.max(5, startZoom - 3));
    const targetZoom = 16;

    const upSpan = startZoom - skyZoom;
    const up1 = Math.round(startZoom - upSpan / 3);
    const up2 = Math.round(startZoom - (upSpan * 2) / 3);
    const up3 = skyZoom;

    const downSpan = Math.max(3, targetZoom - skyZoom);
    const down1 = Math.round(skyZoom + downSpan / 3);
    const down2 = Math.round(skyZoom + (downSpan * 2) / 3);
    const down3 = targetZoom;

    // 430ms per hop = Leaflet's 250ms smooth zoom + 180ms crisp GTA V beat
    const schedule = [
      { delay: 40, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(up1, { animate: true }); } },
      { delay: 470, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(up2, { animate: true }); } },
      { delay: 900, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(up3, { animate: true }); } },
      // Brief pause at max altitude (GeoJSON swaps silently at ~1200ms), then smooth glide
      { delay: 1380, fn: () => { map.panTo(activeCampusCenter, { animate: true, duration: 0.7, easeLinearity: 0.25 }); } },
      { delay: 2200, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(down1, { animate: true }); } },
      { delay: 2630, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(down2, { animate: true }); } },
      { delay: 3060, fn: () => { if (onGtaFlash) onGtaFlash(); map.setZoom(down3, { animate: true }); } },
      { delay: 3450, fn: () => { isGtaAnimatingRef.current = false; } }
    ];

    schedule.forEach(({ delay, fn }) => {
      gtaTimersRef.current.push(setTimeout(fn, delay));
    });

    return () => clearGtaTimers();
  }, [campusSwitchKey]);

  return null;
}

function WalkBoundsFitter({ showFieldProof, coords }) {
  const map = useMap();
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (showFieldProof && !prevOpenRef.current) {
      const allPts = [...CORS_WALK_TRACK, ...RAW_WALK_TRACK];
      if (allPts.length > 1) {
        map.fitBounds(allPts, { padding: [80, 90], maxZoom: 19, animate: true });
      }
    } else if (!showFieldProof && prevOpenRef.current) {
      map.flyTo(coords, OPTIMAL_ZOOM, { duration: 0.6 });
    }
    prevOpenRef.current = showFieldProof;
  }, [showFieldProof, map]);

  return null;
}

const injectLeafletCSS = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;

  if (!document.getElementById('leaflet-css-link')) {
    const link = document.createElement('link');
    link.id = 'leaflet-css-link';
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);
  }

  if (!document.getElementById('leaflet-css')) {
    const style = document.createElement('style');
    style.id = 'leaflet-css';
    style.innerHTML = `
      * { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; }
      input, textarea { -webkit-user-select: text !important; user-select: text !important; }
      html, body, #root { margin: 0; padding: 0; overflow: hidden; height: 100%; background: #1c1e21 !important; }
      .leaflet-container { background: #1c1e21 !important; touch-action: none !important; position: relative; overflow: hidden; }
      .leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%); }
      .nav-rotator {
        position: relative;
        width: 120px;
        height: 120px;
        display: flex;
        justify-content: center;
        align-items: center;
        transition: transform 0.1s linear;
        pointer-events: none;
      }
      .nav-torch {
        position: absolute;
        top: 2px;
        left: 50%;
        width: 96px;
        height: 58px;
        transform: translateX(-50%);
        background: radial-gradient(
          circle at 50% 100%,
          rgba(226, 183, 20, 0.58) 0%,
          rgba(226, 183, 20, 0.25) 45%,
          rgba(226, 183, 20, 0) 85%
        );
        clip-path: polygon(50% 100%, 10% 0%, 90% 0%);
        pointer-events: none;
      }
      .nav-torch-cors {
        background: radial-gradient(
          circle at 50% 100%,
          rgba(0, 210, 211, 0.62) 0%,
          rgba(0, 210, 211, 0.26) 45%,
          rgba(0, 210, 211, 0) 85%
        );
      }
      .nav-circle {
        position: relative;
        z-index: 2;
        width: 28px;
        height: 28px;
        background: #e2b714;
        border: 2.5px solid #111;
        border-radius: 50%;
        display: flex;
        justify-content: center;
        align-items: center;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.65);
        pointer-events: auto;
      }
      .nav-circle-cors {
        background: #00d2d3;
      }
      .raw-gps-dot {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        background: rgba(255, 107, 107, 0.96);
        border: 2.5px solid #111;
        color: #111;
        font-size: 7.5px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 12px rgba(255, 107, 107, 0.85);
      }
      .safe-spot-pin {
        border-radius: 50%;
        font-size: 11px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.25s ease;
      }
      .friend-pin-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        pointer-events: auto;
      }
      .friend-pin {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: #a855f7;
        border: 2.5px solid #f5f3ff;
        color: #ffffff;
        font-size: 10px;
        font-weight: 900;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 10px rgba(168, 85, 247, 0.8);
      }
      .friend-pin.safe {
        background: #10b981;
        border-color: #d1fae5;
        box-shadow: 0 2px 10px rgba(16, 185, 129, 0.85);
      }
      .friend-pin.sos {
        width: 32px;
        height: 32px;
        background: #ff4757;
        border: 2.5px solid #ffffff;
        box-shadow: 0 0 0 6px rgba(255, 71, 87, 0.35), 0 0 16px rgba(255, 71, 87, 0.95);
        animation: breathe 1.05s infinite ease-in-out;
      }
      .friend-name-tag {
        margin-top: 2px;
        background: rgba(17, 19, 24, 0.92);
        color: #f8fafc;
        border: 1px solid #a855f7;
        border-radius: 6px;
        padding: 1px 5px;
        font-size: 9px;
        font-weight: 800;
        white-space: nowrap;
      }
      .friend-name-tag.sos {
        border-color: #ff4757;
        color: #fecaca;
      }
      .leaflet-popup-content-wrapper, .leaflet-popup-tip { background: #2a2c2f; color: #d1d0c5; border: 1px solid #e2b714; }
      .hazard-badge { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; background: rgba(20, 20, 20, 0.9); border-radius: 50%; font-size: 14px; box-shadow: 0 4px 10px rgba(0,0,0,0.6); animation: breathe 1.5s infinite ease-in-out; }
      .walk-pin { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; font-size: 10px; font-weight: 800; color: #111; border: 2px solid #111; box-shadow: 0 2px 8px rgba(0,0,0,0.6); }
      @keyframes breathe { 0% { transform: scale(0.92); } 50% { transform: scale(1.14); } 100% { transform: scale(0.92); } }
      .safe-zone-glow {
        filter: drop-shadow(0 0 8px #0b6623) drop-shadow(0 0 16px #1e8449);
        animation: safePulse 2s infinite ease-in-out;
      }
      @keyframes safePulse {
        0%, 100% { filter: drop-shadow(0 0 6px #0b6623) drop-shadow(0 0 12px #1e8449); }
        50% { filter: drop-shadow(0 0 12px #0b6623) drop-shadow(0 0 24px #27ae60); }
      }
    `;
    document.head.appendChild(style);
  }
};

const theme = {
  background: '#323437', primary: '#e2b714', textActive: '#d1d0c5', textMuted: '#646669',
  earthquake: '#ff4757', flood: '#1e90ff', tsunami: '#3742fa', fire: '#ff7f50', safe: '#2ed573', danger: '#ff4757'
};

function getDistanceInMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const p1 = lat1 * Math.PI / 180; const p2 = lat2 * Math.PI / 180;
  const dp = (lat2 - lat1) * Math.PI / 180; const dl = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getBearingDegrees(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * Math.PI / 180;
  const p2 = lat2 * Math.PI / 180;
  const dl = (lon2 - lon1) * Math.PI / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

function buildGraph(geoJson) {
  const graph = {};
  if (!geoJson || !Array.isArray(geoJson.features)) return graph;
  const addLine = (coords) => {
    if (!Array.isArray(coords) || coords.length < 2) return;
    for (let i = 0; i < coords.length - 1; i++) {
      const p1 = coords[i];
      const p2 = coords[i + 1];
      if (!Array.isArray(p1) || !Array.isArray(p2)) continue;
      const lat1 = Number(p1[1]);
      const lng1 = Number(p1[0]);
      const lat2 = Number(p2[1]);
      const lng2 = Number(p2[0]);
      if (!Number.isFinite(lat1) || !Number.isFinite(lng1) || !Number.isFinite(lat2) || !Number.isFinite(lng2)) continue;
      const id1 = `${lat1.toFixed(7)},${lng1.toFixed(7)}`;
      const id2 = `${lat2.toFixed(7)},${lng2.toFixed(7)}`;
      const dist = getDistanceInMeters(lat1, lng1, lat2, lng2);
      if (id1 === id2 || dist < 0.05) continue;
      if (!graph[id1]) graph[id1] = { coords: [lat1, lng1], edges: [] };
      if (!graph[id2]) graph[id2] = { coords: [lat2, lng2], edges: [] };
      graph[id1].edges.push({ to: id2, distance: dist });
      graph[id2].edges.push({ to: id1, distance: dist });
    }
  };
  geoJson.features.forEach(feature => {
    const geom = feature?.geometry;
    if (!geom) return;
    if (geom.type === 'LineString') {
      addLine(geom.coordinates);
    } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
      geom.coordinates.forEach(addLine);
    }
  });
  return graph;
}

function getNearestNode(graph, targetLat, targetLng) {
  let nearestId = null; let minDistance = Infinity;
  Object.keys(graph).forEach(id => {
    let [nodeLat, nodeLng] = graph[id].coords;
    let dist = getDistanceInMeters(targetLat, targetLng, nodeLat, nodeLng);
    if (dist < minDistance) { minDistance = dist; nearestId = id; }
  });
  return nearestId;
}

// Perpendicular projection of a point onto a road segment (cos(lat)-scaled for metric accuracy)
function projectOntoSegment(lat, lng, aLat, aLng, bLat, bLng) {
  const cosLat = Math.cos(((aLat + bLat) * 0.5) * Math.PI / 180);
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;
  const px = lng * cosLat;
  const py = lat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  const projLat = aLat + t * (bLat - aLat);
  const projLng = aLng + t * (bLng - aLng);
  return {
    coords: [projLat, projLng],
    dist: getDistanceInMeters(lat, lng, projLat, projLng)
  };
}

// Snap any off-road building/pin position straight onto the closest point along the road network
function snapToRoadSegment(graph, targetLat, targetLng) {
  let best = null;
  const seen = new Set();
  Object.keys(graph).forEach(u => {
    const [aLat, aLng] = graph[u].coords;
    graph[u].edges.forEach(edge => {
      const v = edge.to;
      const key = u < v ? `${u}|${v}` : `${v}|${u}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (!graph[v]) return;
      const [bLat, bLng] = graph[v].coords;
      const proj = projectOntoSegment(targetLat, targetLng, aLat, aLng, bLat, bLng);
      if (!best || proj.dist < best.dist) {
        best = {
          coords: proj.coords,
          dist: proj.dist,
          u,
          v,
          distToU: getDistanceInMeters(proj.coords[0], proj.coords[1], aLat, aLng),
          distToV: getDistanceInMeters(proj.coords[0], proj.coords[1], bLat, bLng)
        };
      }
    });
  });
  return best;
}

// Uncertainty-Aware A* Algorithm: continuous point-to-segment hazard pruning with dynamic buffer (2.5 * sd_h)
function calculateAStarRoute(graph, startId, goalId, activeDisaster, obstacles = [], userHazardBufferM = VERIFIED_CORS_BUFFER_M) {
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
      if (!graph[neighbor]) return;
      let [cLat, cLng] = graph[current].coords;
      let [nLat, nLng] = graph[neighbor].coords;
      let edgeRiskPenalty = 0;
      let isBlocked = false;
      for (const obs of obstacles) {
        if (!obs || !Number.isFinite(Number(obs.lat)) || !Number.isFinite(Number(obs.lng))) continue;
        const effectiveRadius = (obs.radius || 18) + userHazardBufferM;
        const dMin = projectOntoSegment(Number(obs.lat), Number(obs.lng), cLat, cLng, nLat, nLng).dist;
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

// Segment-snapped A*: exits straight from buildings onto the closest road edge and follows every road vertex/curve
function calculateSnappedAStar(graph, originCoords, destCoords, activeDisaster, obstacles = [], userHazardBufferM = VERIFIED_CORS_BUFFER_M, precomputedStartSnap = null) {
  if (!originCoords || !destCoords) return { path: [], cost: Infinity, riskPenalty: Infinity };
  const startSnap = precomputedStartSnap || snapToRoadSegment(graph, originCoords[0], originCoords[1]);
  const goalSnap = snapToRoadSegment(graph, destCoords[0], destCoords[1]);
  if (!startSnap || !goalSnap) return { path: [], cost: Infinity, riskPenalty: Infinity };

  const localGraph = { ...graph };
  const cloneNode = (id) => {
    if (localGraph[id] === graph[id]) {
      localGraph[id] = { coords: graph[id].coords, edges: [...graph[id].edges] };
    }
  };

  localGraph.__START__ = {
    coords: startSnap.coords,
    edges: [
      { to: startSnap.u, distance: startSnap.distToU },
      { to: startSnap.v, distance: startSnap.distToV }
    ]
  };
  localGraph.__GOAL__ = { coords: goalSnap.coords, edges: [] };

  [goalSnap.u, goalSnap.v].forEach(id => {
    cloneNode(id);
    const d = id === goalSnap.u ? goalSnap.distToU : goalSnap.distToV;
    localGraph[id].edges.push({ to: '__GOAL__', distance: d });
  });

  const sameSegment =
    (startSnap.u === goalSnap.u && startSnap.v === goalSnap.v) ||
    (startSnap.u === goalSnap.v && startSnap.v === goalSnap.u);
  if (sameSegment) {
    localGraph.__START__.edges.push({
      to: '__GOAL__',
      distance: getDistanceInMeters(startSnap.coords[0], startSnap.coords[1], goalSnap.coords[0], goalSnap.coords[1])
    });
  }

  const res = calculateAStarRoute(localGraph, '__START__', '__GOAL__', activeDisaster, obstacles, userHazardBufferM);
  if (!res.path.length || res.cost === Infinity) return res;

  const fullPath = [];
  if (startSnap.dist > 1.5) fullPath.push(originCoords);
  res.path.forEach(pt => {
    const last = fullPath[fullPath.length - 1];
    if (!last || getDistanceInMeters(last[0], last[1], pt[0], pt[1]) > 0.25) {
      fullPath.push(pt);
    }
  });
  if (goalSnap.dist > 1.5) {
    const last = fullPath[fullPath.length - 1];
    if (!last || getDistanceInMeters(last[0], last[1], destCoords[0], destCoords[1]) > 0.25) {
      fullPath.push(destCoords);
    }
  }
  return {
    ...res,
    path: fullPath,
    cost: res.cost + startSnap.dist + goalSnap.dist,
    goalSnapNode: goalSnap.distToU <= goalSnap.distToV ? goalSnap.u : goalSnap.v
  };
}
function scoreSafeSpotAI(
  spot,
  graph,
  goalNodeId,
  disasterType,
  obstacles,
  bufferM,
  verifyCount = 0,
  routeCost = Infinity,
  routeRiskPenalty = 0,
  baselineOrthoH = CAMPUS_BASELINE_ORTHO_H,
  corsControlPoints = CORS_CONTROL_POINTS
) {
  const isVerticalThreat = disasterType === 'flood' || disasterType === 'tsunami';
  const matchesDisaster = Array.isArray(spot.idealFor) && spot.idealFor.includes(disasterType);
  const graphExits = goalNodeId && graph[goalNodeId] ? graph[goalNodeId].edges.length : 1;
  const escapeExits = Math.max(graphExits, Number(spot.exitCount) || 1);
  const nameLower = String(spot.name || '').toLowerCase();
  const inferredElevated = spot.isElevatedRefuge ?? /roof|block|floor|tower|hill|terrace|building/.test(nameLower);
  const spotOrthoH = Number.isFinite(Number(spot.orthoHeightM))
    ? Number(spot.orthoHeightM)
    : Number((baselineOrthoH + (inferredElevated ? 9.5 : 0.4)).toFixed(1));
  const deltaH = Number((spotOrthoH - baselineOrthoH).toFixed(1));

  // Measure CORS geodetic anchoring distance against active campus Control Points
  let nearestCpDistM = Number.isFinite(Number(spot.corsNearestDistM)) ? Number(spot.corsNearestDistM) : Infinity;
  let nearestCpId = spot.corsAnchorId || null;
  if (Array.isArray(corsControlPoints) && corsControlPoints.length > 0 && Array.isArray(spot.coords)) {
    corsControlPoints.forEach(cp => {
      if (!cp || !Array.isArray(cp.coords)) return;
      const d = getDistanceInMeters(spot.coords[0], spot.coords[1], cp.coords[0], cp.coords[1]);
      if (d < nearestCpDistM) {
        nearestCpDistM = Math.round(d);
        nearestCpId = cp.id || 'CORS-CP';
      }
    });
  }
  const isCorsAnchored = Boolean(spot.corsAnchored || (Number.isFinite(nearestCpDistM) && nearestCpDistM <= 1200));
  const isPrecisionFix = bufferM <= 2.5;
  const corsDatumPts = isCorsAnchored
    ? (nearestCpDistM <= 450 ? (isPrecisionFix ? 10 : 7) : (isPrecisionFix ? 8 : 5))
    : (isPrecisionFix ? 5 : 2);

  if (routeCost === Infinity) {
    return {
      score: 0,
      evacPriority: -Infinity,
      escapeExits,
      orthoHeightM: spotOrthoH,
      deltaH,
      corsAnchored: isCorsAnchored,
      nearestCpId,
      nearestCpDistM: Number.isFinite(nearestCpDistM) ? nearestCpDistM : null,
      capacityStudents: Number(spot.capacityStudents) || null,
      summary: 'Blocked under current ±' + bufferM.toFixed(2) + 'm buffer'
    };
  }

  // Live obstacle clearance minus active GNSS/CORS uncertainty buffer
  let minMargin = 60;
  obstacles.forEach(obs => {
    const d = getDistanceInMeters(spot.coords[0], spot.coords[1], obs.lat, obs.lng);
    const margin = d - ((obs.radius || 18) + bufferM);
    if (margin < minMargin) minMargin = margin;
  });
  const hazardClearancePts = minMargin <= 0 ? 0 : Math.min(12, Math.round((minMargin / 45) * 12));
  const riskDeduct = Math.min(13, routeRiskPenalty / 15);
  const routePts = Math.max(0, Math.round(13 - riskDeduct));
  const crowdPts = Math.min(10, verifyCount * 4);

  let sitePts = 0;
  let summary = '';
  const openArea = Number(spot.openAreaSqM) || (matchesDisaster ? 2000 : 800);
  // Shrink effective radius by active GNSS/CORS buffer so CORS demonstrably preserves usable safe area
  const eqRadiusM = Math.sqrt(Math.max(100, openArea) / Math.PI);
  const effectiveAreaSqM = Math.round(Math.PI * Math.pow(Math.max(3, eqRadiusM - bufferM * 0.5), 2));
  const capacityStudents = Number(spot.capacityStudents) || Math.max(15, Math.round(effectiveAreaSqM / 2));

  if (isVerticalThreat) {
    const elevPts = deltaH <= 0 ? 3 : Math.min(32, Math.round((deltaH / 10) * 32));
    const refugePts = (inferredElevated || matchesDisaster) ? 14 : 4;
    const exitPts = Math.min(9, escapeExits * 3);
    sitePts = elevPts + refugePts + exitPts;
    summary = `EGM2008 H:${spotOrthoH}m (${deltaH >= 0 ? '+' : ''}${deltaH}m) • ~${capacityStudents} cap • ${escapeExits} exits`;
  } else {
    const rawClearance = Number(spot.buildingClearanceM) || (matchesDisaster ? 20 : 6);
    const effClearance = Math.max(0, Math.round(rawClearance - bufferM));
    const areaPts = Math.min(22, Math.round((effectiveAreaSqM / 4000) * 22));
    const bldgPts = Math.min(18, Math.round((effClearance / 28) * 18));
    const exitPts = Math.min(15, escapeExits * 5);
    sitePts = areaPts + bldgPts + exitPts;
    summary = `${effectiveAreaSqM}m² (~${capacityStudents} ppl) • ${effClearance}m safe gap • ${escapeExits} exits`;
  }

  const finalScore = Math.max(1, Math.min(100, sitePts + corsDatumPts + hazardClearancePts + routePts + crowdPts));
  const evacPriority = Number(((finalScore * 0.4) - (routeCost / 5)).toFixed(2));
  return {
    score: finalScore,
    evacPriority,
    escapeExits,
    orthoHeightM: spotOrthoH,
    deltaH,
    corsAnchored: isCorsAnchored,
    nearestCpId,
    nearestCpDistM: Number.isFinite(nearestCpDistM) ? nearestCpDistM : null,
    capacityStudents,
    summary
  };
}
function computeBestSafeRoute(
  graph,
  originCoords,
  disasterType,
  obstacles,
  bufferM,
  safeSpotsList,
  lockedSpotName = null,
  spotStatsMap = {},
  baselineOrthoH = CAMPUS_BASELINE_ORTHO_H,
  corsControlPoints = CORS_CONTROL_POINTS
) {
  if (!originCoords || !disasterType || disasterType === 'none' || !Array.isArray(safeSpotsList) || safeSpotsList.length === 0) {
    return { path: [], cost: Infinity, targetName: null, aiScore: 0, spotScores: {}, lockedSpotBlocked: false };
  }
  if (!graph || Object.keys(graph).length === 0) {
    return { path: [], cost: Infinity, targetName: null, aiScore: 0, spotScores: {}, lockedSpotBlocked: false };
  }
  const cleanSpots = safeSpotsList.filter(
    spot => spot && Array.isArray(spot.coords) && spot.coords.length >= 2 && Number.isFinite(Number(spot.coords[0])) && Number.isFinite(Number(spot.coords[1]))
  );
  if (cleanSpots.length === 0) {
    return { path: [], cost: Infinity, targetName: null, aiScore: 0, spotScores: {}, lockedSpotBlocked: false };
  }
  const matchingSpots = cleanSpots.filter(spot => Array.isArray(spot.idealFor) && spot.idealFor.includes(disasterType));
  const validSpots = matchingSpots.length > 0 ? matchingSpots : cleanSpots;

  let bestAuto = { path: [], cost: Infinity, aiScore: -1, priority: -Infinity, name: validSpots[0]?.name || null };
  let lockedCandidate = null;
  const spotScores = {};
  const sharedStartSnap = snapToRoadSegment(graph, originCoords[0], originCoords[1]);

  validSpots.forEach((spot) => {
    const origIdx = Math.max(0, safeSpotsList.indexOf(spot));
    const res = calculateSnappedAStar(graph, originCoords, spot.coords, disasterType, obstacles, bufferM, sharedStartSnap);
    const goalNode = res.goalSnapNode || getNearestNode(graph, spot.coords[0], spot.coords[1]);
    const spotKey = getSpotKey(spot.name, origIdx);
    const verifyCount = spotStatsMap?.[spotKey]?.count || 0;
    const aiMeta = scoreSafeSpotAI(
      spot, graph, goalNode, disasterType, obstacles, bufferM, verifyCount, res.cost, res.riskPenalty, baselineOrthoH, corsControlPoints
    );
    spotScores[spot.name] = { ...aiMeta, cost: res.cost };

    if (lockedSpotName && spot.name === lockedSpotName) {
      lockedCandidate = { path: res.path, cost: res.cost, aiScore: aiMeta.score, name: spot.name };
    }
    if (res.path.length > 0 && res.cost !== Infinity) {
      const isBetter = aiMeta.evacPriority > bestAuto.priority || (aiMeta.evacPriority === bestAuto.priority && res.cost < bestAuto.cost);
      if (isBetter) {
        bestAuto = {
          priority: aiMeta.evacPriority,
          aiScore: aiMeta.score,
          cost: res.cost,
          path: res.path,
          name: spot.name
        };
      }
    }
  });

  // If the student's manually locked spot gets cut off by obstacles, automatically fall back to an open safe spot
  const useLocked = Boolean(lockedCandidate && lockedCandidate.path.length > 0 && lockedCandidate.cost !== Infinity);
  const lockedSpotBlocked = Boolean(lockedSpotName && !useLocked && bestAuto.cost !== Infinity);
  const chosen = useLocked ? lockedCandidate : bestAuto;

  return {
    path: chosen.path,
    cost: chosen.cost,
    targetName: chosen.name,
    aiScore: chosen.aiScore > 0 ? chosen.aiScore : 0,
    spotScores,
    lockedSpotBlocked
  };
}


const MONKEY_SPLASH = {
  bg: '#323437',
  surface: '#26282b',
  gold: '#e2b714',
  cream: '#d1d0c5',
  muted: '#646669',
  track: '#45484c'
};

function OpeningSplashOverlay({ ready = true, onFinish }) {
  const useNative = Platform.OS !== 'web';
  const pulse1 = useRef(new Animated.Value(0)).current;
  const pulse2 = useRef(new Animated.Value(0)).current;
  const emblemOpacity = useRef(new Animated.Value(0)).current;
  const emblemScale = useRef(new Animated.Value(0.84)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;

  const [bootLine, setBootLine] = useState('ACQUIRING SOI IVRS CORS BEACON...');
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const finishedRef = useRef(false);

  const dismissOverlay = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setIsFadingOut(true);
    Animated.parallel([
      Animated.timing(overlayOpacity, { toValue: 0, duration: 420, useNativeDriver: useNative }),
      Animated.timing(overlayScale, { toValue: 1.04, duration: 420, useNativeDriver: useNative })
    ]).start(() => {
      if (onFinish) onFinish();
    });
  };

  useEffect(() => {
    const loop1 = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse1, { toValue: 1, duration: 1700, useNativeDriver: useNative }),
        Animated.timing(pulse1, { toValue: 0, duration: 0, useNativeDriver: useNative })
      ])
    );
    const loop2 = Animated.loop(
      Animated.sequence([
        Animated.delay(750),
        Animated.timing(pulse2, { toValue: 1, duration: 1700, useNativeDriver: useNative }),
        Animated.timing(pulse2, { toValue: 0, duration: 0, useNativeDriver: useNative })
      ])
    );
    loop1.start();
    loop2.start();

    Animated.parallel([
      Animated.timing(emblemOpacity, { toValue: 1, duration: 650, useNativeDriver: useNative }),
      Animated.spring(emblemScale, { toValue: 1, friction: 6, tension: 48, useNativeDriver: useNative })
    ]).start();

    Animated.timing(textOpacity, {
      toValue: 1,
      duration: 550,
      delay: 260,
      useNativeDriver: useNative
    }).start();

    Animated.timing(progressAnim, {
      toValue: 0.88,
      duration: 1850,
      useNativeDriver: false
    }).start();

    const t1 = setTimeout(() => setBootLine('CALIBRATING UNCERTAINTY-AWARE A* ENGINE...'), 750);
    const t2 = setTimeout(() => setBootLine('ESCAPE NETWORK & SAFE ZONES READY'), 1550);
    const tMin = setTimeout(() => setMinTimeElapsed(true), 2050);
    // Hard safety cap so slow/offline networks never trap the user on the splash screen
    const tMax = setTimeout(() => {
      Animated.timing(progressAnim, { toValue: 1, duration: 180, useNativeDriver: false }).start(() => {
        dismissOverlay();
      });
    }, 4400);

    return () => {
      loop1.stop();
      loop2.stop();
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(tMin);
      clearTimeout(tMax);
    };
  }, []);

  useEffect(() => {
    if (!minTimeElapsed || !ready || finishedRef.current) return;
    Animated.timing(progressAnim, { toValue: 1, duration: 220, useNativeDriver: false }).start(() => {
      dismissOverlay();
    });
  }, [minTimeElapsed, ready]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%']
  });

  return (
    <Animated.View
      pointerEvents={isFadingOut ? 'none' : 'auto'}
      style={[
        styles.splashOverlay,
        {
          opacity: overlayOpacity,
          transform: [{ scale: overlayScale }]
        }
      ]}
    >
      {/* Concentric Gold CORS Signal Rings */}
      <View style={styles.splashRingsAnchor} pointerEvents="none">
        <Animated.View
          style={[
            styles.splashPulseRing,
            {
              transform: [{ scale: pulse1.interpolate({ inputRange: [0, 1], outputRange: [0.55, 2.55] }) }],
              opacity: pulse1.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.05, 0.36, 0] })
            }
          ]}
        />
        <Animated.View
          style={[
            styles.splashPulseRing,
            {
              transform: [{ scale: pulse2.interpolate({ inputRange: [0, 1], outputRange: [0.55, 2.55] }) }],
              opacity: pulse2.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.05, 0.32, 0] })
            }
          ]}
        />
      </View>

      {/* Monkeytype Gold Shield + CORS Arcs + Navigation Chevron Emblem */}
      <Animated.View
        style={[
          styles.splashEmblemWrap,
          {
            opacity: emblemOpacity,
            transform: [{ scale: emblemScale }]
          }
        ]}
      >
        <View style={styles.splashSignalStack}>
          <View style={styles.splashArcOuter} />
          <View style={styles.splashArcMid} />
          <View style={styles.splashArcInner} />
        </View>
        <View style={styles.splashShieldOuter}>
          <View style={styles.splashShieldInner}>
            <View style={styles.splashArrowWrap}>
              <View style={styles.splashArrowBody} />
              <View style={styles.splashArrowNotch} />
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Brand Wordmark & Telemetry Boot Bar */}
      <Animated.View style={[styles.splashTextBlock, { opacity: textOpacity }]}>
        <Text selectable={false} style={styles.splashTitle}>DISASTER EVAC</Text>
        <Text selectable={false} style={styles.splashSubtitle}>CORS-POWERED EMERGENCY EVACUATION</Text>

        <View style={styles.splashProgressTrack}>
          <Animated.View style={[styles.splashProgressFill, { width: progressWidth }]} />
        </View>

        <Text selectable={false} style={styles.splashTelemetry}>{bootLine}</Text>
        <View style={styles.splashBadgePill}>
          <Text selectable={false} style={styles.splashBadgeText}>SOI CORS IVRS • DGNSS / RTK READY</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export default function App() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const cachedState = useMemo(() => readStorage(OFFLINE_CACHE_KEY, {}), []);
  const initialQueue = useMemo(() => readStorage(OFFLINE_QUEUE_KEY, []), []);
  const cachedCampusIndex = useMemo(() => readStorage(CAMPUS_INDEX_CACHE_KEY, []), []);
  const savedSquad = useMemo(() => readStorage(SQUAD_PREF_KEY, {}), []);

  // Synchronously restore the last visited campus from localStorage so offline launches never fall back unnecessarily
  const initialCampus = useMemo(() => {
    const fallback = {
      id: BUNDLED_SVU_META.id,
      name: 'SVU Campus',
      geoJson: campusData,
      safeSpots: DEFAULT_SVU_SPOTS,
      center: DEFAULT_SVU_CENTER,
      corsControlPoints: CORS_CONTROL_POINTS,
      baselineOrthoH: CAMPUS_BASELINE_ORTHO_H
    };
    const savedId = readStorage(LAST_CAMPUS_ID_KEY, null);
    if (!savedId || savedId === BUNDLED_SVU_META.id) return fallback;
    const payload = readStorage(`${CAMPUS_DATA_CACHE_PREFIX}${savedId}`, null);
    if (!payload || !payload.geojsonStr) return fallback;
    try {
      const parsedGeo = typeof payload.geojsonStr === 'string' ? JSON.parse(payload.geojsonStr) : payload.geojsonStr;
      const parsedSpots = Array.isArray(payload.safeSpots) && payload.safeSpots.length > 0
        ? payload.safeSpots
        : DEFAULT_SVU_SPOTS;
      const parsedCenter = Array.isArray(payload.center) && payload.center.length === 2
        ? payload.center
        : DEFAULT_SVU_CENTER;
      return {
        id: savedId,
        name: payload.name || savedId,
        geoJson: parsedGeo,
        safeSpots: parsedSpots,
        center: parsedCenter,
        corsControlPoints: Array.isArray(payload.corsControlPoints) ? payload.corsControlPoints : [],
        baselineOrthoH: Number.isFinite(Number(payload.baselineOrthoH)) ? Number(payload.baselineOrthoH) : CAMPUS_BASELINE_ORTHO_H
      };
    } catch (e) {
      return fallback;
    }
  }, []);

  // Multi-Campus Dynamic Map State
  const [campusDirectory, setCampusDirectory] = useState(Array.isArray(cachedCampusIndex) ? cachedCampusIndex : []);
  const [activeCampusId, setActiveCampusId] = useState(initialCampus.id);
  const [activeCampusName, setActiveCampusName] = useState(initialCampus.name);
  const [activeCampusGeoJson, setActiveCampusGeoJson] = useState(initialCampus.geoJson);
  const [activeSafeSpots, setActiveSafeSpots] = useState(initialCampus.safeSpots);
  const [activeCampusCenter, setActiveCampusCenter] = useState(initialCampus.center);
  const [activeCorsControlPoints, setActiveCorsControlPoints] = useState(initialCampus.corsControlPoints);
  const [activeBaselineOrthoH, setActiveBaselineOrthoH] = useState(initialCampus.baselineOrthoH);
  const [campusSwitchKey, setCampusSwitchKey] = useState(0);
  const [geoJsonRevision, setGeoJsonRevision] = useState(0);
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [isLoadingCampus, setIsLoadingCampus] = useState(false);
  const [gtaFlashActive, setGtaFlashActive] = useState(false);
  const [focusTarget, setFocusTarget] = useState({ coords: null, zoom: 18, trigger: 0 });
  const [fitBoundsRequest, setFitBoundsRequest] = useState({ points: [], trigger: 0 });
  const userPickedBundledRef = useRef(false);
  const activeCampusIdRef = useRef(initialCampus.id);

  // Upgrade 2: Survival Guide, Voice Cues, Live Notifications
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState('earthquake');
  const [voiceEnabled, setVoiceEnabled] = useState(() => readStorage(VOICE_PREF_KEY, true));
  const [liveToast, setLiveToast] = useState(null);

  // Upgrade 3: Friends Squad Locator + Shared SOS State
  const [isSquadOpen, setIsSquadOpen] = useState(false);
  const [studentName, setStudentName] = useState(savedSquad?.name || '');
  const [squadCode, setSquadCode] = useState(sanitizeSquadCode(savedSquad?.code || ''));
  const [squadInputCode, setSquadInputCode] = useState(sanitizeSquadCode(savedSquad?.code || ''));
  const [isSharingLocation, setIsSharingLocation] = useState(savedSquad?.sharing !== false);
  const [squadMembersMap, setSquadMembersMap] = useState({});
  const [trackedFriendId, setTrackedFriendId] = useState(null);
  const [mySosActive, setMySosActive] = useState(false);
  const [mySosReportId, setMySosReportId] = useState(null);
  const [isSosConfirmOpen, setIsSosConfirmOpen] = useState(false);
  const [pendingSosStatus, setPendingSosStatus] = useState('INJURED & TRAPPED');
  const [mapRotation, setMapRotation] = useState(0);
  const mapRotateWrapRef = useRef(null);
  const twoFingerRef = useRef({ active: false, startAngle: 0, startRotation: 0 });
  const mapRotationRef = useRef(0);

  // Crowd Safe-Spot Verifications (progressive light green -> dark green)
  const [spotVerifications, setSpotVerifications] = useState(() =>
    readStorage(`${SPOT_VERIFY_CACHE_PREFIX}${initialCampus.id}`, {})
  );

  const [activeDisaster, setActiveDisaster] = useState(cachedState.activeDisaster || 'none');
  const [obstacles, setObstacles] = useState(Array.isArray(cachedState.obstacles) ? cachedState.obstacles : []);
  const [currentRoute, setCurrentRoute] = useState([]);
  const [selectedSpotName, setSelectedSpotName] = useState(null);
  const [isSafeSpotsOpen, setIsSafeSpotsOpen] = useState(false);
  const safeSpotsSlideAnim = useRef(new Animated.Value(0)).current;
  const [autoSpotName, setAutoSpotName] = useState(initialCampus.safeSpots[0]?.name || 'Cricket Ground');
  const [aiSpotScores, setAiSpotScores] = useState({});
  const [totalDistance, setTotalDistance] = useState(0);
  const [hasArrived, setHasArrived] = useState(false);
  const [isDeadlocked, setIsDeadlocked] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  const [userLocation, setUserLocation] = useState(initialCampus.center);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [hasLiveFix, setHasLiveFix] = useState(false);
  const latestLiveFixRef = useRef(null);
  const [navMode, setNavMode] = useState('gps'); // 'gps' | 'sim' | 'cors'
  const [ellipsoidalAlt, setEllipsoidalAlt] = useState(66.37); // Tirupati ellipsoidal h (H = h - N ≈ 156.4m MSL)
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [nearestHazardDist, setNearestHazardDist] = useState(Infinity);
  const [nearestHazardType, setNearestHazardType] = useState('none');
  const [corsTelemetry, setCorsTelemetry] = useState(null);

  // Hidden joystick + live SVU field walk replay controls (long-press top bar to toggle)
  const [demoMode, setDemoMode] = useState(false);
  const [showFieldProof, setShowFieldProof] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState(2); // 1x, 2x, 4x, 8x
  const [localDemoAlert, setLocalDemoAlert] = useState(false);

  // Offline status & queued sync state
  const [isOffline, setIsOffline] = useState(
    Platform.OS === 'web' && typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(Array.isArray(initialQueue) ? initialQueue.length : 0);
  const [nowTs, setNowTs] = useState(Date.now());

  const navModeRef = useRef('gps');
  const isSimulating = navMode !== 'gps';
  const webViewRef = useRef(null);
  const [webViewError, setWebViewError] = useState(false);
  const [webViewReady, setWebViewReady] = useState(false);
  const [offlineCacheFallback, setOfflineCacheFallback] = useState(false);
  const [showOpeningSplash, setShowOpeningSplash] = useState(() => {
    if (Platform.OS !== 'web') return true;
    // Inside the native APK WebView, the native wrapper already plays the opening splash once
    return !(typeof window !== 'undefined' && Boolean(window.ReactNativeWebView));
  });
  const latestNativeGpsRef = useRef(null);
  const latestNativeHeadingRef = useRef(null);
  const continuousHeadingRef = useRef(0);
  const lastRawHeadingRef = useRef(0);
  const hasRealFixRef = useRef(false);
  const soundRef = useRef(null);
  const blinkAnim = useRef(new Animated.Value(1)).current;
  const holdTimerRef = useRef(null);
  const lastDemoToggleRef = useRef(0);
  const gtaFlashTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const recalcTimerRef = useRef(null);
  const lastSpokenRef = useRef({ text: '', at: 0 });
  const prevHazardSpokenRef = useRef({ type: 'none', at: 0 });
  const prevArrivedRef = useRef(false);
  const prevDeadlockRef = useRef(false);
  const prevTargetSpokenRef = useRef('');
  const prevDisasterRef = useRef(cachedState.activeDisaster || 'none');
  const lastSquadPushRef = useRef(0);
  const seenFriendSosRef = useRef({});
  const mySosTimestampRef = useRef(null);
  const userLocationRef = useRef(userLocation);
  userLocationRef.current = userLocation;
  activeCampusIdRef.current = activeCampusId;
  const pushSelfToSquadRef = useRef(null);

  // Voice evacuation speaker (bridges to native Android/iOS expo-speech inside WebView, with Web Speech fallback in browsers)
  const speakCue = (text, force = false) => {
    if (!voiceEnabled && !force) return;
    const clean = String(text || '').trim();
    if (!clean) return;
    const now = Date.now();
    if (!force && lastSpokenRef.current.text === clean && now - lastSpokenRef.current.at < 12000) {
      return;
    }
    lastSpokenRef.current = { text: clean, at: now };

    if (Platform.OS !== 'web') {
      try {
        Speech.stop();
        Speech.speak(clean, { language: 'en-IN', rate: 1.03, pitch: 1.0 });
      } catch (e) {}
      return;
    }

    if (typeof window !== 'undefined' && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SPEAK', text: clean }));
      } catch (e) {}
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-IN';
      utter.rate = 1.03;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch (e) {}
  };

  // In-app floating notification toast + optional browser push notification
  const notifyUser = (title, body, level = 'info', sendSystemNotif = false) => {
    setLiveToast({ title, body, level, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 4800);

    if (sendSystemNotif && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch (e) {}
    }
  };

  const toggleVoiceCues = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    writeStorage(VOICE_PREF_KEY, next);
    triggerHaptic('tap');
    if (next) {
      notifyUser('🔊 Voice Cues ON', 'Spoken evacuation directions & hazard warnings active.', 'info');
      speakCue('Voice evacuation cues enabled.', true);
    } else {
      try {
        if (typeof window !== 'undefined' && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'STOP_SPEAK' }));
        } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch (e) {}
      notifyUser('🔇 Voice Cues Muted', 'Visual and haptic alerts remain active.', 'info');
    }
  };

  const openSurvivalGuide = (preferredTab = null) => {
    const validTabs = ['earthquake', 'flood', 'tsunami', 'fire'];
    if (preferredTab && validTabs.includes(preferredTab)) {
      setGuideTab(preferredTab);
    } else if (validTabs.includes(activeDisaster)) {
      setGuideTab(activeDisaster);
    }
    triggerHaptic('tap');
    setIsGuideOpen(true);
  };

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notifyUser('In-App Alerts Active', 'Live banners, voice cues, and haptics are running inside the app.', 'info');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        notifyUser('🔔 Alerts Enabled', 'Emergency & Squad SOS notifications will alert you immediately.', 'safe');
        triggerHaptic('tap');
      } else {
        notifyUser('In-App Alerts Active', 'System notifications blocked; in-app alerts remain active.', 'warn');
      }
    } catch (e) {}
  };

  // Brief GTA V camera-cut pulse on each stepped zoom hop
  const triggerGtaFlash = () => {
    setGtaFlashActive(true);
    if (gtaFlashTimerRef.current) clearTimeout(gtaFlashTimerRef.current);
    gtaFlashTimerRef.current = setTimeout(() => setGtaFlashActive(false), 150);
  };

  // Bundled SVU graph (keeps SVU IVRS Field Replay reliable even when browsing another campus)
  const svuGraph = useMemo(() => buildGraph(campusData), []);
  // Active dynamic routing graph for whichever campus is currently selected
  const campusGraph = useMemo(
    () => (activeCampusGeoJson === campusData ? svuGraph : buildGraph(activeCampusGeoJson)),
    [activeCampusGeoJson, svuGraph]
  );
  const START_NODE = useMemo(() => getNearestNode(campusGraph, userLocation[0], userLocation[1]), [campusGraph, userLocation]);

    const orthoHeight = (ellipsoidalAlt - TIRUPATI_GEOID_N).toFixed(1);

  const isEmergency = Boolean(activeDisaster && activeDisaster !== 'none');
  const isFieldReplayOpen = demoMode && showFieldProof && TOTAL_REPLAY_EPOCHS > 1;

  const toggleSafeSpotsDrawer = () => {
    const nextOpen = !isSafeSpotsOpen;
    setIsSafeSpotsOpen(nextOpen);
    triggerHaptic('tap');
    Animated.timing(safeSpotsSlideAnim, {
      toValue: nextOpen ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web'
    }).start();
  };

  useEffect(() => {
    if (!isEmergency || isFieldReplayOpen) {
      setIsSafeSpotsOpen(false);
      safeSpotsSlideAnim.setValue(0);
    }
  }, [isEmergency, isFieldReplayOpen, safeSpotsSlideAnim]);

  // Auto-filter expired user-reported hazards with reference stability (stops 10s A* stutter)
  const prevActiveObstaclesRef = useRef([]);
  const activeObstacles = useMemo(() => {
    const next = obstacles.filter(obs => {
      if (!obs) return false;
      if (obs.type === 'user_reported' && !obs.expiresAt) return false;
      if (obs.expiresAt && obs.expiresAt <= nowTs) return false;
      return true;
    });
    const prev = prevActiveObstaclesRef.current;
    if (prev.length === next.length && prev.every((o, i) => o === next[i])) {
      return prev;
    }
    prevActiveObstaclesRef.current = next;
    return next;
  }, [obstacles, nowTs]);

  // Latest active hazard reported by THIS user (enables 1-tap Undo if clicked by mistake)
  const myLatestHazard = useMemo(() => {
    const mine = activeObstacles.filter(obs => obs?.reporterId === deviceId);
    if (mine.length === 0) return null;
    return mine.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  }, [activeObstacles, deviceId]);

  // Compute live verification counts with reference stability
  const prevSpotStatsRef = useRef({ sig: '', value: {} });
  const safeSpotStats = useMemo(() => {
    const stats = {};
    const sigParts = [];
    activeSafeSpots.forEach((spot, idx) => {
      const key = getSpotKey(spot.name, idx);
      const bucket = spotVerifications?.[key] || {};
      const validEntries = Object.entries(bucket).filter(
        ([, val]) => val && (!val.expiresAt || val.expiresAt > nowTs)
      );
      const verifiedByMe = validEntries.some(([uid]) => uid === deviceId);
      stats[key] = {
        count: validEntries.length,
        isVerified: validEntries.length > 0,
        verifiedByMe
      };
      sigParts.push(`${key}:${validEntries.length}:${verifiedByMe ? 1 : 0}`);
    });
    const sig = sigParts.join('|');
    if (sig === prevSpotStatsRef.current.sig) {
      return prevSpotStatsRef.current.value;
    }
    prevSpotStatsRef.current = { sig, value: stats };
    return stats;
  }, [activeSafeSpots, spotVerifications, nowTs, deviceId]);

  // Check if student is physically standing inside a safe spot (within 35m)
  const nearbySafeSpot = useMemo(() => {
    if (!isEmergency || isFieldReplayOpen || !Array.isArray(activeSafeSpots) || activeSafeSpots.length === 0) return null;
    let closest = null;
    activeSafeSpots.forEach((spot, idx) => {
      const dist = getDistanceInMeters(userLocation[0], userLocation[1], spot.coords[0], spot.coords[1]);
      if (dist <= SAFE_SPOT_VERIFY_RADIUS_M && (!closest || dist < closest.dist)) {
        const key = getSpotKey(spot.name, idx);
        closest = { spot, idx, key, dist };
      }
    });
    return closest;
  }, [activeSafeSpots, userLocation, isFieldReplayOpen, isEmergency]);

  // Continuous dynamic positioning tiers: ADR RTK (<=0.5m) -> No-ADR DGNSS (<=2.5m) -> Standard GPS (>2.5m)
  const fixTier = useMemo(() => {
    if (navMode === 'cors') return VERIFIED_FIX_TIER;
    if (navMode === 'sim' || gpsAccuracy === null) return 'STD_GPS';
    if (gpsAccuracy <= 0.5) return 'RTK_ADR';
    if (gpsAccuracy <= 2.5) return 'DGNSS_CORS';
    return 'STD_GPS';
  }, [navMode, gpsAccuracy]);

  const isCorsFix = fixTier === 'RTK_ADR' || fixTier === 'DGNSS_CORS';
  const fixSourceTag = fixTier === 'RTK_ADR'
    ? 'CORS_RTK_ADR'
    : fixTier === 'DGNSS_CORS'
      ? 'CORS_DGNSS_RTS'
      : 'STD_GPS';

  // Smooth continuous A* uncertainty buffer (2.5 * accuracy) with 1.50m RTK safety floor and continuous scaling up to 10m
  const userHazardBufferM = useMemo(() => {
    if (navMode === 'cors') return VERIFIED_CORS_BUFFER_M;
    if (navMode === 'gps' && gpsAccuracy !== null) {
      if (gpsAccuracy <= 0.5) {
        return Number(Math.max(VERIFIED_CORS_BUFFER_M, 2.5 * gpsAccuracy).toFixed(2));
      }
      if (gpsAccuracy <= 2.5) {
        return Number(Math.min(VERIFIED_RAW_BUFFER_M, Math.max(VERIFIED_CORS_BUFFER_M, 2.5 * gpsAccuracy)).toFixed(2));
      }
      return Number(Math.min(10, Math.max(VERIFIED_RAW_BUFFER_M, 2.5 * gpsAccuracy)).toFixed(2));
    }
    return VERIFIED_RAW_BUFFER_M;
  }, [navMode, gpsAccuracy]);

  // Upgrade 3: Active Squad Friends list (excluding self, sorted by SOS first then distance)
  const squadFriends = useMemo(() => {
    if (!squadCode || !squadMembersMap) return [];
    return Object.entries(squadMembersMap)
      .filter(([id, m]) => {
        if (!m || id === deviceId) return false;
        const latNum = Number(m.lat);
        const lngNum = Number(m.lng);
        if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return false;
        if (m.updatedAt && nowTs - Number(m.updatedAt) > SQUAD_MEMBER_TTL_MS) return false;
        return true;
      })
      .map(([id, m]) => {
        const latNum = Number(m.lat);
        const lngNum = Number(m.lng);
        return {
          ...m,
          lat: latNum,
          lng: lngNum,
          id,
          dist: getDistanceInMeters(userLocation[0], userLocation[1], latNum, lngNum)
        };
      })
      .sort((a, b) => {
        const aSos = a.status === 'SOS' ? 1 : 0;
        const bSos = b.status === 'SOS' ? 1 : 0;
        if (aSos !== bSos) return bSos - aSos;
        return a.dist - b.dist;
      });
  }, [squadCode, squadMembersMap, deviceId, userLocation, nowTs]);

  const activeFriendSosList = useMemo(() => {
    return squadFriends.filter(f => f.status === 'SOS');
  }, [squadFriends]);

  const trackedFriend = useMemo(() => {
    if (!trackedFriendId) return null;
    return squadFriends.find(f => f.id === trackedFriendId) || null;
  }, [trackedFriendId, squadFriends]);

  // Compute live hazard-avoiding road-snapped A* path to a selected friend (falls back to direct line if off-graph)
  const friendRouteResult = useMemo(() => {
    if (!trackedFriend || isFieldReplayOpen) return null;
    const friendCoords = [trackedFriend.lat, trackedFriend.lng];
    const directDist = getDistanceInMeters(userLocation[0], userLocation[1], friendCoords[0], friendCoords[1]);
    if (Object.keys(campusGraph).length > 0) {
      const res = calculateSnappedAStar(
        campusGraph,
        userLocation,
        friendCoords,
        activeDisaster || 'none',
        activeObstacles,
        userHazardBufferM
      );
      if (res.path.length > 0 && res.cost !== Infinity) {
        return {
          path: res.path,
          cost: res.cost,
          isDirectFallback: false
        };
      }
    }
    return {
      path: [userLocation, friendCoords],
      cost: directDist,
      isDirectFallback: true
    };
  }, [trackedFriend, isFieldReplayOpen, campusGraph, userLocation, activeDisaster, activeObstacles, userHazardBufferM]);

  // Persist Squad preferences locally
  useEffect(() => {
    writeStorage(SQUAD_PREF_KEY, {
      name: studentName,
      code: squadCode,
      sharing: isSharingLocation
    });
  }, [studentName, squadCode, isSharingLocation]);

  // Smooth shortest-path rotation for the gyro/compass arrow + torch beam
  const applySmoothHeading = (rawDeg) => {
    if (rawDeg == null || Number.isNaN(rawDeg)) return;
    const normalized = ((rawDeg % 360) + 360) % 360;
    const delta = ((normalized - lastRawHeadingRef.current + 540) % 360) - 180;
    const step = Math.abs(delta) > 45 ? delta : delta * 0.6;
    lastRawHeadingRef.current = (((lastRawHeadingRef.current + step) % 360) + 360) % 360;
    continuousHeadingRef.current += step;

    if (typeof document !== 'undefined') {
      const el = document.getElementById('user-nav-rotator');
      if (el) {
        el.style.transform = `rotate(${continuousHeadingRef.current.toFixed(1)}deg)`;
      }
    }
  };

  // Switch active map dynamically (cache-first start + silent GeoJSON/marker swap at peak sky pause)
  const selectCampus = async (meta) => {
    if (!meta) return;
    setShowFieldProof(false);
    setIsReplaying(false);
    setLocalDemoAlert(false);
    setSelectedSpotName(null);

    if (typeof window !== 'undefined' && window.__campusSwapTimer) {
      clearTimeout(window.__campusSwapTimer);
    }

    const startTransition = (campusId, campusName, newCenter, parsedSpots, geoOrStr, corsCps = [], baseOrthoH = CAMPUS_BASELINE_ORTHO_H) => {
      setIsMapPickerOpen(false);
      setActiveCampusName(campusName);
      setActiveCampusCenter(newCenter);
      setCampusSwitchKey(prev => prev + 1);
      triggerHaptic('tap');

      const moveMarkerToNewCampus =
        getDistanceInMeters(userLocation[0], userLocation[1], newCenter[0], newCenter[1]) > 2000 ||
        navModeRef.current !== 'gps';

      // Swap heavy GeoJSON + A* graph + SIM marker while camera is paused at max sky altitude (1200ms)
      const swapFn = () => {
        try {
          const parsedGeo = typeof geoOrStr === 'string' ? JSON.parse(geoOrStr) : geoOrStr;
          activeCampusIdRef.current = campusId;
          writeStorage(LAST_CAMPUS_ID_KEY, campusId);
          setActiveCampusId(campusId);
          setActiveCampusGeoJson(parsedGeo);
          setGeoJsonRevision(prev => prev + 1);
          setActiveSafeSpots(parsedSpots);
          setActiveCorsControlPoints(Array.isArray(corsCps) ? corsCps : []);
          setActiveBaselineOrthoH(Number.isFinite(Number(baseOrthoH)) ? Number(baseOrthoH) : CAMPUS_BASELINE_ORTHO_H);
          setAutoSpotName(parsedSpots[0]?.name || 'Safe Zone');
          if (moveMarkerToNewCampus) {
            if (navModeRef.current === 'gps') {
              navModeRef.current = 'sim';
              setNavMode('sim');
              setGpsAccuracy(VERIFIED_RAW_SD_M);
            }
            setUserLocation(newCenter);
          }
        } catch (e) {}
      };

      if (typeof window !== 'undefined') {
        window.__campusSwapTimer = setTimeout(swapFn, 1200);
      } else {
        swapFn();
      }
    };

    if (meta.isBundled || meta.id === BUNDLED_SVU_META.id) {
      userPickedBundledRef.current = true;
      startTransition(
        BUNDLED_SVU_META.id,
        'SVU Campus',
        DEFAULT_SVU_CENTER,
        DEFAULT_SVU_SPOTS,
        campusData,
        CORS_CONTROL_POINTS,
        CAMPUS_BASELINE_ORTHO_H
      );
      return;
    }

    userPickedBundledRef.current = false;
    const cacheKey = `${CAMPUS_DATA_CACHE_PREFIX}${meta.id}`;
    const cachedPayload = readStorage(cacheKey, null);
    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    const cacheIsFresh = Boolean(
      cachedPayload &&
      cachedPayload.geojsonStr &&
      (!meta.updatedAt || cachedPayload.updatedAt === meta.updatedAt || offlineNow)
    );

    const applyPayload = (payload) => {
      const parsedSpots = Array.isArray(payload.safeSpots) && payload.safeSpots.length > 0
        ? payload.safeSpots
        : DEFAULT_SVU_SPOTS;
      const newCenter = Array.isArray(payload.center) && payload.center.length === 2
        ? payload.center
        : (Array.isArray(meta.center) ? meta.center : DEFAULT_SVU_CENTER);
      const payloadCps = Array.isArray(payload.corsControlPoints) ? payload.corsControlPoints : [];
      const payloadBaseH = Number.isFinite(Number(payload.baselineOrthoH)) ? Number(payload.baselineOrthoH) : CAMPUS_BASELINE_ORTHO_H;
      startTransition(
        meta.id,
        payload.name || meta.name || meta.id,
        newCenter,
        parsedSpots,
        payload.geojsonStr,
        payloadCps,
        payloadBaseH
      );
    };

    if (cacheIsFresh) {
      applyPayload(cachedPayload);
      return;
    }

    setIsLoadingCampus(true);
    try {
      let payload = null;
      if (!offlineNow) {
        const snap = await get(ref(db, `campus_data/${meta.id}`));
        if (snap.exists()) {
          payload = snap.val();
          writeStorage(cacheKey, payload);
        }
      }
      if (!payload) payload = cachedPayload;

      if (!payload || !payload.geojsonStr) {
        notifyUser('Offline Map Unavailable', 'Connect to the internet once to cache this campus locally.', 'warn');
        return;
      }

      applyPayload(payload);
    } catch (err) {
      notifyUser('Map Load Error', `Failed to switch campus: ${err.message}`, 'danger');
    } finally {
      setIsLoadingCampus(false);
    }
  };

  // Current live epoch snapshot from real SVU walk_summary.json
  const replaySnapshot = useMemo(() => {
    if (!isFieldReplayOpen) return null;
    const clampedIdx = Math.min(Math.max(0, replayIndex), TOTAL_REPLAY_EPOCHS - 1);
    const corsPos = CORS_WALK_TRACK[clampedIdx];
    const rawIdx = RAW_WALK_TRACK.length > 0
      ? Math.min(
          RAW_WALK_TRACK.length - 1,
          Math.round((clampedIdx / Math.max(1, TOTAL_REPLAY_EPOCHS - 1)) * (RAW_WALK_TRACK.length - 1))
        )
      : 0;
    const rawPos = RAW_WALK_TRACK[rawIdx] || corsPos;
    const ptMeta = CORS_WALK_POINTS[clampedIdx] || null;
    const corsBufM = Number((ptMeta?.hazard_buffer_m ?? VERIFIED_CORS_BUFFER_M).toFixed(2));
    const epochQ = ptMeta?.q ?? ptMeta?.quality ?? null;
    const qualityTag = epochQ === 1
      ? 'Q1 Fix'
      : epochQ === 2
        ? 'Q2 Float'
        : epochQ === 4
          ? 'Q4 DGNSS'
          : VERIFIED_LOCK_SHORT;
    const liveDriftM = getDistanceInMeters(rawPos[0], rawPos[1], corsPos[0], corsPos[1]);

    return {
      epoch: clampedIdx + 1,
      total: TOTAL_REPLAY_EPOCHS,
      corsPos,
      rawPos,
      corsTrail: CORS_WALK_TRACK.slice(0, clampedIdx + 1),
      rawTrail: RAW_WALK_TRACK.slice(0, rawIdx + 1),
      corsBufM,
      rawBufM: VERIFIED_RAW_BUFFER_M,
      qualityTag,
      liveDriftM,
      isStandstillPhase: clampedIdx < 25
    };
  }, [isFieldReplayOpen, replayIndex]);

  // Optional local narrow-corridor debris hazard (~19m off-axis, 15m base radius)
  const localDemoHazard = useMemo(() => {
    if (!isFieldReplayOpen || !localDemoAlert || CORS_WALK_TRACK.length < 2) return null;
    const midPt = CORS_WALK_TRACK[Math.floor(CORS_WALK_TRACK.length * 0.55)];
    const nearNodeId = getNearestNode(svuGraph, midPt[0], midPt[1]);
    const anchor = nearNodeId ? svuGraph[nearNodeId].coords : midPt;
    return {
      lat: anchor[0],
      lng: anchor[1] + 0.000175,
      radius: 15,
      accuracy: VERIFIED_CORS_SD_M,
      source: VERIFIED_SOURCE_TAG,
      type: 'debris',
      isLocalDemo: true
    };
  }, [isFieldReplayOpen, localDemoAlert, svuGraph]);

  const replayDisasterType = isEmergency ? activeDisaster : (localDemoAlert ? 'earthquake' : 'none');
  const replayObstacles = useMemo(() => {
    return localDemoHazard ? [...activeObstacles, localDemoHazard] : activeObstacles;
  }, [activeObstacles, localDemoHazard]);

  // Dynamic side-by-side A* recalculation at every replay epoch (anchored to verified SVU walk graph)
  const replayComparison = useMemo(() => {
    if (!replaySnapshot || replayDisasterType === 'none') return null;
    const corsRoute = computeBestSafeRoute(
      svuGraph,
      replaySnapshot.corsPos,
      replayDisasterType,
      replayObstacles,
      replaySnapshot.corsBufM,
      DEFAULT_SVU_SPOTS,
      null
    );
    const rawRoute = computeBestSafeRoute(
      svuGraph,
      replaySnapshot.rawPos,
      replayDisasterType,
      replayObstacles,
      replaySnapshot.rawBufM,
      DEFAULT_SVU_SPOTS,
      null
    );
    return { corsRoute, rawRoute };
  }, [svuGraph, replaySnapshot, replayDisasterType, replayObstacles]);

  // Replay timer loop (1x = 1 Hz real time, 2x = 2 Hz, 4x = 4 Hz)
  useEffect(() => {
    if (!isFieldReplayOpen || !isReplaying) return;
    const intervalMs = Math.max(100, Math.round(1000 / replaySpeed));
    const id = setInterval(() => {
      setReplayIndex(prev => {
        if (prev >= TOTAL_REPLAY_EPOCHS - 1) {
          setIsReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(id);
  }, [isFieldReplayOpen, isReplaying, replaySpeed]);

  // Point the cyan torch arrow along the real SVU walking direction during replay
  useEffect(() => {
    if (!isFieldReplayOpen || replayIndex <= 0 || replayIndex >= CORS_WALK_TRACK.length) return;
    const prev = CORS_WALK_TRACK[replayIndex - 1];
    const curr = CORS_WALK_TRACK[replayIndex];
    if (getDistanceInMeters(prev[0], prev[1], curr[0], curr[1]) >= 0.8) {
      applySmoothHeading(getBearingDegrees(prev[0], prev[1], curr[0], curr[1]));
    }
  }, [isFieldReplayOpen, replayIndex]);

  const flushOfflineQueue = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !navigator.onLine) return;
    const queue = readStorage(OFFLINE_QUEUE_KEY, []);
    if (!Array.isArray(queue) || queue.length === 0) {
      setPendingSyncCount(0);
      return;
    }
    const remaining = [];
    for (const item of queue) {
      try {
        if (item.op === 'set') {
          await set(ref(db, item.path), item.payload);
        } else if (item.op === 'remove') {
          await remove(ref(db, item.path));
        } else {
          await push(ref(db, item.path), item.payload);
        }
      } catch (e) {
        remaining.push(item);
      }
    }
    writeStorage(OFFLINE_QUEUE_KEY, remaining);
    setPendingSyncCount(remaining.length);
  };

  // Monitor browser online/offline transitions + auto-flush queued reports
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOffline(false);
      notifyUser('🌐 Network Restored', 'Syncing queued alerts and live campus telemetry.', 'safe');
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOffline(true);
      notifyUser('📴 Offline Mode Active', 'Local vector roads, A* routing, and Survival Guide remain available.', 'warn');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (navigator.onLine) flushOfflineQueue();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (gtaFlashTimerRef.current) clearTimeout(gtaFlashTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current);
      if (window.__campusSwapTimer) clearTimeout(window.__campusSwapTimer);
    };
  }, []);

  // Persist latest disaster & hazards locally for offline continuity
  useEffect(() => {
    writeStorage(OFFLINE_CACHE_KEY, {
      activeDisaster,
      obstacles: activeObstacles,
      savedAt: Date.now()
    });
  }, [activeDisaster, activeObstacles]);

  // 10s heartbeat to detect stale Firebase cors_telemetry & auto-expire hazards cleanly
  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 10000);
    return () => clearInterval(id);
  }, []);

  // Upgrade 3: Helper to publish own live position & status to Squad channel (keeps sosTimestamp stable across heartbeats)
  const pushSelfToSquad = async (override = {}) => {
    const targetCode = sanitizeSquadCode(override.code ?? squadCode);
    if (!targetCode || Platform.OS !== 'web') return;
    const sharingNow = override.sharing !== undefined ? override.sharing : isSharingLocation;
    if (!sharingNow) return;

    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    const effectiveAccuracy = navMode === 'cors' ? VERIFIED_CORS_SD_M : (gpsAccuracy ?? 12.0);
    const displayName = String((override.name ?? studentName) || '').trim() || `Student-${deviceId.slice(-4).toUpperCase()}`;
    const currentStatus = override.status ?? (mySosActive ? 'SOS' : (hasArrived || nearbySafeSpot ? 'SAFE' : 'OK'));
    const now = Date.now();

    let resolvedSosTs = null;
    if (override.sosTimestamp !== undefined) {
      resolvedSosTs = override.sosTimestamp;
    } else if (currentStatus === 'SOS') {
      if (!mySosTimestampRef.current) mySosTimestampRef.current = now;
      resolvedSosTs = mySosTimestampRef.current;
    }

    const payload = {
      id: deviceId,
      name: displayName.slice(0, 24),
      lat: userLocation[0],
      lng: userLocation[1],
      orthoHeightM: Number(orthoHeight),
      accuracy: Number(effectiveAccuracy.toFixed(2)),
      source: fixSourceTag,
      campusId: activeCampusId,
      campusName: activeCampusName,
      status: currentStatus,
      sosTimestamp: resolvedSosTs,
      sosNote: override.sosNote !== undefined ? override.sosNote : (currentStatus === 'SOS' ? 'INJURED & TRAPPED' : ''),
      updatedAt: now
    };

    const memberPath = `squads/${targetCode}/members/${deviceId}`;
    if (offlineNow) {
      if (currentStatus === 'SOS') {
        queueOfflineWrite(memberPath, payload, 'set');
      }
      return;
    }

    try {
      await set(ref(db, memberPath), payload);
      lastSquadPushRef.current = now;
    } catch (e) {}
  };

  pushSelfToSquadRef.current = pushSelfToSquad;

  // Auto-broadcast own live coordinates to Squad whenever moving (throttled to every 2.5s)
  useEffect(() => {
    if (Platform.OS !== 'web' || !squadCode || !isSharingLocation) return;
    const now = Date.now();
    const elapsed = now - lastSquadPushRef.current;
    if (elapsed >= 2500) {
      if (pushSelfToSquadRef.current) pushSelfToSquadRef.current();
      return;
    }
    const t = setTimeout(() => {
      if (pushSelfToSquadRef.current) pushSelfToSquadRef.current();
    }, 2500 - elapsed);
    return () => clearTimeout(t);
  }, [squadCode, isSharingLocation, userLocation, activeCampusId, mySosActive, hasArrived, studentName]);

  // 25s Squad heartbeat so friends see you stay live even when standing still
  useEffect(() => {
    if (Platform.OS !== 'web' || !squadCode || !isSharingLocation) return;
    const id = setInterval(() => {
      if (pushSelfToSquadRef.current) pushSelfToSquadRef.current();
    }, 25000);
    return () => clearInterval(id);
  }, [squadCode, isSharingLocation]);

  // Listen to Squad friends in real time + fire one crisp alert per fresh friend SOS
  useEffect(() => {
    if (Platform.OS !== 'web' || !squadCode) {
      setSquadMembersMap({});
      setTrackedFriendId(null);
      return;
    }

    const unsubSquad = onValue(ref(db, `squads/${squadCode}/members`), (snap) => {
      const data = snap.val() || {};
      setSquadMembersMap(data);

      const now = Date.now();
      Object.entries(data).forEach(([id, member]) => {
        if (!member || id === deviceId) return;
        if (member.status === 'SOS' && member.sosTimestamp) {
          const prevTs = seenFriendSosRef.current[id] || 0;
          const isRecent = now - Number(member.sosTimestamp) <= SQUAD_SOS_ALERT_WINDOW_MS;
          if (member.sosTimestamp > prevTs && isRecent) {
            seenFriendSosRef.current[id] = member.sosTimestamp;
            const myPos = userLocationRef.current || DEFAULT_SVU_CENTER;
            const distM = Math.round(getDistanceInMeters(myPos[0], myPos[1], member.lat, member.lng));
            const bearing = getBearingDegrees(myPos[0], myPos[1], member.lat, member.lng);
            const dir = getCardinalDirection(bearing);
            const friendName = member.name || 'Squad Friend';
            const elevTxt = member.orthoHeightM != null ? ` • H:${member.orthoHeightM}m` : '';

            triggerHaptic('sos');
            notifyUser(
              `🚨 SQUAD SOS: ${friendName}`,
              `${distM}m ${dir} (${Number(member.lat).toFixed(5)}, ${Number(member.lng).toFixed(5)})${elevTxt}`,
              'danger',
              true
            );
            speakCue(`Emergency! Your friend ${friendName} sent Medical SOS, ${distM} meters ${dir}.`, true);
          }
        }
      });
    });

    return () => unsubSquad();
  }, [squadCode, deviceId]);

  // Squad actions
  const handleCreateSquad = () => {
    const cleanName = studentName.trim() || `Student-${deviceId.slice(-4).toUpperCase()}`;
    const newCode = generateSquadCode();
    setStudentName(cleanName);
    setSquadCode(newCode);
    setSquadInputCode(newCode);
    setIsSharingLocation(true);
    triggerHaptic('tap');
    pushSelfToSquad({ code: newCode, name: cleanName, sharing: true });
    notifyUser(`👥 Squad ${newCode} Created`, 'Share this 6-letter code with friends to see each other live.', 'safe');
  };

  const handleJoinSquad = () => {
    const cleanCode = sanitizeSquadCode(squadInputCode);
    if (cleanCode.length < 4) {
      notifyUser('Enter Valid Squad Code', 'Type a 4–6 character Squad Code shared by your friend.', 'warn');
      return;
    }
    const cleanName = studentName.trim() || `Student-${deviceId.slice(-4).toUpperCase()}`;
    setStudentName(cleanName);
    setSquadCode(cleanCode);
    setSquadInputCode(cleanCode);
    setIsSharingLocation(true);
    triggerHaptic('tap');
    pushSelfToSquad({ code: cleanCode, name: cleanName, sharing: true });
    notifyUser(`👥 Joined Squad ${cleanCode}`, 'Live friend pins and shared SOS alerts are now active.', 'safe');
  };

  const handleCopySquadCode = async () => {
    if (!squadCode) return;
    triggerHaptic('tap');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(squadCode);
        notifyUser('📋 Code Copied', `Share "${squadCode}" with friends so they can join your Squad.`, 'info');
        return;
      }
    } catch (e) {}
    notifyUser('Squad Code', `Share code: ${squadCode}`, 'info');
  };

  const handleLeaveSquad = async () => {
    const oldCode = squadCode;
    triggerHaptic('tap');
    setSquadCode('');
    setSquadMembersMap({});
    setTrackedFriendId(null);
    if (oldCode && Platform.OS === 'web') {
      try {
        await remove(ref(db, `squads/${oldCode}/members/${deviceId}`));
      } catch (e) {}
    }
    notifyUser('Left Squad', 'Your live location is no longer shared with that squad.', 'info');
  };

  const toggleLocationSharing = async () => {
    const next = !isSharingLocation;
    setIsSharingLocation(next);
    triggerHaptic('tap');
    if (next) {
      pushSelfToSquad({ sharing: true });
      notifyUser('📍 Live Sharing ON', `Friends in ${squadCode} can now see your live pin.`, 'safe');
    } else if (squadCode) {
      try {
        await remove(ref(db, `squads/${squadCode}/members/${deviceId}`));
      } catch (e) {}
      notifyUser('🙈 Live Sharing Paused', 'You can still view friends, but your pin is hidden.', 'info');
    }
  };

  const locateFriendOnMap = (friend) => {
    if (!friend) return;
    triggerHaptic('tap');
    setIsSquadOpen(false);
    setFocusTarget({ coords: [friend.lat, friend.lng], zoom: 18, trigger: Date.now() });
  };

  const routeToFriend = (friend) => {
    if (!friend) return;
    triggerHaptic('tap');
    setIsSquadOpen(false);
    if (trackedFriendId === friend.id) {
      setTrackedFriendId(null);
      return;
    }
    setTrackedFriendId(friend.id);
    setFocusTarget({ coords: [friend.lat, friend.lng], zoom: 17, trigger: Date.now() });
    const distM = Math.round(friend.dist || getDistanceInMeters(userLocation[0], userLocation[1], friend.lat, friend.lng));
    const dir = getCardinalDirection(getBearingDegrees(userLocation[0], userLocation[1], friend.lat, friend.lng));
    notifyUser(`🧭 Routing to ${friend.name}`, `${distM}m ${dir} — follow the purple path.`, 'info');
    speakCue(`Routing to ${friend.name}, ${distM} meters ${dir}.`);
  };

  const fitAllSquadOnMap = () => {
    if (squadFriends.length === 0) return;
    triggerHaptic('tap');
    setIsSquadOpen(false);
    const pts = [userLocation, ...squadFriends.map(f => [f.lat, f.lng])];
    setFitBoundsRequest({ points: pts, trigger: Date.now() });
  };

  // Demo helper inside Squad Modal (only visible when DEMO mode is unlocked) to test Friend Pin + SOS solo
  const spawnDemoFriend = async (asSos = false) => {
    if (!squadCode) return;
    triggerHaptic(asSos ? 'sos' : 'tap');
    const now = Date.now();
    const demoPayload = {
      id: 'demo_friend_1',
      name: 'Demo Friend',
      lat: Number((userLocation[0] + 0.00055).toFixed(6)),
      lng: Number((userLocation[1] + 0.00048).toFixed(6)),
      orthoHeightM: Number(orthoHeight),
      accuracy: VERIFIED_CORS_SD_M,
      source: VERIFIED_SOURCE_TAG,
      campusId: activeCampusId,
      campusName: activeCampusName,
      status: asSos ? 'SOS' : 'OK',
      sosTimestamp: asSos ? now : null,
      sosNote: asSos ? 'INJURED & TRAPPED' : '',
      updatedAt: now
    };
    try {
      await set(ref(db, `squads/${squadCode}/members/demo_friend_1`), demoPayload);
    } catch (e) {}
  };

  const removeDemoFriend = async () => {
    if (!squadCode) return;
    triggerHaptic('tap');
    if (trackedFriendId === 'demo_friend_1') setTrackedFriendId(null);
    try {
      await remove(ref(db, `squads/${squadCode}/members/demo_friend_1`));
    } catch (e) {}
  };

  const closeFieldReplay = () => {
    setShowFieldProof(false);
    setIsReplaying(false);
    setLocalDemoAlert(false);
  };

  const toggleFieldReplayPanel = () => {
    if (showFieldProof) {
      closeFieldReplay();
    } else {
      setShowFieldProof(true);
      setReplayIndex(0);
      setIsReplaying(true);
    }
  };

  const togglePlayPause = () => {
    if (isReplaying) {
      setIsReplaying(false);
    } else {
      if (replayIndex >= TOTAL_REPLAY_EPOCHS - 1) setReplayIndex(0);
      setIsReplaying(true);
    }
  };

  const cycleReplaySpeed = () => {
    setReplaySpeed(prev => (prev === 1 ? 2 : prev === 2 ? 4 : prev === 4 ? 8 : 1));
  };

  const toggleDemoMode = () => {
    const now = Date.now();
    if (now - lastDemoToggleRef.current < 800) return;
    lastDemoToggleRef.current = now;
    triggerHaptic('tap');
    setDemoMode(prev => {
      const next = !prev;
      if (!next) {
        closeFieldReplay();
      }
      return next;
    });
  };

  const startTopBarHold = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      toggleDemoMode();
      holdTimerRef.current = null;
    }, 550);
  };

  const cancelTopBarHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const cycleNavMode = () => {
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
      notifyUser('🧪 Test: Raw GPS', `A* buffer ±${VERIFIED_RAW_BUFFER_M}m - tap anywhere on the map to move pin.`, 'warn');
    } else if (nextMode === 'cors') {
      if (distFromCampus > 2000) setUserLocation(activeCampusCenter);
      setGpsAccuracy(VERIFIED_CORS_SD_M);
      setEllipsoidalAlt(66.37);
      notifyUser(`📡 Test: SoI ${VERIFIED_MODE_LABEL}`, `Same pin tightened to ±${VERIFIED_CORS_SD_M.toFixed(2)}m SD (±${VERIFIED_CORS_BUFFER_M}m A* buffer) - tap map to test corridors.`, 'info');
    } else {
      const cached = (typeof window !== 'undefined' && window.__pendingNativeGps) || latestLiveFixRef.current;
      let restoredIsCors = false;
      if (cached && Number.isFinite(cached.latitude) && Number.isFinite(cached.longitude)) {
        setUserLocation([cached.latitude, cached.longitude]);
        setGpsAccuracy(cached.accuracy ?? null);
        if (typeof cached.accuracy === 'number' && cached.accuracy <= 2.5) restoredIsCors = true;
        if (cached.altitude != null) setEllipsoidalAlt(cached.altitude);
        hasRealFixRef.current = true;
        setHasLiveFix(true);
        setRecenterTrigger(prev => prev + 1);
      } else {
        hasRealFixRef.current = false;
        setHasLiveFix(false);
        setGpsAccuracy(null);
        if (typeof window !== 'undefined' && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          try {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'REQUEST_GPS' }));
          } catch (e) {}
        } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const c = pos.coords;
              latestLiveFixRef.current = {
                latitude: c.latitude,
                longitude: c.longitude,
                accuracy: c.accuracy,
                heading: c.heading,
                altitude: c.altitude
              };
              if (navModeRef.current === 'gps') {
                setUserLocation([c.latitude, c.longitude]);
                setGpsAccuracy(c.accuracy ?? null);
                if (c.altitude != null) setEllipsoidalAlt(c.altitude);
                hasRealFixRef.current = true;
                setHasLiveFix(true);
                setRecenterTrigger(prev => prev + 1);
              }
            },
            () => {},
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 3500 }
          );
        }
      }
      notifyUser('🛰️ Live GNSS Active', 'Tracking live OS location (auto-switches to RTK/CORS if fed via Mock Location).', restoredIsCors ? 'info' : 'safe');
    }
  };


  const manualMove = (dLat, dLng, newHeading) => {
    if (navModeRef.current === 'gps') {
      navModeRef.current = 'sim';
      setNavMode('sim');
      setGpsAccuracy(VERIFIED_RAW_SD_M);
    }
    applySmoothHeading(newHeading);
    setUserLocation(prev => {
      const distFromCampus = getDistanceInMeters(prev[0], prev[1], activeCampusCenter[0], activeCampusCenter[1]);
      const base = distFromCampus > 2500 ? activeCampusCenter : prev;
      return [base[0] + dLat, base[1] + dLng];
    });
  };

  // Two-finger twist-to-rotate gesture for the Leaflet map (Web & Android WebView)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const el = mapRotateWrapRef.current;
    if (!el || typeof el.addEventListener !== 'function') return;

    const getTouchAngle = (t1, t2) => (
      Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * (180 / Math.PI)
    );

    const onTouchStart = (e) => {
      if (e.touches && e.touches.length === 2) {
        twoFingerRef.current.active = true;
        twoFingerRef.current.startAngle = getTouchAngle(e.touches[0], e.touches[1]);
        twoFingerRef.current.startRotation = mapRotationRef.current;
      }
    };

    const onTouchMove = (e) => {
      if (twoFingerRef.current.active && e.touches && e.touches.length === 2) {
        const angle = getTouchAngle(e.touches[0], e.touches[1]);
        const delta = angle - twoFingerRef.current.startAngle;
        const nextRot = ((twoFingerRef.current.startRotation + delta) % 360 + 360) % 360;
        const signedRot = nextRot > 180 ? nextRot - 360 : nextRot;
        mapRotationRef.current = signedRot;
        setMapRotation(signedRot);
      }
    };

    const onTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        twoFingerRef.current.active = false;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  // Keep mobile screen awake while navigating or presenting live demos
  useEffect(() => {
    if (Platform.OS === 'web') return;
    activateKeepAwakeAsync('disaster-evac').catch(() => {});
    return () => {
      try {
        deactivateKeepAwake('disaster-evac');
      } catch (e) {}
    };
  }, []);

  // 1. Proximity Tracker
  useEffect(() => {
    if (activeObstacles.length > 0) {
      let minDistance = Infinity;
      let closestType = 'none';
      activeObstacles.forEach(obs => {
        let d = getDistanceInMeters(userLocation[0], userLocation[1], obs.lat, obs.lng);
        if (d < minDistance) {
          minDistance = d;
          closestType = obs.type;
        }
      });
      setNearestHazardDist(minDistance);
      setNearestHazardType(closestType);
    } else {
      setNearestHazardDist(Infinity);
      setNearestHazardType('none');
    }
  }, [userLocation, activeObstacles]);

  // 2. Blinking Animation + Haptic & Voice Proximity Warning (<= 50m)
  const isNearHazard = nearestHazardDist <= 50;
  useEffect(() => {
    if (isNearHazard) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(blinkAnim, { toValue: 0.2, duration: 800, useNativeDriver: true }),
          Animated.timing(blinkAnim, { toValue: 1, duration: 800, useNativeDriver: true })
        ])
      );
      loop.start();

      if (!isFieldReplayOpen) {
        const now = Date.now();
        if (
          prevHazardSpokenRef.current.type !== nearestHazardType ||
          now - prevHazardSpokenRef.current.at > 18000
        ) {
          prevHazardSpokenRef.current = { type: nearestHazardType, at: now };
          triggerHaptic('hazard');
          const roundedDist = Math.max(5, Math.round(nearestHazardDist));
          const hazardWord = nearestHazardType === 'user_reported' ? 'reported hazard' : `${nearestHazardType} hazard`;
          speakCue(`Caution. ${hazardWord} ${roundedDist} meters away. Keep back.`);
        }
      }

      return () => loop.stop();
    } else {
      blinkAnim.setValue(1);
    }
  }, [isNearHazard, nearestHazardType, isFieldReplayOpen, blinkAnim]);

  // 3. GPS / CORS Watcher + Live Gyro/Compass Heading
  useEffect(() => {
    let isMounted = true;
    let subscription = null;
    let headingSub = null;

    if (Platform.OS !== 'web') {
      const pushGpsToWeb = (coords) => {
        latestNativeGpsRef.current = coords;
        if (!webViewRef.current) return;
        const payload = JSON.stringify(coords);
        webViewRef.current.injectJavaScript(
          `window.__pendingNativeGps = ${payload}; if (window.__onNativeGps) window.__onNativeGps(${payload}); true;`
        );
      };

      (async () => {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || !isMounted) return;

        try {
          const last = await Location.getLastKnownPositionAsync({ maxAge: 300000, requiredAccuracy: 150 });
          if (last && isMounted && (!last.coords.accuracy || last.coords.accuracy <= 150)) {
            pushGpsToWeb({
              latitude: last.coords.latitude,
              longitude: last.coords.longitude,
              accuracy: last.coords.accuracy,
              heading: last.coords.heading,
              altitude: last.coords.altitude
            });
          }
        } catch (e) {}

        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
          (loc) => {
            if (!isMounted) return;
            pushGpsToWeb({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy,
              heading: loc.coords.heading,
              altitude: loc.coords.altitude
            });
          }
        );

        let lastSentHeading = null;
        let lastSentAt = 0;

        headingSub = await Location.watchHeadingAsync((h) => {
          if (!isMounted) return;
          const raw = (h.trueHeading != null && h.trueHeading >= 0) ? h.trueHeading : h.magHeading;
          if (raw == null || Number.isNaN(raw)) return;

          const now = Date.now();
          if (now - lastSentAt < 65) return;

          if (lastSentHeading !== null) {
            const diff = Math.abs(((raw - lastSentHeading + 540) % 360) - 180);
            if (diff < 1.5) return;
          }

          lastSentHeading = raw;
          lastSentAt = now;
          latestNativeHeadingRef.current = raw;

          if (webViewRef.current) {
            const rounded = raw.toFixed(1);
            webViewRef.current.injectJavaScript(
              `window.__pendingNativeHeading = ${rounded}; if (window.__onNativeHeading) window.__onNativeHeading(${rounded}); true;`
            );
          }
        });
      })();

      return () => {
        isMounted = false;
        if (subscription) subscription.remove();
        if (headingSub) headingSub.remove();
      };
    }

    injectLeafletCSS();

    let bestAccuracySeen = Infinity;
    const applyGpsFix = (latitude, longitude, accuracy, h, alt) => {
      const accVal = typeof accuracy === 'number' && !Number.isNaN(accuracy) ? accuracy : null;
      latestLiveFixRef.current = { latitude, longitude, accuracy: accVal, heading: h, altitude: alt };
      if (navModeRef.current !== 'gps') return;
      if (hasRealFixRef.current && accVal !== null && accVal > 45 && bestAccuracySeen <= 30) return;
      if (accVal !== null && accVal < bestAccuracySeen) bestAccuracySeen = accVal;

      setGpsAccuracy(accVal);
      if (alt != null) setEllipsoidalAlt(alt);

      if (!hasRealFixRef.current) {
        hasRealFixRef.current = true;
        setHasLiveFix(true);
        setUserLocation([latitude, longitude]);
        setRecenterTrigger(prev => prev + 1);
      } else {
        setUserLocation((prev) => {
          const moved = getDistanceInMeters(prev[0], prev[1], latitude, longitude);
          const threshold = accVal && accVal <= 0.25 ? 0.1 : accVal && accVal <= 0.5 ? 0.2 : accVal && accVal <= 2.5 ? 0.6 : 2.5;
          if (moved < threshold) return prev;
          return [latitude, longitude];
        });
      }

      if (h != null && h >= 0 && window.__pendingNativeHeading == null) {
        applySmoothHeading(h);
      }
    };

    let hasAbsoluteOrientation = false;
    const handleWebOrientation = (e) => {
      let deg = null;
      if (typeof e.webkitCompassHeading === 'number') {
        deg = e.webkitCompassHeading;
      } else if (e.type === 'deviceorientationabsolute' && e.alpha != null) {
        hasAbsoluteOrientation = true;
        deg = (360 - e.alpha) % 360;
      } else if (!hasAbsoluteOrientation && e.alpha != null) {
        deg = (360 - e.alpha) % 360;
      }
      if (deg != null) applySmoothHeading(deg);
    };

    const isInsideMobileApp = typeof window !== 'undefined' && Boolean(window.ReactNativeWebView);

    if (typeof window !== 'undefined') {
      window.__onNativeGps = (data) =>
        applyGpsFix(data.latitude, data.longitude, data.accuracy, data.heading, data.altitude);
      if (window.__pendingNativeGps) {
        window.__onNativeGps(window.__pendingNativeGps);
      }

      window.__onNativeHeading = (deg) => applySmoothHeading(deg);
      if (window.__pendingNativeHeading != null) {
        applySmoothHeading(window.__pendingNativeHeading);
      }

      if (!isInsideMobileApp) {
        window.addEventListener('deviceorientationabsolute', handleWebOrientation, true);
        window.addEventListener('deviceorientation', handleWebOrientation, true);
      }
    }

    if (!isInsideMobileApp) {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!isMounted) return;
            applyGpsFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, pos.coords.heading, pos.coords.altitude);
          },
          () => {},
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 3500 }
        );
      }

      (async () => {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || !isMounted) return;

        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
          (loc) => {
            applyGpsFix(loc.coords.latitude, loc.coords.longitude, loc.coords.accuracy, loc.coords.heading, loc.coords.altitude);
          }
        );
      })();
    }

    return () => {
      isMounted = false;
      if (subscription) subscription.remove();
      if (typeof window !== 'undefined') {
        window.removeEventListener('deviceorientationabsolute', handleWebOrientation, true);
        window.removeEventListener('deviceorientation', handleWebOrientation, true);
      }
    };
  }, []);

  // 4. Standard Uncertainty-Aware Route Computation + Voice/Haptic Arrival & Deadlock Cues
  useEffect(() => {
    if (!isEmergency) {
      setCurrentRoute([]);
      setAiSpotScores({});
      setTotalDistance(0);
      setHasArrived(false);
      setIsDeadlocked(false);
      setSelectedSpotName(null);
      prevArrivedRef.current = false;
      prevDeadlockRef.current = false;
      prevTargetSpokenRef.current = '';
      return;
    }
    if (Object.keys(campusGraph).length === 0) return;

    const best = computeBestSafeRoute(
      campusGraph,
      userLocation,
      activeDisaster,
      activeObstacles,
      userHazardBufferM,
      activeSafeSpots,
      selectedSpotName,
      safeSpotStats,
      Number(activeBaselineOrthoH) || Number(orthoHeight) || CAMPUS_BASELINE_ORTHO_H,
      activeCorsControlPoints
    );
    setAiSpotScores(best.spotScores || {});
    setCurrentRoute(best.path);
    if (best.targetName) setAutoSpotName(best.targetName);
    if (best.lockedSpotBlocked && best.targetName) {
      setSelectedSpotName(null);
      notifyUser('🔄 Auto-Rerouted', `Locked spot blocked — switched to ${best.targetName}.`, 'warn');
    }
    setTotalDistance(best.cost);
    const deadlockedNow = best.cost === Infinity;
    setIsDeadlocked(deadlockedNow);

    const activeTargetName = best.lockedSpotBlocked ? best.targetName : (selectedSpotName || best.targetName);
    const activeTarget = activeSafeSpots.find(s => s.name === activeTargetName);
    let arrivedNow = false;
    if (activeTarget) {
      const distToGoal = getDistanceInMeters(userLocation[0], userLocation[1], activeTarget.coords[0], activeTarget.coords[1]);
      arrivedNow = distToGoal <= 15;
    }
    setHasArrived(arrivedNow);

    if (deadlockedNow && !prevDeadlockRef.current) {
      prevDeadlockRef.current = true;
      triggerHaptic('disaster');
      notifyUser('🚨 Escape Routes Blocked', 'Shelter in place immediately or tap SOS Medical.', 'danger', true);
      speakCue('Warning. All escape routes are blocked. Shelter in place immediately and use SOS Medical if trapped.');
    } else if (!deadlockedNow) {
      prevDeadlockRef.current = false;
    }

    if (arrivedNow && !prevArrivedRef.current && activeTarget) {
      prevArrivedRef.current = true;
      triggerHaptic('arrived');
      notifyUser('✅ Safe Zone Reached', `You arrived at ${activeTarget.name}. Tap Verify Safe if clear.`, 'safe', true);
      speakCue(`You have arrived at ${activeTarget.name}. Stay calm and tap Verify Safe if the area is clear.`);
    } else if (!arrivedNow) {
      prevArrivedRef.current = false;
    }

    // Speak crisp directional guidance when a new disaster starts or target safe spot changes
    const routeSignature = `${activeDisaster}:${activeTargetName}`;
    if (!deadlockedNow && !arrivedNow && activeTarget && prevTargetSpokenRef.current !== routeSignature) {
      prevTargetSpokenRef.current = routeSignature;
      const bearing = getBearingDegrees(userLocation[0], userLocation[1], activeTarget.coords[0], activeTarget.coords[1]);
      const dirWord = getCardinalDirection(bearing);
      const distMeters = Math.max(10, Math.round(best.cost));
      const guide = DISASTER_GUIDES[activeDisaster];
      const prefix = prevDisasterRef.current !== activeDisaster
        ? `${guide ? guide.label : activeDisaster} alert.`
        : 'Route updated.';
      prevDisasterRef.current = activeDisaster;
      speakCue(`${prefix} Head ${distMeters} meters ${dirWord} toward ${activeTarget.name}.`);
    }
  }, [campusGraph, activeSafeSpots, activeDisaster, activeObstacles, selectedSpotName, userLocation, userHazardBufferM, safeSpotStats, orthoHeight, activeBaselineOrthoH, activeCorsControlPoints]);

  // 5. Firebase Realtime Listeners (Alerts, Obstacles, CORS Telemetry, AND Multi-Campus Directory)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const VALID_DISASTERS = ['earthquake', 'flood', 'tsunami', 'fire'];

    const unsubConn = onValue(ref(db, '.info/connected'), (snap) => {
      const connected = Boolean(snap.val());
      if (connected) {
        setIsOffline(false);
        flushOfflineQueue();
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
      }
    });

    const flashRecalculating = (ms = 420) => {
      setIsRecalculating(true);
      if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current);
      recalcTimerRef.current = setTimeout(() => {
        setIsRecalculating(false);
        recalcTimerRef.current = null;
      }, ms);
    };

    const unsubDisaster = onValue(ref(db, 'active_disaster'), async (snap) => {
      const raw = snap.val();
      const type = typeof raw === 'string' ? raw.trim().toLowerCase() : 'none';
      if (VALID_DISASTERS.includes(type)) {
        const isFreshAlert = prevDisasterRef.current !== type;
        setActiveDisaster(type);
        setGuideTab(type);
        setSelectedSpotName(null);
        if (isFreshAlert) {
          flashRecalculating(550);
          triggerHaptic('disaster');
          const guide = DISASTER_GUIDES[type];
          notifyUser(
            `${guide?.icon || '🚨'} ${(guide?.label || type).toUpperCase()} ALERT`,
            guide?.headline || 'Follow the highlighted safe evacuation route.',
            'danger',
            true
          );
          try {
            if (soundRef.current) await soundRef.current.unloadAsync();
            const { sound: s } = await Audio.Sound.createAsync({ uri: 'https://actions.google.com/sounds/v1/alarms/beep_short.ogg' });
            soundRef.current = s;
            await s.playAsync();
          } catch (e) {}
        }
      } else {
        if (prevDisasterRef.current !== 'none') {
          notifyUser('✅ All Clear', 'Emergency alert has been lifted for this campus.', 'safe');
          speakCue('All clear. Emergency alert has been lifted.');
        }
        prevDisasterRef.current = 'none';
        setActiveDisaster('none');
      }
    });

    let initialObsLoaded = false;
    const unsubObs = onValue(ref(db, 'obstacles'), (snap) => {
      const data = snap.val();
      const list = data
        ? Object.entries(data).map(([id, val]) => ({ ...val, _id: id }))
        : [];
      setObstacles(list);
      if (initialObsLoaded && list.length > 0) {
        flashRecalculating(350);
      }
      initialObsLoaded = true;
    });

    const unsubCors = onValue(ref(db, 'cors_telemetry'), (snap) => {
      setCorsTelemetry(snap.val() || null);
    });

    const unsubCampuses = onValue(ref(db, 'campus_index'), async (snap) => {
      const data = snap.val();
      const list = data ? Object.values(data).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : [];
      setCampusDirectory(list);
      writeStorage(CAMPUS_INDEX_CACHE_KEY, list);

      // Auto-load admin-published campus (e.g. 15 safe spots) instead of staying stuck on the 3-spot bundled fallback
      if (list.length > 0 && !userPickedBundledRef.current && activeCampusIdRef.current === BUNDLED_SVU_META.id) {
        const myPos = userLocationRef.current || DEFAULT_SVU_CENTER;
        let preferred = list[0];
        let bestDist = Infinity;
        list.forEach((c) => {
          if (Array.isArray(c.center) && c.center.length === 2) {
            const d = getDistanceInMeters(myPos[0], myPos[1], c.center[0], c.center[1]);
            if (d <= 5000 && d < bestDist) {
              bestDist = d;
              preferred = c;
            }
          }
        });

        activeCampusIdRef.current = preferred.id;
        setActiveCampusId(preferred.id);

        const cacheKey = `${CAMPUS_DATA_CACHE_PREFIX}${preferred.id}`;
        const applyAdminCampus = (payload) => {
          if (!payload || !payload.geojsonStr) return;
          try {
            const parsedGeo = typeof payload.geojsonStr === 'string' ? JSON.parse(payload.geojsonStr) : payload.geojsonStr;
            const parsedSpots = Array.isArray(payload.safeSpots) && payload.safeSpots.length > 0
              ? payload.safeSpots
              : DEFAULT_SVU_SPOTS;
            const newCenter = Array.isArray(payload.center) && payload.center.length === 2
              ? payload.center
              : (Array.isArray(preferred.center) ? preferred.center : DEFAULT_SVU_CENTER);
            writeStorage(LAST_CAMPUS_ID_KEY, preferred.id);
            setActiveCampusName(payload.name || preferred.name || preferred.id);
            setActiveCampusGeoJson(parsedGeo);
            setGeoJsonRevision(prev => prev + 1);
            setActiveSafeSpots(parsedSpots);
            setActiveCampusCenter(newCenter);
            setActiveCorsControlPoints(Array.isArray(payload.corsControlPoints) ? payload.corsControlPoints : []);
            setActiveBaselineOrthoH(Number.isFinite(Number(payload.baselineOrthoH)) ? Number(payload.baselineOrthoH) : CAMPUS_BASELINE_ORTHO_H);
            setAutoSpotName(parsedSpots[0]?.name || 'Safe Zone');
            if (!hasRealFixRef.current && navModeRef.current === 'gps') {
              setFocusTarget({ coords: newCenter, zoom: OPTIMAL_ZOOM, trigger: Date.now() });
            }
          } catch (e) {}
        };

        const cached = readStorage(cacheKey, null);
        if (cached && cached.geojsonStr && (!preferred.updatedAt || cached.updatedAt === preferred.updatedAt)) {
          applyAdminCampus(cached);
        } else {
          try {
            const cSnap = await get(ref(db, `campus_data/${preferred.id}`));
            if (cSnap.exists()) {
              const val = cSnap.val();
              writeStorage(cacheKey, val);
              applyAdminCampus(val);
            } else if (cached) {
              applyAdminCampus(cached);
            }
          } catch (e) {
            if (cached) applyAdminCampus(cached);
          }
        }
      }
    });

    return () => {
      unsubConn();
      unsubDisaster();
      unsubObs();
      unsubCors();
      unsubCampuses();
      if (soundRef.current) soundRef.current.unloadAsync();
    };
  }, []);

  // 6. Per-Campus Safe-Spot Verification Listener (Progressive light green -> dark green across all users)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const cacheKey = `${SPOT_VERIFY_CACHE_PREFIX}${activeCampusId}`;
    setSpotVerifications(readStorage(cacheKey, {}));

    const unsubVerify = onValue(ref(db, `safe_spot_verifications/${activeCampusId}`), (snap) => {
      const data = snap.val() || {};
      setSpotVerifications(data);
      writeStorage(cacheKey, data);
    });

    let unsubCampusLive = null;
    if (activeCampusId && activeCampusId !== BUNDLED_SVU_META.id) {
      unsubCampusLive = onValue(ref(db, `campus_data/${activeCampusId}`), (snap) => {
        if (!snap.exists()) return;
        const payload = snap.val();
        if (!payload || !payload.geojsonStr) return;
        writeStorage(`${CAMPUS_DATA_CACHE_PREFIX}${activeCampusId}`, payload);
        try {
          const parsedGeo = typeof payload.geojsonStr === 'string' ? JSON.parse(payload.geojsonStr) : payload.geojsonStr;
          const parsedSpots = Array.isArray(payload.safeSpots) && payload.safeSpots.length > 0
            ? payload.safeSpots
            : DEFAULT_SVU_SPOTS;
          setActiveCampusGeoJson(parsedGeo);
          setGeoJsonRevision(prev => prev + 1);
          setActiveSafeSpots(parsedSpots);
          if (Array.isArray(payload.center) && payload.center.length === 2) setActiveCampusCenter(payload.center);
          setActiveCorsControlPoints(Array.isArray(payload.corsControlPoints) ? payload.corsControlPoints : []);
          if (Number.isFinite(Number(payload.baselineOrthoH))) setActiveBaselineOrthoH(Number(payload.baselineOrthoH));
          if (payload.name) setActiveCampusName(payload.name);
        } catch (e) {}
      });
    }

    return () => {
      unsubVerify();
      if (unsubCampusLive) unsubCampusLive();
    };
  }, [activeCampusId]);

  const queueOfflineWrite = (path, payload, op = 'push', localId = null) => {
    const queue = readStorage(OFFLINE_QUEUE_KEY, []);
    const next = [...(Array.isArray(queue) ? queue : []), { op, path, payload, localId, queuedAt: Date.now() }];
    writeStorage(OFFLINE_QUEUE_KEY, next);
    setPendingSyncCount(next.length);
  };

  // Report Hazard with 15-minute TTL + 1-tap Undo reversibility
  const reportHazard = () => {
    triggerHaptic('hazard');
    const isPrecision = isCorsFix;
    const effectiveAccuracy = navMode === 'cors' ? VERIFIED_CORS_SD_M : (gpsAccuracy ?? 12.0);
    const dynamicRadius = isPrecision
      ? Math.round(8 + userHazardBufferM)
      : Math.min(28, Math.max(18, Math.round(14 + effectiveAccuracy)));

    const now = Date.now();
    const localId = `local_${now}`;
    const payload = {
      lat: userLocation[0],
      lng: userLocation[1],
      radius: dynamicRadius,
      accuracy: Number(effectiveAccuracy.toFixed(2)),
      source: fixSourceTag,
      type: 'user_reported',
      reporterId: deviceId,
      createdAt: now,
      expiresAt: now + HAZARD_TTL_MS
    };

    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (offlineNow) {
      setObstacles(prev => [...prev, { ...payload, _id: localId, _isLocalOffline: true }]);
      queueOfflineWrite('obstacles', payload, 'push', localId);
      notifyUser('📴 Hazard Marked Locally', `${dynamicRadius}m block active (auto-clears in 15m). Tap Undo to cancel.`, 'warn');
      return;
    }

    push(ref(db, 'obstacles'), payload);
    notifyUser(
      isPrecision ? '📡 CORS Hazard Reported' : '⚠️ Hazard Reported',
      `${dynamicRadius}m block active (±${effectiveAccuracy.toFixed(1)}m). Auto-clears in 15 min — tap Undo if accidental.`,
      'warn'
    );
  };

  // Reverse a mistakenly reported hazard immediately
  const undoLastHazard = async () => {
    if (!myLatestHazard) return;
    triggerHaptic('tap');
    const targetId = myLatestHazard._id;

    setObstacles(prev => prev.filter(o => o._id !== targetId));

    if (myLatestHazard._isLocalOffline) {
      const queue = readStorage(OFFLINE_QUEUE_KEY, []);
      const filtered = (Array.isArray(queue) ? queue : []).filter(item => item.localId !== targetId);
      writeStorage(OFFLINE_QUEUE_KEY, filtered);
      setPendingSyncCount(filtered.length);
      notifyUser('↩️ Hazard Cleared', 'Your reported hazard has been removed.', 'info');
      return;
    }

    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (offlineNow) {
      queueOfflineWrite(`obstacles/${targetId}`, null, 'remove');
    } else if (targetId) {
      try {
        await remove(ref(db, `obstacles/${targetId}`));
      } catch (e) {}
    }
    notifyUser('↩️ Hazard Cleared', 'Your reported hazard has been removed from the map.', 'info');
  };

  // Demo-mode helper: wipe all obstacles (including any old/legacy hazards) from Firebase in 1 tap
  const clearAllHazards = async () => {
    triggerHaptic('tap');
    setObstacles([]);
    const queue = readStorage(OFFLINE_QUEUE_KEY, []);
    const filtered = (Array.isArray(queue) ? queue : []).filter(item => !String(item.path || '').startsWith('obstacles'));
    writeStorage(OFFLINE_QUEUE_KEY, filtered);
    setPendingSyncCount(filtered.length);

    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (!offlineNow) {
      try {
        await remove(ref(db, 'obstacles'));
      } catch (e) {}
    }
    notifyUser('🧹 Hazards Cleared', 'All campus hazards wiped from map and database.', 'info');
  };

  // Validate or undo on-site Safe Spot verification (Light green -> progressively darker green)
  const toggleVerifySafeSpot = async () => {
    if (!nearbySafeSpot) return;
    triggerHaptic('tap');
    const { spot, key } = nearbySafeSpot;
    const currentStat = safeSpotStats[key] || { count: 0, isVerified: false, verifiedByMe: false };
    const dbPath = `safe_spot_verifications/${activeCampusId}/${key}/${deviceId}`;
    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);

    if (currentStat.verifiedByMe) {
      setSpotVerifications(prev => {
        const next = { ...(prev || {}) };
        if (next[key]) {
          const updatedBucket = { ...next[key] };
          delete updatedBucket[deviceId];
          next[key] = updatedBucket;
        }
        writeStorage(`${SPOT_VERIFY_CACHE_PREFIX}${activeCampusId}`, next);
        return next;
      });
      if (offlineNow) {
        queueOfflineWrite(dbPath, null, 'remove');
      } else {
        try {
          await remove(ref(db, dbPath));
        } catch (e) {}
      }
      notifyUser('Verification Undone', `Removed your check-in at ${spot.name}.`, 'info');
      return;
    }

    const now = Date.now();
    const effectiveAccuracy = navMode === 'cors' ? VERIFIED_CORS_SD_M : (gpsAccuracy ?? 12.0);
    const payload = {
      spotName: spot.name,
      verifiedAt: now,
      expiresAt: now + SAFE_SPOT_VERIFY_TTL_MS,
      accuracy: Number(effectiveAccuracy.toFixed(2)),
      source: isCorsFix ? (fixTier === 'RTK_ADR' ? 'CORS_RTK_ADR' : 'CORS_DGNSS_RTS') : 'STD_GPS'
    };

    setSpotVerifications(prev => {
      const next = {
        ...(prev || {}),
        [key]: {
          ...((prev && prev[key]) || {}),
          [deviceId]: payload
        }
      };
      writeStorage(`${SPOT_VERIFY_CACHE_PREFIX}${activeCampusId}`, next);
      return next;
    });

    if (offlineNow) {
      queueOfflineWrite(dbPath, payload, 'set');
    } else {
      try {
        await set(ref(db, dbPath), payload);
      } catch (e) {}
    }
    notifyUser('✅ Safe Spot Verified', `${spot.name} darkened for everyone nearby.`, 'safe');
  };

  // Open custom in-app Monkeytype confirmation modal (replaces plain browser window.confirm)
  const requestSOSConfirmation = (status = 'INJURED & TRAPPED') => {
    triggerHaptic('tap');
    setPendingSosStatus(status);
    setIsSosConfirmOpen(true);
  };

  // Shared Medical SOS: broadcasts exact CORS coordinates + elevation H to BOTH Admin Command AND Squad Friends
  const reportSOS = async (status) => {
    setIsSosConfirmOpen(false);

    triggerHaptic('sos');
    const now = Date.now();
    mySosTimestampRef.current = now;
    const effectiveAccuracy = navMode === 'cors' ? VERIFIED_CORS_SD_M : (gpsAccuracy ?? 12.0);
    const displayName = studentName.trim() || `Student-${deviceId.slice(-4).toUpperCase()}`;

    const payload = {
      studentName: displayName,
      squadCode: squadCode || '',
      deviceId,
      lat: userLocation[0],
      lng: userLocation[1],
      orthoHeightM: Number(orthoHeight),
      accuracy: Number(effectiveAccuracy.toFixed(2)),
      source: fixSourceTag,
      campus: activeCampusName,
      status,
      timestamp: now
    };

    setMySosActive(true);
    const offlineNow = isOffline || (typeof navigator !== 'undefined' && !navigator.onLine);
    if (offlineNow) {
      queueOfflineWrite('sos_reports', payload, 'push');
      if (squadCode) {
        pushSelfToSquad({ status: 'SOS', sosTimestamp: now, sosNote: status, sharing: true });
      }
      notifyUser('📴 Medical SOS Queued', 'Saved locally — will auto-broadcast to Admin & Squad when network returns.', 'danger');
      speakCue('Offline. Medical SOS saved and queued to broadcast when network returns.');
      return;
    }

    try {
      const pushedRef = push(ref(db, 'sos_reports'), payload);
      if (pushedRef && pushedRef.key) setMySosReportId(pushedRef.key);
    } catch (e) {}

    if (squadCode) {
      pushSelfToSquad({ status: 'SOS', sosTimestamp: now, sosNote: status, sharing: true });
    }

    notifyUser(
      '🚨 Medical SOS Broadcasted',
      squadCode
        ? `Exact coords & H:${orthoHeight}m sent to Admin Command + Squad ${squadCode}.`
        : `Sent ${payload.source} (±${payload.accuracy}m) & Elev H:${orthoHeight}m to Admin Command.`,
      'danger',
      true
    );
    speakCue(
      squadCode
        ? 'Medical SOS broadcasted with your coordinates to campus rescue teams and your squad.'
        : 'Medical SOS broadcasted with your coordinates and elevation to campus rescue teams.'
    );
  };

  // Clear own active SOS status once safe or if pressed accidentally
  const cancelMySOS = async () => {
    triggerHaptic('tap');
    mySosTimestampRef.current = null;
    setMySosActive(false);
    const reportKey = mySosReportId;
    setMySosReportId(null);

    if (squadCode) {
      pushSelfToSquad({ status: 'OK', sosTimestamp: null, sosNote: '' });
    }
    if (reportKey && !isOffline) {
      try {
        await remove(ref(db, `sos_reports/${reportKey}`));
      } catch (e) {}
    }
    notifyUser('✅ SOS Cleared', 'Marked safe — Admin & Squad updated.', 'safe');
  };

  const currentAlert = (activeDisaster && activeDisaster !== 'none') ? (
    isDeadlocked ? {
      earthquake: { title: 'TRAPPED: DEBRIS BLOCKADE', color: theme.danger, instruction: 'All escape paths blocked by debris. Take cover under heavy furniture immediately.' },
      flood: { title: 'TRAPPED: SURROUNDED BY WATER', color: theme.danger, instruction: 'Flood waters have cut off all routes. Move to the highest possible floor or roof.' },
      tsunami: { title: 'TRAPPED: INLAND ROUTES CUT', color: theme.danger, instruction: 'Water has breached all paths. Seek the highest reinforced concrete structure.' },
      fire: { title: 'TRAPPED: FIRE ENCIRCLED', color: theme.danger, instruction: 'Fire has blocked all exits. Seal doors with wet cloths and signal for help.' }
    }[activeDisaster] : {
      earthquake: { title: 'EARTHQUAKE', color: theme.earthquake, instruction: 'Avoid glass buildings. Move to open ground.' },
      flood: { title: 'FLASH FLOOD', color: theme.flood, instruction: 'Low elevation flooded. Move to upper floors/high ground.' },
      tsunami: { title: 'TSUNAMI WARNING', color: theme.tsunami, instruction: 'Coastal threat. Evacuate inland immediately.' },
      fire: { title: 'FIRE DETECTED', color: theme.fire, instruction: 'Smoke hazard. Evacuate upwind.' }
    }[activeDisaster]
  ) : null;

  const etaMinutes = isDeadlocked ? '∞' : Math.ceil((totalDistance / 1.4) / 60);
  const displayTargetName = selectedSpotName || autoSpotName;

  const isCorsStreamLive = Boolean(
    !isOffline &&
    corsTelemetry &&
    corsTelemetry.status === 'CONNECTED' &&
    corsTelemetry.rtcm3Detected &&
    (!corsTelemetry.updatedAt || (nowTs - corsTelemetry.updatedAt) < 60000)
  );
  const corsMountpoint = corsTelemetry?.mountpoint || 'IVRS';
  const corsStreamLabel = isOffline
    ? `📴 OFFLINE MODE • LOCAL VECTOR MAP + A* ACTIVE${pendingSyncCount > 0 ? ` • ${pendingSyncCount} QUEUED` : ''}`
    : isCorsStreamLive
      ? `📡 SoI ${corsMountpoint} LIVE • RTCM3 ${corsTelemetry.rtcmBytesPerSec ?? 0} B/s • ${corsTelemetry.rtcmPackets ?? 0} pkts • A* Buf ±${userHazardBufferM}m`
      : `📡 SoI ${corsMountpoint} STANDBY (Caster Offline) • Calibrated A* Buf ±${userHazardBufferM}m`;

  const accuracyLabel = navMode === 'cors'
    ? `SoI ${corsMountpoint} ${VERIFIED_MODE_LABEL} (±${VERIFIED_CORS_SD_M.toFixed(2)}m SD) | H:${orthoHeight}m`
    : navMode === 'sim'
      ? `TEST RAW GPS (±${(gpsAccuracy ?? VERIFIED_RAW_SD_M).toFixed(2)}m SD)`
      : gpsAccuracy !== null
        ? fixTier === 'RTK_ADR'
          ? `CORS RTK+ADR (±${gpsAccuracy.toFixed(2)}m) | H:${orthoHeight}m`
          : fixTier === 'DGNSS_CORS'
            ? `CORS DGNSS (±${gpsAccuracy.toFixed(2)}m) | H:${orthoHeight}m`
            : `LIVE GPS (±${gpsAccuracy.toFixed(1)}m)`
        : 'LIVE GPS';

  const isCorsVisual = isCorsFix || isFieldReplayOpen;
  const activeMarkerPos = replaySnapshot ? replaySnapshot.corsPos : userLocation;

  // Filtered searchable campuses (Firebase published + bundled SVU offline fallback)
  const filteredCampuses = useMemo(() => {
    const q = mapSearchQuery.trim().toLowerCase();
    const combined = [...campusDirectory, BUNDLED_SVU_META];
    if (!q) return combined;
    return combined.filter(c =>
      `${c.name || ''} ${c.city || ''} ${c.id || ''}`.toLowerCase().includes(q)
    );
  }, [campusDirectory, mapSearchQuery]);

  // Memoized gyro/compass arrow + directional torch cone marker
  const userNavIcon = useMemo(() => {
    if (Platform.OS !== 'web' || !L) return null;
    return L.divIcon({
      className: '',
      html: `
        <div id="user-nav-rotator" class="nav-rotator" style="transform: rotate(${continuousHeadingRef.current.toFixed(1)}deg);">
          <div class="nav-torch ${isCorsVisual ? 'nav-torch-cors' : ''}"></div>
          <div class="nav-circle ${isCorsVisual ? 'nav-circle-cors' : ''}">
            <svg width="16" height="16" viewBox="0 0 24 24" style="display:block; margin-top:-1px;">
              <path d="M12 2L20 20L12 16L4 20Z" fill="#111" />
            </svg>
          </div>
        </div>
      `,
      iconSize: [120, 120],
      iconAnchor: [60, 60]
    });
  }, [isCorsVisual]);

  // Memoized pulsing Raw GPS comparison dot for side-by-side field replay
  const rawReplayIcon = useMemo(() => {
    if (Platform.OS !== 'web' || !L) return null;
    return L.divIcon({
      className: '',
      html: `<div class="raw-gps-dot">RAW</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
  }, []);

  if (Platform.OS !== 'web') {
    const nativeTopBg = showOpeningSplash && !webViewError ? MONKEY_SPLASH.bg : '#111315';
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: nativeTopBg, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) : 0 }}>
        <StatusBar barStyle="light-content" backgroundColor={nativeTopBg} />
        <View style={{ flex: 1, backgroundColor: MONKEY_SPLASH.bg }}>
          {webViewError ? (
            <View
              style={{
                flex: 1,
                backgroundColor: MONKEY_SPLASH.bg,
                justifyContent: 'center',
                alignItems: 'center',
                padding: 24,
              }}
            >
              <Text style={{ color: MONKEY_SPLASH.gold, fontSize: 18, fontWeight: '700', marginBottom: 8 }}>
                Connection Interrupted
              </Text>
              <Text style={{ color: MONKEY_SPLASH.cream, textAlign: 'center', marginBottom: 20 }}>
                Waiting for network to load the cached evacuation map and SoI IVRS feed.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  onPress={() => {
                    setOfflineCacheFallback(true);
                    setWebViewError(false);
                    setWebViewReady(false);
                  }}
                  style={{ backgroundColor: '#26282b', borderWidth: 1, borderColor: MONKEY_SPLASH.gold, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                >
                  <Text style={{ color: MONKEY_SPLASH.gold, fontWeight: '700' }}>Open Cached Map</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setOfflineCacheFallback(false);
                    setWebViewError(false);
                    setWebViewReady(false);
                  }}
                  style={{ backgroundColor: MONKEY_SPLASH.gold, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                >
                  <Text style={{ color: '#111', fontWeight: '700' }}>Retry Online</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <WebView
              ref={webViewRef}
              source={{ uri: 'https://disaster-evac-map.vercel.app/' }}
              style={{ flex: 1, minHeight: 300, backgroundColor: MONKEY_SPLASH.bg }}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              geolocationEnabled={false}
              setBuiltInZoomControls={false}
              setDisplayZoomControls={false}
              overScrollMode="never"
              cacheEnabled={true}
              cacheMode={offlineCacheFallback ? 'LOAD_CACHE_ELSE_NETWORK' : 'LOAD_DEFAULT'}
              onMessage={(event) => {
                try {
                  const msg = JSON.parse(event.nativeEvent.data);
                  if (msg?.type === 'VIBRATE' && Array.isArray(msg.pattern)) {
                    Vibration.vibrate(msg.pattern);
                  } else if (msg?.type === 'SPEAK' && typeof msg.text === 'string' && msg.text.trim()) {
                    Speech.stop();
                    Speech.speak(msg.text.trim(), { language: 'en-IN', rate: 1.03, pitch: 1.0 });
                  } else if (msg?.type === 'STOP_SPEAK') {
                    Speech.stop();
                  } else if (msg?.type === 'REQUEST_GPS' && latestNativeGpsRef.current && webViewRef.current) {
                    const payload = JSON.stringify(latestNativeGpsRef.current);
                    webViewRef.current.injectJavaScript(
                      `window.__pendingNativeGps = ${payload}; if (window.__onNativeGps) window.__onNativeGps(${payload}); true;`
                    );
                  }
                } catch (e) {}
              }}
              onError={() => {
                if (!offlineCacheFallback) {
                  setOfflineCacheFallback(true);
                  setTimeout(() => {
                    if (webViewRef.current) webViewRef.current.reload();
                  }, 150);
                  return;
                }
                setWebViewError(true);
                setShowOpeningSplash(false);
              }}
              onRenderProcessGone={() => {
                setWebViewError(true);
                setShowOpeningSplash(false);
              }}
              onHttpError={(e) => {
                if (e.nativeEvent.statusCode >= 400) {
                  if (!offlineCacheFallback) {
                    setOfflineCacheFallback(true);
                    setTimeout(() => {
                      if (webViewRef.current) webViewRef.current.reload();
                    }, 150);
                    return;
                  }
                  setWebViewError(true);
                  setShowOpeningSplash(false);
                }
              }}
              onLoadEnd={() => {
                setWebViewReady(true);
                if (latestNativeGpsRef.current && webViewRef.current) {
                  const payload = JSON.stringify(latestNativeGpsRef.current);
                  webViewRef.current.injectJavaScript(
                    `window.__pendingNativeGps = ${payload}; if (window.__onNativeGps) window.__onNativeGps(${payload}); true;`
                  );
                }
                if (latestNativeHeadingRef.current != null && webViewRef.current) {
                  const h = latestNativeHeadingRef.current.toFixed(1);
                  webViewRef.current.injectJavaScript(
                    `window.__pendingNativeHeading = ${h}; if (window.__onNativeHeading) window.__onNativeHeading(${h}); true;`
                  );
                }
              }}
            />
          )}

          {showOpeningSplash && !webViewError && (
            <OpeningSplashOverlay
              ready={webViewReady}
              onFinish={() => setShowOpeningSplash(false)}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const displayedObstacles = isFieldReplayOpen ? replayObstacles : activeObstacles;
  const replayProgressPct = replaySnapshot ? Math.round((replaySnapshot.epoch / replaySnapshot.total) * 100) : 0;

  const indexedActiveSpots = activeSafeSpots
    .map((spot, origIdx) => {
      if (!spot || !Array.isArray(spot.coords) || spot.coords.length < 2) return null;
      const spotKey = getSpotKey(spot.name, origIdx);
      const verifyCount = safeSpotStats[spotKey]?.count || 0;
      const dist = getDistanceInMeters(userLocation[0], userLocation[1], spot.coords[0], spot.coords[1]);
      return { ...spot, origIdx, spotKey, verifyCount, dist };
    })
    .filter(Boolean);
  const matchingEmergencySpots = indexedActiveSpots.filter(
    spot => Array.isArray(spot.idealFor) && spot.idealFor.includes(activeDisaster)
  );
  const eligibleEmergencySpots = matchingEmergencySpots.length > 0 ? matchingEmergencySpots : indexedActiveSpots;
  // Sort by physical walking distance so the 5 closest safe zones always stay visible as the user walks
  const sortedEmergencySpots = [...eligibleEmergencySpots].sort((a, b) => a.dist - b.dist);
  const topFiveSpots = sortedEmergencySpots.slice(0, 5);
  const activeTargetEntry = displayTargetName
    ? sortedEmergencySpots.find(s => s.name === displayTargetName)
    : null;
  const nearestFiveSpots = activeTargetEntry && !topFiveSpots.some(s => s.name === activeTargetEntry.name)
    ? [activeTargetEntry, ...topFiveSpots.slice(0, 4)]
    : topFiveSpots;

  const myHazardMinsLeft = myLatestHazard?.expiresAt
    ? Math.max(1, Math.ceil((myLatestHazard.expiresAt - nowTs) / 60000))
    : 15;

  const nearbySpotStat = nearbySafeSpot ? (safeSpotStats[nearbySafeSpot.key] || { count: 0, isVerified: false, verifiedByMe: false }) : null;
  const activeGuideData = DISASTER_GUIDES[guideTab] || DISASTER_GUIDES.earthquake;

  const toastBorderColor = liveToast?.level === 'danger'
    ? '#ff4757'
    : liveToast?.level === 'warn'
      ? '#ffa502'
      : liveToast?.level === 'safe'
        ? '#2ed573'
        : '#00d2d3';

  return (
    <SafeAreaView style={styles.container}>
      {/* Hold top telemetry bar (~0.55s) to toggle Joystick & Live SVU Field Replay */}
      <Pressable
        onPointerDown={startTopBarHold}
        onPointerUp={cancelTopBarHold}
        onPointerCancel={cancelTopBarHold}
        onPointerLeave={cancelTopBarHold}
        onContextMenu={(e) => e.preventDefault()}
        style={[
          styles.telemetryBar,
          Platform.OS === 'web'
            ? {
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                touchAction: 'none',
                cursor: 'pointer'
              }
            : null,
          {
            paddingTop: 6,
            paddingBottom: 6,
            borderBottomColor: isOffline
              ? '#ffa502'
              : !isEmergency
                ? (isCorsStreamLive ? '#00d2d3' : '#2ed573')
                : (isDeadlocked ? theme.danger : (isCorsFix ? '#00d2d3' : '#2ed573'))
          }
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text
            selectable={false}
            style={{ color: !isEmergency ? '#2ed573' : (isDeadlocked ? theme.danger : (isCorsFix ? '#00d2d3' : '#2ed573')), fontWeight: 'bold', fontSize: 11 }}
          >
            {isFieldReplayOpen && replaySnapshot
              ? `● FIELD REPLAY EP ${replaySnapshot.epoch}/${replaySnapshot.total} | LIVE DRIFT ${replaySnapshot.liveDriftM.toFixed(2)}m`
              : !isEmergency
                ? `● ${activeCampusName.toUpperCase()} | ${accuracyLabel}`
                : isDeadlocked
                  ? '● ESCAPE ROUTES BLOCKED | SHELTER IN PLACE'
                  : `● ${accuracyLabel} | ${Math.round(totalDistance)}m remaining (~${etaMinutes} min)`}
          </Text>
          {demoMode && (
            <View style={{ backgroundColor: 'rgba(0, 210, 211, 0.2)', borderWidth: 1, borderColor: '#00d2d3', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
              <Text selectable={false} style={{ color: '#00d2d3', fontSize: 9, fontWeight: 'bold' }}>DEMO</Text>
            </View>
          )}
        </View>
        <Text
          selectable={false}
          style={{ color: isOffline ? '#ffa502' : (isCorsStreamLive ? '#00d2d3' : '#ffa502'), fontWeight: 'bold', fontSize: 10, marginTop: 2 }}
        >
          {corsStreamLabel}
        </Text>
      </Pressable>

      <View style={styles.mapPlaceholder}>
        {Platform.OS === 'web' && typeof window !== 'undefined' && (
          <div
            ref={mapRotateWrapRef}
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              width: '145vmax',
              height: '145vmax',
              transform: `translate(-50%, -50%) rotate(${mapRotation.toFixed(1)}deg)`,
              transformOrigin: 'center center',
              willChange: 'transform',
              touchAction: 'none'
            }}
          >
          <MapContainer
            center={activeCampusCenter}
            zoom={17}
            minZoom={5}
            maxZoom={19}
            dragging={true}
            touchZoom={true}
            scrollWheelZoom={true}
            doubleClickZoom={true}
            style={{ height: '100%', width: '100%' }}
            zoomControl={false}
          >
            <TileLayer
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
              keepBuffer={4}
            />

            {/* Dynamic vector road network for the selected campus */}
            <GeoJSON
              key={`${activeCampusId}-${campusSwitchKey}-${geoJsonRevision}`}
              data={activeCampusGeoJson}
              style={{
                color: isOffline ? '#64748b' : '#475569',
                weight: isOffline ? 3 : 2,
                opacity: isOffline ? 0.9 : 0.5
              }}
            />

            {/* Safe Spots: Only show the 5 nearest safe spots when a disaster is actively triggered */}
            {!isFieldReplayOpen && isEmergency && nearestFiveSpots.map((spot) => {
              const spotKey = spot.spotKey;
              const stat = safeSpotStats[spotKey] || { count: 0, isVerified: false, verifiedByMe: false };
              const vis = getSafeSpotVisual(stat.count);
              const tags = Array.isArray(spot.idealFor) ? spot.idealFor.filter(t => t !== 'none').join(', ').toUpperCase() : 'ALL';
              return (
                <React.Fragment key={`safe-${activeCampusId}-${spotKey}-${stat.count}`}>
                  <Circle
                    center={spot.coords}
                    radius={vis.radius}
                    interactive={false}
                    pathOptions={{
                      color: vis.circleColor,
                      weight: stat.count > 0 ? 2.5 : 1.8,
                      fillColor: vis.circleFill,
                      fillOpacity: vis.fillOpacity
                    }}
                  />
                  <Marker
                    position={spot.coords}
                    icon={L.divIcon({
                      className: '',
                      html: `<div class="safe-spot-pin" style="width:${vis.size}px;height:${vis.size}px;background:${vis.pinBg};border:2px solid ${vis.pinBorder};color:${vis.pinText};box-shadow:0 2px 10px ${vis.pinGlow};">${stat.count > 0 ? '✓' : 'S'}</div>`,
                      iconSize: [vis.size, vis.size],
                      iconAnchor: [vis.size / 2, vis.size / 2]
                    })}
                  >
                    <Popup autoPan={false}>
                      <div style={{ fontFamily: 'sans-serif', fontSize: '11.5px' }}>
                        <b style={{ color: '#4ade80' }}>🛡️ {spot.name}</b><br />
                        <span style={{ color: '#00d2d3', fontSize: '10.5px', fontWeight: 'bold' }}>
                          🤖 AI Suitability: {aiSpotScores[spot.name]?.score ?? '--'}/100 • H:{aiSpotScores[spot.name]?.orthoHeightM ?? spot.orthoHeightM ?? CAMPUS_BASELINE_ORTHO_H}m AMSL
                        </span><br />
                        {aiSpotScores[spot.name]?.summary && (
                          <>
                            <span style={{ color: '#facc15', fontSize: '10px' }}>{aiSpotScores[spot.name].summary}</span><br />
                          </>
                        )}
                        {aiSpotScores[spot.name]?.corsAnchored && (
                          <>
                            <span style={{ color: '#38bdf8', fontSize: '10px', fontWeight: 'bold' }}>
                              📡 CORS-Anchored{aiSpotScores[spot.name]?.nearestCpId ? ` (${aiSpotScores[spot.name].nearestCpId}${aiSpotScores[spot.name]?.nearestCpDistM != null ? `, ${aiSpotScores[spot.name].nearestCpDistM}m` : ''})` : ''}
                            </span><br />
                          </>
                        )}
                        <span style={{ color: stat.count > 0 ? '#4ade80' : '#cbd5e1', fontSize: '10.5px', fontWeight: 'bold' }}>
                          {stat.count > 0
                            ? `✅ Verified safe by ${stat.count} ${stat.count === 1 ? 'person' : 'people'}`
                            : '🟢 Designated safe assembly zone'}
                        </span><br />
                        <span style={{ color: '#e2b714', fontSize: '10px' }}>Ideal for: {tags}</span><br />
                        <span style={{ color: '#cbd5e1', fontSize: '10.5px' }}>
                          {spot.aiReason || 'Campus evacuation assembly point.'}
                        </span>
                      </div>
                    </Popup>
                  </Marker>
                </React.Fragment>
              );
            })}

            {/* Upgrade 3: Squad Friends Live Pins + Route-to-Friend Polyline */}
            {!isFieldReplayOpen && friendRouteResult && friendRouteResult.path.length > 1 && (
              <Polyline
                key={`friend-route-${trackedFriend?.id}-${Math.round(friendRouteResult.cost)}`}
                positions={friendRouteResult.path}
                pathOptions={{
                  color: trackedFriend?.status === 'SOS' ? '#ff4757' : '#c084fc',
                  weight: 5,
                  opacity: 0.92,
                  dashArray: friendRouteResult.isDirectFallback ? '8 8' : undefined
                }}
              />
            )}

            {!isFieldReplayOpen && squadFriends.map((friend) => {
              const isSos = friend.status === 'SOS';
              const isSafe = friend.status === 'SAFE';
              const initials = escapeHtmlText(getInitials(friend.name));
              const safeLabel = escapeHtmlText(String(friend.name || 'Friend').slice(0, 12));
              const pinClass = isSos ? 'sos' : (isSafe ? 'safe' : '');
              const ageLabel = formatAgeShort(friend.updatedAt, nowTs);
              return (
                <React.Fragment key={`friend-${friend.id}-${friend.status}`}>
                  {isSos && (
                    <Circle
                      center={[friend.lat, friend.lng]}
                      radius={22}
                      interactive={false}
                      pathOptions={{ color: '#ff4757', fillColor: '#ff4757', fillOpacity: 0.2, weight: 2, dashArray: '4 4' }}
                    />
                  )}
                  <Marker
                    position={[friend.lat, friend.lng]}
                    zIndexOffset={isSos ? 1200 : 900}
                    icon={L.divIcon({
                      className: '',
                      html: `<div class="friend-pin-wrap"><div class="friend-pin ${pinClass}">${isSos ? 'SOS' : initials}</div><div class="friend-name-tag ${isSos ? 'sos' : ''}">${safeLabel}</div></div>`,
                      iconSize: [74, 48],
                      iconAnchor: [37, 16]
                    })}
                  >
                    <Popup autoPan={false}>
                      <div style={{ fontFamily: 'sans-serif', fontSize: '11.5px', lineHeight: 1.4 }}>
                        <b style={{ color: isSos ? '#ff4757' : '#c084fc' }}>
                          {isSos ? '🚨 ' : '👥 '}{friend.name}
                        </b><br />
                        <span style={{ color: isSos ? '#fca5a5' : '#cbd5e1', fontWeight: 'bold' }}>
                          {isSos ? 'MEDICAL SOS ACTIVE' : isSafe ? 'At Safe Zone' : 'Live Squad Member'} • {Math.round(friend.dist)}m away
                        </span><br />
                        <span style={{ color: '#94a3b8', fontSize: '10.5px' }}>
                          Coords: {Number(friend.lat).toFixed(5)}, {Number(friend.lng).toFixed(5)}
                        </span><br />
                        <span style={{ color: '#00d2d3', fontSize: '10.5px' }}>
                          {friend.source || 'GPS'} (±{friend.accuracy ?? '?'}m){friend.orthoHeightM != null ? ` • H:${friend.orthoHeightM}m` : ''} • {ageLabel}
                        </span>
                      </div>
                    </Popup>
                  </Marker>
                </React.Fragment>
              );
            })}

            {/* LIVE EPOCH-BY-EPOCH SVU WALK REPLAY OVERLAYS */}
            {isFieldReplayOpen && replaySnapshot && (
              <>
                {RAW_WALK_TRACK.length > 1 && (
                  <Polyline
                    positions={RAW_WALK_TRACK}
                    pathOptions={{ color: '#ff6b6b', weight: 2, opacity: 0.22, dashArray: '4 6' }}
                  />
                )}
                {CORS_WALK_TRACK.length > 1 && (
                  <Polyline
                    positions={CORS_WALK_TRACK}
                    pathOptions={{ color: '#00d2d3', weight: 2.5, opacity: 0.25 }}
                  />
                )}
                {replaySnapshot.rawTrail.length > 1 && (
                  <Polyline
                    positions={replaySnapshot.rawTrail}
                    pathOptions={{ color: '#ff6b6b', weight: 3, opacity: 0.9, dashArray: '6 5' }}
                  />
                )}
                {replaySnapshot.corsTrail.length > 1 && (
                  <Polyline
                    positions={replaySnapshot.corsTrail}
                    pathOptions={{ color: '#00d2d3', weight: 4.5, opacity: 0.95 }}
                  />
                )}
                <Polyline
                  positions={[replaySnapshot.rawPos, replaySnapshot.corsPos]}
                  pathOptions={{ color: '#feca57', weight: 2, opacity: 0.9, dashArray: '3 4' }}
                />
                {replayComparison?.rawRoute?.path?.length > 1 && (
                  <Polyline
                    key={`replay-raw-route-${replaySnapshot.epoch}`}
                    positions={replayComparison.rawRoute.path}
                    pathOptions={{ color: '#ff6b6b', weight: 4, opacity: 0.85, dashArray: '8 8' }}
                  />
                )}
                {replayComparison?.corsRoute?.path?.length > 1 && (
                  <Polyline
                    key={`replay-cors-route-${replaySnapshot.epoch}`}
                    positions={replayComparison.corsRoute.path}
                    pathOptions={{ color: '#2ed573', weight: 6, opacity: 0.92 }}
                  />
                )}
                <Circle
                  center={replaySnapshot.rawPos}
                  radius={replaySnapshot.rawBufM}
                  pathOptions={{
                    color: '#ff6b6b',
                    fillColor: '#ff6b6b',
                    fillOpacity: 0.14,
                    weight: 1.5,
                    dashArray: '4 4'
                  }}
                />
                {rawReplayIcon && <Marker position={replaySnapshot.rawPos} icon={rawReplayIcon} />}
                <Marker
                  position={CORS_WALK_TRACK[0]}
                  icon={L.divIcon({
                    className: '',
                    html: `<div class="walk-pin" style="background:#2ed573;">S</div>`,
                    iconSize: [20, 20],
                    iconAnchor: [10, 10]
                  })}
                />
                <Marker
                  position={CORS_WALK_TRACK[CORS_WALK_TRACK.length - 1]}
                  icon={L.divIcon({
                    className: '',
                    html: `<div class="walk-pin" style="background:#00d2d3;">E</div>`,
                    iconSize: [20, 20],
                    iconAnchor: [10, 10]
                  })}
                />
              </>
            )}

            {/* Standard A* Route */}
            {!isFieldReplayOpen && isEmergency && currentRoute.length > 0 && (
              <Polyline
                key={`${activeCampusId}-${displayTargetName}-${userHazardBufferM}`}
                positions={currentRoute}
                color={isDeadlocked ? theme.danger : (hasArrived ? '#2ed573' : (currentAlert ? currentAlert.color : theme.primary))}
                weight={7}
              />
            )}

            {/* User / Active SoI IVRS uncertainty halo */}
            <Circle
              center={activeMarkerPos}
              radius={
                replaySnapshot
                  ? replaySnapshot.corsBufM
                  : isCorsFix
                    ? userHazardBufferM
                    : (gpsAccuracy && gpsAccuracy > 1 ? Math.min(gpsAccuracy, 35) : userHazardBufferM)
              }
              pathOptions={{
                color: isCorsVisual ? '#00d2d3' : '#ffa502',
                fillColor: isCorsVisual ? '#00d2d3' : '#ffa502',
                fillOpacity: isCorsVisual ? 0.28 : 0.12,
                weight: isCorsVisual ? 2 : 1.5,
                dashArray: isCorsVisual ? undefined : '4 4'
              }}
            />

            {/* Live gyro/compass arrow */}
            {userNavIcon && <Marker position={activeMarkerPos} icon={userNavIcon} />}

            <PopupAutoCloser />
            <MapTapPlacer
              enabled={isSimulating && !isFieldReplayOpen}
              onPick={(latlng) => {
                setUserLocation(latlng);
                triggerHaptic('tap');
              }}
            />
            {(isFieldReplayOpen ? CORS_CONTROL_POINTS : activeCorsControlPoints).map((cp) => (
              <Marker
                key={cp.id}
                position={cp.coords}
                icon={L.divIcon({
                  className: '',
                  html: `<div style="width:18px;height:18px;border-radius:4px;transform:rotate(45deg);background:#0ea5e9;border:2px solid #e0f2fe;display:flex;align-items:center;justify-content:center;box-shadow:0 0 8px rgba(14,165,233,0.85);"><span style="transform:rotate(-45deg);color:#082f49;font-size:8px;font-weight:900;">C</span></div>`,
                  iconSize: [18, 18],
                  iconAnchor: [9, 9]
                })}
              >
                <Popup autoPan={false}>
                  <div style={{ fontFamily: 'sans-serif', fontSize: '11px', lineHeight: 1.4 }}>
                    <b style={{ color: '#38bdf8' }}>📍 {cp.label}</b><br />
                    <span style={{ color: '#e2e8f0' }}>WGS84: {cp.coords[0].toFixed(6)}, {cp.coords[1].toFixed(6)}</span><br />
                    <span style={{ color: '#00d2d3', fontWeight: 'bold' }}>EGM2008 H: {cp.orthoHeightM}m AMSL</span><br />
                    <span style={{ color: '#94a3b8' }}>SoI IVRS {VERIFIED_MODE_LABEL} (±{VERIFIED_CORS_SD_M.toFixed(2)}m SD)</span>
                  </div>
                </Popup>
              </Marker>
            ))}
            <MapRecenter
              coords={activeMarkerPos}
              isSimulating={isSimulating || isFieldReplayOpen}
              hasLiveFix={hasLiveFix}
              recenterTrigger={recenterTrigger}
              campusSwitchKey={campusSwitchKey}
              activeCampusCenter={activeCampusCenter}
              onGtaFlash={triggerGtaFlash}
              focusTarget={focusTarget}
              fitBoundsRequest={fitBoundsRequest}
            />
            <WalkBoundsFitter showFieldProof={isFieldReplayOpen} coords={userLocation} />

            {displayedObstacles.map((obs, i) => {
              const config = hazardConfig[obs.type] || hazardConfig.fire;
              const isPrecisionObs = obs.source === 'CORS_RTK_ADR' || obs.source === 'CORS_DGNSS_RTS' || obs.source === 'CORS_RTK';
              const baseRadius = obs.radius || 18;
              const effectiveRadius = baseRadius + (replaySnapshot ? replaySnapshot.corsBufM : userHazardBufferM);
              const rawEffectiveRadius = baseRadius + VERIFIED_RAW_BUFFER_M;
              const minsLeft = obs.expiresAt ? Math.max(1, Math.ceil((obs.expiresAt - nowTs) / 60000)) : null;
              return (
                <React.Fragment key={`${obs._id || i}-${obs.isLocalDemo ? 'demo' : 'live'}`}>
                  {isFieldReplayOpen && (
                    <Circle
                      center={[obs.lat, obs.lng]}
                      radius={rawEffectiveRadius}
                      pathOptions={{ color: '#ff6b6b', fillOpacity: 0, weight: 1.5, dashArray: '5 5' }}
                    />
                  )}
                  <Circle
                    center={[obs.lat, obs.lng]}
                    radius={effectiveRadius}
                    pathOptions={{ color: isCorsVisual ? '#00d2d3' : '#ffa502', fillOpacity: 0, weight: 1.4, dashArray: '4 4' }}
                  />
                  <Circle
                    center={[obs.lat, obs.lng]}
                    radius={baseRadius}
                    pathOptions={{ color: config.color, fillColor: config.color, fillOpacity: 0.16, weight: 2 }}
                  />
                  <Marker position={[obs.lat, obs.lng]} icon={L.divIcon({ className: '', html: `<div class="hazard-badge" style="border: 2px solid ${config.color}">${config.icon}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] })}>
                    <Popup autoPan={false}>
                      <div style={{ fontFamily: 'sans-serif', fontSize: '12px' }}>
                        <b style={{ color: config.color }}>{obs.isLocalDemo ? 'DEMO CORRIDOR DEBRIS' : obs.type.toUpperCase()}</b><br />
                        {obs.isLocalDemo
                          ? `Base ${baseRadius}m: SoI IVRS (+${replaySnapshot?.corsBufM ?? VERIFIED_CORS_BUFFER_M}m) passes vs Raw GPS (+${VERIFIED_RAW_BUFFER_M}m) widens exclusion.`
                          : config.tip}<br />
                        {minsLeft !== null && (
                          <>
                            <span style={{ color: '#fde047', fontSize: '10.5px' }}>⏱️ Auto-clears in ~{minsLeft} min</span><br />
                          </>
                        )}
                        <span style={{ color: isPrecisionObs ? '#00d2d3' : '#ffa502', fontSize: '11px' }}>
                          {obs.source === 'CORS_RTK_ADR' || obs.source === 'CORS_RTK'
                            ? `📡 SoI CORS RTK+ADR (±${obs.accuracy ?? VERIFIED_CORS_SD_M.toFixed(2)}m)`
                            : isPrecisionObs
                              ? `📡 SoI IVRS ${VERIFIED_MODE_LABEL} (±${obs.accuracy ?? VERIFIED_CORS_SD_M.toFixed(2)}m)`
                              : `📱 Std GPS (±${obs.accuracy ?? 12}m)`}
                        </span>
                      </div>
                    </Popup>
                  </Marker>
                </React.Fragment>
              );
            })}

            {(() => {
              const targetPool = isFieldReplayOpen ? DEFAULT_SVU_SPOTS : activeSafeSpots;
              const targetName = isFieldReplayOpen
                ? replayComparison?.corsRoute?.targetName
                : (isEmergency && !isDeadlocked ? displayTargetName : null);
              if (!targetName) return null;
              const target = targetPool.find(s => s.name === targetName);
              if (!target) return null;
              return (
                <Circle
                  center={target.coords}
                  radius={18}
                  interactive={false}
                  pathOptions={{
                    color: '#0b6623',
                    weight: 3,
                    fillColor: '#22c55e',
                    fillOpacity: 0.25,
                    className: 'safe-zone-glow'
                  }}
                />
              );
            })()}
          </MapContainer>
          </div>
        )}

        {/* Brief GTA V camera-cut pulse overlay during campus transitions */}
        {gtaFlashActive && (
          <View pointerEvents="none" style={styles.gtaFlashOverlay} />
        )}
      </View>

      {/* UNIFIED NOTIFICATION STACK */}
      <View style={{ position: 'absolute', top: 50, left: 14, right: 14, zIndex: 200, gap: 8 }}>
        {liveToast && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setLiveToast(null)}
            style={[styles.liveToastCard, { borderLeftColor: toastBorderColor }]}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text selectable={false} style={{ color: toastBorderColor, fontWeight: 'bold', fontSize: 12 }}>
                {liveToast.title}
              </Text>
              <Text selectable={false} style={{ color: '#64748b', fontSize: 11, fontWeight: 'bold' }}>✕</Text>
            </View>
            <Text selectable={false} style={{ color: '#e2e8f0', fontSize: 11, marginTop: 2 }}>
              {liveToast.body}
            </Text>
          </TouchableOpacity>
        )}

        {/* Persistent Friend SOS Alert Banner (with instant Locate & Route buttons) */}
        {!isFieldReplayOpen && activeFriendSosList.length > 0 && (
          <View style={styles.friendSosBanner}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text selectable={false} style={{ color: '#fecaca', fontWeight: 'bold', fontSize: 12 }}>
                  🚨 SQUAD SOS: {activeFriendSosList[0].name} ({Math.round(activeFriendSosList[0].dist)}m away)
                </Text>
                <Text selectable={false} style={{ color: '#fee2e2', fontSize: 10.5, marginTop: 2 }}>
                  {Number(activeFriendSosList[0].lat).toFixed(5)}, {Number(activeFriendSosList[0].lng).toFixed(5)}
                  {activeFriendSosList[0].orthoHeightM != null ? ` • Elev H:${activeFriendSosList[0].orthoHeightM}m` : ''}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  style={styles.friendSosActionBtn}
                  onPress={() => locateFriendOnMap(activeFriendSosList[0])}
                >
                  <Text selectable={false} style={{ color: '#fff', fontSize: 10.5, fontWeight: 'bold' }}>🎯 Locate</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.friendSosActionBtn, { backgroundColor: '#ffffff' }]}
                  onPress={() => routeToFriend(activeFriendSosList[0])}
                >
                  <Text selectable={false} style={{ color: '#b91c1c', fontSize: 10.5, fontWeight: 'bold' }}>
                    {trackedFriendId === activeFriendSosList[0].id ? '✕ Stop' : '🧭 Route'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Active Route-to-Friend Banner */}
        {!isFieldReplayOpen && trackedFriend && friendRouteResult && (
          <View style={styles.friendTrackingBar}>
            <View style={{ flex: 1 }}>
              <Text selectable={false} style={{ color: '#e9d5ff', fontWeight: 'bold', fontSize: 11.5 }}>
                🧭 Finding {trackedFriend.name} • {Math.round(friendRouteResult.cost)}m {friendRouteResult.isDirectFallback ? '(direct)' : '(A* path)'}
              </Text>
              <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 10, marginTop: 1 }}>
                Coords: {Number(trackedFriend.lat).toFixed(5)}, {Number(trackedFriend.lng).toFixed(5)}
                {trackedFriend.orthoHeightM != null ? ` • H:${trackedFriend.orthoHeightM}m` : ''}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.friendStopBtn}
              onPress={() => setTrackedFriendId(null)}
            >
              <Text selectable={false} style={{ color: '#f8fafc', fontSize: 10.5, fontWeight: 'bold' }}>✕ Stop</Text>
            </TouchableOpacity>
          </View>
        )}

        {isFieldReplayOpen && replaySnapshot && (
          <View style={styles.fieldProofCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text selectable={false} style={{ color: '#00d2d3', fontWeight: 'bold', fontSize: 11, letterSpacing: 0.3 }}>
                📡 LIVE SVU FIELD REPLAY • SoI IVRS {VERIFIED_MODE_LABEL} vs RAW GPS
              </Text>
              <TouchableOpacity onPress={closeFieldReplay} style={{ paddingHorizontal: 6, paddingVertical: 2 }}>
                <Text selectable={false} style={{ color: '#aaa', fontWeight: 'bold', fontSize: 13 }}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.replayControlsRow}>
              <TouchableOpacity
                style={[styles.replayCtrlBtn, { borderColor: isReplaying ? '#feca57' : '#2ed573' }]}
                onPress={togglePlayPause}
              >
                <Text selectable={false} style={{ color: isReplaying ? '#feca57' : '#2ed573', fontSize: 10, fontWeight: 'bold' }}>
                  {isReplaying ? '⏸ PAUSE' : replaySnapshot.epoch >= replaySnapshot.total ? '↺ REPLAY' : '▶ PLAY'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.replayCtrlBtn}
                onPress={() => { setReplayIndex(0); setIsReplaying(true); }}
              >
                <Text selectable={false} style={{ color: '#d1d0c5', fontSize: 10, fontWeight: 'bold' }}>↺ 0</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.replayCtrlBtn} onPress={cycleReplaySpeed}>
                <Text selectable={false} style={{ color: '#00d2d3', fontSize: 10, fontWeight: 'bold' }}>{replaySpeed}x</Text>
              </TouchableOpacity>

              {!isEmergency && (
                <TouchableOpacity
                  style={[
                    styles.replayCtrlBtn,
                    localDemoAlert && { backgroundColor: 'rgba(255, 71, 87, 0.22)', borderColor: '#ff4757' }
                  ]}
                  onPress={() => setLocalDemoAlert(prev => !prev)}
                >
                  <Text selectable={false} style={{ color: localDemoAlert ? '#ff6b6b' : '#ffa502', fontSize: 10, fontWeight: 'bold' }}>
                    {localDemoAlert ? '🔥 A* DEMO ON' : '🔥 TEST A*'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={{ marginBottom: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 }}>
                <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 9.5, fontWeight: 'bold' }}>
                  Epoch {replaySnapshot.epoch}/{replaySnapshot.total} ({replaySnapshot.isStandstillPhase ? '25s Standstill' : 'Campus Walk'})
                </Text>
                <Text selectable={false} style={{ color: '#feca57', fontSize: 9.5, fontWeight: 'bold' }}>
                  Live Shift: {replaySnapshot.liveDriftM.toFixed(2)}m
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${replayProgressPct}%` }]} />
              </View>
            </View>

            <View style={styles.metricGrid}>
              <View style={[styles.metricBox, { borderColor: 'rgba(0,210,211,0.45)' }]}>
                <Text selectable={false} style={[styles.metricLabel, { color: '#00d2d3' }]}>━━ SoI IVRS {VERIFIED_MODE_LABEL}</Text>
                <Text selectable={false} style={styles.metricVal}>
                  {replayComparison
                    ? replayComparison.corsRoute.cost === Infinity
                      ? 'BLOCKED'
                      : `A* ${Math.round(replayComparison.corsRoute.cost)}m`
                    : `Buf ±${replaySnapshot.corsBufM}m`}
                </Text>
                <Text selectable={false} style={styles.metricSub}>
                  {replayComparison
                    ? `Buf ±${replaySnapshot.corsBufM}m • ${replaySnapshot.qualityTag}`
                    : `SD ${VERIFIED_CORS_SD_M.toFixed(2)}m (-${SD_REDUCTION_PCT}%) • ${replaySnapshot.qualityTag}`}
                </Text>
              </View>

              <View style={[styles.metricBox, { borderColor: 'rgba(255,107,107,0.45)' }]}>
                <Text selectable={false} style={[styles.metricLabel, { color: '#ff6b6b' }]}>--- RAW PHONE GPS</Text>
                <Text selectable={false} style={styles.metricVal}>
                  {replayComparison
                    ? replayComparison.rawRoute.cost === Infinity
                      ? 'BLOCKED'
                      : `A* ${Math.round(replayComparison.rawRoute.cost)}m`
                    : `Buf ±${replaySnapshot.rawBufM}m`}
                </Text>
                <Text selectable={false} style={[styles.metricSub, { color: '#ff9f43' }]}>
                  {replayComparison
                    ? `Buf ±${replaySnapshot.rawBufM}m • Wide`
                    : `SD ${VERIFIED_RAW_SD_M.toFixed(2)}m • Drift`}
                </Text>
              </View>
            </View>

            <Text selectable={false} style={{ color: '#94a3b8', fontSize: 9.5, marginTop: 5, textAlign: 'center' }}>
              Verified Walk: RMS {VERIFIED_RAW_RMS_M.toFixed(2)}→{VERIFIED_CORS_RMS_M.toFixed(2)}m (-{RMS_REDUCTION_PCT}%) • R95 {VERIFIED_RAW_R95_M.toFixed(2)}→{VERIFIED_CORS_R95_M.toFixed(2)}m (-{R95_REDUCTION_PCT}%) • {VERIFIED_QUALITY_SUMMARY}{VERIFIED_IS_RTK ? ` • ADR ${Number(VERIFIED_ADR_PCT).toFixed(1)}%` : ''} • Shift {VERIFIED_SHIFT_M.toFixed(2)}m
            </Text>
          </View>
        )}

        {!isFieldReplayOpen && (isDeadlocked ? (
          <View style={[styles.arrivalBanner, { backgroundColor: theme.danger }]}>
            <Text selectable={false} style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>🚨 CRITICAL: ESCAPE ROUTES BLOCKED</Text>
          </View>
        ) : hasArrived ? (
          <View style={styles.arrivalBanner}>
            <Text selectable={false} style={{ color: '#111', fontWeight: 'bold', fontSize: 16 }}>✅ YOU HAVE ARRIVED AT SAFE ZONE</Text>
          </View>
        ) : null)}

        {!isFieldReplayOpen && isNearHazard && (
          <Animated.View style={[styles.proximityAlert, { opacity: blinkAnim }]}>
            <Text selectable={false} style={styles.proximityText}>
              {nearestHazardType === 'fire' ? `🔥 INTENSE HEAT DETECTED (${Math.round(nearestHazardDist)}m) - KEEP BACK` :
               nearestHazardType === 'flood' ? `🌊 WATER SURGE NEARBY (${Math.round(nearestHazardDist)}m) - SEEK ELEVATION` :
               nearestHazardType === 'debris' ? `🚧 STRUCTURAL COLLAPSE ZONE (${Math.round(nearestHazardDist)}m) - DO NOT ENTER` :
               nearestHazardType === 'powerline' ? `⚡ LIVE POWER GRID EXPOSED (${Math.round(nearestHazardDist)}m) - FATAL SHOCK RISK` :
               `⚠️ HAZARD NEARBY (${Math.round(nearestHazardDist)}m) - STAY ALERT`}
            </Text>
          </Animated.View>
        )}

        {!isFieldReplayOpen && currentAlert && (
          <BlurView intensity={25} tint="dark" style={[styles.glassCard, { borderColor: currentAlert.color, borderWidth: 2 }]}>
            {isRecalculating ? (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <ActivityIndicator size="small" color={theme.primary} style={{ marginRight: 12 }} />
                <Text selectable={false} style={[styles.alertTitle, { color: theme.primary, marginBottom: 0 }]}>Figuring out new route...</Text>
              </View>
            ) : (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text selectable={false} style={[styles.alertTitle, { color: currentAlert.color, marginBottom: 2 }]}>{currentAlert.title}</Text>
                  <TouchableOpacity
                    style={styles.inlineGuideBtn}
                    onPress={() => openSurvivalGuide(activeDisaster)}
                  >
                    <Text selectable={false} style={{ color: '#f1f5f9', fontSize: 10.5, fontWeight: 'bold' }}>📖 Guide</Text>
                  </TouchableOpacity>
                </View>
                <Text selectable={false} style={styles.alertSubtitle}>{currentAlert.instruction}</Text>
                {!isDeadlocked && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 }}>
                    <Text selectable={false} style={{ color: '#2ed573', fontSize: 12, fontWeight: 'bold', flex: 1 }}>
                      ➔ Target: {displayTargetName} (A* clearance +{userHazardBufferM}m)
                    </Text>
                    {selectedSpotName && (
                      <TouchableOpacity
                        style={[styles.inlineGuideBtn, { borderColor: '#2ed573', backgroundColor: 'rgba(46, 213, 115, 0.16)' }]}
                        onPress={() => {
                          triggerHaptic('tap');
                          setSelectedSpotName(null);
                        }}
                      >
                        <Text selectable={false} style={{ color: '#86efac', fontSize: 10, fontWeight: 'bold' }}>↺ Auto</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </>
            )}
          </BlurView>
        )}
      </View>

      {isEmergency && !isFieldReplayOpen ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.sideMenuDrawerWrap,
            {
              transform: [
                {
                  translateX: safeSpotsSlideAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-166, 0]
                  })
                }
              ]
            }
          ]}
        >
          <Animated.View
            pointerEvents={isSafeSpotsOpen ? 'auto' : 'none'}
            style={[
              styles.sideMenu,
              {
                opacity: safeSpotsSlideAnim.interpolate({
                  inputRange: [0, 0.25, 1],
                  outputRange: [0, 0.75, 1]
                })
              }
            ]}
          >
            <Text selectable={false} style={styles.sideMenuHeader}>
              NEAREST {nearestFiveSpots.length} SAFE SPOTS{eligibleEmergencySpots.length > 5 ? ` / ${eligibleEmergencySpots.length}` : ''}
            </Text>
            {selectedSpotName && (
              <TouchableOpacity
                style={[styles.sideMenuBtn, { borderColor: '#2ed573', paddingVertical: 7 }]}
                onPress={() => setSelectedSpotName(null)}
              >
                <Text selectable={false} style={{ color: '#2ed573', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>
                  ↺ AUTO-NEAREST
                </Text>
              </TouchableOpacity>
            )}
            <ScrollView
              style={styles.sideMenuScroll}
              contentContainerStyle={styles.sideMenuScrollContent}
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
            >
              {nearestFiveSpots.map((spot, idx) => {
                const isSelected = displayTargetName === spot.name;
                return (
                  <TouchableOpacity
                    key={spot.spotKey || idx}
                    style={[
                      styles.sideMenuBtn,
                      spot.verifyCount > 0 && { borderColor: '#15803d', backgroundColor: 'rgba(20, 83, 45, 0.72)' },
                      isSelected && styles.sideMenuBtnActive
                    ]}
                    onPress={() => setSelectedSpotName(spot.name)}
                  >
                    <Text selectable={false} numberOfLines={1} style={[styles.sideMenuText, isSelected && styles.sideMenuTextActive]}>
                      #{idx + 1} {spot.name}
                    </Text>
                    <Text selectable={false} style={{ color: spot.verifyCount > 0 ? '#86efac' : '#94a3b8', fontSize: 9, marginTop: 2 }}>
                      AI {aiSpotScores[spot.name]?.score ?? '--'}/100 • {Math.round(spot.dist)}m{isSelected ? (selectedSpotName ? ' • LOCKED' : ' • BEST') : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Animated.View>

          <TouchableOpacity
            style={[
              styles.sideMenuToggleTab,
              isSafeSpotsOpen && styles.sideMenuToggleTabOpen
            ]}
            onPress={toggleSafeSpotsDrawer}
            activeOpacity={0.85}
          >
            <Text selectable={false} style={styles.sideMenuToggleArrow}>
              {isSafeSpotsOpen ? '◀' : '▶'}
            </Text>
            {!isSafeSpotsOpen && (
              <>
                <Text selectable={false} style={styles.sideMenuToggleIcon}>🛡️</Text>
                <Text selectable={false} style={styles.sideMenuToggleCount}>
                  {nearestFiveSpots.length}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </Animated.View>
      ) : !isFieldReplayOpen && !liveToast && activeFriendSosList.length === 0 && !trackedFriend ? (
        <View style={{ position: 'absolute', top: 55, left: 20, right: 20, zIndex: 10, alignItems: 'center' }}>
          <View style={{ backgroundColor: 'rgba(20, 22, 25, 0.85)', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: isOffline ? '#ffa502' : '#2ed573' }}>
            <Text selectable={false} style={{ color: '#d1d0c5', fontSize: 11, fontWeight: 'bold' }}>
              {isOffline
                ? `📴 Offline Ready (${activeCampusName}) — Local paths & Guide active`
                : `🛡️ ${activeCampusName} — ${activeSafeSpots.length} safe zones active${squadCode ? ` • 👥 Squad ${squadCode}` : ''}`}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Hidden Demo Controls (visible only after holding top bar) */}
      {demoMode && (
        <>
          {obstacles.length > 0 && (
            <TouchableOpacity
              style={styles.clearHazardsDemoBtn}
              onPress={clearAllHazards}
              activeOpacity={0.85}
            >
              <Text selectable={false} style={{ color: '#feca57', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>
                🧹 CLEAR HAZARDS
              </Text>
            </TouchableOpacity>
          )}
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
                {showFieldProof ? '⏹ STOP REPLAY' : '▶ IVRS REPLAY'}
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}


      {/* Quick Utility Dock: Survival Guide + Friends Squad + Voice Toggle */}
      <View style={styles.utilityDock}>
        <TouchableOpacity
          style={styles.utilityPillBtn}
          onPress={() => openSurvivalGuide()}
          activeOpacity={0.85}
        >
          <Text selectable={false} style={styles.utilityPillText}>📖 Guide</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.utilityPillBtn,
            { borderColor: activeFriendSosList.length > 0 ? '#ff4757' : '#a855f7' },
            squadCode && { backgroundColor: activeFriendSosList.length > 0 ? 'rgba(255, 71, 87, 0.25)' : 'rgba(168, 85, 247, 0.2)' }
          ]}
          onPress={() => {
            triggerHaptic('tap');
            setIsSquadOpen(true);
          }}
          activeOpacity={0.85}
        >
          <Text selectable={false} style={styles.utilityPillText}>
            👥 {squadCode ? `${squadFriends.length}` : 'Squad'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.utilityIconBtn,
            voiceEnabled && { borderColor: '#00d2d3', backgroundColor: 'rgba(0, 210, 211, 0.18)' }
          ]}
          onPress={toggleVoiceCues}
          activeOpacity={0.85}
        >
          <Text selectable={false} style={{ fontSize: 13 }}>{voiceEnabled ? '🔊' : '🔇'}</Text>
        </TouchableOpacity>
      </View>

      {/* Recenter Button */}
      <TouchableOpacity
        style={styles.recenterBtn}
        onPress={() => {
          triggerHaptic('tap');
          if (navModeRef.current === 'gps') {
            const cached = (typeof window !== 'undefined' && window.__pendingNativeGps) || latestLiveFixRef.current;
            if (cached && Number.isFinite(cached.latitude) && Number.isFinite(cached.longitude)) {
              setUserLocation([cached.latitude, cached.longitude]);
              if (cached.accuracy != null) setGpsAccuracy(cached.accuracy);
              if (cached.altitude != null) setEllipsoidalAlt(cached.altitude);
              hasRealFixRef.current = true;
              setHasLiveFix(true);
            } else if (typeof window !== 'undefined' && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
              try {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'REQUEST_GPS' }));
              } catch (e) {}
            } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  const c = pos.coords;
                  latestLiveFixRef.current = {
                    latitude: c.latitude,
                    longitude: c.longitude,
                    accuracy: c.accuracy,
                    heading: c.heading,
                    altitude: c.altitude
                  };
                  if (navModeRef.current === 'gps') {
                    setUserLocation([c.latitude, c.longitude]);
                    if (c.accuracy != null) setGpsAccuracy(c.accuracy);
                    if (c.altitude != null) setEllipsoidalAlt(c.altitude);
                    hasRealFixRef.current = true;
                    setHasLiveFix(true);
                    setRecenterTrigger(prev => prev + 1);
                  }
                },
                () => {},
                { enableHighAccuracy: true, maximumAge: 15000, timeout: 4000 }
              );
            }
          }
          setRecenterTrigger(prev => prev + 1);
        }}
        activeOpacity={0.8}
      >
        <View style={styles.recenterOuterRing}>
          <View style={styles.recenterInnerDot} />
        </View>
      </TouchableOpacity>

      {/* Searchable Multi-Campus Map Switcher Pill */}
      <TouchableOpacity
        style={styles.mapPickerBtn}
        onPress={() => setIsMapPickerOpen(true)}
        activeOpacity={0.85}
      >
        <Text selectable={false} numberOfLines={1} style={styles.mapPickerBtnText}>
          🗺️ {activeCampusName} ▾
        </Text>
      </TouchableOpacity>

      {/* Bottom-Right Controls: North Compass Reset + Hidden 4-Way Joystick + Mode Switcher */}
      <View style={styles.joystickContainer}>
        {Math.abs(mapRotation) >= 2 && (
          <TouchableOpacity
            style={styles.compassResetBtn}
            onPress={() => {
              triggerHaptic('tap');
              mapRotationRef.current = 0;
              setMapRotation(0);
            }}
            activeOpacity={0.85}
          >
            <Text selectable={false} style={{ color: '#e2b714', fontSize: 11, fontWeight: 'bold' }}>
              🧭 N ({Math.round(mapRotation)}°)
            </Text>
          </TouchableOpacity>
        )}

        {demoMode && !isFieldReplayOpen && (
          <>
            <TouchableOpacity style={styles.joyBtn} onPress={() => manualMove(0.00005, 0, 0)}><Text selectable={false} style={styles.joyText}>▲</Text></TouchableOpacity>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: 120 }}>
              <TouchableOpacity style={styles.joyBtn} onPress={() => manualMove(0, -0.00005, 270)}><Text selectable={false} style={styles.joyText}>◀</Text></TouchableOpacity>
              <TouchableOpacity style={styles.joyBtn} onPress={() => manualMove(0, 0.00005, 90)}><Text selectable={false} style={styles.joyText}>▶</Text></TouchableOpacity>
            </View>
            <TouchableOpacity style={[styles.joyBtn, { marginBottom: 8 }]} onPress={() => manualMove(-0.00005, 0, 180)}><Text selectable={false} style={styles.joyText}>▼</Text></TouchableOpacity>
          </>
        )}

        <TouchableOpacity
          style={[
            styles.sideMenuBtn,
            {
              borderColor: isCorsFix ? '#00d2d3' : navMode === 'sim' ? '#e2b714' : '#2ed573'
            }
          ]}
          onPress={cycleNavMode}
        >
          <Text
            selectable={false}
            style={{
              color: isCorsFix ? '#00d2d3' : navMode === 'sim' ? '#e2b714' : '#2ed573',
              fontSize: 10,
              fontWeight: 'bold'
            }}
          >
            {navMode === 'cors'
              ? (VERIFIED_IS_RTK ? '📡 TEST: RTK+ADR' : '📡 TEST: SoI CORS')
              : navMode === 'sim'
                ? '🧪 TEST: RAW GPS'
                : fixTier === 'RTK_ADR'
                  ? '📡 LIVE RTK'
                  : isCorsFix
                    ? '📡 LIVE CORS'
                    : '🛰️ LIVE GNSS'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Contextual Action Pills above bottom bar: Clear Own SOS + On-site Safe Spot Verify + Undo Reported Hazard */}
      <View style={styles.contextActionBar}>
        {mySosActive && !isFieldReplayOpen && (
          <TouchableOpacity
            style={styles.cancelSosBtn}
            onPress={cancelMySOS}
            activeOpacity={0.85}
          >
            <Text selectable={false} style={styles.cancelSosBtnText}>
              ✅ I&apos;m Safe — Clear My Active SOS
            </Text>
          </TouchableOpacity>
        )}

        {nearbySafeSpot && nearbySpotStat && (
          <TouchableOpacity
            style={[
              styles.verifySpotBtn,
              nearbySpotStat.verifiedByMe && styles.verifySpotBtnDone
            ]}
            onPress={toggleVerifySafeSpot}
            activeOpacity={0.85}
          >
            <Text selectable={false} style={styles.verifySpotBtnText}>
              {nearbySpotStat.verifiedByMe
                ? `✅ Verified "${nearbySafeSpot.spot.name}" Safe (Tap to Undo)`
                : `🛡️ At "${nearbySafeSpot.spot.name}" • Tap to Verify Safe`}
            </Text>
          </TouchableOpacity>
        )}

        {myLatestHazard && !isFieldReplayOpen && (
          <TouchableOpacity
            style={styles.undoHazardBtn}
            onPress={undoLastHazard}
            activeOpacity={0.85}
          >
            <Text selectable={false} style={styles.undoHazardBtnText}>
              ↩️ Undo My Hazard ({myHazardMinsLeft}m left)
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.bottomContainer}>
        <TouchableOpacity style={styles.secondaryButton} onPress={reportHazard}>
          <Text selectable={false} style={styles.secondaryButtonText}>⚠️ Report Hazard</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sosButton} onPress={() => requestSOSConfirmation('INJURED & TRAPPED')}>
          <Text selectable={false} style={styles.sosButtonText}>🚨 SOS Medical</Text>
        </TouchableOpacity>
      </View>

      {/* CUSTOM MONKEYTYPE SOS CONFIRMATION MODAL */}
      {isSosConfirmOpen && (
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { borderColor: '#ff4757' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text selectable={false} style={{ color: '#ff4757', fontSize: 15, fontWeight: 'bold', letterSpacing: 0.6 }}>
                🚨 CONFIRM MEDICAL SOS
              </Text>
              <TouchableOpacity onPress={() => setIsSosConfirmOpen(false)} style={{ padding: 4 }}>
                <Text selectable={false} style={{ color: '#94a3b8', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <Text selectable={false} style={{ color: '#d1d0c5', fontSize: 12, lineHeight: 18, marginBottom: 10 }}>
              Broadcast your exact live coordinates and elevation to <Text style={{ color: '#ffffff', fontWeight: 'bold' }}>Admin Command</Text>
              {squadCode ? ` and Squad ${squadCode}` : ''}?
            </Text>

            <View style={styles.sosConfirmBox}>
              <Text selectable={false} style={{ color: '#e2b714', fontSize: 11, fontWeight: 'bold' }}>
                STATUS: {pendingSosStatus}
              </Text>
              <Text selectable={false} style={{ color: '#f1f5f9', fontSize: 11.5, marginTop: 4 }}>
                Coords: {userLocation[0].toFixed(6)}, {userLocation[1].toFixed(6)}
              </Text>
              <Text selectable={false} style={{ color: '#00d2d3', fontSize: 11, marginTop: 2 }}>
                Fix: {fixSourceTag} • Elevation H: {orthoHeight}m • {activeCampusName}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity
                style={[styles.guideFooterBtn, { backgroundColor: '#26282b', borderWidth: 1, borderColor: '#475569' }]}
                onPress={() => setIsSosConfirmOpen(false)}
              >
                <Text selectable={false} style={{ color: '#d1d0c5', fontSize: 12, fontWeight: 'bold' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.guideFooterBtn, { backgroundColor: '#ff4757' }]}
                onPress={() => reportSOS(pendingSosStatus)}
              >
                <Text selectable={false} style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold' }}>🚨 Broadcast SOS</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* FRIENDS SQUAD LOCATOR & SHARED SOS MODAL */}
      {isSquadOpen && (
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { borderColor: '#a855f7' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text selectable={false} style={{ color: '#c084fc', fontSize: 14, fontWeight: 'bold' }}>
                  👥 FRIENDS SQUAD LOCATOR
                </Text>
                <Text selectable={false} style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                  Share live map pins, route to friends &amp; broadcast SOS together
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsSquadOpen(false)} style={{ padding: 6 }}>
                <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {!squadCode ? (
              <View style={{ gap: 8 }}>
                <TextInput
                  style={[styles.searchInput, { marginBottom: 0 }]}
                  placeholder="Your display name (e.g. Karthik)..."
                  placeholderTextColor="#64748b"
                  value={studentName}
                  onChangeText={setStudentName}
                />

                <TouchableOpacity
                  style={[styles.guideFooterBtn, { backgroundColor: '#a855f7', paddingVertical: 11 }]}
                  onPress={handleCreateSquad}
                >
                  <Text selectable={false} style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold' }}>
                    ✨ Create New Squad Code
                  </Text>
                </TouchableOpacity>

                <Text selectable={false} style={{ color: '#64748b', fontSize: 10.5, textAlign: 'center', marginVertical: 2 }}>
                  — OR JOIN A FRIEND&apos;S SQUAD —
                </Text>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.searchInput, { flex: 1, marginBottom: 0, textTransform: 'uppercase', letterSpacing: 2, fontWeight: 'bold' }]}
                    placeholder="6-CHAR CODE"
                    placeholderTextColor="#64748b"
                    value={squadInputCode}
                    onChangeText={(txt) => setSquadInputCode(sanitizeSquadCode(txt))}
                    maxLength={6}
                  />
                  <TouchableOpacity
                    style={[styles.guideFooterBtn, { flex: 0, paddingHorizontal: 18, backgroundColor: '#00d2d3' }]}
                    onPress={handleJoinSquad}
                  >
                    <Text selectable={false} style={{ color: '#111', fontSize: 12, fontWeight: 'bold' }}>Join</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {/* Active Squad Header Card */}
                <View style={styles.squadCodeBox}>
                  <View>
                    <Text selectable={false} style={{ color: '#94a3b8', fontSize: 9.5, fontWeight: 'bold' }}>
                      ACTIVE SQUAD CODE ({studentName || 'You'})
                    </Text>
                    <Text selectable={false} style={{ color: '#e9d5ff', fontSize: 20, fontWeight: 'bold', letterSpacing: 3, marginTop: 2 }}>
                      {squadCode}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.squadSmallBtn, { backgroundColor: '#a855f7' }]}
                    onPress={handleCopySquadCode}
                  >
                    <Text selectable={false} style={{ color: '#fff', fontSize: 11, fontWeight: 'bold' }}>📋 Copy</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[
                      styles.squadSmallBtn,
                      {
                        flex: 1,
                        backgroundColor: isSharingLocation ? 'rgba(46, 213, 115, 0.18)' : '#262b35',
                        borderWidth: 1,
                        borderColor: isSharingLocation ? '#2ed573' : '#475569'
                      }
                    ]}
                    onPress={toggleLocationSharing}
                  >
                    <Text selectable={false} style={{ color: isSharingLocation ? '#86efac' : '#94a3b8', fontSize: 11, fontWeight: 'bold', textAlign: 'center' }}>
                      {isSharingLocation ? '📍 Live Sharing ON' : '🙈 Sharing Paused'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.squadSmallBtn, { backgroundColor: 'rgba(255, 71, 87, 0.18)', borderWidth: 1, borderColor: '#ff4757' }]}
                    onPress={handleLeaveSquad}
                  >
                    <Text selectable={false} style={{ color: '#fca5a5', fontSize: 11, fontWeight: 'bold' }}>Leave</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                  <Text selectable={false} style={{ color: '#94a3b8', fontSize: 10.5, fontWeight: 'bold' }}>
                    SQUAD MEMBERS LIVE ({squadFriends.length})
                  </Text>
                  {squadFriends.length > 0 && (
                    <TouchableOpacity
                      style={[styles.squadSmallBtn, { paddingVertical: 4, paddingHorizontal: 9, backgroundColor: 'rgba(0, 210, 211, 0.16)', borderWidth: 1, borderColor: '#00d2d3' }]}
                      onPress={fitAllSquadOnMap}
                    >
                      <Text selectable={false} style={{ color: '#00d2d3', fontSize: 10, fontWeight: 'bold' }}>🗺️ Fit All on Map</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView style={{ maxHeight: 230 }}>
                  {squadFriends.map((friend) => {
                    const isSos = friend.status === 'SOS';
                    const isTracking = trackedFriendId === friend.id;
                    return (
                      <View
                        key={friend.id}
                        style={[
                          styles.campusRow,
                          isSos && { borderColor: '#ff4757', backgroundColor: 'rgba(255, 71, 87, 0.14)' },
                          isTracking && !isSos && { borderColor: '#c084fc', backgroundColor: 'rgba(168, 85, 247, 0.14)' }
                        ]}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text selectable={false} style={{ color: isSos ? '#fecaca' : '#f1f5f9', fontWeight: 'bold', fontSize: 13 }}>
                            {isSos ? '🚨 ' : '👥 '}{friend.name}
                          </Text>
                          <Text selectable={false} style={{ color: isSos ? '#ff6b6b' : '#4ade80', fontSize: 10, fontWeight: 'bold' }}>
                            {isSos ? 'MEDICAL SOS' : friend.status === 'SAFE' ? '🛡️ SAFE' : `● ${formatAgeShort(friend.updatedAt, nowTs)}`}
                          </Text>
                        </View>
                        <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 10.5, marginTop: 3 }}>
                          {Math.round(friend.dist)}m {getCardinalDirection(getBearingDegrees(userLocation[0], userLocation[1], friend.lat, friend.lng)).toUpperCase()} • {Number(friend.lat).toFixed(5)}, {Number(friend.lng).toFixed(5)}
                          {friend.orthoHeightM != null ? ` • H:${friend.orthoHeightM}m` : ''}
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 7 }}>
                          <TouchableOpacity
                            style={[styles.squadSmallBtn, { flex: 1, backgroundColor: '#252a34', borderWidth: 1, borderColor: '#475569' }]}
                            onPress={() => locateFriendOnMap(friend)}
                          >
                            <Text selectable={false} style={{ color: '#e2e8f0', fontSize: 10.5, fontWeight: 'bold', textAlign: 'center' }}>🎯 Locate</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              styles.squadSmallBtn,
                              { flex: 1, backgroundColor: isTracking ? '#475569' : (isSos ? '#ff4757' : '#a855f7') }
                            ]}
                            onPress={() => routeToFriend(friend)}
                          >
                            <Text selectable={false} style={{ color: '#ffffff', fontSize: 10.5, fontWeight: 'bold', textAlign: 'center' }}>
                              {isTracking ? '✕ Stop Route' : '🧭 Find / Route'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}

                  {squadFriends.length === 0 && (
                    <Text selectable={false} style={{ color: '#94a3b8', fontSize: 11.5, textAlign: 'center', paddingVertical: 18 }}>
                      No friends online in Squad {squadCode} yet. Share the code so friends can join — any SOS you send alerts both Admin and Squad!
                    </Text>
                  )}
                </ScrollView>

                {/* Solo Testing Helper (visible only when hidden DEMO mode is active) */}
                {demoMode && (
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                    <TouchableOpacity
                      style={[styles.squadSmallBtn, { flex: 1, backgroundColor: '#1f2937', borderWidth: 1, borderColor: '#a855f7' }]}
                      onPress={() => spawnDemoFriend(false)}
                    >
                      <Text selectable={false} style={{ color: '#e9d5ff', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>🧪 + Demo Friend</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.squadSmallBtn, { flex: 1, backgroundColor: 'rgba(255,71,87,0.2)', borderWidth: 1, borderColor: '#ff4757' }]}
                      onPress={() => spawnDemoFriend(true)}
                    >
                      <Text selectable={false} style={{ color: '#fca5a5', fontSize: 10, fontWeight: 'bold', textAlign: 'center' }}>🚨 Demo Friend SOS</Text>
                    </TouchableOpacity>
                    {squadMembersMap?.demo_friend_1 && (
                      <TouchableOpacity
                        style={[styles.squadSmallBtn, { backgroundColor: '#272b33', borderWidth: 1, borderColor: '#64748b' }]}
                        onPress={removeDemoFriend}
                      >
                        <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 10, fontWeight: 'bold' }}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      )}

      {/* OFFLINE DISASTER SURVIVAL GUIDE MODAL */}
      {isGuideOpen && (
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { borderColor: activeGuideData.color }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text selectable={false} style={{ color: activeGuideData.color, fontSize: 14, fontWeight: 'bold' }}>
                  📖 OFFLINE SURVIVAL GUIDE
                </Text>
                <Text selectable={false} style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                  Available anytime with zero network connection
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsGuideOpen(false)} style={{ padding: 6 }}>
                <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Disaster Tabs */}
            <View style={styles.guideTabsRow}>
              {Object.values(DISASTER_GUIDES).map((item) => {
                const active = item.id === guideTab;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.guideTabBtn,
                      active && { borderColor: item.color, backgroundColor: 'rgba(255,255,255,0.1)' }
                    ]}
                    onPress={() => {
                      triggerHaptic('tap');
                      setGuideTab(item.id);
                    }}
                  >
                    <Text selectable={false} style={{ color: active ? item.color : '#94a3b8', fontSize: 10.5, fontWeight: 'bold' }}>
                      {item.icon} {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView style={{ maxHeight: 340 }}>
              <View style={[styles.guideHeadlineBox, { borderLeftColor: activeGuideData.color }]}>
                <Text selectable={false} style={{ color: '#f8fafc', fontWeight: 'bold', fontSize: 12 }}>
                  {activeGuideData.icon} {activeGuideData.headline}
                </Text>
              </View>

              <Text selectable={false} style={styles.guideSectionTitle}>✅ IMMEDIATE ACTIONS (DO NOW)</Text>
              {activeGuideData.doNow.map((step, i) => (
                <View key={`do-${i}`} style={styles.guideBulletRow}>
                  <Text selectable={false} style={{ color: '#4ade80', fontWeight: 'bold', fontSize: 11.5 }}>{i + 1}.</Text>
                  <Text selectable={false} style={styles.guideBulletText}>{step}</Text>
                </View>
              ))}

              <Text selectable={false} style={[styles.guideSectionTitle, { color: '#ff6b6b', marginTop: 10 }]}>
                ⛔ CRITICAL DON&apos;TS (AVOID)
              </Text>
              {activeGuideData.avoid.map((step, i) => (
                <View key={`no-${i}`} style={styles.guideBulletRow}>
                  <Text selectable={false} style={{ color: '#ff6b6b', fontWeight: 'bold', fontSize: 11.5 }}>•</Text>
                  <Text selectable={false} style={styles.guideBulletText}>{step}</Text>
                </View>
              ))}

              <View style={styles.helplineBox}>
                <Text selectable={false} style={{ color: '#e2b714', fontSize: 10.5, fontWeight: 'bold', marginBottom: 4 }}>
                  📞 INDIA EMERGENCY HELPLINES
                </Text>
                <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 11 }}>
                  112 (All-in-One)  •  108 (Ambulance)  •  101 (Fire)  •  1077 (Disaster)
                </Text>
              </View>
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.guideFooterBtn, { backgroundColor: '#00d2d3' }]}
                onPress={() => speakCue(activeGuideData.speechSummary, true)}
              >
                <Text selectable={false} style={{ color: '#111', fontSize: 11.5, fontWeight: 'bold' }}>🔊 Read Aloud</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.guideFooterBtn, { backgroundColor: '#252a33', borderWidth: 1, borderColor: '#475569' }]}
                onPress={requestBrowserNotifications}
              >
                <Text selectable={false} style={{ color: '#e2e8f0', fontSize: 11.5, fontWeight: 'bold' }}>🔔 Enable Alerts</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* SEARCHABLE MULTI-CAMPUS DIRECTORY MODAL */}
      {isMapPickerOpen && (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text selectable={false} style={{ color: '#00d2d3', fontSize: 14, fontWeight: 'bold' }}>
                  🗺️ SELECT CAMPUS MAP
                </Text>
                <Text selectable={false} style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                  Search admin-uploaded maps with AI safe zones
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsMapPickerOpen(false)} style={{ padding: 6 }}>
                <Text selectable={false} style={{ color: '#cbd5e1', fontSize: 16, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.searchInput}
              placeholder="Search campus or city (e.g. IIT Tirupati, SVU)..."
              placeholderTextColor="#64748b"
              value={mapSearchQuery}
              onChangeText={setMapSearchQuery}
            />

            {isLoadingCampus ? (
              <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                <ActivityIndicator size="large" color="#00d2d3" />
                <Text selectable={false} style={{ color: '#94a3b8', fontSize: 12, marginTop: 10 }}>
                  Downloading vector map &amp; AI safe zones...
                </Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 320 }}>
                {filteredCampuses.map((campus) => {
                  const isCurrent = campus.id === activeCampusId;
                  return (
                    <TouchableOpacity
                      key={campus.id}
                      style={[styles.campusRow, isCurrent && styles.campusRowActive]}
                      onPress={() => selectCampus(campus)}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text selectable={false} style={{ color: isCurrent ? '#00d2d3' : '#f1f5f9', fontWeight: 'bold', fontSize: 13 }}>
                          {campus.name}
                        </Text>
                        {isCurrent && (
                          <Text selectable={false} style={{ color: '#2ed573', fontSize: 10, fontWeight: 'bold' }}>● ACTIVE</Text>
                        )}
                      </View>
                      <Text selectable={false} style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 3 }}>
                        {campus.city || 'India'} • {campus.roadCount || 0} roads • {campus.spotCount || 0} AI safe spots
                      </Text>
                      <Text selectable={false} style={{ color: '#e2b714', fontSize: 9.5, marginTop: 2 }}>
                        🤖 {campus.aiEngine || 'Spatial AI'} {campus.isBundled ? '• Always Offline' : `• ${campus.sizeKB || '?'} KB`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {filteredCampuses.length === 0 && (
                  <Text selectable={false} style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', paddingVertical: 20 }}>
                    No matching maps found. Admins can upload new maps at /admin.html
                  </Text>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      )}

      {showOpeningSplash && (
        <OpeningSplashOverlay
          ready={true}
          onFinish={() => setShowOpeningSplash(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  telemetryBar: { backgroundColor: '#111', paddingTop: 10, paddingBottom: 10, zIndex: 100, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#2ed573' },
  mapPlaceholder: { flex: 1, backgroundColor: '#1c1e21', zIndex: 0, overflow: 'hidden', position: 'relative' },
  gtaFlashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(224, 247, 250, 0.16)',
    zIndex: 95
  },
  liveToastCard: {
    backgroundColor: 'rgba(17, 20, 26, 0.95)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    borderLeftWidth: 4,
    paddingVertical: 9,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8
  },
  friendSosBanner: {
    backgroundColor: 'rgba(185, 28, 28, 0.95)',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#fca5a5',
    paddingVertical: 9,
    paddingHorizontal: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.55,
    shadowRadius: 8
  },
  friendSosActionBtn: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 7,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)'
  },
  friendTrackingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(38, 20, 62, 0.94)',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#c084fc',
    paddingVertical: 8,
    paddingHorizontal: 11
  },
  friendStopBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 7,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: '#c084fc'
  },
  inlineGuideBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 7,
    paddingVertical: 4,
    paddingHorizontal: 8
  },
  arrivalBanner: { backgroundColor: '#2ed573', padding: 12, borderRadius: 8, alignItems: 'center' },
  proximityAlert: { backgroundColor: '#ff9f43', padding: 10, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#e67e22' },
  proximityText: { color: '#111', fontWeight: 'bold', fontSize: 12, letterSpacing: 0.5 },
  glassCard: { padding: 16, backgroundColor: 'rgba(50, 52, 55, 0.8)', borderRadius: 16, overflow: 'hidden' },
  fieldProofCard: {
    backgroundColor: 'rgba(18, 22, 28, 0.94)',
    borderWidth: 1.5,
    borderColor: '#00d2d3',
    borderRadius: 14,
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 10
  },
  replayControlsRow: { flexDirection: 'row', gap: 6, marginBottom: 7, flexWrap: 'wrap' },
  replayCtrlBtn: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 7,
    paddingVertical: 5,
    paddingHorizontal: 9
  },
  progressTrack: {
    height: 5,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden'
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#00d2d3',
    borderRadius: 4
  },
  metricGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  metricBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 7, borderWidth: 1, borderColor: 'rgba(0,210,211,0.22)' },
  metricLabel: { color: '#94a3b8', fontSize: 9, fontWeight: 'bold', letterSpacing: 0.3 },
  metricVal: { color: '#f1f5f9', fontSize: 12.5, fontWeight: 'bold', marginTop: 2 },
  metricSub: { color: '#2ed573', fontSize: 9, fontWeight: 'bold', marginTop: 1 },
  utilityDock: {
    position: 'absolute',
    left: 20,
    bottom: 168,
    zIndex: 100,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7
  },
  utilityPillBtn: {
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.92)',
    borderWidth: 1.5,
    borderColor: '#e2b714'
  },
  utilityPillText: {
    color: '#f8fafc',
    fontSize: 11,
    fontWeight: 'bold'
  },
  utilityIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.92)',
    borderWidth: 1.5,
    borderColor: '#475569',
    justifyContent: 'center',
    alignItems: 'center'
  },
  clearHazardsDemoBtn: {
    position: 'absolute',
    left: 20,
    bottom: 254,
    zIndex: 100,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.92)',
    borderWidth: 1.5,
    borderColor: '#feca57'
  },
  fieldProofBtn: {
    position: 'absolute',
    left: 20,
    bottom: 214,
    zIndex: 100,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.92)',
    borderWidth: 1.5,
    borderColor: '#00d2d3'
  },
  mapPickerBtn: {
    position: 'absolute',
    left: 78,
    bottom: 112,
    maxWidth: 148,
    zIndex: 100,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.92)',
    borderWidth: 1.5,
    borderColor: '#38bdf8'
  },
  mapPickerBtnText: {
    color: '#e2e8f0',
    fontSize: 11,
    fontWeight: 'bold'
  },
  contextActionBar: {
    position: 'absolute',
    bottom: 82,
    left: 20,
    right: 20,
    zIndex: 150,
    alignItems: 'center',
    gap: 6
  },
  cancelSosBtn: {
    backgroundColor: '#166534',
    borderWidth: 1.5,
    borderColor: '#86efac',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10
  },
  cancelSosBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 11.5
  },
  verifySpotBtn: {
    backgroundColor: '#15803d',
    borderWidth: 1.5,
    borderColor: '#86efac',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 5
  },
  verifySpotBtnDone: {
    backgroundColor: '#14532d',
    borderColor: '#4ade80'
  },
  verifySpotBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 12,
    textAlign: 'center'
  },
  undoHazardBtn: {
    backgroundColor: 'rgba(30, 32, 35, 0.95)',
    borderWidth: 1.5,
    borderColor: '#feca57',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8
  },
  undoHazardBtnText: {
    color: '#feca57',
    fontWeight: 'bold',
    fontSize: 11.5
  },
  squadCodeBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#11141a',
    borderWidth: 1,
    borderColor: '#7e22ce',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12
  },
  squadSmallBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center'
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
    zIndex: 400
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#181b20',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#00d2d3',
    padding: 14
  },
  guideTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10
  },
  guideTabBtn: {
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: '#11141a',
    borderWidth: 1,
    borderColor: '#334155'
  },
  guideHeadlineBox: {
    backgroundColor: '#11141a',
    borderLeftWidth: 3.5,
    borderRadius: 8,
    padding: 9,
    marginBottom: 10
  },
  guideSectionTitle: {
    color: '#4ade80',
    fontSize: 10.5,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: 6
  },
  guideBulletRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 6,
    paddingRight: 4
  },
  guideBulletText: {
    flex: 1,
    color: '#e2e8f0',
    fontSize: 11.5,
    lineHeight: 16.5
  },
  helplineBox: {
    marginTop: 8,
    backgroundColor: '#11141a',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    padding: 9
  },
  guideFooterBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  searchInput: {
    backgroundColor: '#101216',
    color: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
    marginBottom: 10
  },
  campusRow: {
    backgroundColor: '#20242c',
    borderWidth: 1,
    borderColor: '#303744',
    borderRadius: 9,
    padding: 10,
    marginBottom: 8
  },
  campusRowActive: {
    borderColor: '#00d2d3',
    backgroundColor: 'rgba(0, 210, 211, 0.12)'
  },
  alertTitle: { fontSize: 18, fontWeight: 'bold', letterSpacing: 1.2, marginBottom: 4 },
  alertSubtitle: { color: theme.textActive, fontSize: 14, fontWeight: 'bold' },
  sideMenuDrawerWrap: {
    position: 'absolute',
    top: 235,
    left: 0,
    zIndex: 40,
    flexDirection: 'row',
    alignItems: 'center'
  },
  sideMenu: {
    width: 166,
    gap: 6,
    backgroundColor: 'rgba(17, 20, 25, 0.88)',
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    borderWidth: 1,
    borderLeftWidth: 0,
    borderColor: '#334155',
    padding: 7,
    shadowColor: '#000',
    shadowOffset: { width: 3, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8
  },
  sideMenuToggleTab: {
    width: 30,
    paddingVertical: 12,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(17, 20, 25, 0.92)',
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    borderWidth: 1.5,
    borderLeftWidth: 0,
    borderColor: '#2ed573',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.45,
    shadowRadius: 6
  },
  sideMenuToggleTabOpen: {
    borderColor: '#e2b714',
    paddingVertical: 18
  },
  sideMenuToggleArrow: {
    color: '#e2b714',
    fontSize: 12,
    fontWeight: 'bold'
  },
  sideMenuToggleIcon: {
    fontSize: 11
  },
  sideMenuToggleCount: {
    color: '#2ed573',
    fontSize: 10,
    fontWeight: 'bold'
  },
  sideMenuScroll: {
    maxHeight: 205
  },
  sideMenuScrollContent: {
    gap: 6,
    paddingBottom: 2
  },
  sideMenuHeader: { color: '#cbd5e1', fontSize: 9.5, fontWeight: 'bold', textAlign: 'center', letterSpacing: 0.4 },
  sideMenuBtn: { backgroundColor: 'rgba(30, 32, 35, 0.85)', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#444' },
  sideMenuBtnActive: { borderColor: '#e2b714', backgroundColor: 'rgba(226,183,20,0.15)' },
  sideMenuText: { color: '#ccc', fontSize: 12, fontWeight: 'bold' },
  sideMenuTextActive: { color: '#e2b714' },
  joystickContainer: { position: 'absolute', right: 20, bottom: 112, zIndex: 100, alignItems: 'center' },
  joyBtn: { backgroundColor: 'rgba(50, 52, 55, 0.9)', width: 45, height: 45, borderRadius: 25, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#e2b714', margin: 4 },
  joyText: { color: '#e2b714', fontSize: 18, fontWeight: 'bold' },
  bottomContainer: { position: 'absolute', bottom: 26, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', zIndex: 10 },
  secondaryButton: { backgroundColor: '#323437', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: '#ff4757' },
  secondaryButtonText: { color: '#ff4757', fontWeight: 'bold', fontSize: 14 },
  sosButton: { backgroundColor: '#ff4757', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8 },
  sosButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  recenterBtn: {
    position: 'absolute',
    left: 20,
    bottom: 112,
    zIndex: 100,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(30, 32, 35, 0.92)',
    borderWidth: 1.5,
    borderColor: '#e2b714',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 6
  },
  recenterOuterRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#e2b714',
    justifyContent: 'center',
    alignItems: 'center'
  },
  recenterInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#e2b714'
  },
  splashOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#323437',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
    elevation: 50,
    paddingHorizontal: 28
  },
  splashRingsAnchor: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    width: 240,
    height: 240
  },
  splashPulseRing: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 1.5,
    borderColor: '#e2b714'
  },
  splashEmblemWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
    zIndex: 2
  },
  splashSignalStack: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: 26,
    marginBottom: -4
  },
  splashArcOuter: {
    position: 'absolute',
    bottom: -14,
    width: 58,
    height: 36,
    borderRadius: 29,
    borderTopWidth: 3,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: '#e2b714',
    borderBottomWidth: 0
  },
  splashArcMid: {
    position: 'absolute',
    bottom: -14,
    width: 40,
    height: 26,
    borderRadius: 20,
    borderTopWidth: 2.8,
    borderLeftWidth: 1.8,
    borderRightWidth: 1.8,
    borderColor: '#e2b714',
    borderBottomWidth: 0
  },
  splashArcInner: {
    position: 'absolute',
    bottom: -12,
    width: 22,
    height: 16,
    borderRadius: 11,
    borderTopWidth: 2.6,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: '#e2b714',
    borderBottomWidth: 0
  },
  splashShieldOuter: {
    width: 108,
    height: 118,
    backgroundColor: '#26282b',
    borderWidth: 3.5,
    borderColor: '#e2b714',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 54,
    borderBottomRightRadius: 54,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#e2b714',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 10
  },
  splashShieldInner: {
    width: 90,
    height: 100,
    borderWidth: 1,
    borderColor: 'rgba(226, 183, 20, 0.25)',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 46,
    borderBottomRightRadius: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  splashArrowWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2
  },
  splashArrowBody: {
    width: 0,
    height: 0,
    borderLeftWidth: 21,
    borderRightWidth: 21,
    borderBottomWidth: 44,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#e2b714'
  },
  splashArrowNotch: {
    width: 0,
    height: 0,
    marginTop: -12,
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderBottomWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#26282b'
  },
  splashTextBlock: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    zIndex: 2
  },
  splashTitle: {
    color: '#e2b714',
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: 3.2,
    textAlign: 'center'
  },
  splashSubtitle: {
    color: '#d1d0c5',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginTop: 6,
    marginBottom: 24,
    textAlign: 'center'
  },
  splashProgressTrack: {
    width: '82%',
    height: 4,
    backgroundColor: '#45484c',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 12
  },
  splashProgressFill: {
    height: '100%',
    backgroundColor: '#e2b714',
    borderRadius: 3
  },
  splashTelemetry: {
    color: '#d1d0c5',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textAlign: 'center',
    minHeight: 16
  },
  splashBadgePill: {
    marginTop: 18,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#4a4d52',
    backgroundColor: 'rgba(38, 40, 43, 0.85)'
  },
  splashBadgeText: {
    color: '#9ca3af',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1
  },
  compassResetBtn: {
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: 'rgba(20, 24, 30, 0.94)',
    borderWidth: 1.5,
    borderColor: '#e2b714'
  },
  sosConfirmBox: {
    backgroundColor: '#11141a',
    borderWidth: 1,
    borderColor: '#334155',
    borderLeftWidth: 3.5,
    borderLeftColor: '#ff4757',
    borderRadius: 9,
    padding: 10
  }
});
