import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { AppSection } from '../types';
import { formatCurrencyEur } from '../utils/cryptoAndValidation';
import { LuxuryMedia } from './LuxuryMedia';

interface OverviewSectionProps {
  onNavigate: (section: AppSection, subTab?: string) => void;
  stats: {
    activeJourneys: number;
    vipRides: number;
    verifiedAssets: number;
    leasingApps: number;
    portfolioValueEur: number;
    activeConnectors: number;
  };
  isSignedIn: boolean;
  onSignIn: () => void;
}

const PILLARS: {
  id: AppSection;
  index: string;
  title: string;
  subtitle: string;
  detail: string;
  imageKey: 'hero' | 'aviation' | 'penthouse' | 'yacht' | 'watchPerfume' | 'evLeasing';
  subTab?: string;
}[] = [
  {
    id: 'rides',
    index: '01',
    title: 'Przewozy VIP i akcesoria',
    subtitle: 'Dyskretne trasy biznesowe i wyposażenie pokładowe',
    detail: 'Limuzyny elektryczne, opancerzone VR10, protokół NDA oraz akcesoria gabinetowe.',
    imageKey: 'hero',
  },
  {
    id: 'journeys',
    index: '02',
    title: 'Podróże Door-to-Door',
    subtitle: 'Drzwi → FBO → Odrzutowiec → Helikopter → Jacht',
    detail: 'Jeden harmonogram wieloetapowy na drugą stronę świata z otwartą warstwą API.',
    imageKey: 'aviation',
  },
  {
    id: 'stays',
    index: '03',
    title: 'Noclegi globalne 5★',
    subtitle: 'Hotele, penthouse’y i rezydencje przez API',
    detail: 'Integracje Amadeus Luxury, Sabre SynXis oraz bezpośrednie oferty rezydencji.',
    imageKey: 'penthouse',
  },
  {
    id: 'fleet',
    index: '04',
    title: 'Flota, lotnictwo i jachty',
    subtitle: 'Kierowcy z własną flotą oraz czartery',
    detail: 'Budowa własnej i partnerskiej sieci pojazdów, odrzutowców, śmigłowców i jachtów.',
    imageKey: 'yacht',
  },
  {
    id: 'marketplace',
    index: '05',
    title: 'Marketplace i weryfikacja',
    subtitle: 'Dobra rzadkie, aktywa i protokół SHA-256',
    detail: 'Zegarki, perfumy, biżuteria, nieruchomości oraz kryptograficzne dowody autentyczności.',
    imageKey: 'watchPerfume',
  },
  {
    id: 'leasing',
    index: '06',
    title: 'Centrum leasingu EV',
    subtitle: 'Bezpośrednie umowy Klient ↔ Leasingodawca',
    detail: 'Szybka weryfikacja NIP, zero kosztów salonów i pełna izolacja bilansowa MTC.',
    imageKey: 'evLeasing',
  },
];

