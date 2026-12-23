import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  UserX,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CRYPTO_REFERENCE_RATES,
  detectInjectedWallets,
  EUR_TO_PLN_RATE,
  formatWalletAddress,
  maskPii,
} from '../utils/ghostCrypto';
import { formatCurrencyEur, formatCurrencyPln } from '../utils/cryptoAndValidation';

export function PrivacyWalletSection() {
  const {
    user,
    profile,
    authMethod,
    signingIn,
    authError,
    providerSetupHint,
    privacyMask,
    ghostIdentity,
    walletSession,
    signInWithGoogle,
    signInWithEmail,
    signInFirebaseAnonymous,
    activateGhostIdentity,
    downloadGhostBackup,
    clearGhostIdentity,
    connectEvmWallet,
    connectSolanaWallet,
    connectReadOnlyWallet,
    disconnectWallet,
    togglePrivacyMask,
    panicWipeSession,
    logout,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [readOnlyAddress, setReadOnlyAddress] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Crypto settlement desk state
  const [amountCurrency, setAmountCurrency] = useState<'EUR' | 'PLN'>('EUR');
  const [amountInput, setAmountInput] = useState<string>('12500');
  const [selectedCrypto, setSelectedCrypto] = useState<'USDC' | 'USDT' | 'ETH' | 'BTC' | 'SOL'>('USDC');

  const wallets = useMemo(() => detectInjectedWallets(), []);

  const numericAmount = Math.max(0, Number(amountInput.replace(',', '.')) || 0);
  const amountEur = amountCurrency === 'EUR' ? numericAmount : numericAmount / EUR_TO_PLN_RATE;
  const amountPln = amountCurrency === 'PLN' ? numericAmount : numericAmount * EUR_TO_PLN_RATE;

  const activeRate =
    CRYPTO_REFERENCE_RATES.find((r) => r.symbol === selectedCrypto) ?? CRYPTO_REFERENCE_RATES[0];
  const cryptoAmount = activeRate.eurPerUnit > 0 ? amountEur / activeRate.eurPerUnit : 0;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const ok = await signInWithEmail(email, password, registerMode);
    if (ok) {
      setPassword('');
      setNotice(registerMode ? 'Utworzono konto VIP.' : 'Zalogowano przez E-mail i hasło.');
    }
  };

  const handleGenerateGhost = async () => {
    const id = await activateGhostIdentity();
    setNotice(
      `Wygenerowano anonimową tożsamość ${id.alias} (ECDSA P-256 wyłącznie w pamięci RAM).`,
    );
  };

  const handleExportBackup = async () => {
    const ok = await downloadGhostBackup(backupPass);
    if (ok) {
      setBackupPass('');
      setNotice('Pobrano zaszyfrowany plik kopii klucza Ghost ID (AES-256-GCM).');
    }
  };

  const handleReadOnlySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (connectReadOnlyWallet(readOnlyAddress)) {
      setReadOnlyAddress('');
      setNotice('Podłączono adres rozliczeniowy w trybie tylko do odczytu (bez podpisu).');
    }
  };

  const handlePanicWipe = async () => {
    await panicWipeSession();
    setEmail('');
    setPassword('');
    setReadOnlyAddress('');
    setBackupPass('');
    setNotice(
      'Wykonano natychmiastowe czyszczenie śladów sesji (Panic Wipe): usunięto klucze RAM, sesję portfela i zamknięto aktywne kanały komunikacji.',
    );
  };

  const activeMethodLabel =
    authMethod === 'google'
      ? 'Google VIP Auth (Firebase)'
      : authMethod === 'email'
        ? 'E-mail + Hasło (Firebase)'
        : authMethod === 'firebase_anon'
          ? 'Anonimowa sesja Firebase'
          : authMethod === 'wallet'
            ? `Portfel krypto (${walletSession?.providerLabel || 'Web3'})`
            : authMethod === 'ghost_id'
              ? `Anonimowy Ghost ID (${ghostIdentity?.alias})`
              : 'Tryb gościa (niezalogowany)';

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div className="space-y-2">
          <p className="text-xs text-[#C6A86B] tracking-[0.12em]">
            08. Kryptografia, Web3 i Zero-Leak PII
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl text-[#F4F1EA]">
            Portfele krypto i anonimowe logowanie GD
          </h1>
          <p className="text-sm text-[#9B9CA3] max-w-2xl">
            Wielokanałowe uwierzytelnianie z ochroną przed wyciekiem danych osobowych, integracja z
            portfelami kryptowalutowymi (bez żądania fraz seed) oraz pełna kontrola nad śladami
            sesji klienta Ghost Drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={togglePrivacyMask}
            className={`px-4 py-2 text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              privacyMask
                ? 'border-[#C6A86B] bg-[#C6A86B]/15 text-[#C6A86B]'
                : 'border-white/15 text-[#F4F1EA] hover:border-[#C6A86B]'
            }`}
          >
            {privacyMask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            Maskowanie PII: {privacyMask ? 'Włączone' : 'Wyłączone'}
          </button>
          <button
            type="button"
            onClick={() => void handlePanicWipe()}
            className="px-4 py-2 text-xs font-semibold border border-[#F87171]/50 text-[#F87171] hover:bg-[#F87171]/15 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5" />
            Wyczyść ślady sesji
          </button>
        </div>
      </div>

      {/* Active Session Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-white/[0.08] border border-white/[0.08]">
        <div className="bg-[#13161B] p-5 space-y-1">
          <p className="text-xs text-[#9B9CA3]">Aktywna metoda dostępu</p>
          <p className="text-sm font-semibold text-[#F4F1EA] truncate">{activeMethodLabel}</p>
        </div>
        <div className="bg-[#13161B] p-5 space-y-1">
          <p className="text-xs text-[#9B9CA3]">Widoczna tożsamość</p>
          <p className="text-sm font-semibold text-[#C6A86B] truncate font-mono">
            {ghostIdentity
              ? ghostIdentity.alias
              : user
                ? maskPii(profile?.displayName || user.displayName || 'Klient VIP', privacyMask, 'name')
                : walletSession
                  ? formatWalletAddress(walletSession.address)
                  : 'Anonimowy podgląd'}
          </p>
        </div>
        <div className="bg-[#13161B] p-5 space-y-1">
          <p className="text-xs text-[#9B9CA3]">Portfel rozliczeniowy</p>
          <p className="text-sm font-semibold text-[#F4F1EA] font-mono truncate">
            {walletSession
              ? `${formatWalletAddress(walletSession.address)} · ${walletSession.verified ? 'Podpisany' : 'Odczyt'}`
              : 'Niepodłączony'}
          </p>
        </div>
        <div className="bg-[#13161B] p-5 space-y-1">
          <p className="text-xs text-[#9B9CA3]">Przechowywanie kluczy</p>
          <p className="text-sm font-semibold text-[#34D399]">Wyłącznie RAM (zero localStorage)</p>
        </div>
      </div>

      {(notice || authError) && (
        <div
          className={`p-4 border bg-[#13161B] text-xs space-y-1.5 ${
            authError ? 'border-[#F87171]/40 text-[#F87171]' : 'border-[#C6A86B]/40 text-[#F4F1EA]'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <span>{authError || notice}</span>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setNotice(null);
              }}
              className="text-[#F4F1EA] underline cursor-pointer shrink-0"
            >
              Zamknij
            </button>
          </div>
          {providerSetupHint && (
            <p className="text-[#9B9CA3] leading-relaxed">{providerSetupHint}</p>
          )}
        </div>
      )}

      {/* Multi-Method Auth Grid */}
      <div className="space-y-4">
        <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
          Metody logowania i ochrony anonimowości
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Anonymous Ghost ID (Local ECDSA P-256) */}
          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C6A86B] inline-flex items-center gap-1.5">
                  <UserX className="w-4 h-4" />
                  Pełna anonimowość · Bez e-maila i telefonu
                </span>
                <span className="font-mono text-[#6F727A]">ECDSA P-256</span>
              </div>
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                Anonimowy Ghost ID (klucz w RAM)
              </h3>
              <p className="text-xs text-[#9B9CA3] leading-relaxed">
                Generuje kryptograficzną parę kluczy lokalnie w Twojej przeglądarce oraz pseudonim{' '}
                <span className="font-mono text-[#F4F1EA]">GD-SHADOW-XXXX</span>. Żadne dane
                osobowe ani klucz prywatny nie są wysyłane na serwer ani zapisywane w przeglądarce.
              </p>

              {ghostIdentity && (
                <div className="p-4 border border-[#C6A86B]/40 bg-[#0A0B0D] space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9B9CA3]">Pseudonim sesji</span>
                    <span className="font-mono text-[#C6A86B] font-semibold">
                      {ghostIdentity.alias}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9B9CA3]">Odcisk SHA-256 klucza</span>
                    <span className="font-mono text-[#F4F1EA]">{ghostIdentity.fingerprint}</span>
                  </div>
                  <div className="pt-2 border-t border-white/[0.06] flex gap-2">
                    <input
                      type="password"
                      value={backupPass}
                      onChange={(e) => setBackupPass(e.target.value)}
                      placeholder="Hasło kopii (min. 8 znaków)"
                      className="flex-1 px-2.5 py-1.5 bg-[#13161B] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleExportBackup()}
                      className="px-3 py-1.5 border border-[#C6A86B]/50 text-[#C6A86B] hover:bg-[#C6A86B]/10 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Eksport AES
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleGenerateGhost()}
                className="flex-1 py-2.5 px-4 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {ghostIdentity ? 'Wygeneruj nowy Ghost ID' : 'Aktywuj anonimowy Ghost ID'}
              </button>
              {ghostIdentity && (
                <button
                  type="button"
                  onClick={clearGhostIdentity}
                  className="px-3.5 py-2.5 border border-white/15 text-[#9B9CA3] hover:text-[#F87171] text-xs cursor-pointer"
                >
                  Usuń z RAM
                </button>
              )}
            </div>
          </div>

          {/* 2. Crypto Wallet Sign-In (SIWE / Nonce) */}
          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C6A86B] inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  Web3 · Podpis jednorazowego wyzwania (nonce)
                </span>
                <span className="font-mono text-[#6F727A]">EIP-1193 / SOL</span>
              </div>
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                Portfele kryptowalutowe
              </h3>
              <p className="text-xs text-[#9B9CA3] leading-relaxed">
                Połącz własny portfel bez opłat gas i bez ujawniania tożsamości. Ghost Drive nigdy
                nie prosi o frazę odzyskiwania (seed phrase) ani klucz prywatny.
              </p>

              {walletSession ? (
                <div className="p-4 border border-[#34D399]/35 bg-[#0A0B0D] space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9B9CA3]">Dostawca</span>
                    <span className="text-[#F4F1EA]">{walletSession.providerLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9B9CA3]">Adres</span>
                    <span className="font-mono text-[#C6A86B]">
                      {maskPii(formatWalletAddress(walletSession.address), false)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#9B9CA3]">Sieć i status</span>
                    <span className={walletSession.verified ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
                      {walletSession.chainLabel} ·{' '}
                      {walletSession.verified ? 'Podpis nonce zweryfikowany' : 'Tryb odczytu'}
                    </span>
                  </div>
                  {walletSession.signatureHash && (
                    <div className="flex justify-between gap-2 pt-1 border-t border-white/[0.06]">
                      <span className="text-[#6F727A]">Dowód SHA-256</span>
                      <span className="font-mono text-[11px] text-[#9B9CA3]">
                        {walletSession.signatureHash.slice(0, 18)}…
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleReadOnlySubmit} className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={readOnlyAddress}
                    onChange={(e) => setReadOnlyAddress(e.target.value)}
                    placeholder="Lub wklej adres EVM (0x…) / Solana do rozliczeń (odczyt)"
                    className="flex-1 px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs font-mono text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!readOnlyAddress.trim()}
                    className="px-3 py-2 border border-white/15 text-xs text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    Sprawdź
                  </button>
                </form>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void connectEvmWallet()}
                className="flex-1 py-2.5 px-3 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-50 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {wallets.hasEvm ? `Połącz ${wallets.evmLabel}` : 'MetaMask / EVM'}
              </button>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void connectSolanaWallet()}
                className="flex-1 py-2.5 px-3 border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-50 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                {wallets.hasSolana ? `Połącz ${wallets.solanaLabel}` : 'Phantom (Solana)'}
              </button>
              {walletSession && (
                <button
                  type="button"
                  onClick={disconnectWallet}
                  className="px-3 py-2.5 border border-[#F87171]/40 text-[#F87171] text-xs cursor-pointer"
                >
                  Odłącz
                </button>
              )}
            </div>
          </div>

          {/* 3. Google VIP Auth & Firebase Anonymous */}
          <div className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C6A86B] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Konto chmurowe · Zapis rezerwacji i SHA-256
                </span>
                <span className="font-mono text-[#34D399]">Aktywne</span>
              </div>
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                Google VIP i sesja anonimowa w chmurze
              </h3>
              <p className="text-xs text-[#9B9CA3] leading-relaxed">
                Zapisywanie przewozów VIP, podróży Door-to-Door, wniosków leasingowych EV oraz
                dowodów autentyczności w Firestore wymaga uwierzytelnionej sesji z izolacją danych
                właściciela.
              </p>

              {user && (
                <div className="p-3.5 border border-white/[0.08] bg-[#0A0B0D] text-xs space-y-1">
                  <p className="text-[#F4F1EA] font-medium">
                    Zalogowano:{' '}
                    {maskPii(profile?.displayName || user.displayName || 'Klient VIP', privacyMask, 'name')}
                  </p>
                  {user.email && (
                    <p className="text-[#9B9CA3] font-mono">
                      {maskPii(user.email, privacyMask, 'email')}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full py-2.5 px-4 border border-white/15 text-[#F4F1EA] hover:border-[#F87171] hover:text-[#F87171] text-xs font-medium cursor-pointer"
                >
                  Wyloguj konto chmurowe
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void signInWithGoogle()}
                    className="flex-1 py-2.5 px-4 bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    Zaloguj przez Google
                  </button>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void signInFirebaseAnonymous()}
                    className="flex-1 py-2.5 px-4 border border-white/15 text-[#F4F1EA] hover:border-[#C6A86B] disabled:opacity-50 text-xs font-medium cursor-pointer"
                  >
                    Anonimowa sesja Firebase
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 4. Email & Password */}
          <form
            onSubmit={handleEmailSubmit}
            className="border border-white/[0.08] bg-[#13161B] p-6 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#C6A86B] inline-flex items-center gap-1.5">
                  <Mail className="w-4 h-4" />
                  Konto dedykowane (np. alias e-mail)
                </span>
                <button
                  type="button"
                  onClick={() => setRegisterMode((v) => !v)}
                  className="text-[#9B9CA3] hover:text-[#C6A86B] underline cursor-pointer"
                >
                  {registerMode ? 'Mam już konto' : 'Nowe konto'}
                </button>
              </div>
              <h3 className="font-serif-display text-2xl text-[#F4F1EA]">
                {registerMode ? 'Rejestracja e-mail + hasło' : 'Logowanie e-mail + hasło'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alias@proton.me"
                  className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Hasło (min. 8 znaków)"
                  className="px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#6F727A]">
                Dla pełnej dyskrecji zalecamy prywatny alias pocztowy bez imienia i nazwiska.
                Wymaga włączenia dostawcy Email/Password w Firebase Console.
              </p>
            </div>

            <button
              type="submit"
              disabled={signingIn || Boolean(user)}
              className="w-full py-2.5 px-4 border border-[#C6A86B]/60 text-[#C6A86B] hover:bg-[#C6A86B]/10 disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              {user
                ? 'Już zalogowano w chmurze'
                : registerMode
                  ? 'Utwórz konto e-mail'
                  : 'Zaloguj przez e-mail'}
            </button>
          </form>
        </div>
      </div>

      {/* Crypto Settlement Calculator & Zero-Leak Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Settlement Desk */}
        <div className="lg:col-span-7 border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <p className="text-xs text-[#C6A86B]">Kalkulator rozliczeń krypto</p>
            <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
              Przelicznik płatności za usługi i aktywa VIP
            </h2>
            <p className="text-xs text-[#9B9CA3]">
              Orientacyjna kalkulacja kwoty w kryptowalutach dla przewozów, czarterów i ofert z
              Marketplace. Ostateczny kurs blokowany jest w momencie wystawienia faktury escrow.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="sm:col-span-2 space-y-1.5 block">
              <span className="text-xs text-[#9B9CA3]">Kwota zlecenia</span>
              <input
                type="number"
                min={0}
                step="any"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#0A0B0D] border border-white/10 text-base font-mono tabular-nums text-[#F4F1EA] focus:border-[#C6A86B] focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 border border-white/10 bg-[#0A0B0D]">
              <button
                type="button"
                onClick={() => setAmountCurrency('EUR')}
                className={`py-2.5 text-xs font-semibold cursor-pointer ${
                  amountCurrency === 'EUR' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3]'
                }`}
              >
                EUR
              </button>
              <button
                type="button"
                onClick={() => setAmountCurrency('PLN')}
                className={`py-2.5 text-xs font-semibold cursor-pointer ${
                  amountCurrency === 'PLN' ? 'bg-[#C6A86B] text-[#0A0B0D]' : 'text-[#9B9CA3]'
                }`}
              >
                PLN
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CRYPTO_REFERENCE_RATES.map((rate) => (
              <button
                key={rate.symbol}
                type="button"
                onClick={() => setSelectedCrypto(rate.symbol)}
                className={`px-3.5 py-2 text-xs font-mono border cursor-pointer ${
                  selectedCrypto === rate.symbol
                    ? 'border-[#C6A86B] bg-[#181C23] text-[#C6A86B]'
                    : 'border-white/10 bg-[#0A0B0D] text-[#9B9CA3] hover:text-[#F4F1EA]'
                }`}
              >
                {rate.symbol}
              </button>
            ))}
          </div>

          <div className="p-5 border border-[#C6A86B]/35 bg-[#0A0B0D] space-y-3">
            <div className="flex items-baseline justify-between gap-4 flex-wrap">
              <span className="text-xs text-[#9B9CA3]">
                Szacowany ekwiwalent ({activeRate.name})
              </span>
              <span className="font-mono text-2xl sm:text-3xl text-[#F4F1EA] tabular-nums">
                {cryptoAmount.toFixed(activeRate.decimals)} {activeRate.symbol}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-xs text-[#6F727A] border-t border-white/[0.06] pt-3 font-mono tabular-nums">
              <span>
                {formatCurrencyEur(Math.round(amountEur))} · {formatCurrencyPln(Math.round(amountPln))}
              </span>
              <span>Sieć: {activeRate.network}</span>
            </div>
          </div>
        </div>

        {/* Zero-Leak Privacy Matrix */}
        <div className="lg:col-span-5 border border-white/[0.08] bg-[#13161B] p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#C6A86B]" />
            <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
              Ochrona przed wyciekiem danych
            </h2>
          </div>

          <ul className="divide-y divide-white/[0.06] text-xs">
            {[
              {
                title: 'Zero kluczy w localStorage',
                desc: 'Klucze Ghost ID (ECDSA P-256), klucze pokojów AES-GCM i podpisy portfeli istnieją wyłącznie w pamięci ulotnej RAM.',
              },
              {
                title: 'Szyfrowanie End-to-End wiadomości',
                desc: 'Przekaźnik WebSocket przekazuje wyłącznie zaszyfrowane ramki bez logowania i bez zapisu w bazie.',
              },
              {
                title: 'Nierejestrowany Video Chat P2P',
                desc: 'Strumienie WebRTC DTLS-SRTP biegną bezpośrednio między uczestnikami z wyłączonym zapisem.',
              },
              {
                title: 'Lokalne hashowanie SHA-256',
                desc: 'Dokumenty autentyczności z Marketplace są hashowane lokalnie w przeglądarce bez wysyłki pliku źródłowego.',
              },
              {
                title: 'Izolacja właścicielska Firestore',
                desc: 'Reguły bezpieczeństwa wymuszają dostęp wyłącznie do własnych zleceń, podróży i wniosków leasingowych.',
              },
            ].map((item) => (
              <li key={item.title} className="py-3 flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-[#F4F1EA] font-medium">{item.title}</p>
                  <p className="text-[#9B9CA3] leading-relaxed">{item.desc}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="pt-2 flex items-center gap-2 text-[11px] text-[#6F727A]">
            <Lock className="w-3.5 h-3.5 text-[#C6A86B] shrink-0" />
            <span>
              Brak zewnętrznych skryptów śledzących i reklamowych. Przycisk „Wyczyść ślady sesji”
              natychmiast zamyka wszystkie kanały.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
