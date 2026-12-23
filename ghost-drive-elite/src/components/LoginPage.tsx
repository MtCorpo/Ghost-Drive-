import { FormEvent, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { ArrowRight, ChevronLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { auth } from '../firebase';
import { useAuth } from '../context/AuthContext';

interface LoginPageProps {
  onBack: () => void;
  onLoginSuccess: () => void;
  onGuestEnter: () => void;
  onPartnerClick: () => void;
}

const COPY = {
  pl: {
    heading: 'LOGOWANIE VIP',
    subtitle: 'Zaloguj się do systemu prywatnego szofera',
    emailLabel: 'E-mail lub numer telefonu',
    emailPlaceholder: 'Wpisz swój e-mail lub telefon',
    passwordLabel: 'Hasło',
    passwordPlaceholder: '••••••••',
    forgot: 'Zapomniałeś hasła?',
    submit: 'ZALOGUJ SIĘ',
    submitting: 'LOGOWANIE...',
    guest: 'WEJDŹ JAKO GOŚĆ VIP / REZERWACJA SZYBKA',
    partner: 'Zostań partnerem / kierowcą VIP',
    backAria: 'Wróć',
    showPasswordAria: 'Pokaż hasło',
    hidePasswordAria: 'Ukryj hasło',
    missingEmail: 'Wpisz swój adres e-mail powyżej, aby zresetować hasło.',
    invalidEmail: 'Podaj poprawny adres e-mail (logowanie numerem telefonu wymaga aktywacji SMS w Firebase).',
    missingPassword: 'Wpisz hasło (min. 8 znaków).',
    resetSent: 'Link do resetu hasła został wysłany na podany adres e-mail.',
    resetError: 'Nie udało się wysłać linku resetującego. Sprawdź adres e-mail i konfigurację Firebase.',
    guestError: 'Nie udało się uruchomić sesji gościa VIP. Spróbuj ponownie.',
  },
  en: {
    heading: 'VIP LOGIN',
    subtitle: 'Sign in to the private chauffeur system',
    emailLabel: 'Email or phone number',
    emailPlaceholder: 'Enter your email or phone',
    passwordLabel: 'Password',
    passwordPlaceholder: '••••••••',
    forgot: 'Forgot password?',
    submit: 'SIGN IN',
    submitting: 'SIGNING IN...',
    guest: 'ENTER AS VIP GUEST / QUICK BOOKING',
    partner: 'Become a VIP partner / driver',
    backAria: 'Back',
    showPasswordAria: 'Show password',
    hidePasswordAria: 'Hide password',
    missingEmail: 'Enter your email address above to reset your password.',
    invalidEmail: 'Enter a valid email address (phone login requires SMS setup in Firebase).',
    missingPassword: 'Enter your password (min. 8 characters).',
    resetSent: 'A password reset link has been sent to your email address.',
    resetError: 'Could not send reset link. Check the email address and Firebase configuration.',
    guestError: 'Could not start VIP guest session. Please try again.',
  },
} as const;

export function LoginPage({
  onBack,
  onLoginSuccess,
  onGuestEnter,
  onPartnerClick,
}: LoginPageProps) {
  const { signInWithEmail, activateGhostIdentity, signingIn, authError, providerSetupHint, clearAuthError } =
    useAuth();

  const [lang, setLang] = useState<'pl' | 'en'>('pl');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  const t = COPY[lang];

  const clearFeedback = () => {
    setLocalError(null);
    setInfoMessage(null);
    if (authError) clearAuthError();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanId = identifier.trim();
    if (!cleanId) {
      setLocalError(t.invalidEmail);
      return;
    }
    if (!cleanId.includes('@')) {
      setLocalError(t.invalidEmail);
      return;
    }
    if (password.length < 8) {
      setLocalError(t.missingPassword);
      return;
    }
    const ok = await signInWithEmail(cleanId, password, false);
    if (ok) {
      onLoginSuccess();
    }
  };

  const handleForgotPassword = async () => {
    clearFeedback();
    const cleanEmail = identifier.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError(t.missingEmail);
      return;
    }
    setResetting(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMessage(t.resetSent);
    } catch {
      setLocalError(t.resetError);
    } finally {
      setResetting(false);
    }
  };

  const handleGuestAccess = async () => {
    clearFeedback();
    setGuestLoading(true);
    try {
      await activateGhostIdentity();
      onGuestEnter();
    } catch {
      setLocalError(t.guestError);
    } finally {
      setGuestLoading(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen w-full bg-[#0A0B0D] text-[#F4F1EA] relative flex items-center justify-center sm:py-6 overflow-x-hidden">
      {/* Subtle atmospheric backdrop for wide desktop viewports */}
      <img
        src="./assets/aistudio/1797870504795_8a0b7a3a.jpg"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-top opacity-25 blur-2xl scale-110"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0A0B0D]/80 via-[#0A0B0D]/70 to-[#0A0B0D]"
      />

      {/* Exact portrait frame matching the attached Ghost Drive graphic */}
      <div className="relative z-10 w-full max-w-[460px] min-h-screen sm:min-h-0 bg-[#0A0B0D] sm:rounded-[28px] overflow-hidden shadow-[0_30px_90px_rgba(0,0,0,0.85)] sm:border sm:border-[#C6A86B]/20 flex flex-col">
        {/* Top Hero Image Slice (0% to ~42.2% of source JPEG: night street, S-Class, GD emblem, GHOST DRIVE wordmark) */}
        <div className="relative w-full aspect-[2968/2010] overflow-hidden bg-[#0A0B0D] shrink-0">
          <img
            src="./assets/aistudio/1797870504795_8a0b7a3a.jpg"
            alt="Ghost Drive — Ekskluzywny przewóz osób"
            referrerPolicy="no-referrer"
            className="w-full h-auto block object-cover object-top select-none"
          />

          {/* Top scrim cleanly masking the static top-bar icons baked into the artwork */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[23%] bg-gradient-to-b from-[#0B0B0D] via-[#0B0B0D] via-72% to-transparent"
          />

          {/* Soft bottom seam fade merging the wet night street directly into the login card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[14%] bg-gradient-to-t from-[#0B0C0E] via-[#0B0C0E]/65 to-transparent"
          />

          {/* Interactive Top Bar — strictly the 3 elements from the graphic */}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-4">
            <button
              type="button"
              onClick={onBack}
              aria-label={t.backAria}
              className="w-10 h-10 -ml-2 flex items-center justify-center text-[#D8BF8A] hover:text-[#F4F1EA] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'pl' ? 'en' : 'pl'))}
                className="px-4 py-1.5 rounded-full border border-white/25 bg-[#111317]/75 backdrop-blur-sm text-[13px] tracking-[0.06em] transition-colors hover:border-[#C6A86B]/70 cursor-pointer whitespace-nowrap"
              >
                <span className={lang === 'pl' ? 'text-[#E7CA7D] font-semibold' : 'text-[#8E929B]'}>
                  PL
                </span>
                <span className="text-[#6F727A] mx-1.5">/</span>
                <span className={lang === 'en' ? 'text-[#E7CA7D] font-semibold' : 'text-[#8E929B]'}>
                  EN
                </span>
              </button>

              {/* Golden winged VIP crown emblem matching the graphic */}
              <div
                aria-hidden="true"
                className="w-9 h-9 flex items-center justify-center shrink-0"
              >
                <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none">
                  <path
                    d="M12 18L17 22L24 12L31 22L36 18L33.5 31H14.5L12 18Z"
                    stroke="#D8B665"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M9 22C7.5 26 8.5 31 12.5 34.5M39 22C40.5 26 39.5 31 35.5 34.5M14 37.5C17.5 40 30.5 40 34 37.5"
                    stroke="#C6A14F"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <text
                    x="24"
                    y="28.5"
                    textAnchor="middle"
                    fill="#E7CA7D"
                    fontSize="8.5"
                    fontWeight="700"
                    letterSpacing="0.5"
                  >
                    VIP
                  </text>
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Lower Glassmorphic Login Card matching the attached graphic verbatim */}
        <div className="flex-1 bg-gradient-to-b from-[#0B0C0E] via-[#0B0C0E] to-[#08090B] px-5 pt-2 pb-6 flex flex-col">
          <form
            onSubmit={handleSubmit}
            className="flex-1 rounded-[20px] border border-[#C6A86B]/35 bg-gradient-to-b from-[#2A261E]/85 via-[#181A1F]/95 to-[#121418]/98 px-6 pt-6 pb-6 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-md flex flex-col"
            noValidate
          >
            {/* Card Heading: Shield-key icon + LOGOWANIE VIP */}
            <div className="flex items-center justify-center gap-2.5">
              <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0" fill="none" aria-hidden="true">
                <path
                  d="M14 2.5L23.5 6V13.2C23.5 19.2 19.4 23.6 14 25.5C8.6 23.6 4.5 19.2 4.5 13.2V6L14 2.5Z"
                  stroke="#E5C068"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <circle cx="15.8" cy="11.8" r="2.2" stroke="#E5C068" strokeWidth="1.6" />
                <path d="M14.2 13.4L10.3 17.3M11.6 16L13 17.4" stroke="#E5C068" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <h1 className="font-sans text-[22px] sm:text-[23px] font-bold tracking-[0.04em] text-[#E5C068] uppercase">
                {t.heading}
              </h1>
            </div>

            <p className="mt-1.5 text-center text-[14px] text-[#C8CBD1]">
              {t.subtitle}
            </p>

            {/* Field 1: E-mail lub numer telefonu */}
            <div className="mt-6">
              <label
                htmlFor="gd-login-id"
                className="block text-[14px] font-medium text-[#ECE9E1] mb-2"
              >
                {t.emailLabel}
              </label>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 flex items-center text-[#D8B665]"
                >
                  <User className="w-4 h-4 -mr-1.5" />
                  <Mail className="w-3 h-3 mt-2.5 bg-[#23262C] rounded-[2px]" />
                </span>
                <input
                  id="gd-login-id"
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    clearFeedback();
                  }}
                  placeholder={t.emailPlaceholder}
                  className="w-full h-12 rounded-[10px] border border-white/25 bg-[#262930]/85 pl-12 pr-4 text-[14px] text-[#F4F1EA] placeholder:text-[#9CA0A8] focus:outline-none focus:border-[#D8B665] transition-colors"
                />
              </div>
            </div>

            {/* Field 2: Hasło */}
            <div className="mt-4">
              <label
                htmlFor="gd-login-password"
                className="block text-[14px] font-medium text-[#ECE9E1] mb-2"
              >
                {t.passwordLabel}
              </label>
              <div className="relative flex items-center">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 w-[18px] h-[18px] text-[#D8B665]"
                />
                <input
                  id="gd-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFeedback();
                  }}
                  placeholder={t.passwordPlaceholder}
                  className="w-full h-12 rounded-[10px] border border-white/25 bg-[#262930]/85 pl-12 pr-12 text-[14px] text-[#F4F1EA] placeholder:text-[#C5C8CE] placeholder:tracking-[0.22em] focus:outline-none focus:border-[#D8B665] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t.hidePasswordAria : t.showPasswordAria}
                  className="absolute right-2.5 w-9 h-9 flex items-center justify-center text-[#C8CBD1] hover:text-[#E5C068] transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
            </div>

            {/* Forgot Password Link */}
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleForgotPassword()}
                className="text-[13px] font-medium text-[#E5C068] hover:text-[#F3D992] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {t.forgot}
              </button>
            </div>

            {/* Inline Auth Feedback (only visible on validation/error/reset) */}
            {displayedError && (
              <div className="mt-3 rounded-[8px] border border-[#F87171]/40 bg-[#2A1416]/80 px-3 py-2 text-[12px] leading-snug text-[#FCA5A5]">
                <p>{displayedError}</p>
                {providerSetupHint && (
                  <p className="mt-1 text-[11px] text-[#E5C068]">{providerSetupHint}</p>
                )}
              </div>
            )}

            {infoMessage && (
              <div className="mt-3 rounded-[8px] border border-[#C6A86B]/40 bg-[#241F13]/80 px-3 py-2 text-[12px] leading-snug text-[#E7CA7D]">
                {infoMessage}
              </div>
            )}

            {/* Primary Gold Button: -> ZALOGUJ SIĘ */}
            <button
              type="submit"
              disabled={signingIn}
              className="mt-5 w-full h-[50px] rounded-[10px] bg-gradient-to-b from-[#E1BC58] via-[#CFA23E] to-[#B68B2D] hover:from-[#EAC96A] hover:to-[#C69A37] disabled:opacity-60 text-[#14120B] font-bold text-[15px] tracking-[0.04em] uppercase flex items-center justify-center gap-2 shadow-[0_6px_22px_rgba(207,162,62,0.28)] transition-all cursor-pointer"
            >
              <ArrowRight className="w-[18px] h-[18px] stroke-[2.2]" />
              <span>{signingIn ? t.submitting : t.submit}</span>
            </button>

            {/* Secondary Gold-Outlined Button: Binoculars + WEJDŹ JAKO GOŚĆ VIP / REZERWACJA SZYBKA */}
            <button
              type="button"
              disabled={guestLoading}
              onClick={() => void handleGuestAccess()}
              className="mt-3.5 w-full h-[48px] rounded-[10px] border border-[#C6A86B]/75 bg-[#121417]/80 hover:bg-[#1B1914] disabled:opacity-60 text-[#E5C068] font-semibold text-[13px] tracking-[0.03em] uppercase flex items-center justify-center gap-2 px-3 transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="#F4F1EA" aria-hidden="true">
                <path d="M9.5 4.5H7.2c-.6 0-1.1.4-1.3 1L3.3 13.3C3.1 13.9 3 14.4 3 15a4 4 0 0 0 8 0V9.5h2V15a4 4 0 0 0 8 0c0-.6-.1-1.1-.3-1.7l-2.6-7.8c-.2-.6-.7-1-1.3-1h-2.3c-.6 0-1 .4-1 1v2h-3v-2c0-.6-.4-1-1-1Zm-2.5 8.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm10 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z" />
              </svg>
              <span className="truncate">{t.guest}</span>
            </button>

            {/* Bottom Partner / Driver Link */}
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={onPartnerClick}
                className="text-[13.5px] font-medium text-[#DFBA62] hover:text-[#F3D992] transition-colors cursor-pointer"
              >
                {t.partner}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
