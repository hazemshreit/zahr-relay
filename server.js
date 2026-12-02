// Zahr online relay: stateless WebSocket room router.
// Rooms are 6-digit codes. The first client in a room is the host; the relay
// only forwards messages between joiners and the host (the host phone is the
// game referee - no game logic lives here, nothing is stored).
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8090;
const MAX_PEERS = 5; // host + 5 joiners = 6 players

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('zahr relay ok\n');
});
const wss = new WebSocketServer({ server });

/** code -> { host: ws|null, hostName: string, peers: Map<string, ws> } */
const rooms = new Map();
let nextPeer = 1;

const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };

function makeCode() {
    for (let i = 0; i < 50; i++) {
        const code = String(100000 + Math.floor(Math.random() * 900000));
        if (!rooms.has(code)) return code;
    }
    return null;
}

function closeRoom(code, why) {
    const room = rooms.get(code);
    if (!room) return;
    rooms.delete(code);
    for (const ws of room.peers.values()) {
        send(ws, { t: 'host-left', why });
        ws.meta = null;
        try { ws.close(); } catch { /* ignore */ }
    }
}

wss.on('connection', (ws) => {
    ws.meta = null; // { code, id, role }
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', (raw) => {
        let m;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (!m || typeof m.t !== 'string') return;

        if (m.t === 'create') {
            if (ws.meta) return;
            const code = makeCode();
            if (!code) { send(ws, { t: 'error', why: 'السيرفر مشغول، جرّب تاني.' }); return; }
            rooms.set(code, { host: ws, hostName: String(m.name || 'المضيف').slice(0, 24), peers: new Map() });
            ws.meta = { code, id: 'host', role: 'host' };
            send(ws, { t: 'created', code });
            return;
        }

        if (m.t === 'join') {
            if (ws.meta) return;
            const code = String(m.code || '').trim();
            const room = rooms.get(code);
            if (!room || !room.host || room.host.readyState !== 1) { send(ws, { t: 'error', why: 'الكود ده مش صح أو الأوضة اتقفلت.' }); return; }
            if (room.peers.size >= MAX_PEERS) { send(ws, { t: 'error', why: 'الأوضة كاملة.' }); return; }
            const id = 'p' + (nextPeer++);
            ws.meta = { code, id, role: 'peer' };
            room.peers.set(id, ws);
            send(ws, { t: 'joined', id, host: room.hostName });
            send(room.host, { t: 'peer', id, name: String(m.name || 'لاعب').slice(0, 24) });
            return;
        }

        const meta = ws.meta;
        if (!meta) return;
        const room = rooms.get(meta.code);
        if (!room) return;

        if (m.t === 'msg') {
            const data = typeof m.data === 'string' ? m.data.slice(0, 8192) : '';
            if (meta.role === 'host') {
                const target = room.peers.get(String(m.to || ''));
                if (target) send(target, { t: 'msg', from: 'host', data });
            } else if (room.host) {
                send(room.host, { t: 'msg', from: meta.id, data });
            }
            return;
        }

        if (m.t === 'drop' && meta.role === 'host') {
            const id = String(m.id || '');
            const target = room.peers.get(id);
            if (target) {
                room.peers.delete(id);
                send(target, { t: 'dropped' });
                target.meta = null;
                try { target.close(); } catch { /* ignore */ }
            }
            return;
        }
    });

    ws.on('close', () => {
        const meta = ws.meta;
        if (!meta) return;
        ws.meta = null;
        if (meta.role === 'host') {
            closeRoom(meta.code, 'المضيف قفل الأوضة.');
        } else {
            const room = rooms.get(meta.code);
            if (room) {
                room.peers.delete(meta.id);
                send(room.host, { t: 'peer-left', id: meta.id });
            }
        }
    });
});

// keepalive: Render and proxies drop idle sockets; ping every 25s, kill stale ones
setInterval(() => {
    for (const ws of wss.clients) {
        if (!ws.isAlive) { try { ws.terminate(); } catch { /* ignore */ } continue; }
        ws.isAlive = false;
        try { ws.ping(); } catch { /* ignore */ }
    }
}, 25000);

server.listen(PORT, () => console.log('zahr relay listening on', PORT));
