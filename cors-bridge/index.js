require('dotenv').config();
const net = require('net');
const http = require('http');
const https = require('https');

const CORS_HOST = (process.env.CORS_HOST || '').trim();
const CORS_PORT = Number(process.env.CORS_PORT || 2105);
const CORS_MOUNTPOINT = (process.env.CORS_MOUNTPOINT || '').replace(/^\//, '').trim();
const CORS_USERNAME = (process.env.CORS_USERNAME || '').trim();
const CORS_PASSWORD = (process.env.CORS_PASSWORD || '').trim();
const FIREBASE_DB_URL = (process.env.FIREBASE_DB_URL || '').replace(/\/$/, '').trim();
const PORT = Number(process.env.PORT || 3001);

let activeLat = Number(process.env.DEFAULT_LAT || 13.6288);
let activeLng = Number(process.env.DEFAULT_LNG || 79.4071);

const state = {
  status: 'STARTING',
  caster: CORS_HOST + ':' + CORS_PORT,
  mountpoint: CORS_MOUNTPOINT,
  rtcmBytesPerSec: 0,
  rtcmPackets: 0,
  rtcm3Detected: false,
  lastPacketAt: 0,
  lat: activeLat,
  lng: activeLng,
  message: 'Initializing Survey of India NTRIP bridge...'
};

let bytesInWindow = 0;
let socket = null;
let ggaTimer = null;
let reconnectTimer = null;
let stopReconnect = false;

function toNmeaCoord(dec, isLat) {
  const abs = Math.abs(dec);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  const degStr = String(deg).padStart(isLat ? 2 : 3, '0');
  const minStr = min.toFixed(4).padStart(7, '0');
  return degStr + minStr;
}

function buildGPGGA(lat, lng, orthoAlt = 156.4, geoidSep = -90.0) {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const latStr = toNmeaCoord(lat, true);
  const lngStr = toNmeaCoord(lng, false);
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';

  const body =
    'GPGGA,' +
    hh + mm + ss + '.00,' +
    latStr + ',' + latDir + ',' +
    lngStr + ',' + lngDir + ',' +
    '1,08,1.0,' +
    orthoAlt.toFixed(1) + ',M,' +
    geoidSep.toFixed(1) + ',M,,';

  let checksum = 0;
  for (let i = 0; i < body.length; i++) {
    checksum ^= body.charCodeAt(i);
  }
  const hex = checksum.toString(16).toUpperCase().padStart(2, '0');
  return String.fromCharCode(36) + body + '*' + hex + '\r\n';
}

function syncFirebase() {
  if (!FIREBASE_DB_URL) return;
  try {
    const url = new URL(FIREBASE_DB_URL + '/cors_telemetry.json');
    const payload = JSON.stringify({
      ...state,
      updatedAt: Date.now()
    });

    const req = https.request(
      {
        hostname: url.hostname,
        path: url.pathname + url.search,
        method: 'PUT',
        family: 4,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      },
      (res) => {
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => {
          if (res.statusCode >= 400) {
            console.error('Firebase HTTP ' + res.statusCode + ':', body.slice(0, 150));
          }
        });
      }
    );

    req.on('error', (err) => {
      console.error('Firebase sync error:', err.code || err.message);
    });
    req.write(payload);
    req.end();
  } catch (err) {
    console.error('Firebase URL error:', err.message);
  }
}

function listMountpoints() {
  console.log('Fetching sourcetable from ' + CORS_HOST + ':' + CORS_PORT + '...');
  const client = net.createConnection({ host: CORS_HOST, port: CORS_PORT }, () => {
    const auth = Buffer.from(CORS_USERNAME + ':' + CORS_PASSWORD).toString('base64');
    const req =
      'GET / HTTP/1.0\r\n' +
      'User-Agent: NTRIP DisasterEvacBridge/1.0\r\n' +
      'Authorization: Basic ' + auth + '\r\n' +
      'Connection: close\r\n\r\n';
    client.write(req);
  });

  let raw = '';
  client.on('data', (chunk) => {
    raw += chunk.toString('utf8');
  });
  client.on('end', () => {
    const strLines = raw.split(/\r?\n/).filter((l) => l.startsWith('STR;'));
    if (strLines.length === 0) {
      console.log('Raw response:\n', raw.slice(0, 800));
    } else {
      console.log('\nFound ' + strLines.length + ' mountpoints:');
      strLines.forEach((line) => {
        const parts = line.split(';');
        console.log('  - ' + parts[1] + '  |  Format: ' + parts[3] + '  |  Net: ' + (parts[10] || 'N/A'));
      });
    }
    process.exit(0);
  });
  client.on('error', (err) => {
    console.error('Caster connection failed:', err.message);
    process.exit(1);
  });
}

