import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Send,
  Shield,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  buildWsUrl,
  decryptMessageAesGcm,
  deriveRoomAesKey,
  encryptMessageAesGcm,
  generateRoomCode,
  generateRoomPassphrase,
  randomHex,
} from '../utils/ghostCrypto';

interface PeerInfo {
  peerId: string;
  role: 'client' | 'courier';
  alias: string;
}

interface EncryptedChatMessage {
  msgId: string;
  senderPeerId: string;
  senderRole: 'client' | 'courier';
  senderAlias: string;
  plaintext: string | null;
  iv: string;
  ciphertext: string;
  burnSeconds: number;
  expiresAt: number | null;
  ts: number;
  isOwn: boolean;
}

interface IncomingOfferState {
  fromPeerId: string;
  fromAlias: string;
  fromRole: 'client' | 'courier';
  sdp: RTCSessionDescriptionInit;
  videoEnabled: boolean;
}

interface SecureCommsSectionProps {
  defaultAlias: string;
  initialRoomCode?: string;
  onRoomCodeChange?: (roomCode: string) => void;
  onOpenLiveMap?: (roomCode: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const BURN_OPTIONS: { label: string; seconds: number }[] = [
  { label: '30 s', seconds: 30 },
  { label: '5 min', seconds: 300 },
  { label: 'Bez zapisu (do zamknięcia)', seconds: 0 },
];

export function SecureCommsSection({
  defaultAlias,
  initialRoomCode,
  onRoomCodeChange,
  onOpenLiveMap,
}: SecureCommsSectionProps) {
  const [roomCode, setRoomCode] = useState(
    () => initialRoomCode?.trim().toUpperCase() || 'GD-TRASA-VIP1',
  );
  const [role, setRole] = useState<'client' | 'courier'>('client');
  const [alias, setAlias] = useState(defaultAlias || 'GD-KLIENT');
  const [passphrase, setPassphrase] = useState('GHOST-VIP-2026-E2EE');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [keyFingerprint, setKeyFingerprint] = useState<string>('');
  const [burnSeconds, setBurnSeconds] = useState<number>(300);
  const [inspectCipher, setInspectCipher] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [wsState, setWsState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [myPeerId, setMyPeerId] = useState<string | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [messages, setMessages] = useState<EncryptedChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // WebRTC non-recorded P2P video/voice state
  const [callState, setCallState] = useState<'idle' | 'calling' | 'ringing' | 'connected'>('idle');
  const [callVideoMode, setCallVideoMode] = useState(true);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [incomingOffer, setIncomingOffer] = useState<IncomingOfferState | null>(null);
  const [callDurationSec, setCallDurationSec] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const aesKeyRef = useRef<CryptoKey | null>(null);
  const myPeerIdRef = useRef<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remotePeerIdRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Sync external initialRoomCode when navigated from LiveMap or Rides
  useEffect(() => {
    if (initialRoomCode && initialRoomCode.trim()) {
      setRoomCode(initialRoomCode.trim().toUpperCase());
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (defaultAlias) setAlias(defaultAlias);
  }, [defaultAlias]);

  // Derive AES-GCM 256-bit key whenever passphrase or roomCode changes
  useEffect(() => {
    let cancelled = false;
    if (!passphrase.trim() || !roomCode.trim()) {
      aesKeyRef.current = null;
      setKeyFingerprint('');
      return;
    }
    void deriveRoomAesKey(passphrase, roomCode).then(({ key, fingerprint }) => {
      if (cancelled) return;
      aesKeyRef.current = key;
      setKeyFingerprint(fingerprint);
    });
    return () => {
      cancelled = true;
    };
  }, [passphrase, roomCode]);

  // Auto-burn message expiry ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNowTick(t);
      setMessages((prev) => {
        const filtered = prev.filter((m) => m.expiresAt === null || m.expiresAt > t);
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Call duration timer
  useEffect(() => {
    if (callState !== 'connected') {
      setCallDurationSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callState]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Full teardown of WebRTC + camera/mic tracks (zero leftover recordings/buffers)
  const cleanupCall = useCallback((notifyPeer: boolean) => {
    if (notifyPeer && remotePeerIdRef.current) {
      sendWs({ type: 'rtc:hangup', targetPeerId: remotePeerIdRef.current });
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    remotePeerIdRef.current = null;
    pendingIceRef.current = [];
    setIncomingOffer(null);
    setCallState('idle');
    setMicMuted(false);
    setCamOff(false);
  }, [sendWs]);

  const disconnectRoom = useCallback(() => {
    cleanupCall(true);
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
        }
        wsRef.current.close();
      } catch {
        // ignore close errors
      }
      wsRef.current = null;
    }
    setWsState('disconnected');
    setPeers([]);
    setMyPeerId(null);
    myPeerIdRef.current = null;
  }, [cleanupCall]);

  // Listen to global Panic Wipe event
  useEffect(() => {
    const handlePanic = () => {
      disconnectRoom();
      setMessages([]);
      seenIdsRef.current.clear();
      setDraft('');
      setStatusNotice('Wykonano Panic Wipe — wyczyszczono wiadomości, klucze i strumienie P2P.');
    };
    window.addEventListener('gd-panic-wipe', handlePanic);
    return () => {
      window.removeEventListener('gd-panic-wipe', handlePanic);
      disconnectRoom();
    };
  }, [disconnectRoom]);

  const createPeerConnection = useCallback(
    (targetPeerId: string | null) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;
      remotePeerIdRef.current = targetPeerId;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStream) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'rtc:ice',
            targetPeerId: remotePeerIdRef.current || undefined,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          setCallState('connected');
          setStatusNotice('Połączenie P2P aktywne (DTLS-SRTP · strumień nierejestrowany).');
        } else if (st === 'failed' || st === 'disconnected' || st === 'closed') {
          cleanupCall(false);
          setStatusNotice('Połączenie wideo/głosowe zostało zakończone i wyczyszczone.');
        }
      };

      return pc;
    },
    [cleanupCall, sendWs],
  );

  const connectRoom = useCallback(() => {
    const cleanRoom = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,48}$/.test(cleanRoom)) {
      setStatusNotice('Kod pokoju musi zawierać 3–48 znaków (litery, cyfry, - lub _).');
      return;
    }
    if (passphrase.trim().length < 6) {
      setStatusNotice('Wpisz hasło szyfrujące pokoju (min. 6 znaków) dla klucza AES-256-GCM.');
      return;
    }
    onRoomCodeChange?.(cleanRoom);
    disconnectRoom();
    setWsState('connecting');
    setStatusNotice(null);

    const ws = new WebSocket(buildWsUrl('/ws/ghost-comms'));
    wsRef.current = ws;

    ws.onopen = () => {
      setWsState('connected');
      ws.send(
        JSON.stringify({
          type: 'room:join',
          roomId: cleanRoom,
          role,
          alias: alias.trim() || (role === 'courier' ? 'Kierowca GD' : 'Klient GD'),
        }),
      );
    };

    ws.onmessage = async (event) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(data.type || '');

      if (type === 'room:joined') {
        const pid = String(data.peerId || '');
        setMyPeerId(pid);
        myPeerIdRef.current = pid;
        setStatusNotice(`Połączono z pokojem ${cleanRoom}. Zero zapisu na serwerze.`);
        return;
      }

      if (type === 'room:presence') {
        const list = Array.isArray(data.peers) ? (data.peers as PeerInfo[]) : [];
        setPeers(list);
        return;
      }

      if (type === 'error') {
        setStatusNotice(String(data.message || 'Błąd komunikacji WebSocket.'));
        return;
      }

      if (type === 'room:purge') {
        setMessages([]);
        seenIdsRef.current.clear();
        setStatusNotice(`Wiadomości spalone dla obu stron przez ${String(data.byAlias || 'uczestnika')}.`);
        return;
      }

      if (type === 'chat:encrypted') {
        const msgId = String(data.msgId || '');
        if (!msgId || seenIdsRef.current.has(msgId)) return;
        seenIdsRef.current.add(msgId);

        const iv = String(data.iv || '');
        const ciphertext = String(data.ciphertext || '');
        const msgBurn = typeof data.burnSeconds === 'number' ? data.burnSeconds : 0;
        const ts = typeof data.ts === 'number' ? data.ts : Date.now();
        const senderPeerId = String(data.senderPeerId || '');
        const senderRole = data.senderRole === 'courier' ? 'courier' : 'client';
        const senderAlias = String(data.senderAlias || 'Uczestnik');

        const key = aesKeyRef.current;
        const plaintext = key ? await decryptMessageAesGcm(key, iv, ciphertext) : null;

        setMessages((prev) => [
          ...prev,
          {
            msgId,
            senderPeerId,
            senderRole,
            senderAlias,
            plaintext,
            iv,
            ciphertext,
            burnSeconds: msgBurn,
            expiresAt: msgBurn > 0 ? ts + msgBurn * 1000 : null,
            ts,
            isOwn: senderPeerId === myPeerIdRef.current,
          },
        ]);
        return;
      }

      if (type === 'rtc:offer') {
        const sdp = data.sdp as RTCSessionDescriptionInit | undefined;
        if (!sdp?.type || !sdp?.sdp) return;
        setIncomingOffer({
          fromPeerId: String(data.fromPeerId || ''),
          fromAlias: String(data.fromAlias || 'Uczestnik'),
          fromRole: data.fromRole === 'courier' ? 'courier' : 'client',
          sdp,
          videoEnabled: Boolean(data.videoEnabled),
        });
        setCallState('ringing');
        return;
      }

      if (type === 'rtc:answer') {
        const pc = pcRef.current;
        const sdp = data.sdp as RTCSessionDescriptionInit | undefined;
        if (!pc || !sdp?.type || !sdp?.sdp) return;
        remotePeerIdRef.current = String(data.fromPeerId || '');
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        for (const c of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        pendingIceRef.current = [];
        return;
      }

      if (type === 'rtc:ice') {
        const candidate = data.candidate as RTCIceCandidateInit | undefined;
        if (!candidate?.candidate) return;
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(candidate);
        }
        return;
      }

      if (type === 'rtc:hangup') {
        cleanupCall(false);
        setStatusNotice('Druga strona zakończyła połączenie P2P.');
      }
    };

    ws.onclose = () => {
      setWsState('disconnected');
      setPeers([]);
    };

    ws.onerror = () => {
      setStatusNotice('Nie udało się nawiązać połączenia WebSocket (/ws/ghost-comms).');
    };
  }, [alias, cleanupCall, disconnectRoom, onRoomCodeChange, passphrase, role, roomCode]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || wsState !== 'connected') return;
    if (!aesKeyRef.current) {
      setStatusNotice('Brak aktywnego klucza AES-256-GCM — sprawdź hasło pokoju.');
      return;
    }
    const { iv, ciphertext } = await encryptMessageAesGcm(aesKeyRef.current, clean.slice(0, 2000));
    const msgId = `m-${Date.now()}-${randomHex(4)}`;
    sendWs({
      type: 'chat:encrypted',
      msgId,
      iv,
      ciphertext,
      burnSeconds,
    });
    setDraft('');
  };

  const handleMutualPurge = () => {
    if (wsState === 'connected') {
      sendWs({ type: 'room:purge' });
    } else {
      setMessages([]);
      seenIdsRef.current.clear();
    }
  };

  const startCall = async (withVideo: boolean) => {
    setMediaError(null);
    if (wsState !== 'connected') {
      setMediaError('Najpierw połącz się z pokojem trasy.');
      return;
    }
    const otherPeer = peers.find((p) => p.peerId !== myPeerId);
    if (!otherPeer) {
      setMediaError(
        'Brak drugiego uczestnika w pokoju. Otwórz aplikację w drugiej karcie z tym samym kodem pokoju (jako Kurier / Kierowca), aby przetestować połączenie P2P.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCallVideoMode(withVideo);
      setCamOff(!withVideo);
      setMicMuted(false);
      setCallState('calling');

      const pc = createPeerConnection(otherPeer.peerId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendWs({
        type: 'rtc:offer',
        targetPeerId: otherPeer.peerId,
        videoEnabled: withVideo,
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err) {
      cleanupCall(false);
      const msg = err instanceof Error ? err.message : String(err);
      setMediaError(
        msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')
          ? 'Brak zgody na dostęp do kamery/mikrofonu w przeglądarce.'
          : 'Nie wykryto kamery lub mikrofonu w tym urządzeniu.',
      );
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingOffer) return;
    setMediaError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: incomingOffer.videoEnabled ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCallVideoMode(incomingOffer.videoEnabled);
      setCamOff(!incomingOffer.videoEnabled);
      setMicMuted(false);

      const pc = createPeerConnection(incomingOffer.fromPeerId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer.sdp));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendWs({
        type: 'rtc:answer',
        targetPeerId: incomingOffer.fromPeerId,
        videoEnabled: incomingOffer.videoEnabled,
        sdp: { type: answer.type, sdp: answer.sdp },
      });
      setIncomingOffer(null);
      setCallState('connected');
    } catch {
      cleanupCall(true);
      setMediaError('Nie udało się uruchomić mikrofonu lub kamery do odebrania połączenia.');
    }
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  };

  const toggleCam = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const copyInviteDetails = async () => {
    const text = `Ghost Drive — szyfrowany kanał trasy\nPokój: ${roomCode.trim().toUpperCase()}\nHasło E2EE: ${passphrase}\nOdcisk klucza: ${keyFingerprint}\nURL: ${window.location.origin}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setStatusNotice('Nie udało się skopiować — przepisz kod pokoju i hasło ręcznie.');
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const otherPeersCount = peers.filter((p) => p.peerId !== myPeerId).length;

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">
            03. Łączność dyskretna · Zero-Retention
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Komunikator E2EE i nierejestrowany Video Chat
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Bezpośrednia łączność klient ↔ kierowca / kurier szyfrowana w przeglądarce algorytmem
            AES-256-GCM oraz rozmowy wideo P2P (WebRTC DTLS-SRTP) bez jakiegokolwiek nagrywania lub
            zapisu w bazie danych.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {onOpenLiveMap && (
            <button
              type="button"
              onClick={() => onOpenLiveMap(roomCode.trim().toUpperCase())}
              className="px-4 py-2 text-xs border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] whitespace-nowrap cursor-pointer"
            >
              Otwórz ten pokój na mapie
            </button>
          )}
          <button
            type="button"
            onClick={copyInviteDetails}
            className="px-4 py-2 text-xs border border-[#C6A86B]/50 text-[#C6A86B] hover:bg-[#C6A86B]/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedInvite ? 'Skopiowano zaproszenie' : 'Kopiuj kod pokoju'}
          </button>
        </div>
      </div>

      {/* Technical Security Notice Strip (flat unboxed typography + hairline borders) */}
      <div className="border-y border-white/[0.08] py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9B9CA3]">
        <span className="inline-flex items-center gap-2 text-[#F4F1EA]">
          <Shield className="w-3.5 h-3.5 text-[#C6A86B]" />
          AES-256-GCM (PBKDF2 150k SHA-256) · WebRTC P2P bez nagrywania · Brak historii na serwerze
        </span>
        <span className="font-mono tabular-nums text-[#C6A86B]">
          Odcisk klucza: {keyFingerprint || '—'}
        </span>
      </div>

      {/* Room & Key Setup Bar */}
      <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <label className="md:col-span-3 space-y-1.5 block">
            <span className="text-xs text-[#9B9CA3]">Kod pokoju trasy</span>
            <div className="flex">
              <input
                type="text"
                maxLength={48}
                value={roomCode}
                disabled={wsState === 'connected'}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                disabled={wsState === 'connected'}
                onClick={() => setRoomCode(generateRoomCode())}
                title="Wygeneruj losowy kod pokoju"
                className="px-2.5 border border-l-0 border-white/10 bg-[#0A0B0D] text-[#9B9CA3] hover:text-[#C6A86B] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </label>

          <label className="md:col-span-3 space-y-1.5 block">
            <span className="text-xs text-[#9B9CA3]">Wspólne hasło E2EE (nie opuszcza przeglądarki)</span>
            <div className="flex">
              <input
                type={showPassphrase ? 'text' : 'password'}
                maxLength={80}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((v) => !v)}
                className="px-2.5 border border-l-0 border-white/10 bg-[#0A0B0D] text-[#9B9CA3] hover:text-[#F4F1EA] cursor-pointer"
                aria-label={showPassphrase ? 'Ukryj hasło' : 'Pokaż hasło'}
              >
                {showPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setPassphrase(generateRoomPassphrase())}
                title="Wygeneruj losowe hasło"
                className="px-2.5 border border-l-0 border-white/10 bg-[#0A0B0D] text-[#9B9CA3] hover:text-[#C6A86B] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            </div>
          </label>

          <div className="md:col-span-2 space-y-1.5">
            <span className="text-xs text-[#9B9CA3] block">Twoja rola</span>
            <div className="grid grid-cols-2 border border-white/10 bg-[#0A0B0D]">
              <button
                type="button"
                disabled={wsState === 'connected'}
                onClick={() => setRole('client')}
                className={`py-2 text-xs font-medium cursor-pointer disabled:opacity-60 ${
                  role === 'client' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3]'
                }`}
              >
                Klient
              </button>
              <button
                type="button"
                disabled={wsState === 'connected'}
                onClick={() => setRole('courier')}
                className={`py-2 text-xs font-medium cursor-pointer disabled:opacity-60 ${
                  role === 'courier' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3]'
                }`}
              >
                Kurier
              </button>
            </div>
          </div>

          <label className="md:col-span-2 space-y-1.5 block">
            <span className="text-xs text-[#9B9CA3]">Pseudonim w pokoju</span>
            <input
              type="text"
              maxLength={40}
              value={alias}
              disabled={wsState === 'connected'}
              onChange={(e) => setAlias(e.target.value)}
              className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none disabled:opacity-60"
            />
          </label>

          <div className="md:col-span-2">
            {wsState === 'connected' ? (
              <button
                type="button"
                onClick={disconnectRoom}
                className="w-full py-2 px-3 text-xs font-semibold border border-[#F87171]/50 text-[#F87171] hover:bg-[#F87171]/10 cursor-pointer"
              >
                Rozłącz pokój
              </button>
            ) : (
              <button
                type="button"
                onClick={connectRoom}
                disabled={wsState === 'connecting'}
                className="w-full py-2 px-3 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-50 cursor-pointer"
              >
                {wsState === 'connecting' ? 'Łączenie...' : 'Połącz kanał E2EE'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.06] text-xs text-[#9B9CA3]">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsState === 'connected'
                    ? 'bg-[#34D399]'
                    : wsState === 'connecting'
                      ? 'bg-[#FBBF24]'
                      : 'bg-[#6F727A]'
                }`}
              />
              {wsState === 'connected'
                ? `Połączono · ${roomCode}`
                : wsState === 'connecting'
                  ? 'Łączenie z przekaźnikiem...'
                  : 'Kanał rozłączony'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Users className="w-3.5 h-3.5 text-[#C6A86B]" />
              {peers.length} w pokoju
              {peers.length > 0 && (
                <span className="text-[#6F727A] font-sans">
                  ({peers.map((p) => `${p.alias} · ${p.role === 'courier' ? 'Kurier' : 'Klient'}`).join(', ')})
                </span>
              )}
            </span>
          </div>
          <p className="text-[11px] text-[#6F727A]">
            Test na żywo: otwórz tę samą stronę w drugiej karcie z kodem{' '}
            <span className="font-mono text-[#9B9CA3]">{roomCode}</span> i rolą{' '}
            {role === 'client' ? 'Kurier' : 'Klient'}.
          </p>
        </div>
      </div>

      {statusNotice && (
        <div className="p-3.5 border border-[#C6A86B]/35 bg-[#13161B] text-xs text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-[#C6A86B] hover:underline cursor-pointer shrink-0"
          >
            Zamknij
          </button>
        </div>
      )}

      {/* Main Split: Encrypted Messenger (7 cols) + Non-Recorded Video Chat P2P (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Encrypted Messenger */}
        <section className="lg:col-span-7 border border-white/[0.08] bg-[#13161B] flex flex-col min-h-[540px]">
          <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#0E1014]">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#C6A86B]" />
              <div>
                <h2 className="text-sm font-semibold text-[#F4F1EA]">
                  Szyfrowany czat klient ↔ kurier
                </h2>
                <p className="text-[11px] text-[#6F727A]">
                  Treść szyfrowana przed wysłaniem · przekaźnik widzi wyłącznie szyfrogram
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInspectCipher((v) => !v)}
                className={`px-2.5 py-1 text-[11px] border cursor-pointer ${
                  inspectCipher
                    ? 'border-[#C6A86B] text-[#C6A86B]'
                    : 'border-white/10 text-[#9B9CA3] hover:text-[#F4F1EA]'
                }`}
              >
                {inspectCipher ? 'Ukryj szyfrogram' : 'Podgląd AES-GCM'}
              </button>
              <button
                type="button"
                onClick={handleMutualPurge}
                className="px-2.5 py-1 text-[11px] border border-[#F87171]/40 text-[#F87171] hover:bg-[#F87171]/10 inline-flex items-center gap-1 cursor-pointer"
                title="Usuwa wiadomości u obu uczestników pokoju"
              >
                <Flame className="w-3 h-3" />
                Spal czat
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[380px]">
            {messages.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-2 text-[#6F727A]">
                <Lock className="w-6 h-6 text-[#C6A86B]/50" />
                <p className="text-sm text-[#9B9CA3]">
                  {wsState === 'connected'
                    ? 'Kanał E2EE gotowy. Brak zapisanych wiadomości.'
                    : 'Kliknij „Połącz kanał E2EE”, aby rozpocząć dyskretną komunikację.'}
                </p>
                <p className="text-xs max-w-sm">
                  Po zamknięciu karty lub upływie czasu samozniszczenia wszystkie wiadomości znikają
                  bezpowrotnie z pamięci RAM.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const remainSec =
                  m.expiresAt !== null ? Math.max(0, Math.ceil((m.expiresAt - nowTick) / 1000)) : null;
                return (
                  <div
                    key={m.msgId}
                    className={`flex flex-col ${m.isOwn ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] p-3.5 border space-y-1.5 ${
                        m.isOwn
                          ? 'bg-[#181C23] border-[#C6A86B]/40'
                          : 'bg-[#0A0B0D] border-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 text-[11px] text-[#9B9CA3]">
                        <span>
                          <span className="text-[#F4F1EA] font-medium">{m.senderAlias}</span> ·{' '}
                          {m.senderRole === 'courier' ? 'Kurier' : 'Klient'}
                        </span>
                        <span className="font-mono tabular-nums text-[#6F727A]">
                          {new Date(m.ts).toLocaleTimeString('pl-PL', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                          {remainSec !== null && ` · 🔥 ${remainSec}s`}
                        </span>
                      </div>

                      {m.plaintext !== null ? (
                        <p className="text-sm text-[#F4F1EA] whitespace-pre-wrap break-words leading-relaxed">
                          {m.plaintext}
                        </p>
                      ) : (
                        <p className="text-xs text-[#F87171]">
                          Nie można odszyfrować — niezgodne hasło E2EE po stronie odbiorcy.
                        </p>
                      )}

                      {inspectCipher && (
                        <div className="pt-2 border-t border-white/[0.06] font-mono text-[10px] text-[#6F727A] break-all">
                          iv={m.iv.slice(0, 20)} · ct={m.ciphertext.slice(0, 68)}
                          {m.ciphertext.length > 68 ? '…' : ''}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSendMessage}
            className="p-4 border-t border-white/[0.08] bg-[#0E1014] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9B9CA3]">
              <span>Samozniszczenie wiadomości:</span>
              <div className="flex items-center gap-1">
                {BURN_OPTIONS.map((opt) => (
                  <button
                    key={opt.seconds}
                    type="button"
                    onClick={() => setBurnSeconds(opt.seconds)}
                    className={`px-2 py-1 border text-[11px] cursor-pointer ${
                      burnSeconds === opt.seconds
                        ? 'border-[#C6A86B] text-[#C6A86B] bg-[#181C23]'
                        : 'border-white/10 text-[#9B9CA3] hover:text-[#F4F1EA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={2000}
                value={draft}
                disabled={wsState !== 'connected'}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  wsState === 'connected'
                    ? 'Napisz zaszyfrowaną wiadomość (np. kod bramy, zmiana punktu odbioru)...'
                    : 'Połącz pokój powyżej, aby wysyłać wiadomości E2EE'
                }
                className="flex-1 px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={wsState !== 'connected' || !draft.trim()}
                className="px-4 py-2.5 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Wyślij
              </button>
            </div>
          </form>
        </section>

        {/* Non-Recorded WebRTC P2P Video / Audio Chat */}
        <section className="lg:col-span-5 border border-white/[0.08] bg-[#13161B] flex flex-col min-h-[540px]">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0E1014]">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-[#C6A86B]" />
              <div>
                <h2 className="text-sm font-semibold text-[#F4F1EA]">
                  Video Chat P2P (nierejestrowany)
                </h2>
                <p className="text-[11px] text-[#6F727A]">
                  WebRTC DTLS-SRTP · brak bufora i nagrywania w chmurze
                </p>
              </div>
            </div>
            {callState === 'connected' && (
              <span className="font-mono text-xs text-[#34D399] tabular-nums">
                {formatDuration(callDurationSec)}
              </span>
            )}
          </div>

          <div className="flex-1 p-5 flex flex-col justify-between gap-4">
            {/* Incoming Call Prompt */}
            {callState === 'ringing' && incomingOffer && (
              <div className="p-4 border border-[#C6A86B] bg-[#181C23] space-y-3">
                <p className="text-xs text-[#C6A86B]">Połączenie przychodzące P2P</p>
                <p className="text-sm font-semibold text-[#F4F1EA]">
                  {incomingOffer.fromAlias} (
                  {incomingOffer.fromRole === 'courier' ? 'Kurier / Kierowca' : 'Klient VIP'}) ·{' '}
                  {incomingOffer.videoEnabled ? 'Wideo + Głos' : 'Tylko głos'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void acceptIncomingCall()}
                    className="flex-1 py-2 px-3 bg-[#34D399] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                  >
                    Odbierz bez nagrywania
                  </button>
                  <button
                    type="button"
                    onClick={() => cleanupCall(true)}
                    className="px-3 py-2 border border-[#F87171]/50 text-[#F87171] text-xs cursor-pointer"
                  >
                    Odrzuć
                  </button>
                </div>
              </div>
            )}

            {/* Video Stage */}
            <div className="relative flex-1 min-h-[260px] bg-[#07080A] border border-white/[0.08] overflow-hidden flex items-center justify-center">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`w-full h-full object-cover ${
                  callState === 'connected' && callVideoMode ? 'block' : 'hidden'
                }`}
              />

              {!(callState === 'connected' && callVideoMode) && (
                <div className="p-6 text-center space-y-2">
                  <VideoOff className="w-8 h-8 text-[#6F727A] mx-auto" />
                  <p className="text-sm text-[#F4F1EA]">
                    {callState === 'calling'
                      ? 'Zestawianie szyfrowanego tunelu P2P...'
                      : callState === 'connected'
                        ? 'Aktywna rozmowa głosowa (bez obrazu)'
                        : 'Kamera wyłączona · Zero zapisu'}
                  </p>
                  <p className="text-xs text-[#6F727A] max-w-xs mx-auto">
                    {wsState !== 'connected'
                      ? 'Dołącz do pokoju trasy, aby zadzwonić do kierowcy lub klienta.'
                      : otherPeersCount > 0
                        ? `W pokoju dostępny jest rozmówca (${otherPeersCount}).`
                        : 'Oczekiwanie na drugą stronę w pokoju trasy.'}
                  </p>
                </div>
              )}

              {/* Local self-view PiP */}
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`absolute bottom-3 right-3 w-28 aspect-[4/3] object-cover border border-[#C6A86B]/60 bg-[#0A0B0D] ${
                  callState !== 'idle' && !camOff ? 'block' : 'hidden'
                }`}
              />

              <div className="absolute top-2.5 left-2.5 px-2 py-1 bg-black/75 border border-white/10 text-[10px] font-mono text-[#9B9CA3]">
                REC: ZABLOKOWANE · P2P
              </div>
            </div>

            {mediaError && (
              <p className="text-xs text-[#F87171] border border-[#F87171]/30 bg-[#0A0B0D] p-3">
                {mediaError}
              </p>
            )}

            {/* Call Controls */}
            {callState === 'idle' ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={wsState !== 'connected'}
                  onClick={() => void startCall(true)}
                  className="py-2.5 px-3 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Rozmowa wideo
                </button>
                <button
                  type="button"
                  disabled={wsState !== 'connected'}
                  onClick={() => void startCall(false)}
                  className="py-2.5 px-3 border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-40 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  Tylko głos
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`py-2.5 px-2 border text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    micMuted
                      ? 'border-[#FBBF24] text-[#FBBF24] bg-[#181C23]'
                      : 'border-white/15 text-[#F4F1EA]'
                  }`}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {micMuted ? 'Wyciszony' : 'Mikrofon'}
                </button>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`py-2.5 px-2 border text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    camOff
                      ? 'border-[#FBBF24] text-[#FBBF24] bg-[#181C23]'
                      : 'border-white/15 text-[#F4F1EA]'
                  }`}
                >
                  {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  {camOff ? 'Bez wideo' : 'Kamera'}
                </button>
                <button
                  type="button"
                  onClick={() => cleanupCall(true)}
                  className="py-2.5 px-2 bg-[#F87171] text-[#0A0B0D] font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  Rozłącz
                </button>
              </div>
            )}

            <p className="text-[11px] text-[#6F727A] leading-relaxed">
              Strumień audio/wideo przesyłany jest bezpośrednio między urządzeniami bez udziału
              rejestratora. Zakończenie rozmowy natychmiast zwalnia kamerę, mikrofon i pamięć sesji.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
