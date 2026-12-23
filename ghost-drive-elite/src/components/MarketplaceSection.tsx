import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Plus, Search, ShieldCheck, ShoppingBag, X } from 'lucide-react';
import {
  AUTH_STATUS_LABELS,
  CATEGORY_LABELS,
  MOD_STATUS_LABELS,
  PROOF_TYPE_LABELS,
} from '../data/catalog';
import {
  AssetAuthenticityProof,
  AssetBoardType,
  AssetCategory,
  BagItem,
  ImageKey,
  MarketplaceAsset,
  ProofType,
  VerificationAuditLog,
} from '../types';
import { formatCurrencyEur, sanitizeText, shortHash } from '../utils/cryptoAndValidation';
import { LuxuryMedia } from './LuxuryMedia';
import { VerificationProtocolPanel } from './VerificationProtocolPanel';

interface MarketplaceSectionProps {
  assets: MarketplaceAsset[];
  ownerAssets: MarketplaceAsset[];
  proofs: AssetAuthenticityProof[];
  auditLogs: VerificationAuditLog[];
  initialTab?: string;
  isSignedIn: boolean;
  isVerifiedOwner: boolean;
  isAdmin: boolean;
  currentUserName: string;
  onRequireAuth: () => void;
  onAddToBag: (item: Omit<BagItem, 'quantity'>) => void;
  onCreateAsset: (
    payload: Omit<
      MarketplaceAsset,
      'id' | 'ownerId' | 'ownerDisplayName' | 'moderationStatus' | 'authenticityStatus' | 'createdAt' | 'updatedAt'
    >,
  ) => Promise<void>;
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

type MktTab = 'boutique' | 'asset_board' | 'verification' | 'my_assets';

function defaultImageKeyForCategory(cat: AssetCategory): ImageKey {
  switch (cat) {
    case 'watch':
      return 'watchPerfume';
    case 'perfume':
      return 'editorial_perfume';
    case 'jewelry':
      return 'editorial_jewelry';
    case 'penthouse':
    case 'real_estate':
      return 'penthouse';
    case 'vehicle':
      return 'evLeasing';
    case 'vintage_car':
      return 'editorial_vintage';
    case 'helicopter':
      return 'aviation';
    case 'yacht':
      return 'yacht';
  }
}

export function MarketplaceSection({
  assets,
  ownerAssets,
  proofs,
  auditLogs,
  initialTab,
  isSignedIn,
  isVerifiedOwner,
  isAdmin,
  currentUserName,
  onRequireAuth,
  onAddToBag,
  onCreateAsset,
  onSubmitProof,
  onRecordIntegrityCheck,
}: MarketplaceSectionProps) {
  const [tab, setTab] = useState<MktTab>(
    initialTab === 'verification' ? 'verification' : 'boutique',
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<MarketplaceAsset | null>(null);
  const [preselectProofAssetId, setPreselectProofAssetId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Create listing form state
  const [boardType, setBoardType] = useState<AssetBoardType>('asset_board');
  const [category, setCategory] = useState<AssetCategory>('watch');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('Warszawa / Genewa');
  const [year, setYear] = useState(2025);
  const [serialOrRef, setSerialOrRef] = useState('');
  const [priceEur, setPriceEur] = useState(195000);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialTab === 'verification') setTab('verification');
  }, [initialTab]);

  const boutiqueCategories: AssetCategory[] = ['watch', 'perfume', 'jewelry'];
  const boardCategories: AssetCategory[] = [
    'real_estate',
    'penthouse',
    'vehicle',
    'vintage_car',
    'helicopter',
    'yacht',
  ];

