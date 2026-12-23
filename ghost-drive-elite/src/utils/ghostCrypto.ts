// Client-side Web Crypto utilities for Ghost Drive:
// - AES-GCM 256-bit E2EE room messaging (PBKDF2 SHA-256 key derivation)
// - Anonymous ECDSA P-256 Ghost ID held strictly in memory (zero localStorage retention)
// - Password-encrypted JSON vault export for optional user backup
// - Zero-Leak PII masking helpers
// - EIP-1193 (MetaMask/EVM) & Phantom (Solana) wallet detection helpers

export interface GhostIdentityRecord {
  alias: string;
  fingerprint: string;
  publicKeyHex: string;
  createdAt: string;
  keyPair: CryptoKeyPair;
}

export interface Eip1193Provider {
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRabby?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export interface SolanaProvider {
  isPhantom?: boolean;
  publicKey?: { toString(): string };
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }>;
  disconnect?: () => Promise<void>;
  signMessage?: (
    message: Uint8Array,
    display?: 'utf8' | 'hex',
  ) => Promise<{ signature: Uint8Array } | Uint8Array>;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
    solana?: SolanaProvider;
    gm_authFailure?: () => void;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomHex(byteLength = 4): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToHex(buf).toUpperCase();
}

export function generateRoomCode(): string {
  return `GD-TRASA-${randomHex(3)}`;
}

export function generateRoomPassphrase(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  const chars = Array.from(buf, (b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

export async function deriveRoomAesKey(
  passphrase: string,
  roomId: string,
): Promise<{ key: CryptoKey; fingerprint: string }> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey', 'deriveBits'],
  );

  const salt = enc.encode(`ghost-drive-e2ee-v1:${roomId.trim().toUpperCase()}`);
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 150_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

  // Derive a separate public fingerprint (cannot reconstruct AES key)
  const fpMaterial = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`fp:${roomId.trim().toUpperCase()}:${passphrase.trim()}`),
  );
  const fpHex = bytesToHex(new Uint8Array(fpMaterial)).toUpperCase();
  const fingerprint = `${fpHex.slice(0, 4)}·${fpHex.slice(4, 8)}·${fpHex.slice(8, 12)}`;

  return { key, fingerprint };
}

export async function encryptMessageAesGcm(
  key: CryptoKey,
  plaintext: string,
): Promise<{ iv: string; ciphertext: string }> {
  const ivBuffer = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuffer);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptMessageAesGcm(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string,
): Promise<string | null> {
  try {
    const iv = base64ToBytes(ivB64);
    const cipherBytes = base64ToBytes(ciphertextB64);
    const plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
    return new TextDecoder().decode(plainBuffer);
  } catch {
    return null;
  }
}

export async function generateAnonymousGhostIdentity(): Promise<GhostIdentityRecord> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeyHex = bytesToHex(new Uint8Array(spki));
  const hashBuf = await crypto.subtle.digest('SHA-256', spki);
  const hashHex = bytesToHex(new Uint8Array(hashBuf)).toUpperCase();
  const alias = `GD-SHADOW-${hashHex.slice(0, 4)}`;
  const fingerprint = `${hashHex.slice(0, 8)}-${hashHex.slice(8, 16)}-${hashHex.slice(16, 24)}`;

  return {
    alias,
    fingerprint,
    publicKeyHex,
    createdAt: new Date().toISOString(),
    keyPair,
  };
}

