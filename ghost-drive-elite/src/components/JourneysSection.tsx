import React, { useMemo, useState } from 'react';
import { Anchor, ArrowDown, ArrowUp, Car, Compass, Plane, Plus, Trash2 } from 'lucide-react';
import { SHOWCASE_JOURNEY } from '../data/catalog';
import { DoorToDoorJourney, JourneySegment, SegmentMode, SegmentStatus } from '../types';
import { formatCurrencyEur, formatDuration, sanitizeText } from '../utils/cryptoAndValidation';

interface JourneysSectionProps {
  journeys: DoorToDoorJourney[];
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onSaveJourney: (payload: Omit<DoorToDoorJourney, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateSegmentStatus: (journeyId: string, segments: JourneySegment[]) => Promise<void>;
}

const MODE_META: Record<
  SegmentMode,
  { label: string; defaultConnector: string; defaultCostEur: number; defaultDuration: number; icon: 'car' | 'plane' | 'heli' | 'yacht' }
> = {
  limousine: {
    label: 'Limuzyna VIP (drzwi)',
    defaultConnector: 'Ghost Fleet Direct',
    defaultCostEur: 650,
    defaultDuration: 40,
    icon: 'car',
  },
  fbo_transfer: {
    label: 'Transfer lotniskowy / FBO',
    defaultConnector: 'ChauffeurNet EU API',
    defaultCostEur: 480,
    defaultDuration: 30,
    icon: 'car',
  },
  private_jet: {
    label: 'Prywatny odrzutowiec',
    defaultConnector: 'Avinode API (Sandbox)',
    defaultCostEur: 32000,
    defaultDuration: 180,
    icon: 'plane',
  },
  commercial_first: {
    label: 'Rejs międzynarodowy First Class',
    defaultConnector: 'Amadeus NDC API',
    defaultCostEur: 9400,
    defaultDuration: 490,
    icon: 'plane',
  },
  helicopter: {
    label: 'Lot helikopterem VIP',
    defaultConnector: 'HeliNet / Blade API',
    defaultCostEur: 4950,
    defaultDuration: 25,
    icon: 'heli',
  },
  marine_transfer: {
    label: 'Transfer morski / tender',
    defaultConnector: 'Boatbookings API',
    defaultCostEur: 1500,
    defaultDuration: 20,
    icon: 'yacht',
  },
  yacht: {
    label: 'Czarter jachtu / rejs',
    defaultConnector: 'YachtWorld Charter API',
    defaultCostEur: 28000,
    defaultDuration: 240,
    icon: 'yacht',
  },
};

const SEG_STATUS_FLOW: SegmentStatus[] = ['scheduled', 'confirmed', 'en_route', 'completed'];
const SEG_STATUS_TEXT: Record<SegmentStatus, { label: string; cls: string }> = {
  scheduled: { label: 'Zaplanowany', cls: 'text-[#9B9CA3]' },
  confirmed: { label: 'Potwierdzony', cls: 'text-[#34D399]' },
  en_route: { label: 'W trakcie realizacji', cls: 'text-[#C6A86B]' },
  completed: { label: 'Zakończony', cls: 'text-[#F4F1EA]' },
};

function ModeIcon({ mode }: { mode: SegmentMode }) {
  const kind = MODE_META[mode].icon;
  if (kind === 'plane') return <Plane className="w-4 h-4 text-[#C6A86B]" />;
  if (kind === 'yacht') return <Anchor className="w-4 h-4 text-[#C6A86B]" />;
  if (kind === 'heli') return <Compass className="w-4 h-4 text-[#C6A86B]" />;
  return <Car className="w-4 h-4 text-[#C6A86B]" />;
}

export function JourneysSection({
  journeys,
  isSignedIn,
  onRequireAuth,
  onSaveJourney,
  onUpdateSegmentStatus,
}: JourneysSectionProps) {
  const allJourneys = useMemo(() => [SHOWCASE_JOURNEY, ...journeys], [journeys]);
  const [selectedId, setSelectedId] = useState<string>(SHOWCASE_JOURNEY.id);
  const [creating, setCreating] = useState(false);

  // Builder state
  const [title, setTitle] = useState('Warszawa → Tokio → Wyspy Seto (Jacht)');
  const [departureDate, setDepartureDate] = useState('2026-12-22');
  const [passengers, setPassengers] = useState(2);
  const [draftSegments, setDraftSegments] = useState<JourneySegment[]>(SHOWCASE_JOURNEY.segments);

  // Quick-add segment form
  const [segMode, setSegMode] = useState<SegmentMode>('helicopter');
  const [segOrigin, setSegOrigin] = useState('');
  const [segDest, setSegDest] = useState('');
  const [segDep, setSegDep] = useState('14:00');
  const [segArr, setSegArr] = useState('14:30');
  const [segDur, setSegDur] = useState(30);
  const [segOperator, setSegOperator] = useState('');
  const [segCost, setSegCost] = useState(4950);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const activeJourney = allJourneys.find((j) => j.id === selectedId) ?? allJourneys[0];

  const draftTotals = useMemo(() => {
    const mins = draftSegments.reduce((s, seg) => s + seg.durationMinutes, 0);
    const eur = draftSegments.reduce((s, seg) => s + seg.costEur, 0);
    return { mins, eur };
  }, [draftSegments]);

  const handleModeChange = (mode: SegmentMode) => {
    setSegMode(mode);
    setSegCost(MODE_META[mode].defaultCostEur);
    setSegDur(MODE_META[mode].defaultDuration);
  };

  const handleAddSegment = () => {
    if (draftSegments.length >= 12) return;
    const origin = sanitizeText(segOrigin, 120) || 'Punkt początkowy';
    const dest = sanitizeText(segDest, 120) || 'Punkt docelowy';
    const operator = sanitizeText(segOperator, 100) || MODE_META[segMode].label;
    const seg: JourneySegment = {
      id: `seg-${Date.now().toString(36)}`,
      mode: segMode,
      origin,
      destination: dest,
      departureTime: segDep,
      arrivalTime: segArr,
      durationMinutes: Math.max(5, Number(segDur) || 30),
      operator,
      apiConnector: MODE_META[segMode].defaultConnector,
      costEur: Math.max(0, Number(segCost) || 0),
      status: 'scheduled',
    };
    setDraftSegments((prev) => [...prev, seg]);
    setSegOrigin('');
    setSegDest('');
    setSegOperator('');
  };

  const moveSegment = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftSegments.length) return;
    const copy = [...draftSegments];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setDraftSegments(copy);
  };

  const handleSaveNewJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (draftSegments.length === 0) {
      setMessage('Dodaj przynajmniej jeden etap podróży.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await onSaveJourney({
        title: sanitizeText(title, 140),
        departureDate: sanitizeText(departureDate, 40),
        passengers: Math.max(1, Math.min(24, passengers)),
        totalDurationMinutes: draftTotals.mins,
        estimatedTotalEur: draftTotals.eur,
        status: 'confirmed',
        segments: draftSegments,
      });
      setCreating(false);
      setMessage('Harmonogram door-to-door został zapisany i zsynchronizowany z Firestore.');
    } catch {
      setMessage('Błąd zapisu podróży. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };

  const cycleStatus = async (journey: DoorToDoorJourney, segId: string) => {
    if (journey.isShowcase) {
      setMessage('To jest trasa pokazowa. Kliknij „Nowa podróż”, aby zapisać własny harmonogram z edycją statusów na żywo.');
      return;
    }
    const updated = journey.segments.map((seg) => {
      if (seg.id !== segId) return seg;
      const nextIdx = (SEG_STATUS_FLOW.indexOf(seg.status) + 1) % SEG_STATUS_FLOW.length;
      return { ...seg, status: SEG_STATUS_FLOW[nextIdx] };
    });
    await onUpdateSegmentStatus(journey.id, updated);
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">02. Logistyka globalna</p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Organizator podróży Door-to-Door
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Jeden spójny harmonogram łączący odbiór spod drzwi, terminal FBO, przelot na drugą stronę
            świata, lot helikopterem, transfer morski oraz czarter jachtu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="px-5 py-2.5 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          {creating ? 'Wróć do harmonogramów' : 'Nowa podróż wieloetapowa'}
        </button>
      </div>

      {message && (
        <div className="p-4 border border-[#C6A86B]/40 bg-[#13161B] text-sm text-[#F4F1EA] flex items-center justify-between gap-4">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-xs text-[#C6A86B] hover:underline whitespace-nowrap cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      )}

      {creating ? (
        <form onSubmit={handleSaveNewJourney} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-5">
              <h2 className="font-serif-display text-2xl text-[#F4F1EA]">Parametry podróży</h2>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <label className="sm:col-span-6 space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Nazwa operacji / trasy</span>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>
                <label className="sm:col-span-4 space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Data rozpoczęcia</span>
                  <input
                    type="date"
                    required
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] font-mono tabular-nums focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1.5 block">
                  <span className="text-xs text-[#9B9CA3]">Osoby</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={passengers}
                    onChange={(e) => setPassengers(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-sm text-[#F4F1EA] font-mono tabular-nums focus:border-[#C6A86B] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Editable segments */}
            <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
                  Etapy harmonogramu ({draftSegments.length}/12)
                </h2>
                <button
                  type="button"
                  onClick={() => setDraftSegments([])}
                  className="text-xs text-[#9B9CA3] hover:text-[#F87171] cursor-pointer"
                >
                  Wyczyść etapy
                </button>
              </div>

              {draftSegments.length === 0 ? (
                <p className="text-sm text-[#6F727A] py-6 text-center">
                  Dodaj pierwszy etap poniżej (np. odbiór limuzyną spod drzwi).
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#0A0B0D]">
                  {draftSegments.map((seg, idx) => (
                    <div key={seg.id} className="p-4 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="font-mono text-xs text-[#C6A86B] mt-0.5">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 text-xs text-[#9B9CA3]">
                            <ModeIcon mode={seg.mode} />
                            <span>{MODE_META[seg.mode].label}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {seg.departureTime}–{seg.arrivalTime} ({formatDuration(seg.durationMinutes)})
                            </span>
                          </div>
                          <p className="text-sm text-[#F4F1EA] font-medium truncate">
                            {seg.origin} → {seg.destination}
                          </p>
                          <p className="text-xs text-[#6F727A]">
                            {seg.operator} · API: {seg.apiConnector}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs text-[#F4F1EA] tabular-nums mr-2">
                          {formatCurrencyEur(seg.costEur)}
                        </span>
                        <button
                          type="button"
                          onClick={() => moveSegment(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-[#9B9CA3] hover:text-[#F4F1EA] disabled:opacity-30 cursor-pointer"
                          aria-label="Przesuń w górę"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSegment(idx, 1)}
                          disabled={idx === draftSegments.length - 1}
                          className="p-1 text-[#9B9CA3] hover:text-[#F4F1EA] disabled:opacity-30 cursor-pointer"
                          aria-label="Przesuń w dół"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftSegments((prev) => prev.filter((s) => s.id !== seg.id))}
                          className="p-1 text-[#9B9CA3] hover:text-[#F87171] cursor-pointer"
                          aria-label="Usuń etap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Add segment form */}
              <div className="pt-4 border-t border-white/[0.08] space-y-4">
                <p className="text-xs text-[#C6A86B]">Dodaj nowy etap</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={segMode}
                    onChange={(e) => handleModeChange(e.target.value as SegmentMode)}
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  >
                    {(Object.keys(MODE_META) as SegmentMode[]).map((m) => (
                      <option key={m} value={m}>
                        {MODE_META[m].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={segOrigin}
                    onChange={(e) => setSegOrigin(e.target.value)}
                    placeholder="Skąd (np. Lotnisko Haneda FBO)"
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={segDest}
                    onChange={(e) => setSegDest(e.target.value)}
                    placeholder="Dokąd (np. Marina Takamatsu)"
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                  <input
                    type="time"
                    value={segDep}
                    onChange={(e) => setSegDep(e.target.value)}
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] font-mono"
                  />
                  <input
                    type="time"
                    value={segArr}
                    onChange={(e) => setSegArr(e.target.value)}
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] font-mono"
                  />
                  <input
                    type="number"
                    min={5}
                    value={segDur}
                    onChange={(e) => setSegDur(Number(e.target.value))}
                    placeholder="Czas (min)"
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] font-mono"
                  />
                  <input
                    type="text"
                    value={segOperator}
                    onChange={(e) => setSegOperator(e.target.value)}
                    placeholder="Operator / jednostka"
                    className="sm:col-span-2 px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={segCost}
                    onChange={(e) => setSegCost(Number(e.target.value))}
                    placeholder="Koszt EUR"
                    className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddSegment}
                  disabled={draftSegments.length >= 12}
                  className="px-4 py-2 text-xs font-medium border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Dodaj etap do harmonogramu
                </button>
              </div>
            </div>
          </div>

          <aside className="lg:col-span-4 border border-white/[0.08] bg-[#13161B] p-6 space-y-5 lg:sticky lg:top-20">
            <h3 className="font-serif-display text-2xl text-[#F4F1EA]">Bilans operacji</h3>
            <div className="space-y-3 text-sm border-y border-white/[0.08] py-4">
              <div className="flex justify-between">
                <span className="text-[#9B9CA3]">Liczba etapów</span>
                <span className="font-mono tabular-nums">{draftSegments.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9B9CA3]">Łączny czas podróży</span>
                <span className="font-mono tabular-nums">{formatDuration(draftTotals.mins)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9B9CA3]">Pasażerowie</span>
                <span className="font-mono tabular-nums">{passengers}</span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-white/[0.06]">
                <span className="text-[#9B9CA3]">Budżet szacowany</span>
                <span className="font-mono text-xl text-[#C6A86B] tabular-nums">
                  {formatCurrencyEur(draftTotals.eur)}
                </span>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving || draftSegments.length === 0}
              className="w-full py-3 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 cursor-pointer"
            >
              {saving
                ? 'Zapisywanie...'
                : isSignedIn
                  ? 'Zapisz harmonogram Door-to-Door'
                  : 'Zaloguj i zapisz podróż'}
            </button>
          </aside>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left selector */}
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs text-[#9B9CA3]">Dostępne harmonogramy ({allJourneys.length})</p>
            <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#13161B]">
              {allJourneys.map((j) => {
                const active = j.id === activeJourney.id;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedId(j.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer space-y-1.5 ${
                      active ? 'bg-[#181C23]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#9B9CA3]">
                      <span className={active ? 'text-[#C6A86B]' : ''}>
                        {j.isShowcase ? 'Trasa pokazowa' : 'Zapisana w Firestore'}
                      </span>
                      <span className="font-mono tabular-nums">{j.departureDate}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#F4F1EA]">{j.title}</p>
                    <p className="text-xs text-[#9B9CA3] font-mono tabular-nums">
                      {j.segments.length} etapów · {formatDuration(j.totalDurationMinutes)} ·{' '}
                      {formatCurrencyEur(j.estimatedTotalEur)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right master timeline */}
          <div className="lg:col-span-8 border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
              <div className="space-y-1">
                <p className="text-xs text-[#C6A86B]">
                  {activeJourney.departureDate} · {activeJourney.passengers} pasażerów
                </p>
                <h2 className="font-serif-display text-2xl sm:text-3xl text-[#F4F1EA]">
                  {activeJourney.title}
                </h2>
              </div>
              <div className="text-left sm:text-right font-mono tabular-nums">
                <p className="text-xl text-[#F4F1EA]">
                  {formatCurrencyEur(activeJourney.estimatedTotalEur)}
                </p>
                <p className="text-xs text-[#9B9CA3]">
                  Łącznie {formatDuration(activeJourney.totalDurationMinutes)}
                </p>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {activeJourney.segments.map((seg, idx) => {
                const st = SEG_STATUS_TEXT[seg.status] ?? SEG_STATUS_TEXT.scheduled;
                return (
                  <div
                    key={seg.id}
                    className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center"
                  >
                    <div className="sm:col-span-2 flex sm:flex-col items-center sm:items-start gap-2 font-mono text-xs tabular-nums">
                      <span className="text-[#C6A86B]">Etap {String(idx + 1).padStart(2, '0')}</span>
                      <span className="text-[#F4F1EA]">
                        {seg.departureTime} – {seg.arrivalTime}
                      </span>
                      <span className="text-[#6F727A]">{formatDuration(seg.durationMinutes)}</span>
                    </div>

                    <div className="sm:col-span-6 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#9B9CA3]">
                        <ModeIcon mode={seg.mode} />
                        <span>{MODE_META[seg.mode].label}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#F4F1EA]">
                        {seg.origin} → {seg.destination}
                      </p>
                      <p className="text-xs text-[#6F727A]">
                        {seg.operator} · Konektor: {seg.apiConnector}
                      </p>
                    </div>

                    <div className="sm:col-span-4 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                      <span className="font-mono text-sm text-[#F4F1EA] tabular-nums">
                        {formatCurrencyEur(seg.costEur)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void cycleStatus(activeJourney, seg.id)}
                        className={`text-xs underline underline-offset-4 cursor-pointer whitespace-nowrap ${st.cls}`}
                        title="Kliknij, aby zmienić status etapu"
                      >
                        {st.label}
                      </button>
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
