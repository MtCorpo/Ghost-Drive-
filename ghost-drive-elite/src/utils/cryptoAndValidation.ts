// Web Crypto API SHA-256 hashing & Polish NIP checksum validation
// Matches validation patterns declared in firebase-blueprint.json

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  sha256Pattern: /^[a-f0-9]{64}$/,
  nipPattern: /^[0-9]{10}$/,
  receiptPattern: /^[A-Z0-9-]+$/,
  httpsPattern: /^https:\/\/.+/,
  maxTitle: 160,
  maxSubtitle: 200,
  maxDescription: 1200,
  maxNote: 500,
  maxSerial: 80,
  maxAuthority: 140,
  maxLocation: 100,
  maxFileName: 180,
  maxVaultUri: 300,
} as const;

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function normalizeNip(raw: string): string {
  return raw.replace(/[^0-9]/g, '').slice(0, 10);
}

/**
 * Validates Polish 10-digit NIP using official Ministry of Finance weights.
 */
export function validatePolishNip(raw: string): { valid: boolean; normalized: string; message: string } {
  const digits = normalizeNip(raw);
  if (digits.length === 0) {
    return { valid: false, normalized: '', message: 'Wprowadź 10-cyfrowy numer NIP.' };
  }
  if (digits.length !== 10) {
    return { valid: false, normalized: digits, message: `Brakuje ${10 - digits.length} cyfr (wymagane 10).` };
  }
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * weights[i];
  }
  const control = sum % 11;
  if (control === 10 || control !== Number(digits[9])) {
    return {
      valid: false,
      normalized: digits,
      message: 'Nieprawidłowa suma kontrolna NIP — sprawdź poprawność cyfr.',
    };
  }
  return {
    valid: true,
    normalized: digits,
    message: 'Suma kontrolna NIP poprawna (zweryfikowano lokalnie).',
  };
}

/**
 * Computes lowercase 64-char hex SHA-256 digest of a File directly in-browser.
 * Ensures zero raw document binary leakage prior to user verification.
 */
export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Computes deterministic SHA-256 of UTF-8 text (e.g. for sample certificate simulation).
 */
export async function computeTextSha256(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateReceiptCode(prefix = 'GD-POA'): string {
  const now = new Date();
  const yr = now.getFullYear().toString().slice(-2);
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const randomPart = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) =>
    b.toString(16).toUpperCase().padStart(2, '0'),
  ).join('');
  return `${prefix}-${yr}${mo}-${randomPart}`;
}

export function formatCurrencyEur(amount: number): string {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCurrencyPln(amount: number): string {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} godz.`;
  return `${h} godz. ${m} min`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function shortHash(hash?: string): string {
  if (!hash || hash.length < 16) return '—';
  return `${hash.slice(0, 10)}…${hash.slice(-8)}`;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Teraz';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    const d = (value as { toDate: () => Date }).toDate();
    return d.toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

export function calculateEvLease(params: {
  vehiclePricePln: number;
  termMonths: number;
  downPaymentPct: number;
  buyoutPct: number;
  annualKmLimit: number;
}) {
  const { vehiclePricePln, termMonths, downPaymentPct, buyoutPct, annualKmLimit } = params;
  const downPaymentPln = Math.round(vehiclePricePln * (downPaymentPct / 100));
  const residualPln = Math.round(vehiclePricePln * (buyoutPct / 100));
  const financedCapital = Math.max(0, vehiclePricePln - downPaymentPln - residualPln);
  const kmFactor = annualKmLimit > 25000 ? 1 + ((annualKmLimit - 25000) / 100000) * 0.14 : 1;

  // Direct digital EV partner rate (no dealership showroom / bank branch overhead)
  const ghostAnnualRate = 0.044;
  const bankAnnualRate = 0.089;

  const ghostMonthlyInterest = ((vehiclePricePln - downPaymentPln + residualPln) / 2) * (ghostAnnualRate / 12);
  const ghostMonthlyRate = Math.round(((financedCapital / termMonths) + ghostMonthlyInterest) * kmFactor);

  const bankMonthlyInterest = ((vehiclePricePln - downPaymentPln + residualPln) / 2) * (bankAnnualRate / 12);
  const bankShowroomOverhead = Math.round(vehiclePricePln * 0.0009);
  const bankMonthlyRate = Math.round(((financedCapital / termMonths) + bankMonthlyInterest + bankShowroomOverhead) * kmFactor);

  const monthlySavingsPln = Math.max(0, bankMonthlyRate - ghostMonthlyRate);
  const totalSavingsPln = monthlySavingsPln * termMonths;

  // Transparent platform commission / producer margin (2.4% of financed value)
  const platformMarginPln = Math.round((vehiclePricePln - downPaymentPln) * 0.024);

  return {
    downPaymentPln,
    residualPln,
    ghostMonthlyRate,
    bankMonthlyRate,
    monthlySavingsPln,
    totalSavingsPln,
    platformMarginPln,
    ghostAnnualRatePct: (ghostAnnualRate * 100).toFixed(1),
    bankAnnualRatePct: (bankAnnualRate * 100).toFixed(1),
  };
}