export async function exportEncryptedGhostBackup(
  identity: GhostIdentityRecord,
  backupPassphrase: string,
): Promise<string> {
  const jwkPrivate = await crypto.subtle.exportKey('jwk', identity.keyPair.privateKey);
  const payload = JSON.stringify({
    version: 1,
    system: 'Ghost Drive / Holding MTC',
    alias: identity.alias,
    fingerprint: identity.fingerprint,
    createdAt: identity.createdAt,
    privateJwk: jwkPrivate,
  });

  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);

  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(backupPassphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  const wrapKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 200_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const encrypted = await encryptMessageAesGcm(wrapKey, payload);

  return JSON.stringify(
    {
      format: 'GHOST-DRIVE-VAULT-V1',
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256-200000',
      alias: identity.alias,
      fingerprint: identity.fingerprint,
      salt: bytesToBase64(salt),
      iv: encrypted.iv,
      ciphertext: encrypted.ciphertext,
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

export function maskPii(
  value: string,
  enabled: boolean,
  kind: 'email' | 'name' | 'nip' | 'address' = 'name',
): string {
  if (!enabled || !value) return value;
  const trimmed = value.trim();
  if (kind === 'email') {
    const [local, domain] = trimmed.split('@');
    if (!domain) return '•••@•••';
    const prefix = local.slice(0, 2);
    return `${prefix}•••@•••.${domain.split('.').pop() || 'pl'}`;
  }
  if (kind === 'nip') {
    return trimmed.length >= 4 ? `••••••${trimmed.slice(-4)}` : '••••••••••';
  }
  if (kind === 'address') {
    const firstPart = trimmed.split(',')[0] || '';
    return `${firstPart.slice(0, 4)}••• [adres ukryty]`;
  }
  if (trimmed.startsWith('GD-SHADOW-')) return trimmed;
  return `${trimmed.slice(0, 2)}•••••• [NDA]`;
}

export function formatWalletAddress(address: string): string {
  if (!address) return '';
  if (address.length <= 14) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

export function isValidSolanaAddress(address: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim());
}

export function detectInjectedWallets(): {
  hasEvm: boolean;
  evmLabel: string;
  hasSolana: boolean;
  solanaLabel: string;
} {
  if (typeof window === 'undefined') {
    return { hasEvm: false, evmLabel: 'MetaMask / EVM', hasSolana: false, solanaLabel: 'Phantom' };
  }
  const eth = window.ethereum;
  const evmLabel = eth?.isMetaMask
    ? 'MetaMask (EVM)'
    : eth?.isRabby
      ? 'Rabby Wallet (EVM)'
      : eth?.isCoinbaseWallet
        ? 'Coinbase Wallet (EVM)'
        : 'Portfel EVM (EIP-1193)';
  const sol = window.solana;
  const solanaLabel = sol?.isPhantom ? 'Phantom (Solana)' : 'Portfel Solana';
  return {
    hasEvm: Boolean(eth && typeof eth.request === 'function'),
    evmLabel,
    hasSolana: Boolean(sol && typeof sol.connect === 'function'),
    solanaLabel,
  };
}

export function mapEvmChainLabel(chainIdHex: string): string {
  const map: Record<string, string> = {
    '0x1': 'Ethereum Mainnet',
    '0x89': 'Polygon PoS',
    '0xa4b1': 'Arbitrum One',
    '0xa': 'Optimism',
    '0x2105': 'Base',
    '0xaa36a7': 'Sepolia Testnet',
  };
  return map[chainIdHex.toLowerCase()] || `EVM Chain (${chainIdHex})`;
}

export function buildWsUrl(wsPath = '/ws/ghost-comms'): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${wsPath}`;
}

export const EUR_TO_PLN_RATE = 4.28;

export interface CryptoAssetRate {
  symbol: 'USDC' | 'USDT' | 'ETH' | 'BTC' | 'SOL';
  name: string;
  network: string;
  eurPerUnit: number;
  decimals: number;
}

// Orientacyjne kursy referencyjne do kalkulatora rozliczeń VIP (nie stanowią oferty giełdowej)
export const CRYPTO_REFERENCE_RATES: CryptoAssetRate[] = [
  { symbol: 'USDC', name: 'USD Coin', network: 'Ethereum / Base / Arbitrum', eurPerUnit: 0.92, decimals: 2 },
  { symbol: 'USDT', name: 'Tether USD', network: 'Ethereum / Polygon', eurPerUnit: 0.92, decimals: 2 },
  { symbol: 'ETH', name: 'Ethereum', network: 'Ethereum / L2', eurPerUnit: 2980, decimals: 5 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native SegWit', eurPerUnit: 84500, decimals: 6 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', eurPerUnit: 178, decimals: 4 },
];

export function checkIsQuotaError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : JSON.stringify(error ?? '');
  return /OverQuotaMapError|QuotaExceededError|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|\b429\b/i.test(
    msg,
  );
}

export function dispatchGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}
