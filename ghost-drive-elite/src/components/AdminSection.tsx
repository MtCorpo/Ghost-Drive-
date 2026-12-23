import React, { useState } from 'react';
import { Check, Database, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  LEASING_STATUS_LABELS,
  MOD_STATUS_LABELS,
  PROOF_TYPE_LABELS,
} from '../data/catalog';
import {
  ApiConnector,
  AssetAuthenticityProof,
  AssetModerationStatus,
  ConnectorMode,
  EvLeasingApplication,
  FleetModerationStatus,
  FleetUnit,
  LeasingStatus,
  MarketplaceAsset,
  MarketplaceOrder,
  RideStatus,
  StayReservation,
  StayStatus,
  UserProfile,
  UserRole,
  VipRide,
} from '../types';
import {
  formatBytes,
  formatCurrencyEur,
  formatCurrencyPln,
  shortHash,
} from '../utils/cryptoAndValidation';

interface AdminSectionProps {
  isSignedIn: boolean;
  isAdmin: boolean;
  onRequireAuth: () => void;
  proofs: AssetAuthenticityProof[];
  assets: MarketplaceAsset[];
  fleetUnits: FleetUnit[];
  leasingApps: EvLeasingApplication[];
  rides: VipRide[];
  stays: StayReservation[];
  orders: MarketplaceOrder[];
  connectors: ApiConnector[];
  users: UserProfile[];
  onReviewProof: (
    proof: AssetAuthenticityProof,
    decision: 'verified' | 'rejected',
    note: string,
  ) => Promise<void>;
  onModerateAsset: (assetId: string, status: AssetModerationStatus) => Promise<void>;
  onModerateFleet: (unitId: string, status: FleetModerationStatus) => Promise<void>;
  onUpdateLeasingStatus: (appId: string, status: LeasingStatus, note: string) => Promise<void>;
  onUpdateRideStatus: (rideId: string, status: RideStatus) => Promise<void>;
  onUpdateStayStatus: (stayId: string, status: StayStatus) => Promise<void>;
  onUpdateOrderStatus: (orderId: string, status: MarketplaceOrder['status']) => Promise<void>;
  onUpdateConnectorMode: (connector: ApiConnector, mode: ConnectorMode) => Promise<void>;
  onSeedConnectors: () => Promise<void>;
  onUpdateUserAccess: (uid: string, role: UserRole, verifiedOwner: boolean) => Promise<void>;
}

type AdminTab = 'proofs' | 'moderation' | 'leasing' | 'bookings' | 'connectors' | 'users';

