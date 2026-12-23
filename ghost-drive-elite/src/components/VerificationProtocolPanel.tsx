import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCheck2,
  Lock,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { CATEGORY_LABELS, PROOF_TYPE_LABELS } from '../data/catalog';
import {
  AssetAuthenticityProof,
  AssetCategory,
  MarketplaceAsset,
  ProofType,
  VerificationAuditLog,
} from '../types';
import {
  BLUEPRINT_LIMITS,
  computeFileSha256,
  formatBytes,
  formatTimestamp,
  generateReceiptCode,
  sanitizeText,
  shortHash,
} from '../utils/cryptoAndValidation';

interface VerificationProtocolPanelProps {
  ownerAssets: MarketplaceAsset[];
  allAssets: MarketplaceAsset[];
  proofs: AssetAuthenticityProof[];
  auditLogs: VerificationAuditLog[];
  preselectedAssetId?: string | null;
  isSignedIn: boolean;
  isVerifiedOwner: boolean;
  isAdmin: boolean;
  currentUserName: string;
  onRequireAuth: () => void;
  onSubmitProof: (payload: {
    mode: 'existing' | 'register_new';
    existingAsset?: MarketplaceAsset;
    newAsset?: {
      title: string;
      category: AssetCategory;
      serialOrRef: string;
      location: string;
      year: number;
      priceEur: number;
      subtitle: string;
      description: string;
    };
    proofType: ProofType;
    serialNumber: string;
    issuingAuthority: string;
    issueDate: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    vaultUri: string;
    receiptCode: string;
  }) => Promise<void>;
  onRecordIntegrityCheck: (payload: {
    proofId: string;
    assetId: string;
    sha256Hash: string;
    matched: boolean;
    note: string;
  }) => Promise<void>;
}

const AUDIT_ACTION_LABELS: Record<VerificationAuditLog['action'], { text: string; cls: string }> = {
  proof_submitted: { text: 'Złożono dowód SHA-256', cls: 'text-[#FBBF24]' },
  hash_verified_ok: { text: 'Zgodność integralności', cls: 'text-[#34D399]' },
  hash_mismatch: { text: 'Niezgodność pliku', cls: 'text-[#F87171]' },
  approved: { text: 'Pieczęć audytora (Zweryfikowano)', cls: 'text-[#34D399]' },
  rejected: { text: 'Odrzucono w audycie', cls: 'text-[#F87171]' },
};

