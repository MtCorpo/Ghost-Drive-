import React, { useEffect, useMemo, useState } from 'react';
import { Check, MapPin, MessageSquareLock, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { CHAUFFEUR_CLASSES, ONBOARD_ACCESSORIES } from '../data/catalog';
import { BagItem, DiscretionLevel, PlannedMapRoute, VipRide } from '../types';
import { formatCurrencyEur, formatCurrencyPln, sanitizeText } from '../utils/cryptoAndValidation';
import { maskPii } from '../utils/ghostCrypto';
import { LuxuryMedia } from './LuxuryMedia';

interface RidesSectionProps {
  rides: VipRide[];
  isSignedIn: boolean;
  privacyMask?: boolean;
  initialRoute?: PlannedMapRoute | null;
  onClearInitialRoute?: () => void;
  onOpenLiveMap?: () => void;
  onOpenComms?: (roomCode?: string) => void;
  onRequireAuth: () => void;
  onCreateRide: (payload: Omit<VipRide, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<void>;
  onCancelRide: (rideId: string) => Promise<void>;
  onAddToBag: (item: Omit<BagItem, 'quantity'>) => void;
}

const DISCRETION_OPTIONS: { value: DiscretionLevel; label: string; addonPln: number; desc: string }[] = [
  {
    value: 'standard',
    label: 'Biznes Executive',
    addonPln: 0,
    desc: 'Kierowca w stroju formalnym, cisza pokładowa, Wi-Fi.',
  },
  {
    value: 'ghost_nda',
    label: 'Protokół Ghost (NDA)',
    addonPln: 650,
    desc: 'Brak zapisu historii GPS po kursie, umowa poufności, pojazd bez oznaczeń.',
  },
  {
    value: 'armored_escort',
    label: 'Eskorta i ochrona VIP',
    addonPln: 2400,
    desc: 'Oficer ochrony osobistej, rekonesans trasy, alternatywne punkty odbioru.',
  },
];

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Oczekuje na przydział', cls: 'text-[#FBBF24]' },
  confirmed: { label: 'Potwierdzony', cls: 'text-[#34D399]' },
  en_route: { label: 'Kierowca w drodze', cls: 'text-[#C6A86B]' },
  completed: { label: 'Zakończony', cls: 'text-[#9B9CA3]' },
  cancelled: { label: 'Anulowany', cls: 'text-[#F87171]' },
};

export function RidesSection({
  rides,
  isSignedIn,
  privacyMask = false,
  initialRoute,
  onClearInitialRoute,
  onOpenLiveMap,
  onOpenComms,
  onRequireAuth,
  onCreateRide,
  onCancelRide,
  onAddToBag,
}: RidesSectionProps) {
  const [activeTab, setActiveTab] = useState<'booking' | 'accessories' | 'history'>('booking');
  const [pickup, setPickup] = useState('Warszawa, ul. Mokotowska 49');
  const [dropoff, setDropoff] = useState('Lotnisko Chopina — Terminal General Aviation (FBO)');
  const [waypoints, setWaypoints] = useState<string[]>([]);
  const [newWaypoint, setNewWaypoint] = useState('');
  const [scheduledAt, setScheduledAt] = useState('2026-12-12T08:30');
  const [vehicleClassId, setVehicleClassId] = useState(CHAUFFEUR_CLASSES[0].id);
  const [discretionLevel, setDiscretionLevel] = useState<DiscretionLevel>('ghost_nda');
  const [selectedAccessories, setSelectedAccessories] = useState<string[]>(['STARLINK-MOB']);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!initialRoute) return;
    setPickup(initialRoute.pickup);
    setDropoff(initialRoute.dropoff);
    setWaypoints(initialRoute.waypoints.slice(0, 6));
    setActiveTab('booking');
    const summaryBits: string[] = [];
    if (initialRoute.distanceKm) summaryBits.push(`${initialRoute.distanceKm} km`);
    if (initialRoute.durationMinutes) summaryBits.push(`~${initialRoute.durationMinutes} min`);
    setFeedback(
      `Zaimportowano trasę z cyfrowej mapy${summaryBits.length ? ` (${summaryBits.join(' · ')})` : ''}.`,
    );
    onClearInitialRoute?.();
  }, [initialRoute, onClearInitialRoute]);

  const selectedVehicle = useMemo(
    () => CHAUFFEUR_CLASSES.find((v) => v.id === vehicleClassId) ?? CHAUFFEUR_CLASSES[0],
    [vehicleClassId],
  );

  const pricing = useMemo(() => {
    const discretion = DISCRETION_OPTIONS.find((d) => d.value === discretionLevel)?.addonPln ?? 0;
    const waypointsPln = waypoints.length * 320;
    const accessoriesPln = selectedAccessories.reduce((sum, code) => {
      const acc = ONBOARD_ACCESSORIES.find((a) => a.code === code);
      return sum + (acc?.rideAddonPln ?? 0);
    }, 0);
    const totalPln = selectedVehicle.basePln + discretion + waypointsPln + accessoriesPln;
    const commissionPln = Math.round(totalPln * (selectedVehicle.commissionPct / 100));
    return { discretion, waypointsPln, accessoriesPln, totalPln, commissionPln };
  }, [selectedVehicle, discretionLevel, waypoints, selectedAccessories]);

  const toggleAccessory = (code: string) => {
    setSelectedAccessories((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : prev.length < 10 ? [...prev, code] : prev,
    );
  };

  const addWaypoint = () => {
    const clean = sanitizeText(newWaypoint, 160);
    if (!clean || waypoints.length >= 6) return;
    setWaypoints((prev) => [...prev, clean]);
    setNewWaypoint('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    const cleanPickup = sanitizeText(pickup, 200);
    const cleanDropoff = sanitizeText(dropoff, 200);
    if (cleanPickup.length < 2 || cleanDropoff.length < 2) {
      setFeedback('Uzupełnij adres odbioru i miejsce docelowe.');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await onCreateRide({
        pickup: cleanPickup,
        dropoff: cleanDropoff,
        waypoints,
        scheduledAt: sanitizeText(scheduledAt, 40),
        vehicleClass: selectedVehicle.name,
        discretionLevel,
        accessories: selectedAccessories,
        estimatedPricePln: pricing.totalPln,
        platformCommissionPln: pricing.commissionPln,
        notes: sanitizeText(notes, 500),
      });
      setFeedback('Zlecenie przewozu VIP zostało zapisane w bazie Ghost Drive.');
      setActiveTab('history');
    } catch {
      setFeedback('Nie udało się zapisać zlecenia. Sprawdź połączenie i uprawnienia.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Header & Segmented Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">01. Mobilność lądowa</p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Organizator przewozów VIP i akcesoria
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Dyskretne transfery indywidualne i wieloetapowe z kierowcą protokołu biznesowego oraz
            dedykowane wyposażenie pokładowe klasy ultra-luxury.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#13161B] border border-white/[0.08] self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('booking')}
            className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'booking'
                ? 'bg-[#C6A86B] text-[#0A0B0D]'
                : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Planer trasy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('accessories')}
            className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'accessories'
                ? 'bg-[#C6A86B] text-[#0A0B0D]'
                : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Akcesoria ({ONBOARD_ACCESSORIES.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#C6A86B] text-[#0A0B0D]'
                : 'text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            Moje przewozy ({rides.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-4 border border-[#C6A86B]/40 bg-[#13161B] text-sm text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs text-[#C6A86B] hover:underline whitespace-nowrap cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {activeTab === 'booking' && (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-8">
            {/* Route & Waypoints */}
            <div className="border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
                  Trasa i punkty pośrednie
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenLiveMap && (
                    <button
                      type="button"
                      onClick={onOpenLiveMap}
                      className="px-3 py-1.5 text-xs border border-[#C6A86B]/50 text-[#C6A86B] hover:bg-[#C6A86B]/10 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Zaplanuj na mapie
                    </button>
                  )}
                  {onOpenComms && (
                    <button
                      type="button"
                      onClick={() => onOpenComms()}
                      className="px-3 py-1.5 text-xs border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquareLock className="w-3.5 h-3.5 text-[#C6A86B]" />
                      Czat E2EE / Video
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <label className="space-y-2 block">
                  <span className="text-xs text-[#9B9CA3]">Miejsce odbioru</span>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={pickup}
                    onChange={(e) => setPickup(e.target.value)}
                    placeholder="Adres, hotel lub rezydencja"
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>

                <label className="space-y-2 block">
                  <span className="text-xs text-[#9B9CA3]">Data i godzina podstawienia</span>
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] font-mono tabular-nums focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>
              </div>

              {/* Waypoints */}
              <div className="space-y-3">
                <span className="text-xs text-[#9B9CA3] block">
                  Przystanki pośrednie ({waypoints.length}/6 · +320 PLN za przystanek)
                </span>
                {waypoints.length > 0 && (
                  <ul className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0A0B0D]">
                    {waypoints.map((wp, idx) => (
                      <li key={`${wp}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                        <span>
                          <span className="font-mono text-xs text-[#C6A86B] mr-2">0{idx + 1}.</span>
                          {wp}
                        </span>
                        <button
                          type="button"
                          onClick={() => setWaypoints((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#9B9CA3] hover:text-[#F87171] p-1 cursor-pointer"
                          aria-label="Usuń przystanek"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={160}
                    value={newWaypoint}
                    onChange={(e) => setNewWaypoint(e.target.value)}
                    placeholder="Dodaj punkt pośredni (np. kancelaria, spotkanie zarządu)"
                    className="flex-1 px-3.5 py-2 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addWaypoint}
                    disabled={!newWaypoint.trim() || waypoints.length >= 6}
                    className="px-4 py-2 text-xs font-medium border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-40 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Dodaj punkt
                  </button>
                </div>
              </div>

              <label className="space-y-2 block">
                <span className="text-xs text-[#9B9CA3]">Miejsce docelowe</span>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={dropoff}
                  onChange={(e) => setDropoff(e.target.value)}
                  placeholder="Lotnisko FBO, lądowisko helikopterów, adres"
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </label>
            </div>

            {/* Vehicle Class */}
            <div className="border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-5">
              <h2 className="font-serif-display text-2xl text-[#F4F1EA]">Klasa pojazdu</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {CHAUFFEUR_CLASSES.map((vc) => {
                  const active = vc.id === vehicleClassId;
                  return (
                    <button
                      key={vc.id}
                      type="button"
                      onClick={() => setVehicleClassId(vc.id)}
                      className={`text-left p-4 border transition-colors cursor-pointer space-y-2 ${
                        active
                          ? 'border-[#C6A86B] bg-[#181C23]'
                          : 'border-white/[0.08] bg-[#0A0B0D] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#C6A86B]">{vc.tier}</span>
                        <span className="font-mono text-[#F4F1EA] tabular-nums">
                          {formatCurrencyPln(vc.basePln)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#F4F1EA]">{vc.name}</p>
                      <p className="text-xs text-[#9B9CA3]">
                        {vc.seats} pasażerów · {vc.luggage} walizki · {vc.rangeNote}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Discretion & Onboard Accessories */}
            <div className="border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
              <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
                Poziom dyskrecji i wyposażenie pokładowe
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {DISCRETION_OPTIONS.map((opt) => {
                  const active = opt.value === discretionLevel;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDiscretionLevel(opt.value)}
                      className={`text-left p-4 border transition-colors cursor-pointer space-y-1.5 ${
                        active
                          ? 'border-[#C6A86B] bg-[#181C23]'
                          : 'border-white/[0.08] bg-[#0A0B0D] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#F4F1EA]">{opt.label}</span>
                        <span className="font-mono text-[#C6A86B] tabular-nums">
                          {opt.addonPln > 0 ? `+${opt.addonPln}` : 'W cenie'}
                        </span>
                      </div>
                      <p className="text-xs text-[#9B9CA3] leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 pt-2">
                <p className="text-xs text-[#9B9CA3]">Dołącz akcesoria na czas przejazdu</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ONBOARD_ACCESSORIES.map((acc) => {
                    const checked = selectedAccessories.includes(acc.code);
                    return (
                      <button
                        key={acc.code}
                        type="button"
                        onClick={() => toggleAccessory(acc.code)}
                        className={`flex items-center justify-between gap-3 p-3.5 border text-left transition-colors cursor-pointer ${
                          checked
                            ? 'border-[#C6A86B] bg-[#181C23]'
                            : 'border-white/[0.08] bg-[#0A0B0D] hover:border-white/20'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#F4F1EA] truncate">{acc.name}</p>
                          <p className="text-[11px] text-[#9B9CA3]">{acc.category}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-xs text-[#C6A86B] tabular-nums">
                            +{acc.rideAddonPln} PLN
                          </span>
                          <span
                            className={`w-4 h-4 border flex items-center justify-center ${
                              checked ? 'border-[#C6A86B] bg-[#C6A86B] text-[#0A0B0D]' : 'border-white/25'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="space-y-2 block">
                <span className="text-xs text-[#9B9CA3]">Wytyczne dla kierowcy i concierge (opcjonalnie)</span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferowana temperatura, napoje, kod wjazdu, język kierowcy..."
                  className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Sticky Summary */}
          <aside className="lg:col-span-4 border border-white/[0.08] bg-[#13161B] p-6 space-y-6 lg:sticky lg:top-20">
            <div className="space-y-1">
              <p className="text-xs text-[#C6A86B]">Podsumowanie taryfy</p>
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">{selectedVehicle.name}</h3>
            </div>

            <div className="space-y-3 text-sm border-y border-white/[0.08] py-4">
              <div className="flex justify-between gap-2">
                <span className="text-[#9B9CA3]">Taryfa bazowa VIP</span>
                <span className="font-mono tabular-nums">{formatCurrencyPln(selectedVehicle.basePln)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9B9CA3]">Punkty pośrednie ({waypoints.length})</span>
                <span className="font-mono tabular-nums">{formatCurrencyPln(pricing.waypointsPln)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9B9CA3]">Protokół dyskrecji</span>
                <span className="font-mono tabular-nums">{formatCurrencyPln(pricing.discretion)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#9B9CA3]">Akcesoria ({selectedAccessories.length})</span>
                <span className="font-mono tabular-nums">{formatCurrencyPln(pricing.accessoriesPln)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#9B9CA3]">Szacowana kwota brutto</span>
                <span className="font-mono text-2xl text-[#F4F1EA] tabular-nums">
                  {formatCurrencyPln(pricing.totalPln)}
                </span>
              </div>
              <p className="text-xs text-[#6F727A] flex justify-between">
                <span>Prowizja platformy Ghost Drive ({selectedVehicle.commissionPct}%)</span>
                <span className="font-mono tabular-nums">{formatCurrencyPln(pricing.commissionPln)}</span>
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Zapisywanie zlecenia...'
                : isSignedIn
                  ? 'Zarezerwuj przewóz VIP'
                  : 'Zaloguj i zarezerwuj przewóz'}
            </button>

            <p className="text-xs text-[#6F727A] leading-relaxed">
              Rozliczenie prowizyjne bez pośredników bankowych. Rezerwację można bezpłatnie anulować
              do momentu podstawienia pojazdu.
            </p>
          </aside>
        </form>
      )}

      {activeTab === 'accessories' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {ONBOARD_ACCESSORIES.map((acc) => (
            <div
              key={acc.id}
              className="border border-white/[0.08] bg-[#13161B] flex flex-col justify-between"
            >
              <div className="aspect-[4/3] w-full">
                <LuxuryMedia
                  imageKey="editorial_accessory"
                  alt={acc.name}
                  label={acc.name}
                  sublabel={`${acc.category} · ${acc.leadNote}`}
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#9B9CA3]">
                    <span>{acc.category}</span>
                    <span className="font-mono text-[#6F727A]">{acc.code}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[#F4F1EA]">{acc.name}</h3>
                  <p className="text-sm text-[#9B9CA3] leading-relaxed">{acc.description}</p>
                </div>

                <div className="pt-4 border-t border-white/[0.08] space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-[#9B9CA3]">Zakup na własność</span>
                    <span className="font-mono text-lg text-[#F4F1EA] tabular-nums">
                      {formatCurrencyEur(acc.purchasePriceEur)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onAddToBag({
                          id: acc.id,
                          title: acc.name,
                          categoryLabel: `Akcesorium VIP · ${acc.category}`,
                          priceEur: acc.purchasePriceEur,
                          source: 'accessory',
                        })
                      }
                      className="flex-1 py-2.5 px-3 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      Dodaj do koszyka
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedAccessories.includes(acc.code)) toggleAccessory(acc.code);
                        setActiveTab('booking');
                      }}
                      className="py-2.5 px-3 text-xs border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] whitespace-nowrap cursor-pointer"
                    >
                      Do kursu (+{acc.rideAddonPln} PLN)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="border border-white/[0.08] bg-[#13161B]">
          {!isSignedIn ? (
            <div className="p-12 text-center space-y-4">
              <p className="font-serif-display text-2xl text-[#F4F1EA]">
                Zaloguj się, aby zobaczyć swoje przewozy
              </p>
              <p className="text-sm text-[#9B9CA3] max-w-md mx-auto">
                Historia przejazdów VIP oraz trasy objęte protokołem Ghost NDA są prywatne i
                izolowane wyłącznie dla właściciela konta.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-5 py-2.5 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] cursor-pointer"
              >
                Zaloguj przez Google
              </button>
            </div>
          ) : rides.length === 0 ? (
            <div className="p-12 text-center space-y-4">
              <p className="font-serif-display text-2xl text-[#F4F1EA]">Brak zapisanych przewozów</p>
              <p className="text-sm text-[#9B9CA3]">
                Skonfiguruj pierwszą trasę biznesową lub transfer na lotnisko FBO.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('booking')}
                className="px-5 py-2.5 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] cursor-pointer"
              >
                Zaplanuj pierwszy przewóz
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs text-[#9B9CA3] bg-[#0E1014]">
                  <tr>
                    <th className="py-3.5 px-5 font-medium">Termin</th>
                    <th className="py-3.5 px-5 font-medium">Trasa</th>
                    <th className="py-3.5 px-5 font-medium">Pojazd i protokół</th>
                    <th className="py-3.5 px-5 font-medium text-right">Kwota</th>
                    <th className="py-3.5 px-5 font-medium">Status</th>
                    <th className="py-3.5 px-5 font-medium text-right">Akcja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {rides.map((ride) => {
                    const st = STATUS_LABELS[ride.status] ?? STATUS_LABELS.pending;
                    return (
                      <tr key={ride.id} className="hover:bg-white/[0.02]">
                        <td className="py-4 px-5 font-mono text-xs text-[#F4F1EA] whitespace-nowrap tabular-nums">
                          {ride.scheduledAt.replace('T', ' ')}
                        </td>
                        <td className="py-4 px-5">
                          <p className="text-[#F4F1EA] font-medium">
                            {maskPii(ride.pickup, privacyMask, 'address')}
                          </p>
                          <p className="text-xs text-[#9B9CA3]">
                            → {maskPii(ride.dropoff, privacyMask, 'address')}
                            {ride.waypoints.length > 0 && ` · ${ride.waypoints.length} przyst.`}
                          </p>
                        </td>
                        <td className="py-4 px-5 text-xs text-[#9B9CA3]">
                          <p className="text-[#F4F1EA]">{ride.vehicleClass}</p>
                          <p>
                            {ride.discretionLevel === 'ghost_nda'
                              ? 'Protokół Ghost NDA'
                              : ride.discretionLevel === 'armored_escort'
                                ? 'Eskorta VIP'
                                : 'Biznes Executive'}
                            {ride.accessories.length > 0 && ` · ${ride.accessories.length} akc.`}
                          </p>
                        </td>
                        <td className="py-4 px-5 text-right font-mono tabular-nums text-[#F4F1EA] whitespace-nowrap">
                          {formatCurrencyPln(ride.estimatedPricePln)}
                        </td>
                        <td className={`py-4 px-5 text-xs font-medium whitespace-nowrap ${st.cls}`}>
                          {st.label}
                        </td>
                        <td className="py-4 px-5 text-right whitespace-nowrap space-x-3">
                          {onOpenComms && ride.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => onOpenComms(`GD-${ride.id.slice(0, 8).toUpperCase()}`)}
                              className="text-xs text-[#C6A86B] hover:underline underline-offset-4 cursor-pointer"
                            >
                              Czat / Video
                            </button>
                          )}
                          {(ride.status === 'pending' || ride.status === 'confirmed') && !ride.isShowcase ? (
                            <button
                              type="button"
                              onClick={() => onCancelRide(ride.id)}
                              className="text-xs text-[#9B9CA3] hover:text-[#F87171] underline underline-offset-4 cursor-pointer"
                            >
                              Anuluj
                            </button>
                          ) : (
                            !onOpenComms && <span className="text-xs text-[#6F727A]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