export function AdminSection({
  isSignedIn,
  isAdmin,
  onRequireAuth,
  proofs,
  assets,
  fleetUnits,
  leasingApps,
  rides,
  stays,
  orders,
  connectors,
  users,
  onReviewProof,
  onModerateAsset,
  onModerateFleet,
  onUpdateLeasingStatus,
  onUpdateRideStatus,
  onUpdateStayStatus,
  onUpdateOrderStatus,
  onUpdateConnectorMode,
  onSeedConnectors,
  onUpdateUserAccess,
}: AdminSectionProps) {
  const [tab, setTab] = useState<AdminTab>('proofs');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  if (!isSignedIn || !isAdmin) {
    return (
      <div className="border border-white/[0.08] bg-[#13161B] p-10 sm:p-14 max-w-2xl mx-auto my-10 text-center space-y-5">
        <Lock className="w-7 h-7 text-[#C6A86B] mx-auto" />
        <p className="text-xs text-[#C6A86B] tracking-[0.14em]">
          Strefa chroniona · RBAC Firestore
        </p>
        <h1 className="font-serif-display text-3xl text-[#F4F1EA]">
          Panel Administratora Ghost Drive
        </h1>
        <p className="text-sm text-[#9B9CA3] leading-relaxed">
          {!isSignedIn
            ? 'Zaloguj się zweryfikowanym kontem administratora Google, aby uzyskać dostęp do moderacji ofert, pieczętowania dowodów autentyczności SHA-256, wniosków leasingowych EV i konektorów API.'
            : 'Twoje konto ma obecnie rolę Klienta / Partnera. Dostęp do operacji administracyjnych wymaga wpisu w kolekcji uprawnień RBAC.'}
        </p>
        {!isSignedIn && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-6 py-3 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] cursor-pointer"
          >
            Zaloguj przez Google
          </button>
        )}
      </div>
    );
  }

  const liveProofs = proofs.filter((p) => !p.isShowcase);
  const pendingProofsCount = liveProofs.filter((p) => p.verificationStatus === 'pending_review').length;
  const liveAssets = assets.filter((a) => !a.isShowcase);
  const liveFleet = fleetUnits.filter((f) => !f.isShowcase);
  const hasLiveConnectors = connectors.some((c) => !c.isShowcase);

  const runAction = async (id: string, fn: () => Promise<void>, successMsg: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      await fn();
      setFeedback(successMsg);
    } catch {
      setFeedback('Operacja nie powiodła się. Sprawdź konsolę i reguły Firestore.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">
            07. Administracja i nadzór MTC · Pełny dostęp
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Panel Administratora
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Centralne zarządzanie dowodami autentyczności SHA-256, moderacją Marketplace i floty,
            wnioskami leasingowymi EV, rezerwacjami, konektorami API oraz uprawnieniami właścicieli.
          </p>
        </div>

        <button
          type="button"
          disabled={seeding || hasLiveConnectors}
          onClick={async () => {
            setSeeding(true);
            try {
              await onSeedConnectors();
              setFeedback('Zapisano 8 konektorów API partnerów w bazie Firestore.');
            } catch {
              setFeedback('Nie udało się zainicjować konektorów API.');
            } finally {
              setSeeding(false);
            }
          }}
          className="px-4 py-2.5 text-xs border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <Database className="w-3.5 h-3.5 text-[#C6A86B]" />
          {hasLiveConnectors
            ? 'Konektory API zsynchronizowane'
            : seeding
              ? 'Zapisywanie...'
              : 'Zainicjuj konektory API w bazie'}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-white/[0.08] divide-x divide-white/[0.08] bg-[#13161B]">
        <div className="p-4">
          <p className="text-[11px] text-[#9B9CA3]">Dowody do audytu</p>
          <p className="font-mono text-2xl text-[#FBBF24] tabular-nums">{pendingProofsCount}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] text-[#9B9CA3]">Oferty użytkowników</p>
          <p className="font-mono text-2xl text-[#F4F1EA] tabular-nums">{liveAssets.length}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] text-[#9B9CA3]">Wnioski EV</p>
          <p className="font-mono text-2xl text-[#F4F1EA] tabular-nums">{leasingApps.length}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] text-[#9B9CA3]">Rezerwacje / zam.</p>
          <p className="font-mono text-2xl text-[#F4F1EA] tabular-nums">
            {rides.length + stays.length + orders.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] text-[#9B9CA3]">Użytkownicy</p>
          <p className="font-mono text-2xl text-[#F4F1EA] tabular-nums">{users.length}</p>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08] overflow-x-auto w-fit max-w-full">
        {(
          [
            ['proofs', `Audyt SHA-256 (${liveProofs.length})`],
            ['moderation', `Moderacja (${liveAssets.length + liveFleet.length})`],
            ['leasing', `Leasing EV (${leasingApps.length})`],
            ['bookings', `Rezerwacje (${rides.length + stays.length + orders.length})`],
            ['connectors', `Konektory API (${connectors.length})`],
            ['users', `Uprawnienia (${users.length})`],
          ] as [AdminTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              tab === key ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-4 border border-[#C6A86B]/40 bg-[#13161B] text-sm text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs text-[#C6A86B] hover:underline cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {/* 1. AUTHENTICITY PROOFS QUEUE */}
      {tab === 'proofs' && (
        <div className="space-y-4">
          {liveProofs.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#13161B] p-10 text-center text-sm text-[#9B9CA3]">
              Brak przesłanych dowodów autentyczności w bazie Firestore. Dodaj pierwszy dowód w
              sekcji Marketplace → Weryfikacja autentyczności, aby przetestować zatwierdzanie
              audytorskie.
            </div>
          ) : (
            liveProofs.map((proof) => (
              <div
                key={proof.id}
                className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[#C6A86B]">{proof.receiptCode}</span>
                      <span className="text-white/20">·</span>
                      <span className="text-[#9B9CA3]">
                        {PROOF_TYPE_LABELS[proof.proofType] ?? proof.proofType}
                      </span>
                      <span className="text-white/20">·</span>
                      <span
                        className={
                          proof.verificationStatus === 'verified'
                            ? 'text-[#34D399]'
                            : proof.verificationStatus === 'rejected'
                              ? 'text-[#F87171]'
                              : 'text-[#FBBF24]'
                        }
                      >
                        {proof.verificationStatus === 'verified'
                          ? 'Zweryfikowano'
                          : proof.verificationStatus === 'rejected'
                            ? 'Odrzucono'
                            : 'Oczekuje na decyzję'}
                      </span>
                    </div>
                    <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                      {proof.assetTitle}
                    </h3>
                    <p className="text-xs text-[#9B9CA3]">
                      Właściciel: {proof.ownerDisplayName} · Nr seryjny/VIN:{' '}
                      <span className="font-mono text-[#F4F1EA]">{proof.serialNumber}</span> ·
                      Wystawca: {proof.issuingAuthority} ({proof.issueDate})
                    </p>
                    <p className="font-mono text-[11px] text-[#9B9CA3] break-all">
                      SHA-256: <span className="text-[#F4F1EA]">{proof.sha256Hash}</span> · Plik:{' '}
                      {proof.fileName} ({formatBytes(proof.fileSizeBytes)})
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-white/[0.08]">
                  <input
                    type="text"
                    maxLength={500}
                    value={notes[proof.id] ?? proof.reviewerNote ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [proof.id]: e.target.value }))}
                    placeholder="Notatka audytora (np. potwierdzono numer w rejestrze manufaktury)"
                    className="flex-1 px-3.5 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === proof.id}
                      onClick={() =>
                        void runAction(
                          proof.id,
                          () =>
                            onReviewProof(
                              proof,
                              'verified',
                              notes[proof.id] || 'Zatwierdzono w audycie proweniencji Ghost Drive.',
                            ),
                          `Zapieczętowano dowód ${proof.receiptCode} jako zweryfikowany.`,
                        )
                      }
                      className="px-4 py-2 text-xs font-semibold bg-[#34D399] text-[#0A0B0D] hover:bg-[#4ADE80] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Zatwierdź
                    </button>
                    <button
                      type="button"
                      disabled={busyId === proof.id}
                      onClick={() =>
                        void runAction(
                          proof.id,
                          () =>
                            onReviewProof(
                              proof,
                              'rejected',
                              notes[proof.id] || 'Odrzucono — wymagane uzupełnienie dokumentacji.',
                            ),
                          `Odrzucono dowód ${proof.receiptCode}.`,
                        )
                      }
                      className="px-4 py-2 text-xs border border-[#F87171]/50 text-[#F87171] hover:bg-[#F87171]/10 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Odrzuć
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 2. MARKETPLACE & FLEET MODERATION */}
      {tab === 'moderation' && (
        <div className="space-y-8">
          <div className="space-y-3">
            <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
              Oferty Marketplace i tablicy aktywów ({liveAssets.length})
            </h2>
            {liveAssets.length === 0 ? (
              <p className="text-sm text-[#9B9CA3] border border-white/[0.08] bg-[#13161B] p-6">
                Brak własnych ofert zapisanych w Firestore.
              </p>
            ) : (
              <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Aktywo</th>
                      <th className="py-3 px-4 font-medium">Właściciel</th>
                      <th className="py-3 px-4 font-medium text-right">Cena</th>
                      <th className="py-3 px-4 font-medium">Moderacja</th>
                      <th className="py-3 px-4 font-medium text-right">Decyzja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {liveAssets.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-4">
                          <p className="text-sm text-[#F4F1EA] font-medium">{a.title}</p>
                          <p className="text-[#9B9CA3]">
                            {CATEGORY_LABELS[a.category]} · {a.serialOrRef}
                            {a.latestProofHash && ` · SHA: ${shortHash(a.latestProofHash)}`}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#9B9CA3]">{a.ownerDisplayName}</td>
                        <td className="py-3 px-4 text-right font-mono text-[#F4F1EA] tabular-nums">
                          {formatCurrencyEur(a.priceEur)}
                        </td>
                        <td className="py-3 px-4 text-[#C6A86B]">
                          {MOD_STATUS_LABELS[a.moderationStatus]}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                a.id,
                                () => onModerateAsset(a.id, 'approved'),
                                `Zatwierdzono ofertę: ${a.title}`,
                              )
                            }
                            className="text-[#34D399] hover:underline cursor-pointer"
                          >
                            Zatwierdź
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                a.id,
                                () => onModerateAsset(a.id, 'rejected'),
                                `Odrzucono ofertę: ${a.title}`,
                              )
                            }
                            className="text-[#F87171] hover:underline cursor-pointer"
                          >
                            Odrzuć
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
              Zgłoszenia floty i kierowców ({liveFleet.length})
            </h2>
            {liveFleet.length === 0 ? (
              <p className="text-sm text-[#9B9CA3] border border-white/[0.08] bg-[#13161B] p-6">
                Brak nowych zgłoszeń jednostek w Firestore.
              </p>
            ) : (
              <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Jednostka</th>
                      <th className="py-3 px-4 font-medium">Baza / rej.</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Decyzja</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {liveFleet.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4 text-[#F4F1EA]">{u.name}</td>
                        <td className="py-3 px-4 font-mono text-[#9B9CA3]">
                          {u.baseCity} · {u.registrationCode}
                        </td>
                        <td className="py-3 px-4 text-[#C6A86B]">
                          {MOD_STATUS_LABELS[u.moderationStatus]}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                u.id,
                                () => onModerateFleet(u.id, 'active'),
                                `Aktywowano jednostkę: ${u.name}`,
                              )
                            }
                            className="text-[#34D399] hover:underline cursor-pointer"
                          >
                            Aktywuj
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                u.id,
                                () => onModerateFleet(u.id, 'rejected'),
                                `Odrzucono jednostkę: ${u.name}`,
                              )
                            }
                            className="text-[#F87171] hover:underline cursor-pointer"
                          >
                            Odrzuć
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. EV LEASING APPLICATIONS */}
      {tab === 'leasing' && (
        <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
          {leasingApps.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#9B9CA3]">
              Brak złożonych wniosków leasingowych EV.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                <tr>
                  <th className="py-3 px-4 font-medium">Firma / NIP</th>
                  <th className="py-3 px-4 font-medium">Pojazd / leasingodawca</th>
                  <th className="py-3 px-4 font-medium text-right">Rata / marża</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {leasingApps.map((app) => (
                  <tr key={app.id}>
                    <td className="py-3.5 px-4">
                      <p className="text-sm text-[#F4F1EA] font-medium">{app.companyName}</p>
                      <p className="font-mono text-[#9B9CA3]">
                        NIP {app.nip} · {app.krsOrCeidg}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#F4F1EA]">{app.vehicleName}</p>
                      <p className="text-[#9B9CA3]">{app.lessorPartner}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <p className="text-[#F4F1EA]">{formatCurrencyPln(app.monthlyRatePln)}/mies.</p>
                      <p className="text-[#C6A86B]">
                        Prowizja: {formatCurrencyPln(app.platformMarginPln)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        value={app.status}
                        onChange={(e) =>
                          void runAction(
                            app.id,
                            () =>
                              onUpdateLeasingStatus(
                                app.id,
                                e.target.value as LeasingStatus,
                                'Zaktualizowano przez administratora MTC.',
                              ),
                            `Zmieniono status wniosku ${app.companyName}.`,
                          )
                        }
                        className="px-2.5 py-1.5 bg-[#0A0B0D] border border-white/15 text-xs text-[#F4F1EA]"
                      >
                        {(Object.keys(LEASING_STATUS_LABELS) as LeasingStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {LEASING_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* 4. BOOKINGS & ORDERS */}
      {tab === 'bookings' && (
        <div className="space-y-6">
          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-3">
            <h3 className="font-serif-display text-xl text-[#F4F1EA]">
              Przewozy VIP ({rides.length})
            </h3>
            {rides.length === 0 ? (
              <p className="text-xs text-[#6F727A]">Brak zapisanych przewozów.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-xs">
                {rides.map((r) => (
                  <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[#F4F1EA] font-medium">
                        {r.pickup} → {r.dropoff}
                      </p>
                      <p className="text-[#9B9CA3]">
                        {r.scheduledAt.replace('T', ' ')} · {r.vehicleClass} ·{' '}
                        {formatCurrencyPln(r.estimatedPricePln)}
                      </p>
                    </div>
                    <select
                      value={r.status}
                      onChange={(e) =>
                        void runAction(
                          r.id,
                          () => onUpdateRideStatus(r.id, e.target.value as RideStatus),
                          'Zaktualizowano status przewozu.',
                        )
                      }
                      className="px-2.5 py-1 bg-[#0A0B0D] border border-white/15 text-[#F4F1EA]"
                    >
                      <option value="pending">Oczekuje</option>
                      <option value="confirmed">Potwierdzony</option>
                      <option value="en_route">W drodze</option>
                      <option value="completed">Zakończony</option>
                      <option value="cancelled">Anulowany</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-3">
            <h3 className="font-serif-display text-xl text-[#F4F1EA]">
              Rezerwacje noclegów ({stays.length})
            </h3>
            {stays.length === 0 ? (
              <p className="text-xs text-[#6F727A]">Brak zapisanych rezerwacji noclegów.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-xs">
                {stays.map((s) => (
                  <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[#F4F1EA] font-medium">
                        {s.propertyName} ({s.city})
                      </p>
                      <p className="text-[#9B9CA3] font-mono">
                        {s.checkIn} → {s.checkOut} · {formatCurrencyEur(s.totalEur)}
                      </p>
                    </div>
                    <select
                      value={s.status}
                      onChange={(e) =>
                        void runAction(
                          s.id,
                          () => onUpdateStayStatus(s.id, e.target.value as StayStatus),
                          'Zaktualizowano status rezerwacji noclegu.',
                        )
                      }
                      className="px-2.5 py-1 bg-[#0A0B0D] border border-white/15 text-[#F4F1EA]"
                    >
                      <option value="pending">Oczekuje</option>
                      <option value="confirmed">Potwierdzona</option>
                      <option value="checked_in">Zameldowano</option>
                      <option value="completed">Zakończona</option>
                      <option value="cancelled">Anulowana</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-3">
            <h3 className="font-serif-display text-xl text-[#F4F1EA]">
              Zamówienia z Marketplace i akcesoriów ({orders.length})
            </h3>
            {orders.length === 0 ? (
              <p className="text-xs text-[#6F727A]">Brak złożonych zamówień.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-xs">
                {orders.map((o) => (
                  <div key={o.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[#F4F1EA] font-medium">{o.itemsSummary}</p>
                      <p className="text-[#9B9CA3]">
                        {o.deliveryNote} ·{' '}
                        <span className="font-mono">{formatCurrencyEur(o.totalEur)}</span>
                      </p>
                    </div>
                    <select
                      value={o.status}
                      onChange={(e) =>
                        void runAction(
                          o.id,
                          () =>
                            onUpdateOrderStatus(
                              o.id,
                              e.target.value as MarketplaceOrder['status'],
                            ),
                          'Zaktualizowano status zamówienia.',
                        )
                      }
                      className="px-2.5 py-1 bg-[#0A0B0D] border border-white/15 text-[#F4F1EA]"
                    >
                      <option value="placed">Złożone</option>
                      <option value="confirmed">Potwierdzone</option>
                      <option value="dispatched">Wysłane</option>
                      <option value="delivered">Dostarczone</option>
                      <option value="cancelled">Anulowane</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. API CONNECTORS */}
      {tab === 'connectors' && (
        <div className="space-y-4">
          <p className="text-xs text-[#9B9CA3]">
            Warstwa konfiguracyjna endpointów partnerskich (bez przechowywania surowych kluczy API w
            przeglądarce — poświadczenia utrzymywane są wyłącznie po stronie serwerowej).
          </p>
          <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                <tr>
                  <th className="py-3 px-4 font-medium">Partner / konektor</th>
                  <th className="py-3 px-4 font-medium">Obszar</th>
                  <th className="py-3 px-4 font-medium">Endpoint bazowy (HTTPS)</th>
                  <th className="py-3 px-4 font-medium text-right">Prowizja</th>
                  <th className="py-3 px-4 font-medium">Tryb pracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {connectors.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4">
                      <p className="text-sm text-[#F4F1EA] font-medium">{c.name}</p>
                      <p className="text-[11px] text-[#6F727A]">{c.lastSyncNote}</p>
                    </td>
                    <td className="py-3.5 px-4 text-[#9B9CA3] whitespace-nowrap">
                      {DOMAIN_LABELS[c.domain] ?? c.domain}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#9B9CA3]">
                      {c.endpointUrl}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#C6A86B]">
                      {c.commissionPct.toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <select
                        value={c.mode}
                        disabled={busyId === c.id}
                        onChange={(e) =>
                          void runAction(
                            c.id,
                            () => onUpdateConnectorMode(c, e.target.value as ConnectorMode),
                            `Zaktualizowano tryb konektora ${c.name}.`,
                          )
                        }
                        className="px-2.5 py-1.5 bg-[#0A0B0D] border border-white/15 text-xs text-[#F4F1EA]"
                      >
                        <option value="demo_sandbox">Tryb testowy / Demo</option>
                        <option value="live_connected">Aktywny (Live)</option>
                        <option value="disabled">Wyłączony</option>
                      </select>
                      {busyId === c.id && (
                        <RefreshCw className="w-3 h-3 inline ml-2 animate-spin text-[#C6A86B]" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. USERS & VERIFIED OWNERS */}
      {tab === 'users' && (
        <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
              <tr>
                <th className="py-3 px-4 font-medium">Użytkownik</th>
                <th className="py-3 px-4 font-medium">Firma / NIP</th>
                <th className="py-3 px-4 font-medium">Rola RBAC</th>
                <th className="py-3 px-4 font-medium">Zweryfikowany właściciel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3.5 px-4">
                    <p className="text-sm text-[#F4F1EA] font-medium">{u.displayName}</p>
                    <p className="text-[#9B9CA3]">{u.email}</p>
                  </td>
                  <td className="py-3.5 px-4 text-[#9B9CA3] font-mono">
                    {u.companyName || '—'} {u.nip ? `· ${u.nip}` : ''}
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        void runAction(
                          u.uid,
                          () =>
                            onUpdateUserAccess(
                              u.uid,
                              e.target.value as UserRole,
                              u.verifiedOwner,
                            ),
                          `Zaktualizowano rolę dla ${u.displayName}.`,
                        )
                      }
                      className="px-2.5 py-1.5 bg-[#0A0B0D] border border-white/15 text-xs text-[#F4F1EA]"
                    >
                      <option value="client">Klient VIP</option>
                      <option value="partner">Partner flotowy</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          u.uid,
                          () => onUpdateUserAccess(u.uid, u.role, !u.verifiedOwner),
                          `Zmieniono status weryfikacji właściciela dla ${u.displayName}.`,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 border cursor-pointer ${
                        u.verifiedOwner
                          ? 'border-[#34D399]/50 text-[#34D399]'
                          : 'border-white/15 text-[#9B9CA3]'
                      }`}
                    >
                      {u.verifiedOwner && <Check className="w-3.5 h-3.5" />}
                      {u.verifiedOwner ? 'Zweryfikowany' : 'Nadaj weryfikację'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
