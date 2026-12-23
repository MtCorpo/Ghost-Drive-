import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory SIWE / wallet nonce registry (zero persistence, strict TTL)
const NONCE_TTL_MS = 5 * 60 * 1000;
const activeNonces = new Map<string, number>();

function cleanupExpiredNonces(): void {
  const now = Date.now();
  for (const [nonce, expiresAt] of activeNonces.entries()) {
    if (expiresAt <= now) {
      activeNonces.delete(nonce);
    }
  }
}

// Room validation: alphanumeric, hyphens, underscores, 3..48 chars
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{3,48}$/;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_PEERS_PER_ROOM = 8;

type PeerRole = 'client' | 'courier';

interface PeerClient {
  socket: WebSocket;
  peerId: string;
  roomId: string | null;
  role: PeerRole;
  alias: string;
  isAlive: boolean;
  msgCountWindow: number;
  windowStart: number;
}

const rooms = new Map<string, Set<PeerClient>>();

function safeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function safeNumber(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function sendJson(socket: WebSocket, payload: Record<string, unknown>): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastPresence(roomId: string): void {
  const set = rooms.get(roomId);
  if (!set) return;
  const peers = Array.from(set).map((p) => ({
    peerId: p.peerId,
    role: p.role,
    alias: p.alias,
  }));
  for (const member of set) {
    sendJson(member.socket, {
      type: 'room:presence',
      roomId,
      count: peers.length,
      peers,
    });
  }
}

function removeFromRoom(peer: PeerClient): void {
  if (!peer.roomId) return;
  const oldRoom = peer.roomId;
  const set = rooms.get(oldRoom);
  peer.roomId = null;
  if (!set) return;
  set.delete(peer);
  if (set.size === 0) {
    rooms.delete(oldRoom);
  } else {
    for (const member of set) {
      sendJson(member.socket, {
        type: 'peer:left',
        peerId: peer.peerId,
        role: peer.role,
        alias: peer.alias,
      });
    }
    broadcastPresence(oldRoom);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Minimal security headers for API endpoints
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'ephemeral-zero-retention', rooms: rooms.size });
  });

  // Cryptographic random nonce for wallet sign-in (EIP-4361 / Solana challenge)
  app.get('/api/auth/nonce', (_req, res) => {
    cleanupExpiredNonces();
    if (activeNonces.size > 5000) {
      activeNonces.clear();
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + NONCE_TTL_MS;
    activeNonces.set(nonce, expiresAt);
    res.json({
      nonce,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
      statement:
        'Ghost Drive (Holding MTC) — jednorazowe wyzwanie kryptograficzne potwierdzające kontrolę nad adresem bez ujawniania danych osobowych.',
    });
  });

  // Consume nonce once client submits a signed challenge (checks nonce existence & TTL)
  app.post('/api/auth/nonce/consume', (req, res) => {
    cleanupExpiredNonces();
    const nonce = safeString(req.body?.nonce, 64);
    const address = safeString(req.body?.address, 128);
    const signature = safeString(req.body?.signature, 512);
    if (!nonce || !address || !signature) {
      res.status(400).json({ ok: false, error: 'Brak wymaganych pól wyzwania.' });
      return;
    }
    const expiresAt = activeNonces.get(nonce);
    if (!expiresAt || expiresAt <= Date.now()) {
      res.status(400).json({ ok: false, error: 'Wyzwanie wygasło lub zostało już użyte.' });
      return;
    }
    activeNonces.delete(nonce);
    const signatureHash = crypto
      .createHash('sha256')
      .update(`${address}:${nonce}:${signature}`)
      .digest('hex');
    res.json({ ok: true, signatureHash });
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);

  // Ephemeral Zero-Retention WebSocket Relay (no DB, no disk logging of messages/SDP)
  const wss = new WebSocketServer({
    server,
    path: '/ws/ghost-comms',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  wss.on('connection', (socket) => {
    const peer: PeerClient = {
      socket,
      peerId: crypto.randomBytes(6).toString('hex'),
      roomId: null,
      role: 'client',
      alias: 'GD-ANON',
      isAlive: true,
      msgCountWindow: 0,
      windowStart: Date.now(),
    };

    sendJson(socket, { type: 'welcome', peerId: peer.peerId });

    socket.on('pong', () => {
      peer.isAlive = true;
    });

    socket.on('message', (raw) => {
      // Lightweight per-socket rate guard (60 frames / 10s)
      const now = Date.now();
      if (now - peer.windowStart > 10_000) {
        peer.windowStart = now;
        peer.msgCountWindow = 0;
      }
      peer.msgCountWindow += 1;
      if (peer.msgCountWindow > 120) {
        sendJson(socket, { type: 'error', message: 'Przekroczono limit częstotliwości transmisji.' });
        return;
      }

      let data: Record<string, unknown>;
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        data = parsed as Record<string, unknown>;
      } catch {
        sendJson(socket, { type: 'error', message: 'Nieprawidłowy format ramki JSON.' });
        return;
      }

      const type = safeString(data.type, 32);

      if (type === 'room:join') {
        const roomId = safeString(data.roomId, 48).toUpperCase();
        if (!ROOM_ID_RE.test(roomId)) {
          sendJson(socket, {
            type: 'error',
            message: 'Kod pokoju musi zawierać 3–48 znaków (litery, cyfry, - lub _).',
          });
          return;
        }
        const role: PeerRole = data.role === 'courier' ? 'courier' : 'client';
        const alias = safeString(data.alias, 40) || (role === 'courier' ? 'Kierowca GD' : 'Klient GD');

        removeFromRoom(peer);

        let set = rooms.get(roomId);
        if (!set) {
          set = new Set<PeerClient>();
          rooms.set(roomId, set);
        }
        if (set.size >= MAX_PEERS_PER_ROOM) {
          sendJson(socket, { type: 'error', message: 'Pokój osiągnął limit uczestników (8).' });
          return;
        }

        peer.roomId = roomId;
        peer.role = role;
        peer.alias = alias;
        set.add(peer);

        sendJson(socket, {
          type: 'room:joined',
          roomId,
          peerId: peer.peerId,
          role: peer.role,
          alias: peer.alias,
        });
        broadcastPresence(roomId);
        return;
      }

      if (type === 'room:leave') {
        removeFromRoom(peer);
        return;
      }

      if (!peer.roomId) {
        sendJson(socket, { type: 'error', message: 'Najpierw dołącz do pokoju trasy.' });
        return;
      }

      const roomSet = rooms.get(peer.roomId);
      if (!roomSet) return;

      // E2EE AES-GCM encrypted message envelope (server NEVER decrypts or persists)
      if (type === 'chat:encrypted') {
        const msgId = safeString(data.msgId, 64);
        const iv = safeString(data.iv, 64);
        const ciphertext = safeString(data.ciphertext, 16_384);
        const burnSeconds = safeNumber(data.burnSeconds, 0, 86_400) ?? 0;
        if (!msgId || !iv || !ciphertext) return;

        const envelope = {
          type: 'chat:encrypted',
          roomId: peer.roomId,
          msgId,
          iv,
          ciphertext,
          burnSeconds,
          senderPeerId: peer.peerId,
          senderRole: peer.role,
          senderAlias: peer.alias,
          ts: Date.now(),
        };
        for (const member of roomSet) {
          sendJson(member.socket, envelope);
        }
        return;
      }

      // Live trip coordinate sharing (explicit user opt-in on client)
      if (type === 'geo:update') {
        const lat = safeNumber(data.lat, -90, 90);
        const lng = safeNumber(data.lng, -180, 180);
        if (lat === null || lng === null) return;
        const heading = safeNumber(data.heading, 0, 360);
        const label = safeString(data.label, 80);

        const packet = {
          type: 'geo:update',
          roomId: peer.roomId,
          peerId: peer.peerId,
          role: peer.role,
          alias: peer.alias,
          lat,
          lng,
          heading,
          label,
          ts: Date.now(),
        };
        for (const member of roomSet) {
          if (member !== peer) {
            sendJson(member.socket, packet);
          }
        }
        return;
      }

      if (type === 'geo:stop') {
        for (const member of roomSet) {
          if (member !== peer) {
            sendJson(member.socket, {
              type: 'geo:stop',
              peerId: peer.peerId,
              role: peer.role,
            });
          }
        }
        return;
      }

      // Non-recorded P2P WebRTC signaling relay (DTLS-SRTP media flows peer-to-peer)
      if (
        type === 'rtc:offer' ||
        type === 'rtc:answer' ||
        type === 'rtc:ice' ||
        type === 'rtc:hangup' ||
        type === 'rtc:ring'
      ) {
        const targetPeerId = safeString(data.targetPeerId, 32);
        const relayPayload: Record<string, unknown> = {
          type,
          roomId: peer.roomId,
          fromPeerId: peer.peerId,
          fromRole: peer.role,
          fromAlias: peer.alias,
          ts: Date.now(),
        };
        if (type === 'rtc:offer' || type === 'rtc:answer') {
          if (!data.sdp || typeof data.sdp !== 'object') return;
          const sdpObj = data.sdp as Record<string, unknown>;
          const sdpType = safeString(sdpObj.type, 16);
          const sdpBody = typeof sdpObj.sdp === 'string' ? sdpObj.sdp.slice(0, 32_768) : '';
          if (!sdpType || !sdpBody) return;
          relayPayload.sdp = { type: sdpType, sdp: sdpBody };
          relayPayload.videoEnabled = Boolean(data.videoEnabled);
        } else if (type === 'rtc:ice') {
          if (!data.candidate || typeof data.candidate !== 'object') return;
          const c = data.candidate as Record<string, unknown>;
          relayPayload.candidate = {
            candidate: typeof c.candidate === 'string' ? c.candidate.slice(0, 2048) : '',
            sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid.slice(0, 64) : null,
            sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : null,
          };
        } else if (type === 'rtc:ring') {
          relayPayload.videoEnabled = Boolean(data.videoEnabled);
        }

        for (const member of roomSet) {
          if (member === peer) continue;
          if (targetPeerId && member.peerId !== targetPeerId) continue;
          sendJson(member.socket, relayPayload);
        }
        return;
      }

      // Mutual panic purge broadcast — instructs both peers to clear screen immediately
      if (type === 'room:purge') {
        for (const member of roomSet) {
          sendJson(member.socket, {
            type: 'room:purge',
            roomId: peer.roomId,
            byAlias: peer.alias,
            ts: Date.now(),
          });
        }
      }
    });

    socket.on('close', () => {
      removeFromRoom(peer);
    });

    socket.on('error', () => {
      removeFromRoom(peer);
    });
  });

  // Heartbeat keep-alive (cleans dead proxy sockets)
  const heartbeat = setInterval(() => {
    for (const set of rooms.values()) {
      for (const peer of set) {
        if (!peer.isAlive) {
          peer.socket.terminate();
          continue;
        }
        peer.isAlive = false;
        peer.socket.ping();
      }
    }
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ghost Drive server active on http://0.0.0.0:${PORT} (ephemeral WS: /ws/ghost-comms)`);
  });
}

void startServer();