export function OverviewSection({
  onNavigate,
  stats,
  isSignedIn,
  onSignIn,
}: OverviewSectionProps) {
  return (
    <div className="space-y-12 pb-12">
      {/* Split Architectural Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 border border-white/[0.08] bg-[#0E1014] items-stretch">
        <div className="lg:col-span-5 p-8 sm:p-10 lg:p-12 flex flex-col justify-between gap-10">
          <div className="space-y-6">
            <p className="text-xs text-[#C6A86B] tracking-[0.14em]">
              Holding MTC · MicroTechCorp · Autonomiczna jednostka
            </p>
            <h1 className="font-serif-display text-4xl sm:text-5xl lg:text-[3.35rem] leading-[1.06] font-medium text-[#F4F1EA]">
              Prywatna mobilność i aktywa bez kompromisów.
            </h1>
            <p className="text-[15px] text-[#9B9CA3] leading-relaxed max-w-md">
              Ghost Drive łączy dyskretne przewozy VIP, międzykontynentalne podróże door-to-door,
              zweryfikowany kryptograficznie rynek aktywów ultra-luxury oraz cyfrowe centrum
              leasingu pojazdów elektrycznych.
            </p>
          </div>

          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('journeys')}
                className="px-6 py-3 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Zaplanuj podróż
              </button>
              <button
                type="button"
                onClick={() => onNavigate('marketplace', 'verification')}
                className="px-5 py-3 text-sm font-medium border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B]/60 hover:text-[#C6A86B] transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-[#C6A86B]" />
                Protokół autentyczności
              </button>
            </div>

            <div className="pt-5 border-t border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9B9CA3]">
              <span>Odrębny bilans</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>Brak długu bankowego</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>Wyłączenie odpowiedzialności leasingowej</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 relative min-h-[300px] lg:min-h-[480px] overflow-hidden border-t lg:border-t-0 lg:border-l border-white/[0.08]">
          <LuxuryMedia
            imageKey="hero"
            alt="Obsydianowa limuzyna elektryczna VIP zaparkowana przy prywatnym odrzutowcu o zmierzchu"
            className="lg:h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0D]/80 via-[#0A0B0D]/15 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs text-[#C6A86B]">Przykładowa operacja transkontynentalna</p>
              <p className="font-serif-display text-2xl text-[#F4F1EA]">
                Warszawa FBO → Genewa → St. Barths
              </p>
            </div>
            <p className="font-mono text-xs text-[#F4F1EA]/85 tabular-nums">
              6 etapów · 14 godz. 55 min · Drzwi do jachtu
            </p>
          </div>
        </div>
      </section>

      {/* Full-width 4-column Tabular KPI Strip directly below hero */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-white/[0.08] divide-y lg:divide-y-0 divide-x divide-white/[0.08] bg-[#13161B]">
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#9B9CA3]">Zweryfikowane aktywa</p>
          <p className="font-mono text-2xl sm:text-3xl text-[#F4F1EA] tabular-nums">
            {stats.verifiedAssets}
          </p>
          <p className="text-xs text-[#34D399]">Pieczęć SHA-256 aktywna</p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#9B9CA3]">Wartość tablicy aktywów</p>
          <p className="font-mono text-2xl sm:text-3xl text-[#F4F1EA] tabular-nums">
            {formatCurrencyEur(stats.portfolioValueEur)}
          </p>
          <p className="text-xs text-[#9B9CA3]">Rynek prywatny i giełdy API</p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#9B9CA3]">Podróże i przewozy VIP</p>
          <p className="font-mono text-2xl sm:text-3xl text-[#F4F1EA] tabular-nums">
            {stats.activeJourneys + stats.vipRides}
          </p>
          <p className="text-xs text-[#9B9CA3]">
            {stats.activeJourneys} tras · {stats.vipRides} przewozów
          </p>
        </div>
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#9B9CA3]">Konektory API i leasing EV</p>
          <p className="font-mono text-2xl sm:text-3xl text-[#F4F1EA] tabular-nums">
            {stats.activeConnectors} / {stats.leasingApps}
          </p>
          <p className="text-xs text-[#9B9CA3]">Integracje · wnioski EV</p>
        </div>
      </section>

      {/* Architectural Governance & Trust Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-8 py-8 border-y border-white/[0.08]">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B]">Separacja prawno-księgowa</p>
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Zero długu bankowego
          </h2>
          <p className="text-sm text-[#9B9CA3] leading-relaxed">
            Ghost Drive działa jako autonomiczny podmiot w grupie Holding MTC / MicroTechCorp z
            własnym bilansem i brakiem finansowania dłużnego ze strony banków komercyjnych.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B]">Izolacja umów leasingowych</p>
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Model non-recourse EV
          </h2>
          <p className="text-sm text-[#9B9CA3] leading-relaxed">
            Umowy leasingu i najmu pojazdów elektrycznych zawierane są bezpośrednio pomiędzy
            klientem a partnerem flotowym — bez obciążania bilansu platformy ani holdingu.
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B]">Integralność danych Marketplace</p>
          <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
            Kryptograficzna proweniencja
          </h2>
          <p className="text-sm text-[#9B9CA3] leading-relaxed">
            Zweryfikowani właściciele zapisują niezmienny skrót SHA-256 certyfikatów autentyczności
            (zegarki, pojazdy, jachty, śmigłowce) z audytem administratora i rejestrem zdarzeń.
          </p>
        </div>
      </section>

      {/* 6 Core Modules Gallery */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[#C6A86B]">Ekosystem usług</p>
            <h2 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
              Sześć filarów Ghost Drive
            </h2>
          </div>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="text-sm text-[#C6A86B] hover:text-[#D8BF8A] underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer text-left"
            >
              Zaloguj przez Google, aby zapisywać rezerwacje i dowody autentyczności
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {PILLARS.map((pillar) => (
            <button
              key={pillar.id}
              type="button"
              onClick={() => onNavigate(pillar.id, pillar.subTab)}
              className="group text-left border border-white/[0.08] bg-[#13161B] hover:border-[#C6A86B]/50 transition-all duration-200 hover:-translate-y-0.5 flex flex-col cursor-pointer focus-visible:ring-2 focus-visible:ring-[#C6A86B]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden relative bg-[#0E1014]">
                <LuxuryMedia
                  imageKey={pillar.imageKey}
                  alt={pillar.title}
                  className="group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#13161B] via-transparent to-transparent opacity-70" />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#9B9CA3]">
                    <span className="font-mono text-[#C6A86B]">{pillar.index}.</span>
                    <ArrowUpRight className="w-4 h-4 text-[#9B9CA3] group-hover:text-[#C6A86B] transition-colors" />
                  </div>
                  <h3 className="font-serif-display text-2xl text-[#F4F1EA] group-hover:text-[#D8BF8A] transition-colors">
                    {pillar.title}
                  </h3>
                  <p className="text-xs text-[#C6A86B]/90">{pillar.subtitle}</p>
                  <p className="text-sm text-[#9B9CA3] leading-relaxed">{pillar.detail}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