  const displayedAssets = useMemo(() => {
    if (tab === 'my_assets') return ownerAssets;
    const base = assets.filter((a) => {
      if (tab === 'boutique' && a.boardType !== 'boutique') return false;
      if (tab === 'asset_board' && a.boardType !== 'asset_board') return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (onlyVerified && a.authenticityStatus !== 'verified') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.subtitle.toLowerCase().includes(q) ||
          a.location.toLowerCase().includes(q) ||
          a.serialOrRef.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return base;
  }, [assets, ownerAssets, tab, categoryFilter, onlyVerified, search]);

  const selectedAssetProofs = useMemo(() => {
    if (!selectedAsset) return [];
    return proofs.filter((p) => p.assetId === selectedAsset.id);
  }, [selectedAsset, proofs]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      await onCreateAsset({
        boardType,
        category,
        title: sanitizeText(title, 160),
        subtitle: sanitizeText(subtitle, 200),
        description: sanitizeText(description, 1200),
        location: sanitizeText(location, 100),
        year: Math.max(1800, Math.min(2035, Number(year) || 2025)),
        serialOrRef: sanitizeText(serialOrRef, 80),
        priceEur: Math.max(1, Number(priceEur) || 1000),
        imageKey: defaultImageKeyForCategory(category),
        sourceExchange: 'Ghost Drive Private Listing',
      });
      setShowCreateModal(false);
      setTitle('');
      setSubtitle('');
      setDescription('');
      setSerialOrRef('');
      setTab('my_assets');
      setNotice(
        isAdmin
          ? 'Aktywo zostało opublikowane. Możesz teraz dołączyć dowód autentyczności SHA-256.'
          : 'Aktywo zostało zapisane i oczekuje na moderację administratora. Możesz już przesłać dowód autentyczności SHA-256.',
      );
    } catch {
      setNotice('Nie udało się wystawić aktywa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">
            05. Rynek prywatny i proweniencja
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Luksusowy Marketplace i tablica aktywów
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Perfumy niszowe, biżuteria, zegarki oraz prywatna tablica nieruchomości, pojazdów
            luksusowych i zabytkowych, helikopterów i jachtów — z kryptograficznym protokołem
            weryfikacji autentyczności SHA-256.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Wystaw własne aktywo
        </button>
      </div>

      {/* Primary Segmented Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08] overflow-x-auto w-fit max-w-full">
          <button
            type="button"
            onClick={() => {
              setTab('boutique');
              setCategoryFilter('all');
            }}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === 'boutique' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Butik (Zegarki, Perfumy, Biżuteria)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('asset_board');
              setCategoryFilter('all');
            }}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === 'asset_board'
                ? 'bg-[#C6A86B] text-[#0A0B0D]'
                : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Tablica aktywów (Nieruchomości, Pojazdy, Jachty)
          </button>
          <button
            type="button"
            onClick={() => setTab('verification')}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              tab === 'verification'
                ? 'bg-[#C6A86B] text-[#0A0B0D]'
                : 'text-[#C6A86B] hover:text-[#D8BF8A]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Weryfikacja autentyczności
          </button>
          <button
            type="button"
            onClick={() => setTab('my_assets')}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === 'my_assets' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Moje oferty ({ownerAssets.length})
          </button>
        </div>

        {(tab === 'boutique' || tab === 'asset_board') && (
          <p className="text-xs text-[#6F727A] whitespace-nowrap">
            Giełdy API: JamesEdition · Sotheby’s · YachtWorld · Controller
          </p>
        )}
      </div>

      {notice && (
        <div className="p-4 border border-[#C6A86B]/40 bg-[#13161B] text-sm text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs text-[#C6A86B] hover:underline cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {/* VERIFICATION PROTOCOL TAB */}
      {tab === 'verification' ? (
        <VerificationProtocolPanel
          ownerAssets={ownerAssets}
          allAssets={assets}
          proofs={proofs}
          auditLogs={auditLogs}
          preselectedAssetId={preselectProofAssetId}
          isSignedIn={isSignedIn}
          isVerifiedOwner={isVerifiedOwner}
          isAdmin={isAdmin}
          currentUserName={currentUserName}
          onRequireAuth={onRequireAuth}
          onSubmitProof={onSubmitProof}
          onRecordIntegrityCheck={onRecordIntegrityCheck}
        />
      ) : (
        <>
          {/* Filters row for Boutique & Asset Board */}
          {(tab === 'boutique' || tab === 'asset_board') && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#6F727A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Szukaj po nazwie, mieście, numerze ref. / VIN..."
                  className="w-full pl-10 pr-4 py-2 bg-[#13161B] border border-white/[0.08] text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className={`px-2.5 py-1.5 text-xs cursor-pointer whitespace-nowrap ${
                      categoryFilter === 'all'
                        ? 'text-[#C6A86B] underline underline-offset-4'
                        : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
                    }`}
                  >
                    Wszystkie
                  </button>
                  {(tab === 'boutique' ? boutiqueCategories : boardCategories).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1.5 text-xs cursor-pointer whitespace-nowrap ${
                        categoryFilter === cat
                          ? 'text-[#C6A86B] underline underline-offset-4'
                          : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#9B9CA3] cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={onlyVerified}
                    onChange={(e) => setOnlyVerified(e.target.checked)}
                    className="accent-[#C6A86B]"
                  />
                  Tylko ze zweryfikowanym SHA-256
                </label>
              </div>
            </div>
          )}

          {/* Assets Grid */}
          {displayedAssets.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#13161B] p-12 text-center space-y-4">
              <p className="font-serif-display text-2xl text-[#F4F1EA]">
                {tab === 'my_assets'
                  ? isSignedIn
                    ? 'Nie wystawiono jeszcze własnych aktywów'
                    : 'Zaloguj się, aby zarządzać swoimi ofertami'
                  : 'Brak ofert spełniających wybrane kryteria'}
              </p>
              <p className="text-sm text-[#9B9CA3]">
                {tab === 'my_assets'
                  ? 'Wystaw nieruchomość, zegarek, pojazd, helikopter lub jacht i potwierdź jego autentyczność skrótem SHA-256.'
                  : 'Zmień kategorię lub wyłącz filtr wyszukiwania.'}
              </p>
              {tab === 'my_assets' && (
                <button
                  type="button"
                  onClick={() => (isSignedIn ? setShowCreateModal(true) : onRequireAuth())}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] cursor-pointer"
                >
                  {isSignedIn ? 'Wystaw pierwsze aktywo' : 'Zaloguj przez Google'}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {displayedAssets.map((asset) => {
                const isVerified = asset.authenticityStatus === 'verified';
                const isPendingAuth = asset.authenticityStatus === 'pending_review';
                return (
                  <article
                    key={asset.id}
                    className="border border-white/[0.08] bg-[#13161B] hover:border-[#C6A86B]/45 transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between group"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAsset(asset)}
                      className="aspect-[4/3] w-full overflow-hidden bg-[#0E1014] block text-left cursor-pointer"
                    >
                      <LuxuryMedia
                        imageKey={asset.imageKey}
                        alt={asset.title}
                        label={asset.title}
                        sublabel={`${asset.location} · ${asset.year}`}
                        className="group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>

                    <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#9B9CA3]">
                          <span>
                            {CATEGORY_LABELS[asset.category] ?? asset.category} · {asset.year}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap ${
                              isVerified
                                ? 'text-[#34D399]'
                                : isPendingAuth
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#6F727A]'
                            }`}
                          >
                            {isVerified && <ShieldCheck className="w-3.5 h-3.5" />}
                            {isVerified
                              ? 'Zweryfikowane'
                              : isPendingAuth
                                ? 'Audyt SHA-256'
                                : 'Bez dowodu'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedAsset(asset)}
                          className="text-left block cursor-pointer"
                        >
                          <h2 className="font-serif-display text-2xl text-[#F4F1EA] group-hover:text-[#D8BF8A] transition-colors leading-snug">
                            {asset.title}
                          </h2>
                        </button>
                        <p className="text-xs text-[#9B9CA3] line-clamp-2">{asset.subtitle}</p>
                        <p className="text-[11px] text-[#6F727A] font-mono truncate">
                          {asset.location} · {asset.serialOrRef} · {asset.sourceExchange}
                        </p>
                        {tab === 'my_assets' && (
                          <p className="text-xs text-[#C6A86B]">
                            Moderacja: {MOD_STATUS_LABELS[asset.moderationStatus] ?? asset.moderationStatus}
                          </p>
                        )}
                      </div>

                      <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
                        <p className="font-mono text-lg text-[#F4F1EA] tabular-nums">
                          {formatCurrencyEur(asset.priceEur)}
                        </p>
                        <div className="flex items-center gap-2">
                          {tab === 'my_assets' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPreselectProofAssetId(asset.id);
                                setTab('verification');
                              }}
                              className="px-3.5 py-2 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] whitespace-nowrap cursor-pointer"
                            >
                              Dodaj dowód SHA-256
                            </button>
                          ) : asset.boardType === 'boutique' ? (
                            <button
                              type="button"
                              onClick={() =>
                                onAddToBag({
                                  id: asset.id,
                                  title: asset.title,
                                  categoryLabel: CATEGORY_LABELS[asset.category] ?? asset.category,
                                  priceEur: asset.priceEur,
                                  source: 'marketplace',
                                })
                              }
                              className="px-3.5 py-2 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              Do koszyka
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedAsset(asset)}
                              className="px-3.5 py-2 text-xs font-medium border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] hover:text-[#C6A86B] whitespace-nowrap cursor-pointer"
                            >
                              Szczegóły i proweniencja
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Asset Detail & Provenance Modal */}
      {selectedAsset && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl border border-white/15 bg-[#13161B] max-h-[92vh] overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-5 aspect-[4/3] md:aspect-auto bg-[#0E1014]">
                <LuxuryMedia
                  imageKey={selectedAsset.imageKey}
                  alt={selectedAsset.title}
                  label={selectedAsset.title}
                  sublabel={selectedAsset.location}
                />
              </div>
              <div className="md:col-span-7 p-6 sm:p-8 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#C6A86B]">
                      {CATEGORY_LABELS[selectedAsset.category]} · {selectedAsset.year} ·{' '}
                      {selectedAsset.sourceExchange}
                    </p>
                    <h3 className="font-serif-display text-2xl sm:text-3xl text-[#F4F1EA]">
                      {selectedAsset.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAsset(null)}
                    className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
                    aria-label="Zamknij szczegóły"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-sm text-[#9B9CA3] leading-relaxed">{selectedAsset.description}</p>

                <div className="grid grid-cols-2 gap-3 text-xs border-y border-white/[0.08] py-4">
                  <div>
                    <span className="text-[#6F727A] block">Właściciel / wystawca</span>
                    <span className="text-[#F4F1EA]">{selectedAsset.ownerDisplayName}</span>
                  </div>
                  <div>
                    <span className="text-[#6F727A] block">Lokalizacja</span>
                    <span className="text-[#F4F1EA]">{selectedAsset.location}</span>
                  </div>
                  <div>
                    <span className="text-[#6F727A] block">Numer ref. / VIN / IMO / KW</span>
                    <span className="font-mono text-[#F4F1EA]">{selectedAsset.serialOrRef}</span>
                  </div>
                  <div>
                    <span className="text-[#6F727A] block">Status autentyczności</span>
                    <span
                      className={
                        selectedAsset.authenticityStatus === 'verified'
                          ? 'text-[#34D399] font-medium'
                          : selectedAsset.authenticityStatus === 'pending_review'
                            ? 'text-[#FBBF24] font-medium'
                            : 'text-[#9B9CA3]'
                      }
                    >
                      {AUTH_STATUS_LABELS[selectedAsset.authenticityStatus]}
                    </span>
                  </div>
                </div>

                {/* Linked Cryptographic Proofs */}
                <div className="space-y-2">
                  <p className="text-xs text-[#C6A86B] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Karta proweniencji SHA-256
                  </p>
                  {selectedAssetProofs.length > 0 ? (
                    selectedAssetProofs.map((p) => (
                      <div key={p.id} className="p-3.5 bg-[#0A0B0D] border border-white/[0.08] space-y-1 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="font-mono text-[#C6A86B]">{p.receiptCode}</span>
                          <span className="text-[#34D399]">
                            {p.verificationStatus === 'verified' ? 'Zapieczętowany' : 'W audycie'}
                          </span>
                        </div>
                        <p className="text-[#F4F1EA]">
                          {PROOF_TYPE_LABELS[p.proofType] ?? p.proofType} · {p.issuingAuthority}
                        </p>
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#9B9CA3]">
                          <span>SHA-256: {shortHash(p.sha256Hash)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(p.sha256Hash);
                              setCopied(true);
                              setTimeout(() => setCopied(false), 1500);
                            }}
                            className="text-[#C6A86B] hover:text-[#D8BF8A] cursor-pointer"
                          >
                            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {p.reviewerNote && <p className="text-[#6F727A]">{p.reviewerNote}</p>}
                      </div>
                    ))
                  ) : selectedAsset.latestProofHash ? (
                    <div className="p-3 bg-[#0A0B0D] border border-white/[0.08] text-xs font-mono text-[#9B9CA3]">
                      SHA-256: {shortHash(selectedAsset.latestProofHash)}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6F727A]">
                      Brak dołączonego dowodu kryptograficznego. Właściciel może go przesłać w
                      zakładce „Weryfikacja autentyczności”.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <p className="font-mono text-2xl text-[#F4F1EA] tabular-nums">
                    {formatCurrencyEur(selectedAsset.priceEur)}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAsset(null);
                        setTab('verification');
                      }}
                      className="px-4 py-2.5 text-xs border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] cursor-pointer"
                    >
                      Sprawdź plik SHA-256
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddToBag({
                          id: selectedAsset.id,
                          title: selectedAsset.title,
                          categoryLabel: CATEGORY_LABELS[selectedAsset.category] ?? selectedAsset.category,
                          priceEur: selectedAsset.priceEur,
                          source: 'marketplace',
                        });
                        setSelectedAsset(null);
                      }}
                      className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] cursor-pointer"
                    >
                      {selectedAsset.boardType === 'boutique'
                        ? 'Dodaj do koszyka'
                        : 'Złóż zapytanie / rezerwację'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Asset Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-xl border border-white/15 bg-[#13161B] p-6 sm:p-8 space-y-5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#C6A86B]">Panel zweryfikowanego właściciela</p>
                <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                  Wystaw własne aktywo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
                aria-label="Zamknij"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Sekcja</span>
                <select
                  value={boardType}
                  onChange={(e) => {
                    const bt = e.target.value as AssetBoardType;
                    setBoardType(bt);
                    setCategory(bt === 'boutique' ? 'watch' : 'penthouse');
                  }}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                >
                  <option value="asset_board">Tablica aktywów (nieruchomości, pojazdy, jachty)</option>
                  <option value="boutique">Butik (zegarki, perfumy, biżuteria)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Kategoria</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AssetCategory)}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                >
                  {(boardType === 'boutique' ? boutiqueCategories : boardCategories).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Tytuł oferty</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="np. Audemars Piguet Royal Oak Jumbo lub Penthouse 320 m² Monako"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>

              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Krótki podtytuł / kluczowe cechy</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={200}
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="np. Pierwszy właściciel · Komplet dokumentów · Stan fabryczny"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Numer ref. / VIN / KW / IMO</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={serialOrRef}
                  onChange={(e) => setSerialOrRef(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Cena (EUR)</span>
                <input
                  type="number"
                  required
                  min={1}
                  value={priceEur}
                  onChange={(e) => setPriceEur(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Lokalizacja</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Rocznik</span>
                <input
                  type="number"
                  required
                  min={1800}
                  max={2035}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Opis szczegółowy i proweniencja</span>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={1200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2.5 text-xs border border-white/15 text-[#F4F1EA] cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 cursor-pointer"
              >
                {submitting
                  ? 'Zapisywanie...'
                  : isSignedIn
                    ? 'Wyślij ofertę'
                    : 'Zaloguj i wystaw'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
