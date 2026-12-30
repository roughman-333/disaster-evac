import base64, re, socket, threading, time
HOST, PORT = "103.206.29.4", 2105
USER = input("SoI Username: ").strip()
PASS = input("SoI Password: ").strip()
MOUNT = (input("Mountpoint [IVRS / NEAR / IMAX / DGNSS] (default NEAR): ").strip() or "NEAR").upper()
OUT = f"soi_{MOUNT.lower()}_{time.strftime('%Y%m%d_%H%M%S')}.rtcm3"
def make_gga():
    utc = time.strftime("%H%M%S.00", time.gmtime())
    body = f"GPGGA,{utc},1337.8822,N,07924.1338,E,1,12,1.0,156.4,M,-90.0,M,,"
    cs = 0
    for ch in body:
        cs ^= ord(ch)
    return f"${body}*{cs:02X}\r\n".encode("ascii")
def parse_rtcm(buf, seen):
    i = 0
    while i + 6 <= len(buf):
        if buf[i] == 0xD3 and (buf[i + 1] & 0xFC) == 0:
            ln = ((buf[i + 1] & 3) << 8) | buf[i + 2]
            if i + 6 + ln <= len(buf):
                payload = bytes(buf[i + 3 : i + 3 + ln])
                mt = (payload[0] << 4) | (payload[1] >> 4)
                seen[mt] = seen.get(mt, 0) + 1
                if mt == 1029 and len(payload) > 9:
                    n = payload[8]
                    txt = payload[9 : 9 + n].decode("utf-8", errors="ignore").strip()
                    if txt:
                        print("[Spider 1029]", txt)
                i += 6 + ln
                continue
            break
        i += 1
    del buf[:i]
s = socket.create_connection((HOST, PORT), timeout=10)
s.settimeout(5)
auth = base64.b64encode(f"{USER}:{PASS}".encode()).decode()
s.sendall(f"GET /{MOUNT} HTTP/1.0\r\nUser-Agent: NTRIP Recorder/1.0\r\nAuthorization: Basic {auth}\r\n\r\n".encode())
raw = s.recv(4096)
if b"\r\n\r\n" in raw:
    hdr, extra = raw.split(b"\r\n\r\n", 1)
elif b"\r\n" in raw:
    hdr, extra = raw.split(b"\r\n", 1)
else:
    hdr, extra = raw, b""
print("[SoI]", hdr.decode(errors="ignore").strip().splitlines()[0] if hdr else "(empty)")
stop = threading.Event()
def send_gga():
    while not stop.is_set():
        try: s.sendall(make_gga())
        except Exception: break
        stop.wait(5)
threading.Thread(target=send_gga, daemon=True).start()
buf, seen, total, last = bytearray(), {}, 0, time.time()
print(f"Recording to {OUT} ... Press Ctrl+C after your walk.")
try:
    with open(OUT, "wb") as f:
        if extra:
            f.write(extra); f.flush(); total += len(extra); buf.extend(extra); parse_rtcm(buf, seen)
        while True:
            try:
                data = s.recv(4096)
            except socket.timeout:
                continue
            if not data:
                print("\n[!] Stream closed by caster.")
                break
            f.write(data); f.flush(); total += len(data); buf.extend(data); parse_rtcm(buf, seen)
            if time.time() - last >= 5:
                print(f"{total/1024:7.1f} KB | RTCM3 IDs: {dict(sorted(seen.items()))}")
                last = time.time()
except KeyboardInterrupt:
    pass
finally:
    stop.set(); s.close()
    print(f"\nSaved {total/1024:.1f} KB -> {OUT}")