function connectNtrip() {
  if (stopReconnect) return;
  if (!CORS_HOST || !CORS_MOUNTPOINT || !CORS_USERNAME || !CORS_PASSWORD) {
    state.status = 'CONFIG_ERROR';
    state.message = 'Missing CORS credentials in .env';
    console.error(state.message);
    syncFirebase();
    return;
  }

  console.log('Connecting to SoI NTRIP ' + CORS_HOST + ':' + CORS_PORT + '/' + CORS_MOUNTPOINT + '...');
  state.status = 'CONNECTING';
  state.message = 'Connecting to ' + CORS_MOUNTPOINT + '...';
  syncFirebase();

  let headersParsed = false;
  let headerText = '';

  socket = net.createConnection({ host: CORS_HOST, port: CORS_PORT }, () => {
    const auth = Buffer.from(CORS_USERNAME + ':' + CORS_PASSWORD).toString('base64');
    const request =
      'GET /' + CORS_MOUNTPOINT + ' HTTP/1.0\r\n' +
      'User-Agent: NTRIP DisasterEvacBridge/1.0\r\n' +
      'Accept: */*\r\n' +
      'Authorization: Basic ' + auth + '\r\n' +
      'Connection: close\r\n\r\n';
    socket.write(request);
  });

  socket.setTimeout(30000);

  const handleRtcmChunk = (buf) => {
    if (!buf || buf.length === 0) return;
    bytesInWindow += buf.length;
    state.rtcmPackets += 1;
    state.lastPacketAt = Date.now();
    if (buf.includes(0xd3)) state.rtcm3Detected = true;
    if (state.status !== 'CONNECTED') {
      state.status = 'CONNECTED';
      state.message = 'Streaming live RTCM corrections (' + CORS_MOUNTPOINT + ')';
    }
  };

  socket.on('data', (chunk) => {
    if (!headersParsed) {
      headerText += chunk.toString('latin1');

      if (headerText.includes('401') || headerText.toLowerCase().includes('unauthorized')) {
        state.status = 'AUTH_ERROR';
        state.message = '401 Unauthorized - verify CORS_USERNAME and CORS_PASSWORD';
        console.error(state.message);
        stopReconnect = true;
        syncFirebase();
        socket.destroy();
        return;
      }

      if (headerText.startsWith('SOURCETABLE 200 OK')) {
        state.status = 'MOUNTPOINT_ERROR';
        state.message = 'Mountpoint "' + CORS_MOUNTPOINT + '" not found. Run: node index.js --list';
        console.error(state.message);
        stopReconnect = true;
        syncFirebase();
        socket.destroy();
        return;
      }

      const icyIdx = headerText.indexOf('ICY 200 OK');
      const httpEndIdx = headerText.indexOf('\r\n\r\n');

      if (icyIdx !== -1 && headerText.includes('\r\n')) {
        headersParsed = true;
        const firstLineEnd = headerText.indexOf('\r\n') + 2;
        const remainder = Buffer.from(headerText.slice(firstLineEnd), 'latin1');
        onStreamReady();
        handleRtcmChunk(remainder);
      } else if (httpEndIdx !== -1 && headerText.includes('200 OK')) {
        headersParsed = true;
        const remainder = Buffer.from(headerText.slice(httpEndIdx + 4), 'latin1');
        onStreamReady();
        handleRtcmChunk(remainder);
      }
      return;
    }

    handleRtcmChunk(chunk);
  });

  function onStreamReady() {
    console.log('NTRIP 200 OK - Connected to ' + CORS_MOUNTPOINT);
    state.status = 'CONNECTED';
    state.message = 'Connected to ' + CORS_MOUNTPOINT + ' - sending NMEA GGA';
    syncFirebase();

    const sendGga = () => {
      if (socket && !socket.destroyed) {
        socket.write(buildGPGGA(activeLat, activeLng));
      }
    };
    sendGga();
    if (ggaTimer) clearInterval(ggaTimer);
    ggaTimer = setInterval(sendGga, 5000);
  }

  const scheduleReconnect = (reason) => {
    if (ggaTimer) clearInterval(ggaTimer);
    ggaTimer = null;
    if (stopReconnect) return;
    state.status = 'RECONNECTING';
    state.rtcmBytesPerSec = 0;
    state.message = reason + ' - retrying in 10s';
    console.log(state.message);
    syncFirebase();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connectNtrip, 10000);
  };

  socket.on('timeout', () => {
    socket.destroy();
    scheduleReconnect('Caster timeout');
  });
  socket.on('error', (err) => scheduleReconnect('Socket error: ' + err.message));
  socket.on('close', () => scheduleReconnect('Caster stream closed'));
}

if (process.argv.includes('--list')) {
  listMountpoints();
} else {
  setInterval(() => {
    state.rtcmBytesPerSec = Math.round(bytesInWindow / 3);
    bytesInWindow = 0;
    state.lat = activeLat;
    state.lng = activeLng;
    syncFirebase();
    if (state.status === 'CONNECTED') {
      console.log('[LIVE] ' + state.mountpoint + ' | ' + state.rtcmBytesPerSec + ' B/s | packets: ' + state.rtcmPackets);
    }
  }, 3000);

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');

    const parsed = new URL(req.url, 'http://localhost:' + PORT);
    if (parsed.pathname === '/ping') {
      const qLat = parseFloat(parsed.searchParams.get('lat'));
      const qLng = parseFloat(parsed.searchParams.get('lng'));
      if (!Number.isNaN(qLat) && !Number.isNaN(qLng)) {
        activeLat = qLat;
        activeLng = qLng;
      }
    }
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, ...state }));
  });

  server.listen(PORT, () => {
    console.log('CORS Bridge HTTP server listening on port ' + PORT);
    connectNtrip();
  });
}