import React, { useMemo, useRef, useState } from 'react';
import { Check, FileText, ShieldCheck, Upload, X } from 'lucide-react';
import { EV_LEASING_MODELS, LEASING_STATUS_LABELS } from '../data/catalog';
import { EvLeasingApplication } from '../types';
import {
  calculateEvLease,
  computeFileSha256,
  formatCurrencyPln,
  sanitizeText,
  shortHash,
  validatePolishNip,
} from '../utils/cryptoAndValidation';
import { LuxuryMedia } from './LuxuryMedia';

interface LeasingSectionProps {
  applications: EvLeasingApplication[];
  isSignedIn: boolean;
  defaultCompanyName?: string;
  defaultNip?: string;
  onRequireAuth: () => void;
  onSubmitApplication: (
    payload: Omit<EvLeasingApplication, 'id' | 'ownerId' | 'status' | 'adminNote' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
}

export function LeasingSection({
  applications,
  isSignedIn,
  defaultCompanyName = '',
  defaultNip = '',
  onRequireAuth,
  onSubmitApplication,
}: LeasingSectionProps) {
  const [selectedModelId, setSelectedModelId] = useState(EV_LEASING_MODELS[0].id);
  const [termMonths, setTermMonths] = useState(36);
  const [downPaymentPct, setDownPaymentPct] = useState(20);
  const [buyoutPct, setBuyoutPct] = useState(35);
  const [annualKmLimit, setAnnualKmLimit] = useState(20000);

  const [companyName, setCompanyName] = useState(defaultCompanyName);
  const [nip, setNip] = useState(defaultNip);
  const [krsOrCeidg, setKrsOrCeidg] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [docHash, setDocHash] = useState('');
  const [docName, setDocName] = useState('');
  const [nonRecourseAccepted, setNonRecourseAccepted] = useState(false);

  const [showContractPreview, setShowContractPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedModel = useMemo(
    () => EV_LEASING_MODELS.find((m) => m.id === selectedModelId) ?? EV_LEASING_MODELS[0],
    [selectedModelId],
  );

  const calc = useMemo(
    () =>
      calculateEvLease({
        vehiclePricePln: selectedModel.pricePln,
        termMonths,
        downPaymentPct,
        buyoutPct,
        annualKmLimit,
      }),
    [selectedModel.pricePln, termMonths, downPaymentPct, buyoutPct, annualKmLimit],
  );

  const nipCheck = useMemo(() => validatePolishNip(nip), [nip]);

  const handleDocUpload = async (file: File | undefined) => {
    if (!file) return;
    const hash = await computeFileSha256(file);
    setDocHash(hash);
    setDocName(file.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!nipCheck.valid) {
      setNotice({ ok: false, text: nipCheck.message });
      return;
    }
    if (!nonRecourseAccepted) {
      setNotice({
        ok: false,
        text: 'Wymagana jest akceptacja bezpośredniej umowy Klient ↔ Leasingodawca i wyłączenia odpowiedzialności bilansowej Holding MTC.',
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      await onSubmitApplication({
        vehicleName: selectedModel.name,
        vehiclePricePln: selectedModel.pricePln,
        lessorPartner: selectedModel.lessorPartner,
        companyName: sanitizeText(companyName, 160),
        nip: nipCheck.normalized,
        krsOrCeidg: sanitizeText(krsOrCeidg, 40),
        licenseNumber: sanitizeText(licenseNumber, 60),
        docSha256Hash: docHash,
        termMonths,
        downPaymentPct,
        buyoutPct,
        annualKmLimit,
        monthlyRatePln: calc.ghostMonthlyRate,
        platformMarginPln: calc.platformMarginPln,
        nonRecourseAccepted: true,
      });
      setNotice({
        ok: true,
        text: `Wniosek leasingowy EV dla ${companyName} (NIP ${nipCheck.normalized}) został przekazany do ${selectedModel.lessorPartner}.`,
      });
      setKrsOrCeidg('');
      setLicenseNumber('');
      setDocHash('');
      setDocName('');
      setNonRecourseAccepted(false);
    } catch {
      setNotice({ ok: false, text: 'Nie udało się złożyć wniosku leasingowego.' });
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
            06. Cyfrowe centrum leasingu EV
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Leasing i najem pojazdów elektrycznych ultra-luxury
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Bezpośrednie zawieranie umów pomiędzy klientem a partnerem flotowym / leasingodawcą.
            Przewaga kosztowa dzięki brakowi stacjonarnych salonów i pośrednictwa bankowego.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowContractPreview(true)}
          className="px-4 py-2.5 text-xs font-medium border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] hover:text-[#C6A86B] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <FileText className="w-3.5 h-3.5" />
          Podgląd projektu umowy
        </button>
      </div>

      {/* Balance-sheet isolation callout (no left thick bar!) */}
      <div className="border border-[#C6A86B]/30 bg-[#0E1014] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <p className="text-[#C6A86B] font-medium">
            Izolacja odpowiedzialności bilansowej (Non-Recourse Firewall)
          </p>
          <p className="text-[#9B9CA3] leading-relaxed">
            Ghost Drive / Holding MTC / MicroTechCorp pełni wyłącznie rolę cyfrowej platformy
            kojarzącej i prowizyjnej. Stroną umowy leasingu lub najmu jest wyłącznie Klient oraz
            niezależny Leasingodawca ({selectedModel.lessorPartner}). Zero długu bankowego w
            bilansie platformy.
          </p>
        </div>
        <span className="font-mono text-[#F4F1EA] whitespace-nowrap shrink-0">
          Marża platformy: 2,4%
        </span>
      </div>

      {notice && (
        <div
          className={`p-4 border bg-[#13161B] text-sm flex items-center justify-between gap-4 ${
            notice.ok ? 'border-[#34D399]/40 text-[#F4F1EA]' : 'border-[#F87171]/40 text-[#F87171]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs text-[#C6A86B] hover:underline cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {/* Vehicle selector strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {EV_LEASING_MODELS.map((m) => {
          const active = m.id === selectedModelId;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedModelId(m.id)}
              className={`text-left p-4 border transition-colors cursor-pointer space-y-1.5 ${
                active
                  ? 'border-[#C6A86B] bg-[#181C23]'
                  : 'border-white/[0.08] bg-[#13161B] hover:border-white/25'
              }`}
            >
              <p className="text-[11px] text-[#C6A86B]">{m.brand}</p>
              <p className="text-xs font-semibold text-[#F4F1EA] leading-snug">{m.name}</p>
              <p className="font-mono text-xs text-[#9B9CA3] tabular-nums">
                {formatCurrencyPln(m.pricePln)}
              </p>
              <p className="text-[11px] text-[#6F727A]">
                {m.powerHp} KM · {m.rangeKm} km
              </p>
            </button>
          );
        })}
      </div>

      {/* Main Split: Calculator & Form + Comparison Summary */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Selected EV Showcase & Sliders */}
          <div className="border border-white/[0.08] bg-[#13161B] overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-12 items-stretch">
              <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-[#0E1014]">
                <LuxuryMedia imageKey={selectedModel.imageKey} alt={selectedModel.name} />
              </div>
              <div className="sm:col-span-7 p-6 space-y-3 flex flex-col justify-between">
                <div className="space-y-1">
                  <p className="text-xs text-[#C6A86B]">Partner flotowy: {selectedModel.lessorPartner}</p>
                  <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
                    {selectedModel.name}
                  </h2>
                  <p className="text-xs text-[#9B9CA3]">
                    {selectedModel.powerHp} KM · 0–100 km/h: {selectedModel.zeroToHundred} · Zasięg WLTP:{' '}
                    {selectedModel.rangeKm} km
                  </p>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-white/[0.06] text-xs">
                  <span className="text-[#9B9CA3]">Cena katalogowa netto/brutto</span>
                  <span className="font-mono text-base text-[#F4F1EA] tabular-nums">
                    {formatCurrencyPln(selectedModel.pricePln)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-6">
              <label className="space-y-2 block">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9B9CA3]">Okres finansowania</span>
                  <span className="font-mono text-[#F4F1EA] tabular-nums">{termMonths} mies.</span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={60}
                  step={12}
                  value={termMonths}
                  onChange={(e) => setTermMonths(Number(e.target.value))}
                  className="w-full accent-[#C6A86B]"
                />
                <div className="flex justify-between text-[10px] font-mono text-[#6F727A]">
                  <span>24</span>
                  <span>36</span>
                  <span>48</span>
                  <span>60</span>
                </div>
              </label>

              <label className="space-y-2 block">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9B9CA3]">Opłata wstępna</span>
                  <span className="font-mono text-[#F4F1EA] tabular-nums">
                    {downPaymentPct}% ({formatCurrencyPln(calc.downPaymentPln)})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  step={5}
                  value={downPaymentPct}
                  onChange={(e) => setDownPaymentPct(Number(e.target.value))}
                  className="w-full accent-[#C6A86B]"
                />
              </label>

              <label className="space-y-2 block">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9B9CA3]">Wartość końcowa (wykup)</span>
                  <span className="font-mono text-[#F4F1EA] tabular-nums">
                    {buyoutPct}% ({formatCurrencyPln(calc.residualPln)})
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={50}
                  step={5}
                  value={buyoutPct}
                  onChange={(e) => setBuyoutPct(Number(e.target.value))}
                  className="w-full accent-[#C6A86B]"
                />
              </label>

              <label className="space-y-2 block">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9B9CA3]">Roczny limit przebiegu</span>
                  <span className="font-mono text-[#F4F1EA] tabular-nums">
                    {annualKmLimit.toLocaleString('pl-PL')} km
                  </span>
                </div>
                <input
                  type="range"
                  min={10000}
                  max={60000}
                  step={5000}
                  value={annualKmLimit}
                  onChange={(e) => setAnnualKmLimit(Number(e.target.value))}
                  className="w-full accent-[#C6A86B]"
                />
              </label>
            </div>
          </div>

          {/* Fast NIP & Company Verification Form */}
          <div className="border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-5">
            <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
              Szybka weryfikacja firmowa (NIP / KRS / Licencje)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Pełna nazwa firmy / podmiotu</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="np. Aurelia Capital Holding Sp. z o.o."
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9B9CA3]">Numer NIP (10 cyfr)</span>
                  <button
                    type="button"
                    onClick={() => setNip('5261040828')}
                    className="text-[11px] text-[#C6A86B] hover:underline cursor-pointer"
                  >
                    Wstaw testowy NIP
                  </button>
                </div>
                <input
                  type="text"
                  required
                  maxLength={13}
                  value={nip}
                  onChange={(e) => setNip(e.target.value)}
                  placeholder="5261040828"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
                {nip.length > 0 && (
                  <p className={`text-[11px] ${nipCheck.valid ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
                    {nipCheck.message}
                  </p>
                )}
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">KRS lub wpis CEIDG</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={krsOrCeidg}
                  onChange={(e) => setKrsOrCeidg(e.target.value)}
                  placeholder="np. KRS 0000841290"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Uprawnienia / licencja / prawo jazdy</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="np. Kat. B / Licencja taxi-VIP PL-092"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-[#9B9CA3] block">
                  Dokument rejestrowy (opcjonalny skrót SHA-256)
                </span>
                <input
                  ref={fileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => void handleDocUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 hover:border-[#C6A86B] text-xs text-[#F4F1EA] inline-flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">{docName || 'Wybierz PDF / skan KRS'}</span>
                  <Upload className="w-3.5 h-3.5 text-[#C6A86B] shrink-0" />
                </button>
                {docHash && (
                  <p className="text-[10px] font-mono text-[#34D399]">
                    SHA-256: {shortHash(docHash)}
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-start gap-3 pt-3 border-t border-white/[0.08] cursor-pointer text-xs text-[#9B9CA3] leading-relaxed">
              <input
                type="checkbox"
                checked={nonRecourseAccepted}
                onChange={(e) => setNonRecourseAccepted(e.target.checked)}
                className="mt-0.5 accent-[#C6A86B]"
              />
              <span>
                Potwierdzam, że umowa leasingu / najmu zostanie zawarta bezpośrednio pomiędzy moim
                podmiotem a <strong className="text-[#F4F1EA]">{selectedModel.lessorPartner}</strong>,
                z pełnym wyłączeniem odpowiedzialności bilansowej Ghost Drive, Holding MTC oraz
                MicroTechCorp.
              </span>
            </label>
          </div>
        </div>

        {/* Sticky Cost Comparison & Submit */}
        <aside className="lg:col-span-5 border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6 lg:sticky lg:top-20">
          <div className="space-y-1">
            <p className="text-xs text-[#C6A86B]">Przewaga kosztowa modelu bezpośredniego</p>
            <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
              Ghost Drive EV vs klasyczny bank
            </h3>
          </div>

          <div className="space-y-4 border-y border-white/[0.08] py-5">
            <div className="flex items-baseline justify-between">
              <div>
                <p className="text-sm font-semibold text-[#F4F1EA]">Rata Ghost Drive Direct</p>
                <p className="text-xs text-[#34D399]">
                  Oprocentowanie {calc.ghostAnnualRatePct}% · bez kosztów salonu
                </p>
              </div>
              <p className="font-mono text-2xl sm:text-3xl text-[#C6A86B] tabular-nums">
                {formatCurrencyPln(calc.ghostMonthlyRate)}
              </p>
            </div>

            <div className="flex items-baseline justify-between text-[#9B9CA3]">
              <div>
                <p className="text-xs">Tradycyjny leasing bankowy + salon</p>
                <p className="text-[11px] text-[#6F727A]">
                  Średnio {calc.bankAnnualRatePct}% + marża sieci dealerskiej
                </p>
              </div>
              <p className="font-mono text-base line-through tabular-nums">
                {formatCurrencyPln(calc.bankMonthlyRate)}
              </p>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex justify-between text-xs">
              <span className="text-[#9B9CA3]">Oszczędność w całym okresie ({termMonths} mies.)</span>
              <span className="font-mono text-[#34D399] font-medium tabular-nums">
                +{formatCurrencyPln(calc.totalSavingsPln)}
              </span>
            </div>

            <div className="flex justify-between text-xs text-[#6F727A]">
              <span>Prowizja producencka / platformy (2,4%)</span>
              <span className="font-mono tabular-nums">
                {formatCurrencyPln(calc.platformMarginPln)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#6F727A]">
              <span>Szacowany odbiór pojazdu</span>
              <span className="font-mono tabular-nums">{selectedModel.deliveryWeeks} tyg.</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-4 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 cursor-pointer transition-colors"
          >
            {submitting
              ? 'Przesyłanie wniosku...'
              : isSignedIn
                ? 'Złóż wniosek leasingowy EV'
                : 'Zaloguj i złóż wniosek'}
          </button>

          <p className="text-[11px] text-[#6F727A] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C6A86B] shrink-0" />
            Wniosek zapisywany jest w izolowanej kolekcji dostępnej wyłącznie dla Ciebie i audytu.
          </p>
        </aside>
      </form>

      {/* Applications history */}
      {isSignedIn && applications.length > 0 && (
        <section className="space-y-4 pt-4">
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Twoje wnioski leasingowe EV ({applications.length})
          </h2>
          <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#0E1014] text-[#9B9CA3]">
                <tr>
                  <th className="py-3 px-4 font-medium">Pojazd i leasingodawca</th>
                  <th className="py-3 px-4 font-medium">Firma / NIP</th>
                  <th className="py-3 px-4 font-medium">Parametry</th>
                  <th className="py-3 px-4 font-medium text-right">Rata mies.</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4">
                      <p className="text-sm font-medium text-[#F4F1EA]">{app.vehicleName}</p>
                      <p className="text-[#9B9CA3]">{app.lessorPartner}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#F4F1EA]">{app.companyName}</p>
                      <p className="font-mono text-[#9B9CA3]">
                        NIP {app.nip} · {app.krsOrCeidg}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#9B9CA3] tabular-nums whitespace-nowrap">
                      {app.termMonths} mies. · wpł. {app.downPaymentPct}% · wykup {app.buyoutPct}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm text-[#F4F1EA] tabular-nums whitespace-nowrap">
                      {formatCurrencyPln(app.monthlyRatePln)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={
                          app.status === 'approved' || app.status === 'contract_signed'
                            ? 'text-[#34D399] font-medium'
                            : app.status === 'rejected'
                              ? 'text-[#F87171] font-medium'
                              : 'text-[#FBBF24] font-medium'
                        }
                      >
                        {LEASING_STATUS_LABELS[app.status] ?? app.status}
                      </span>
                      {app.adminNote && (
                        <p className="text-[11px] text-[#9B9CA3] mt-0.5">{app.adminNote}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Direct Contract Preview Modal */}
      {showContractPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl border border-white/15 bg-[#13161B] p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div>
                <p className="text-xs text-[#C6A86B]">Wzór umowy bezpośredniej (Non-Recourse)</p>
                <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                  Umowa leasingu operacyjnego EV · Klient ↔ Leasingodawca
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowContractPreview(false)}
                className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#9B9CA3] leading-relaxed font-sans">
              <p>
                <strong className="text-[#F4F1EA]">§1. Strony umowy:</strong> Umowa zawierana jest
                bezpośrednio pomiędzy{' '}
                <span className="text-[#F4F1EA]">
                  {companyName || '[Nazwa podmiotu klienta]'} (NIP: {nipCheck.normalized || '__________'})
                </span>{' '}
                jako Korzystającym a{' '}
                <span className="text-[#F4F1EA]">{selectedModel.lessorPartner}</span> jako
                Finansującym.
              </p>
              <p>
                <strong className="text-[#F4F1EA]">§2. Przedmiot umowy:</strong> Pojazd elektryczny{' '}
                <span className="text-[#F4F1EA]">{selectedModel.name}</span> o wartości{' '}
                <span className="font-mono text-[#F4F1EA]">
                  {formatCurrencyPln(selectedModel.pricePln)}
                </span>
                . Okres: <span className="font-mono">{termMonths}</span> miesięcy, opłata wstępna{' '}
                <span className="font-mono">{downPaymentPct}%</span>, wartość końcowa{' '}
                <span className="font-mono">{buyoutPct}%</span>, szacowana rata miesięczna{' '}
                <span className="font-mono text-[#C6A86B]">
                  {formatCurrencyPln(calc.ghostMonthlyRate)}
                </span>
                .
              </p>
              <p>
                <strong className="text-[#F4F1EA]">
                  §3. Wyłączenie odpowiedzialności bilansowej platformy:
                </strong>{' '}
                Operator platformy Ghost Drive (autonomiczna jednostka Holding MTC / MicroTechCorp)
                nie jest stroną umowy finansowania, nie udziela poręczeń ani gwarancji zapłaty i nie
                ponosi odpowiedzialności bilansowej za zobowiązania wynikające z niniejszej umowy.
                Wynagrodzeniem platformy jest wyłącznie transparentna prowizja producencka/partnerska
                w wysokości <span className="font-mono">2,4%</span>.
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setNonRecourseAccepted(true);
                  setShowContractPreview(false);
                }}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Akceptuję warunki i wróć do wniosku
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
