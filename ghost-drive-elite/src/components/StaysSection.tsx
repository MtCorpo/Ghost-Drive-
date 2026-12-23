import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { GLOBAL_STAY_PROPERTIES } from '../data/catalog';
import { StayCategory, StayProperty, StayReservation } from '../types';
import { formatCurrencyEur } from '../utils/cryptoAndValidation';
import { LuxuryMedia } from './LuxuryMedia';

interface StaysSectionProps {
  reservations: StayReservation[];
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onCreateReservation: (payload: Omit<StayReservation, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onCancelReservation: (id: string) => Promise<void>;
}

const STAY_CAT_LABELS: Record<StayCategory | 'all', string> = {
  all: 'Wszystkie',
  hotel_5: 'Hotele 5★',
  penthouse: 'Penthouse’y',
  residence: 'Rezydencje',
};

export function StaysSection({
  reservations,
  isSignedIn,
  onRequireAuth,
  onCreateReservation,
  onCancelReservation,
}: StaysSectionProps) {
  const [queryText, setQueryText] = useState('');
  const [category, setCategory] = useState<StayCategory | 'all'>('all');
  const [selectedProperty, setSelectedProperty] = useState<StayProperty | null>(null);
  const [checkIn, setCheckIn] = useState('2026-12-18');
  const [checkOut, setCheckOut] = useState('2026-12-22');
  const [guests, setGuests] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return GLOBAL_STAY_PROPERTIES.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q) ||
        p.apiConnector.toLowerCase().includes(q)
      );
    });
  }, [queryText, category]);

  const nights = useMemo(() => {
    const d1 = new Date(checkIn).getTime();
    const d2 = new Date(checkOut).getTime();
    if (Number.isNaN(d1) || Number.isNaN(d2) || d2 <= d1) return 1;
    return Math.min(60, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
  }, [checkIn, checkOut]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProperty) return;
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      await onCreateReservation({
        propertyId: selectedProperty.id,
        propertyName: selectedProperty.name,
        city: `${selectedProperty.city}, ${selectedProperty.country}`,
        category: selectedProperty.category,
        apiConnector: selectedProperty.apiConnector,
        checkIn,
        checkOut,
        guests: Math.max(1, Math.min(selectedProperty.maxGuests, guests)),
        totalEur: nights * selectedProperty.nightlyRateEur,
      });
      setNotice(`Rezerwacja w ${selectedProperty.name} (${nights} nocy) została zapisana.`);
      setSelectedProperty(null);
    } catch {
      setNotice('Nie udało się zapisać rezerwacji noclegu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">03. Globalne API noclegowe</p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Organizator noclegów 5★ i penthouse’ów
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Wyselekcjonowane apartamenty hotelowe, penthouse’y i rezydencje na całym świecie.
            Obsługa trybu testowego / demo przed podpięciem produkcyjnych endpointów API.
          </p>
        </div>

        <div className="text-xs text-[#9B9CA3] space-y-0.5 md:text-right">
          <p className="text-[#FBBF24]">Tryb konektorów: Demo Sandbox aktywny</p>
          <p>Amadeus Luxury · Sabre SynXis · Direct Feed</p>
        </div>
      </div>

      {notice && (
        <div className="p-4 border border-[#C6A86B]/40 bg-[#13161B] text-sm text-[#F4F1EA] flex items-center justify-between">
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

      {/* Search & Segmented filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#6F727A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Szukaj miasta, obiektu lub konektora API..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#13161B] border border-white/[0.08] text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08] self-start sm:self-auto overflow-x-auto">
          {(['all', 'hotel_5', 'penthouse', 'residence'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === cat ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
              }`}
            >
              {STAY_CAT_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Properties Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filtered.map((prop) => (
          <article
            key={prop.id}
            className="border border-white/[0.08] bg-[#13161B] flex flex-col justify-between group"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-[#0E1014]">
              <LuxuryMedia
                imageKey={prop.imageKey}
                alt={prop.name}
                className="group-hover:scale-[1.03] transition-transform duration-300"
              />
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#9B9CA3]">
                  <span>
                    {prop.city}, {prop.country}
                  </span>
                  <span className={prop.connectorMode === 'live_connected' ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
                    {prop.connectorMode === 'live_connected' ? 'API Live' : 'Sandbox'}
                  </span>
                </div>
                <h2 className="font-serif-display text-2xl text-[#F4F1EA]">{prop.name}</h2>
                <p className="text-xs text-[#6F727A]">
                  {STAY_CAT_LABELS[prop.category]} · {prop.areaSqm} m² · maks. {prop.maxGuests} os. · {prop.apiConnector}
                </p>
                <p className="text-sm text-[#9B9CA3] leading-relaxed">{prop.description}</p>
                <p className="text-xs text-[#9B9CA3]/85 pt-1">{prop.highlights.join(' · ')}</p>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-lg text-[#F4F1EA] tabular-nums">
                    {formatCurrencyEur(prop.nightlyRateEur)}
                  </p>
                  <p className="text-[11px] text-[#6F727A]">za noc · taryfa VIP</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProperty(prop);
                    setGuests(Math.min(2, prop.maxGuests));
                  }}
                  className="px-4 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Rezerwuj pobyt
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* User's Saved Stay Reservations */}
      {isSignedIn && reservations.length > 0 && (
        <section className="space-y-4 pt-4">
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Twoje rezerwacje noclegów ({reservations.length})
          </h2>
          <div className="border border-white/[0.08] bg-[#13161B] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] text-xs text-[#9B9CA3] bg-[#0E1014]">
                <tr>
                  <th className="py-3 px-5 font-medium">Obiekt</th>
                  <th className="py-3 px-5 font-medium">Termin</th>
                  <th className="py-3 px-5 font-medium">Konektor API</th>
                  <th className="py-3 px-5 font-medium text-right">Suma</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Akcja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {reservations.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-5">
                      <p className="text-[#F4F1EA] font-medium">{r.propertyName}</p>
                      <p className="text-xs text-[#9B9CA3]">
                        {r.city} · {r.guests} gości
                      </p>
                    </td>
                    <td className="py-3.5 px-5 font-mono text-xs tabular-nums whitespace-nowrap">
                      {r.checkIn} → {r.checkOut}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-[#9B9CA3]">{r.apiConnector}</td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrencyEur(r.totalEur)}
                    </td>
                    <td className="py-3.5 px-5 text-xs">
                      <span
                        className={
                          r.status === 'confirmed'
                            ? 'text-[#34D399]'
                            : r.status === 'cancelled'
                              ? 'text-[#F87171]'
                              : 'text-[#FBBF24]'
                        }
                      >
                        {r.status === 'confirmed'
                          ? 'Potwierdzona'
                          : r.status === 'cancelled'
                            ? 'Anulowana'
                            : 'Oczekuje na API'}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {(r.status === 'pending' || r.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => onCancelReservation(r.id)}
                          className="text-xs text-[#9B9CA3] hover:text-[#F87171] underline underline-offset-4 cursor-pointer"
                        >
                          Anuluj
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Reservation Modal */}
      {selectedProperty && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBook}
            className="w-full max-w-lg border border-white/15 bg-[#13161B] p-6 sm:p-8 space-y-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-[#C6A86B]">
                  {selectedProperty.apiConnector} ·{' '}
                  {selectedProperty.connectorMode === 'live_connected' ? 'API Live' : 'Demo Sandbox'}
                </p>
                <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                  {selectedProperty.name}
                </h3>
                <p className="text-xs text-[#9B9CA3]">
                  {selectedProperty.city}, {selectedProperty.country}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProperty(null)}
                className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
                aria-label="Zamknij okno"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Zameldowanie</span>
                <input
                  type="date"
                  required
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Wymeldowanie</span>
                <input
                  type="date"
                  required
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9B9CA3]">Goście</span>
                <input
                  type="number"
                  min={1}
                  max={selectedProperty.maxGuests}
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA]"
                />
              </label>
            </div>

            <div className="border-y border-white/[0.08] py-4 flex items-baseline justify-between">
              <span className="text-sm text-[#9B9CA3]">
                {nights} {nights === 1 ? 'noc' : nights < 5 ? 'noce' : 'nocy'} ×{' '}
                {formatCurrencyEur(selectedProperty.nightlyRateEur)}
              </span>
              <span className="font-mono text-2xl text-[#C6A86B] tabular-nums">
                {formatCurrencyEur(nights * selectedProperty.nightlyRateEur)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedProperty(null)}
                className="px-4 py-2.5 text-xs border border-white/15 text-[#F4F1EA] hover:border-white/35 cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 cursor-pointer"
              >
                {submitting
                  ? 'Wysyłanie...'
                  : isSignedIn
                    ? 'Potwierdź rezerwację'
                    : 'Zaloguj i zarezerwuj'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
