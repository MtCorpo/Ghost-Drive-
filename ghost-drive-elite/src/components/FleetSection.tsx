import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { MOD_STATUS_LABELS, SHOWCASE_FLEET_UNITS } from '../data/catalog';
import { FleetUnit, FleetUnitType } from '../types';
import { formatCurrencyEur, sanitizeText } from '../utils/cryptoAndValidation';
import { LuxuryMedia } from './LuxuryMedia';

interface FleetSectionProps {
  units: FleetUnit[];
  isSignedIn: boolean;
  isAdmin: boolean;
  onRequireAuth: () => void;
  onCreateUnit: (
    payload: Omit<FleetUnit, 'id' | 'ownerId' | 'moderationStatus' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
}

const UNIT_TYPE_LABELS: Record<FleetUnitType | 'all', string> = {
  all: 'Cała sieć',
  chauffeur_partner: 'Kierowcy z pojazdem',
  ground_ev: 'Flota lądowa EV',
  private_jet: 'Odrzutowce',
  helicopter: 'Helikoptery',
  yacht: 'Jachty i łodzie',
};

const RATE_UNIT_LABELS: Record<FleetUnit['rateUnit'], string> = {
  hour: 'godz.',
  day: 'doba',
  leg: 'odcinek',
};

function imageForType(t: FleetUnitType): 'hero' | 'evLeasing' | 'aviation' | 'yacht' {
  if (t === 'ground_ev') return 'evLeasing';
  if (t === 'helicopter') return 'aviation';
  if (t === 'yacht') return 'yacht';
  return 'hero';
}

export function FleetSection({
  units,
  isSignedIn,
  isAdmin,
  onRequireAuth,
  onCreateUnit,
}: FleetSectionProps) {
  const [filter, setFilter] = useState<FleetUnitType | 'all'>('all');
  const [showModal, setShowModal] = useState(false);

  const [name, setName] = useState('');
  const [unitType, setUnitType] = useState<FleetUnitType>('chauffeur_partner');
  const [baseCity, setBaseCity] = useState('Warszawa');
  const [registrationCode, setRegistrationCode] = useState('');
  const [capacity, setCapacity] = useState(3);
  const [rateEur, setRateEur] = useState(320);
  const [rateUnit, setRateUnit] = useState<FleetUnit['rateUnit']>('hour');
  const [ownership, setOwnership] = useState<FleetUnit['ownership']>('partner_api');
  const [apiProvider, setApiProvider] = useState('ChauffeurNet EU API');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const combined = useMemo(() => {
    const ids = new Set(units.map((u) => u.id));
    return [...units, ...SHOWCASE_FLEET_UNITS.filter((s) => !ids.has(s.id))];
  }, [units]);

  const filtered = useMemo(
    () => (filter === 'all' ? combined : combined.filter((u) => u.unitType === filter)),
    [combined, filter],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await onCreateUnit({
        name: sanitizeText(name, 140),
        unitType,
        baseCity: sanitizeText(baseCity, 80),
        registrationCode: sanitizeText(registrationCode, 40),
        capacity: Math.max(1, Math.min(60, Number(capacity) || 1)),
        rateEur: Math.max(0, Number(rateEur) || 0),
        rateUnit,
        ownership,
        apiProvider: sanitizeText(apiProvider, 80),
      });
      setShowModal(false);
      setName('');
      setRegistrationCode('');
      setFeedback(
        isAdmin
          ? 'Jednostka została dodana i natychmiast aktywowana w sieci Ghost Drive.'
          : 'Zgłoszenie jednostki/kierowcy zostało wysłane do weryfikacji administratora.',
      );
    } catch {
      setFeedback('Nie udało się zarejestrować jednostki.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">04. Sieć operacyjna i API</p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Kierowcy luksusowi, flota, lotnictwo i jachty
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Zarządzanie własną i partnerską flotą: integracje API z niezależnymi kierowcami
            posiadającymi pojazdy premium, prywatnymi odrzutowcami, śmigłowcami oraz superjachtami.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Zgłoś kierowcę lub jednostkę
        </button>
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

      {/* Segmented category filter */}
      <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08] overflow-x-auto w-fit max-w-full">
        {(Object.keys(UNIT_TYPE_LABELS) as (FleetUnitType | 'all')[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === key ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            {UNIT_TYPE_LABELS[key]}
          </button>
        ))}
      </div>

      {/* Fleet Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filtered.map((unit) => (
          <article
            key={unit.id}
            className="border border-white/[0.08] bg-[#13161B] flex flex-col justify-between"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-[#0E1014]">
              <LuxuryMedia
                imageKey={unit.imageKey ?? imageForType(unit.unitType)}
                alt={unit.name}
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#9B9CA3]">
                  <span>{UNIT_TYPE_LABELS[unit.unitType]}</span>
                  <span
                    className={
                      unit.moderationStatus === 'active'
                        ? 'text-[#34D399]'
                        : unit.moderationStatus === 'rejected'
                          ? 'text-[#F87171]'
                          : 'text-[#FBBF24]'
                    }
                  >
                    {MOD_STATUS_LABELS[unit.moderationStatus] ?? unit.moderationStatus}
                  </span>
                </div>
                <h2 className="font-serif-display text-2xl text-[#F4F1EA]">{unit.name}</h2>
                <p className="text-xs text-[#9B9CA3]">
                  Baza: {unit.baseCity} · Oznaczenie:{' '}
                  <span className="font-mono text-[#F4F1EA]">{unit.registrationCode}</span> · do{' '}
                  {unit.capacity} os.
                </p>
                {unit.specNote && <p className="text-xs text-[#6F727A]">{unit.specNote}</p>}
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex items-end justify-between gap-3 text-xs">
                <div className="text-[#9B9CA3]">
                  <p>{unit.ownership === 'own' ? 'Flota własna MTC' : 'Partner API'}</p>
                  <p className="text-[#6F727A]">{unit.apiProvider}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg text-[#F4F1EA] tabular-nums">
                    {formatCurrencyEur(unit.rateEur)}
                  </p>
                  <p className="text-[#6F727A]">/ {RATE_UNIT_LABELS[unit.rateUnit]}</p>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Add Unit / Driver Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl border border-white/15 bg-[#13161B] p-6 sm:p-8 space-y-5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#C6A86B]">Onboarding floty i partnerów API</p>
                <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                  Dodaj kierowcę lub jednostkę
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
                aria-label="Zamknij"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Nazwa jednostki / kierowca i pojazd</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={140}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="np. Jan N. — Mercedes-Maybach S680 / Cessna Citation Longitude"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Kategoria</span>
                <select
                  value={unitType}
                  onChange={(e) => setUnitType(e.target.value as FleetUnitType)}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                >
                  <option value="chauffeur_partner">Kierowca luksusowy z pojazdem</option>
                  <option value="ground_ev">Flota lądowa EV</option>
                  <option value="private_jet">Prywatny odrzutowiec</option>
                  <option value="helicopter">Helikopter</option>
                  <option value="yacht">Jacht / łódź luksusowa</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Model własności</span>
                <select
                  value={ownership}
                  onChange={(e) => setOwnership(e.target.value as FleetUnit['ownership'])}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                >
                  <option value="partner_api">Partner zewnętrzny (API)</option>
                  <option value="own">Flota własna Ghost Drive</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Miasto / baza macierzysta</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={baseCity}
                  onChange={(e) => setBaseCity(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Rejestracja / Tail / IMO</span>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={registrationCode}
                  onChange={(e) => setRegistrationCode(e.target.value)}
                  placeholder="np. SP-GHD / IMO 984122"
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Pojemność (pasażerowie)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Stawka bazowa (EUR)</span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={rateEur}
                    onChange={(e) => setRateEur(Number(e.target.value))}
                    className="flex-1 px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm font-mono text-[#F4F1EA]"
                  />
                  <select
                    value={rateUnit}
                    onChange={(e) => setRateUnit(e.target.value as FleetUnit['rateUnit'])}
                    className="px-2.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                  >
                    <option value="hour">/ godz.</option>
                    <option value="day">/ doba</option>
                    <option value="leg">/ odc.</option>
                  </select>
                </div>
              </label>

              <label className="sm:col-span-2 space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Konektor API / operator</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={apiProvider}
                  onChange={(e) => setApiProvider(e.target.value)}
                  placeholder="np. Avinode API, Boatbookings, ChauffeurNet EU"
                  className="w-full px-3 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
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
                    ? 'Zapisz w rejestrze floty'
                    : 'Zaloguj i zgłoś'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