export function VerificationProtocolPanel({
  ownerAssets,
  proofs,
  auditLogs,
  preselectedAssetId,
  isSignedIn,
  isVerifiedOwner,
  isAdmin,
  onRequireAuth,
  onSubmitProof,
  onRecordIntegrityCheck,
}: VerificationProtocolPanelProps) {
  const [subMode, setSubMode] = useState<'upload' | 'verify' | 'ledger'>('upload');

  // Upload proof form state
  const [linkMode, setLinkMode] = useState<'existing' | 'register_new'>(
    ownerAssets.length > 0 ? 'existing' : 'register_new',
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string>(
    preselectedAssetId && ownerAssets.some((a) => a.id === preselectedAssetId)
      ? preselectedAssetId
      : ownerAssets[0]?.id ?? '',
  );

  // Quick-register new asset fields when owner registers asset + proof atomically
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<AssetCategory>('watch');
  const [newLocation, setNewLocation] = useState('Genewa / Warszawa');
  const [newYear, setNewYear] = useState(2025);
  const [newPriceEur, setNewPriceEur] = useState(145000);

  // Proof dossier fields
  const [proofType, setProofType] = useState<ProofType>('archive_extract');
  const [serialNumber, setSerialNumber] = useState('');
  const [issuingAuthority, setIssuingAuthority] = useState('');
  const [issueDate, setIssueDate] = useState('2026-11-20');
  const [vaultUri, setVaultUri] = useState('');
  const [computedFile, setComputedFile] = useState<{
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
  } | null>(null);
  const [hashing, setHashing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Live SHA-256 integrity verifier state
  const [verifySearch, setVerifySearch] = useState('');
  const [verifyTargetProofId, setVerifyTargetProofId] = useState<string>('');
  const [verifyResult, setVerifyResult] = useState<{
    fileName: string;
    computedHash: string;
    matchedProof: AssetAuthenticityProof | null;
    checkedAgainstTitle?: string;
    status: 'match' | 'mismatch';
  } | null>(null);
  const [verifyingFile, setVerifyingFile] = useState(false);
  const verifyInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const selectedOwnerAsset = useMemo(
    () => ownerAssets.find((a) => a.id === selectedAssetId) ?? ownerAssets[0],
    [ownerAssets, selectedAssetId],
  );

  const filteredProofs = useMemo(() => {
    const q = verifySearch.trim().toLowerCase();
    if (!q) return proofs;
    return proofs.filter(
      (p) =>
        p.assetTitle.toLowerCase().includes(q) ||
        p.serialNumber.toLowerCase().includes(q) ||
        p.sha256Hash.toLowerCase().includes(q) ||
        p.receiptCode.toLowerCase().includes(q) ||
        p.issuingAuthority.toLowerCase().includes(q),
    );
  }, [proofs, verifySearch]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedHash(text);
      setTimeout(() => setCopiedHash(null), 1800);
    } catch {
      // Clipboard fallback ignored in restricted iframe
    }
  };

  const handleProofFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setHashing(true);
    setUploadNotice(null);
    try {
      const sha256Hash = await computeFileSha256(file);
      setComputedFile({
        fileName: sanitizeText(file.name, BLUEPRINT_LIMITS.maxFileName) || 'document.bin',
        mimeType: sanitizeText(file.type || 'application/octet-stream', 80),
        fileSizeBytes: Math.max(1, file.size),
        sha256Hash,
      });
    } catch {
      setUploadNotice({ ok: false, text: 'Nie udało się obliczyć skrótu SHA-256 pliku.' });
    } finally {
      setHashing(false);
    }
  };

  const downloadSampleCertificate = () => {
    const serial = serialNumber.trim() || 'REF-5270R-2026-DEMO';
    const title = newTitle.trim() || selectedOwnerAsset?.title || 'Chronographe Perpétuel Rose Gold';
    const content = [
      'GHOST DRIVE — PROOF OF AUTHENTICITY CERTIFICATE (SAMPLE)',
      'Holding MTC / MicroTechCorp · Autonomous Provenance Vault',
      '--------------------------------------------------------',
      `Asset: ${title}`,
      `Serial / VIN / Reference: ${serial}`,
      `Issuing Authority: ${issuingAuthority.trim() || 'Manufacture Horlogère Genève'}`,
      `Issue Date: ${issueDate}`,
      'Notice: Modify even a single character in this file to test SHA-256 tamper detection.',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghost_drive_cert_${serial.replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSubmitProofForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!computedFile || !BLUEPRINT_LIMITS.sha256Pattern.test(computedFile.sha256Hash)) {
      setUploadNotice({ ok: false, text: 'Wgraj plik dokumentu, aby wygenerować kryptograficzny skrót SHA-256.' });
      return;
    }
    const cleanVault = vaultUri.trim();
    if (cleanVault && !BLUEPRINT_LIMITS.httpsPattern.test(cleanVault)) {
      setUploadNotice({ ok: false, text: 'Opcjonalny link do sejfu dokumentów musi zaczynać się od https://.' });
      return;
    }

    const activeMode = ownerAssets.length > 0 ? linkMode : 'register_new';
    const cleanSerial = sanitizeText(serialNumber, BLUEPRINT_LIMITS.maxSerial);
    const cleanAuth = sanitizeText(issuingAuthority, BLUEPRINT_LIMITS.maxAuthority);
    if (cleanSerial.length < 2 || cleanAuth.length < 2) {
      setUploadNotice({ ok: false, text: 'Wypełnij numer seryjny / VIN oraz instytucję wystawiającą.' });
      return;
    }

    setSubmitting(true);
    setUploadNotice(null);
    try {
      const receiptCode = generateReceiptCode('GD-POA');
      await onSubmitProof({
        mode: activeMode,
        existingAsset: activeMode === 'existing' ? selectedOwnerAsset : undefined,
        newAsset:
          activeMode === 'register_new'
            ? {
                title: sanitizeText(newTitle, BLUEPRINT_LIMITS.maxTitle),
                category: newCategory,
                serialOrRef: cleanSerial,
                location: sanitizeText(newLocation, BLUEPRINT_LIMITS.maxLocation),
                year: Math.max(1800, Math.min(2035, Number(newYear) || 2025)),
                priceEur: Math.max(1, Number(newPriceEur) || 10000),
                subtitle: `${CATEGORY_LABELS[newCategory] ?? newCategory} · Dowód SHA-256: ${receiptCode}`,
                description: `Aktywo zarejestrowane z kryptograficznym dowodem autentyczności (${PROOF_TYPE_LABELS[proofType]}), wystawionym przez ${cleanAuth}.`,
              }
            : undefined,
        proofType,
        serialNumber: cleanSerial,
        issuingAuthority: cleanAuth,
        issueDate,
        fileName: computedFile.fileName,
        mimeType: computedFile.mimeType,
        fileSizeBytes: computedFile.fileSizeBytes,
        sha256Hash: computedFile.sha256Hash,
        vaultUri: sanitizeText(cleanVault, BLUEPRINT_LIMITS.maxVaultUri),
        receiptCode,
      });
      setUploadNotice({
        ok: true,
        text: `Dowód autentyczności ${receiptCode} zapisany z niezmiennym skrótem SHA-256. Przekazano do pieczęci audytora.`,
      });
      setComputedFile(null);
      setSerialNumber('');
      setIssuingAuthority('');
      setVaultUri('');
      setNewTitle('');
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      setSubMode('ledger');
    } catch {
      setUploadNotice({
        ok: false,
        text: 'Nie udało się zapisać dowodu w bazie. Sprawdź poprawność danych i uprawnienia.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyFile = async (file: File | undefined) => {
    if (!file) return;
    setVerifyingFile(true);
    setVerifyResult(null);
    try {
      const computedHash = await computeFileSha256(file);
      const targetProof = verifyTargetProofId
        ? proofs.find((p) => p.id === verifyTargetProofId)
        : undefined;

      const matched = targetProof
        ? targetProof.sha256Hash === computedHash
          ? targetProof
          : null
        : proofs.find((p) => p.sha256Hash === computedHash) ?? null;

      setVerifyResult({
        fileName: file.name,
        computedHash,
        matchedProof: matched,
        checkedAgainstTitle: targetProof?.assetTitle,
        status: matched ? 'match' : 'mismatch',
      });

      if (isSignedIn && (matched || targetProof)) {
        const refProof = matched ?? targetProof!;
        if (!refProof.isShowcase) {
          await onRecordIntegrityCheck({
            proofId: refProof.id,
            assetId: refProof.assetId,
            sha256Hash: computedHash,
            matched: Boolean(matched),
            note: matched
              ? `Zgodna weryfikacja pliku ${file.name.slice(0, 60)} (${refProof.receiptCode}).`
              : `Wykryto niezgodność skrótu SHA-256 podczas sprawdzenia ${file.name.slice(0, 60)}.`,
          });
        }
      }
    } finally {
      setVerifyingFile(false);
      if (verifyInputRef.current) verifyInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8">
      {/* Protocol overview strip */}
      <div className="border border-white/[0.08] bg-[#0E1014] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-xs text-[#C6A86B]">
            <ShieldCheck className="w-4 h-4" />
            <span>Protokół Weryfikacji Autentyczności i Proweniencji · Zero-Knowledge SHA-256</span>
          </div>
          <h2 className="font-serif-display text-2xl sm:text-3xl text-[#F4F1EA]">
            Kryptograficzna integralność dokumentów właściciela
          </h2>
          <p className="text-sm text-[#9B9CA3] leading-relaxed">
            Skrót SHA-256 certyfikatu (wypis z archiwum zegarka, CoC / VIN pojazdu, akt notarialny,
            świadectwo EASA / Lloyd’s) obliczany jest lokalnie w przeglądarce. Surowy dokument
            pozostaje u właściciela, a w bazie zapisywany jest niezmienny odcisk kryptograficzny
            wraz z audytem administratora.
          </p>
        </div>

        <div className="space-y-1.5 text-xs border-t lg:border-t-0 lg:border-l border-white/[0.08] pt-4 lg:pt-0 lg:pl-6 shrink-0">
          <p className="text-[#9B9CA3]">Status konta właściciela</p>
          <p className={isVerifiedOwner ? 'text-[#34D399] font-medium' : 'text-[#FBBF24] font-medium'}>
            {!isSignedIn
              ? 'Niezalogowany (podgląd)'
              : isAdmin
                ? 'Administrator · Audytor Proweniencji'
                : isVerifiedOwner
                  ? 'Zweryfikowany właściciel VIP'
                  : 'Konto standardowe (dowody trafiają do audytu)'}
          </p>
          <p className="font-mono text-[#6F727A] tabular-nums">
            {proofs.filter((p) => p.verificationStatus === 'verified').length} zapieczętowanych dowodów
          </p>
        </div>
      </div>

      {/* Sub-mode tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setSubMode('upload')}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subMode === 'upload' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Prześlij dowód autentyczności
          </button>
          <button
            type="button"
            onClick={() => setSubMode('verify')}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subMode === 'verify' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Zweryfikuj dokument (SHA-256)
          </button>
          <button
            type="button"
            onClick={() => setSubMode('ledger')}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              subMode === 'ledger' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Rejestr i historia audytu ({proofs.length})
          </button>
        </div>

        <button
          type="button"
          onClick={downloadSampleCertificate}
          className="text-xs text-[#C6A86B] hover:text-[#D8BF8A] inline-flex items-center gap-1.5 underline underline-offset-4 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Pobierz wzorcowy certyfikat testowy (.txt)
        </button>
      </div>

      {uploadNotice && (
        <div
          className={`p-4 border bg-[#13161B] text-sm flex items-center justify-between gap-4 ${
            uploadNotice.ok ? 'border-[#34D399]/40 text-[#F4F1EA]' : 'border-[#F87171]/40 text-[#F87171]'
          }`}
        >
          <span>{uploadNotice.text}</span>
          <button
            type="button"
            onClick={() => setUploadNotice(null)}
            className="text-xs text-[#C6A86B] hover:underline cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {/* 1. UPLOAD PROOF */}
      {subMode === 'upload' && (
        <form onSubmit={handleSubmitProofForm} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
            {/* Asset binding choice */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                  1. Powiązanie z aktywem
                </h3>
                {ownerAssets.length > 0 && (
                  <div className="flex items-center gap-1 p-0.5 bg-[#0A0B0D] border border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={() => setLinkMode('existing')}
                      className={`px-2.5 py-1 cursor-pointer ${
                        linkMode === 'existing' ? 'bg-[#181C23] text-[#C6A86B]' : 'text-[#9B9CA3]'
                      }`}
                    >
                      Moje aktywo ({ownerAssets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkMode('register_new')}
                      className={`px-2.5 py-1 cursor-pointer ${
                        linkMode === 'register_new' ? 'bg-[#181C23] text-[#C6A86B]' : 'text-[#9B9CA3]'
                      }`}
                    >
                      Nowe aktywo + dowód
                    </button>
                  </div>
                )}
              </div>

              {ownerAssets.length > 0 && linkMode === 'existing' ? (
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Wybierz swoje aktywo z bazy Firestore</span>
                  <select
                    value={selectedOwnerAsset?.id ?? ''}
                    onChange={(e) => {
                      setSelectedAssetId(e.target.value);
                      const found = ownerAssets.find((a) => a.id === e.target.value);
                      if (found && !serialNumber) setSerialNumber(found.serialOrRef);
                    }}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                  >
                    {ownerAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.serialOrRef})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <label className="sm:col-span-2 space-y-1.5 block">
                    <span className="text-xs text-[#9B9CA3]">
                      Nazwa nowego aktywa (zapis atomowy razem z dowodem)
                    </span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={160}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="np. Patek Philippe Nautilus 5711/1R lub Ferrari 275 GTB"
                      className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs text-[#9B9CA3]">Kategoria aktywa</span>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as AssetCategory)}
                      className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs text-[#9B9CA3]">Wycena / cena ofertowa (EUR)</span>
                    <input
                      type="number"
                      min={1}
                      required
                      value={newPriceEur}
                      onChange={(e) => setNewPriceEur(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs text-[#9B9CA3]">Lokalizacja</span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={newLocation}
                      onChange={(e) => setNewLocation(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1.5 block">
                    <span className="text-xs text-[#9B9CA3]">Rocznik</span>
                    <input
                      type="number"
                      min={1800}
                      max={2035}
                      value={newYear}
                      onChange={(e) => setNewYear(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Proof metadata */}
            <div className="space-y-4 pt-6 border-t border-white/[0.08]">
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                2. Dane certyfikatu i proweniencji
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Typ dokumentu</span>
                  <select
                    value={proofType}
                    onChange={(e) => setProofType(e.target.value as ProofType)}
                    className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                  >
                    {Object.entries(PROOF_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Numer seryjny / VIN / KW / IMO</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="np. SCA664S09PUX82104 lub REF-5270R"
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Wystawca / manufaktura / rejestr</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={issuingAuthority}
                    onChange={(e) => setIssuingAuthority(e.target.value)}
                    placeholder="np. GIA, Geneva Archive, EASA, Notariusz"
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Data wystawienia</span>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                  />
                </label>

                <label className="sm:col-span-2 space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">
                    Opcjonalny link do szyfrowanego sejfu dokumentów (https://)
                  </span>
                  <input
                    type="url"
                    maxLength={300}
                    value={vaultUri}
                    onChange={(e) => setVaultUri(e.target.value)}
                    placeholder="https://vault.example/kancelaria/certyfikat-5270r"
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                  />
                </label>
              </div>
            </div>

            {/* File dropzone for client-side SHA-256 */}
            <div className="space-y-3 pt-6 border-t border-white/[0.08]">
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                3. Plik źródłowy (lokalne hashowanie SHA-256)
              </h3>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleProofFileSelect(e.dataTransfer.files?.[0]);
                }}
                onClick={() => uploadInputRef.current?.click()}
                className="border border-dashed border-white/20 hover:border-[#C6A86B] bg-[#0A0B0D] p-8 text-center space-y-3 cursor-pointer transition-colors"
              >
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.json,.xml"
                  className="hidden"
                  onChange={(e) => void handleProofFileSelect(e.target.files?.[0])}
                />
                <Upload className="w-6 h-6 text-[#C6A86B] mx-auto" />
                <p className="text-sm text-[#F4F1EA]">
                  {hashing
                    ? 'Obliczanie skrótu SHA-256 (Web Crypto API)...'
                    : 'Przeciągnij certyfikat (PDF, JPG, PNG, TXT) lub kliknij, aby wybrać'}
                </p>
                <p className="text-xs text-[#6F727A]">
                  Plik nie opuszcza Twojego urządzenia — do rejestru Firestore trafia wyłącznie
                  64-znakowy skrót kryptograficzny i metadane.
                </p>
              </div>

              {computedFile && (
                <div className="border border-[#34D399]/35 bg-[#0A0B0D] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#34D399] inline-flex items-center gap-1.5 font-medium">
                      <FileCheck2 className="w-4 h-4" />
                      {computedFile.fileName}
                    </span>
                    <span className="font-mono text-[#9B9CA3] tabular-nums">
                      {formatBytes(computedFile.fileSizeBytes)} · {computedFile.mimeType}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <code className="font-mono text-[11px] text-[#F4F1EA] break-all">
                      SHA-256: {computedFile.sha256Hash}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(computedFile.sha256Hash)}
                      className="text-[#C6A86B] hover:text-[#D8BF8A] shrink-0 p-1 cursor-pointer"
                      aria-label="Kopiuj skrót SHA-256"
                    >
                      {copiedHash === computedFile.sha256Hash ? (
                        <Check className="w-4 h-4 text-[#34D399]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right security guarantee card */}
          <aside className="lg:col-span-4 border border-white/[0.08] bg-[#13161B] p-6 space-y-5 lg:sticky lg:top-20">
            <div className="flex items-center gap-2 text-xs text-[#C6A86B]">
              <Lock className="w-4 h-4" />
              <span>Gwarancje reguł bezpieczeństwa</span>
            </div>
            <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
              Niezmienność dowodu
            </h3>
            <ul className="space-y-3 text-xs text-[#9B9CA3] leading-relaxed border-y border-white/[0.08] py-4">
              <li>
                <span className="text-[#F4F1EA] font-medium block">1. Blokada edycji skrótu</span>
                Po zapisaniu pola <span className="font-mono">sha256Hash</span>, numer seryjny i
                wystawca są trwale zablokowane w regułach Firestore.
              </li>
              <li>
                <span className="text-[#F4F1EA] font-medium block">2. Podwójna kontrola (RBAC)</span>
                Właściciel nie może samodzielnie nadać statusu „Zweryfikowano” — pieczęć nakłada
                wyłącznie audytor / administrator.
              </li>
              <li>
                <span className="text-[#F4F1EA] font-medium block">3. Rejestr append-only</span>
                Każde zgłoszenie, sprawdzenie pliku i decyzja trafiają do nieusuwalnego dziennika
                zdarzeń.
              </li>
            </ul>

            <button
              type="submit"
              disabled={submitting || !computedFile}
              className="w-full py-3 px-4 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Pieczętowanie w Firestore...'
                : isSignedIn
                  ? 'Zapisz dowód autentyczności'
                  : 'Zaloguj i zapisz dowód'}
            </button>
          </aside>
        </form>
      )}

      {/* 2. LIVE INTEGRITY VERIFIER */}
      {subMode === 'verify' && (
        <div className="border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h3 className="font-serif-display text-2xl sm:text-3xl text-[#F4F1EA]">
              Weryfikator integralności dokumentu (SHA-256)
            </h3>
            <p className="text-sm text-[#9B9CA3] max-w-2xl">
              Porównaj otrzymany od sprzedającego certyfikat PDF lub obraz z niezmiennym skrótem
              zapisanym w rejestrze Ghost Drive. Zmiana nawet jednego bajtu natychmiast zostanie
              wykryta.
            </p>
          </div>

          <label className="space-y-1.5 block max-w-xl">
            <span className="text-xs text-[#9B9CA3]">
              Zakres porównania (opcjonalnie wskaż konkretny wpis)
            </span>
            <select
              value={verifyTargetProofId}
              onChange={(e) => setVerifyTargetProofId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
            >
              <option value="">Przeszukaj cały rejestr dowodów ({proofs.length})</option>
              {proofs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.receiptCode} · {p.assetTitle} ({p.serialNumber})
                </option>
              ))}
            </select>
          </label>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleVerifyFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => verifyInputRef.current?.click()}
            className="border border-dashed border-white/20 hover:border-[#C6A86B] bg-[#0A0B0D] p-10 text-center space-y-3 cursor-pointer transition-colors"
          >
            <input
              ref={verifyInputRef}
              type="file"
              className="hidden"
              onChange={(e) => void handleVerifyFile(e.target.files?.[0])}
            />
            <ShieldCheck className="w-7 h-7 text-[#C6A86B] mx-auto" />
            <p className="text-sm text-[#F4F1EA]">
              {verifyingFile
                ? 'Weryfikacja kryptograficzna w toku...'
                : 'Upuść dokument do sprawdzenia lub kliknij, aby wybrać plik'}
            </p>
            <p className="text-xs text-[#6F727A]">
              Weryfikacja działa również dla pobranego wyżej pliku testowego po jego przesłaniu do
              rejestru.
            </p>
          </div>

          {verifyResult && (
            <div
              className={`p-6 border bg-[#0A0B0D] space-y-3 ${
                verifyResult.status === 'match'
                  ? 'border-[#34D399]/50'
                  : 'border-[#F87171]/50'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {verifyResult.status === 'match' ? (
                  <>
                    <ShieldCheck className="w-5 h-5 text-[#34D399]" />
                    <span className="text-[#34D399]">
                      Zgodność kryptograficzna 100% — dokument jest oryginalny i nienaruszony
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-5 h-5 text-[#F87171]" />
                    <span className="text-[#F87171]">
                      Brak zgodności — wykryto modyfikację pliku lub dokument nie figuruje w rejestrze
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-[#9B9CA3]">
                Sprawdzony plik: <span className="text-[#F4F1EA]">{verifyResult.fileName}</span>
                {verifyResult.checkedAgainstTitle && ` · Wzorzec: ${verifyResult.checkedAgainstTitle}`}
              </p>
              <p className="font-mono text-[11px] text-[#9B9CA3] break-all">
                Obliczony SHA-256: <span className="text-[#F4F1EA]">{verifyResult.computedHash}</span>
              </p>
              {verifyResult.matchedProof && (
                <div className="pt-3 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-[#6F727A] block">Aktywo</span>
                    <span className="text-[#F4F1EA]">{verifyResult.matchedProof.assetTitle}</span>
                  </div>
                  <div>
                    <span className="text-[#6F727A] block">Numer seryjny / VIN</span>
                    <span className="font-mono text-[#F4F1EA]">
                      {verifyResult.matchedProof.serialNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6F727A] block">Kod pokwitowania / status</span>
                    <span className="font-mono text-[#C6A86B]">
                      {verifyResult.matchedProof.receiptCode}
                    </span>{' '}
                    ·{' '}
                    <span
                      className={
                        verifyResult.matchedProof.verificationStatus === 'verified'
                          ? 'text-[#34D399]'
                          : 'text-[#FBBF24]'
                      }
                    >
                      {verifyResult.matchedProof.verificationStatus === 'verified'
                        ? 'Zatwierdzony przez audytora'
                        : 'Oczekuje na audyt'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. LEDGER & AUDIT TRAIL */}
      {subMode === 'ledger' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                Rejestr dowodów autentyczności ({filteredProofs.length})
              </h3>
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#6F727A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={verifySearch}
                  onChange={(e) => setVerifySearch(e.target.value)}
                  placeholder="Szukaj po SHA-256, VIN, kodzie GD-POA..."
                  className="w-full pl-9 pr-3 py-2 bg-[#13161B] border border-white/[0.08] text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </div>
            </div>

            <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Pokwitowanie</th>
                    <th className="py-3 px-4 font-medium">Aktywo i właściciel</th>
                    <th className="py-3 px-4 font-medium">Numer seryjny / wystawca</th>
                    <th className="py-3 px-4 font-medium">Skrót SHA-256</th>
                    <th className="py-3 px-4 font-medium">Status audytu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredProofs.map((proof) => (
                    <tr key={proof.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-4 font-mono text-[#C6A86B] whitespace-nowrap">
                        {proof.receiptCode}
                        <span className="block text-[10px] text-[#6F727A]">{proof.issueDate}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-[#F4F1EA] font-medium text-sm">{proof.assetTitle}</p>
                        <p className="text-[#9B9CA3]">
                          {proof.ownerDisplayName} · {PROOF_TYPE_LABELS[proof.proofType] ?? proof.proofType}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-[#F4F1EA]">{proof.serialNumber}</p>
                        <p className="text-[#9B9CA3]">{proof.issuingAuthority}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 font-mono text-[#F4F1EA]">
                          <span>{shortHash(proof.sha256Hash)}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(proof.sha256Hash)}
                            className="text-[#9B9CA3] hover:text-[#C6A86B] cursor-pointer"
                            title="Kopiuj pełny skrót SHA-256"
                          >
                            {copiedHash === proof.sha256Hash ? (
                              <Check className="w-3.5 h-3.5 text-[#34D399]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <p className="text-[10px] text-[#6F727A]">
                          {proof.fileName} ({formatBytes(proof.fileSizeBytes)})
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={
                            proof.verificationStatus === 'verified'
                              ? 'text-[#34D399] font-medium'
                              : proof.verificationStatus === 'rejected'
                                ? 'text-[#F87171] font-medium'
                                : 'text-[#FBBF24] font-medium'
                          }
                        >
                          {proof.verificationStatus === 'verified'
                            ? 'Zweryfikowano'
                            : proof.verificationStatus === 'rejected'
                              ? 'Odrzucono'
                              : 'Oczekuje na audyt'}
                        </span>
                        {proof.reviewerNote && (
                          <p className="text-[11px] text-[#9B9CA3] mt-0.5 max-w-xs">
                            {proof.reviewerNote}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Immutable Audit Trail */}
          <div className="space-y-3">
            <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
              Dziennik zdarzeń audytu (niezmienny, append-only)
            </h3>
            <div className="border border-white/[0.08] bg-[#13161B] divide-y divide-white/[0.06]">
              {auditLogs.map((log) => {
                const meta = AUDIT_ACTION_LABELS[log.action] ?? AUDIT_ACTION_LABELS.proof_submitted;
                return (
                  <div
                    key={log.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-medium ${meta.cls}`}>{meta.text}</span>
                        <span className="text-white/20">·</span>
                        <span className="text-[#F4F1EA]">{log.actorName}</span>
                      </div>
                      <p className="text-[#9B9CA3]">{log.note}</p>
                    </div>
                    <div className="font-mono text-[11px] text-[#6F727A] sm:text-right shrink-0 tabular-nums">
                      <p>{shortHash(log.sha256Hash)}</p>
                      <p>{formatTimestamp(log.createdAt)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
