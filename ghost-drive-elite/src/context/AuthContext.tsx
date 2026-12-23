import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { AuthMethod, GhostIdentityPublic, UserProfile, WalletSession } from '../types';
import { sanitizeText, normalizeNip } from '../utils/cryptoAndValidation';
import {
  detectInjectedWallets,
  exportEncryptedGhostBackup,
  generateAnonymousGhostIdentity,
  GhostIdentityRecord,
  isValidEvmAddress,
  isValidSolanaAddress,
  mapEvmChainLabel,
} from '../utils/ghostCrypto';

const BOOTSTRAPPED_ADMIN_EMAIL = 'rec.global2@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authMethod: AuthMethod;
  isAdmin: boolean;
  isVerifiedOwner: boolean;
  signingIn: boolean;
  authError: string | null;
  providerSetupHint: string | null;
  privacyMask: boolean;
  ghostIdentity: GhostIdentityPublic | null;
  walletSession: WalletSession | null;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string, registerMode: boolean) => Promise<boolean>;
  signInFirebaseAnonymous: () => Promise<boolean>;
  activateGhostIdentity: () => Promise<GhostIdentityPublic>;
  downloadGhostBackup: (backupPassphrase: string) => Promise<boolean>;
  clearGhostIdentity: () => void;
  connectEvmWallet: () => Promise<boolean>;
  connectSolanaWallet: () => Promise<boolean>;
  connectReadOnlyWallet: (address: string) => boolean;
  disconnectWallet: () => void;
  togglePrivacyMask: () => void;
  panicWipeSession: () => Promise<void>;
  logout: () => Promise<void>;
  updateCompanyInfo: (companyName: string, nip: string) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function requestServerNonce(): Promise<{ nonce: string; statement: string }> {
  const res = await fetch('/api/auth/nonce', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Nie udało się pobrać jednorazowego wyzwania (nonce) z serwera.');
  }
  return (await res.json()) as { nonce: string; statement: string };
}

async function consumeServerNonce(
  nonce: string,
  address: string,
  signature: string,
): Promise<string> {
  const res = await fetch('/api/auth/nonce/consume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nonce, address, signature }),
  });
  const data = (await res.json()) as { ok: boolean; signatureHash?: string; error?: string };
  if (!res.ok || !data.ok || !data.signatureHash) {
    throw new Error(data.error || 'Weryfikacja wyzwania nonce nie powiodła się.');
  }
  return data.signatureHash;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [providerSetupHint, setProviderSetupHint] = useState<string | null>(null);

  // Privacy & zero-leak anonymous session states (held strictly in JS memory — NO localStorage!)
  const [privacyMask, setPrivacyMask] = useState(false);
  const ghostRecordRef = useRef<GhostIdentityRecord | null>(null);
  const [ghostIdentity, setGhostIdentity] = useState<GhostIdentityPublic | null>(null);
  const [walletSession, setWalletSession] = useState<WalletSession | null>(null);

  const isBootstrappedAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL,
  );
  const isAdmin = isBootstrappedAdmin || hasAdminDoc || profile?.role === 'admin';
  const isVerifiedOwner = Boolean(isAdmin || profile?.verifiedOwner);

  const authMethod: AuthMethod = user
    ? user.isAnonymous
      ? 'firebase_anon'
      : user.providerData.some((p) => p.providerId === 'google.com')
        ? 'google'
        : 'email'
    : walletSession
      ? 'wallet'
      : ghostIdentity
        ? 'ghost_id'
        : null;

  const syncUserProfile = useCallback(async (firebaseUser: User) => {
    const uid = firebaseUser.uid;
    const isBootstrap =
      firebaseUser.emailVerified && firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      setHasAdminDoc(adminSnap.exists());
    } catch {
      setHasAdminDoc(false);
    }

    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      } else {
        const displayName = sanitizeText(
          firebaseUser.isAnonymous
            ? `GD-ANON-${uid.slice(0, 4).toUpperCase()}`
            : firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Klient VIP',
          120,
        );
        const email = sanitizeText(firebaseUser.email || '', 160);
        const newProfile: UserProfile = {
          uid,
          displayName,
          email,
          companyName: '',
          nip: '',
          role: isBootstrap ? 'admin' : 'client',
          verifiedOwner: isBootstrap,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newProfile);
        setProfile(newProfile);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await syncUserProfile(firebaseUser);
        } catch (err) {
          console.error('Profile sync error:', err);
          setAuthError('Nie udało się zsynchronizować profilu z bazą danych.');
        }
      } else {
        setProfile(null);
        setHasAdminDoc(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    setProviderSetupHint(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Logowanie Google zostało anulowane.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Przeglądarka zablokowała okno logowania Google. Zezwól na wyskakujące okna.');
      } else {
        setAuthError('Błąd logowania Google. Spróbuj ponownie.');
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string, registerMode: boolean) => {
      setSigningIn(true);
      setAuthError(null);
      setProviderSetupHint(null);
      const cleanEmail = email.trim();
      if (!cleanEmail || password.length < 8) {
        setAuthError('Podaj poprawny adres e-mail i hasło (min. 8 znaków).');
        setSigningIn(false);
        return false;
      }
      try {
        if (registerMode) {
          await createUserWithEmailAndPassword(auth, cleanEmail, password);
        } else {
          await signInWithEmailAndPassword(auth, cleanEmail, password);
        }
        return true;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('auth/operation-not-allowed')) {
          setAuthError('Logowanie E-mail / Hasło wymaga włączenia w Firebase Console.');
          setProviderSetupHint(
            'Aby aktywować: otwórz Firebase Console → Authentication → Sign-in method → Email/Password → Enable → Save.',
          );
        } else if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
          setAuthError('Nieprawidłowy adres e-mail lub hasło.');
        } else if (msg.includes('auth/email-already-in-use')) {
          setAuthError('Konto z tym adresem e-mail już istnieje — przełącz na logowanie.');
        } else if (msg.includes('auth/weak-password')) {
          setAuthError('Hasło jest zbyt słabe — użyj min. 8 znaków z cyframi i literami.');
        } else {
          setAuthError('Nie udało się zalogować przez e-mail.');
        }
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [],
  );

  const signInFirebaseAnonymous = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    setProviderSetupHint(null);
    try {
      await signInAnonymously(auth);
      setPrivacyMask(true);
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('auth/operation-not-allowed') || msg.includes('auth/admin-restricted-operation')) {
        setAuthError('Anonimowa sesja chmurowa Firebase wymaga włączenia w Firebase Console.');
        setProviderSetupHint(
          'Aby aktywować: Firebase Console → Authentication → Sign-in method → Anonymous → Enable → Save. Możesz od razu użyć lokalnego Ghost ID (ECDSA P-256) poniżej.',
        );
      } else {
        setAuthError('Nie udało się utworzyć anonimowej sesji Firebase.');
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const activateGhostIdentity = useCallback(async () => {
    const record = await generateAnonymousGhostIdentity();
    ghostRecordRef.current = record;
    const pub: GhostIdentityPublic = {
      alias: record.alias,
      fingerprint: record.fingerprint,
      publicKeyHex: record.publicKeyHex,
      createdAt: record.createdAt,
    };
    setGhostIdentity(pub);
    setPrivacyMask(true);
    setAuthError(null);
    return pub;
  }, []);

  const downloadGhostBackup = useCallback(async (backupPassphrase: string) => {
    if (!ghostRecordRef.current || backupPassphrase.trim().length < 8) {
      setAuthError('Ustaw hasło szyfrujące min. 8 znaków, aby wyeksportować plik klucza Ghost ID.');
      return false;
    }
    const json = await exportEncryptedGhostBackup(ghostRecordRef.current, backupPassphrase.trim());
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ghostRecordRef.current.alias.toLowerCase()}-vault-aes256.json`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }, []);

  const clearGhostIdentity = useCallback(() => {
    ghostRecordRef.current = null;
    setGhostIdentity(null);
  }, []);

  const connectEvmWallet = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    setProviderSetupHint(null);
    const { hasEvm, evmLabel } = detectInjectedWallets();
    if (!hasEvm || !window.ethereum) {
      setAuthError(
        'Nie wykryto wtyczki portfela EVM (np. MetaMask / Rabby). Zainstaluj rozszerzenie przeglądarki lub użyj trybu weryfikacji adresu tylko do odczytu.',
      );
      setSigningIn(false);
      return false;
    }
    try {
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts',
      })) as string[];
      const address = accounts?.[0];
      if (!address) {
        setAuthError('Portfel nie zwrócił aktywnego adresu.');
        return false;
      }
      const chainIdHex = (await window.ethereum.request({ method: 'eth_chainId' })) as string;
      const { nonce, statement } = await requestServerNonce();
      const message = `${statement}\n\nDomena: ${window.location.host}\nAdres: ${address}\nNonce: ${nonce}\nZasada: Zero opłat gas, brak dostępu do środków.`;

      const signature = (await window.ethereum.request({
        method: 'personal_sign',
        params: [message, address],
      })) as string;

      const signatureHash = await consumeServerNonce(nonce, address, signature);
      setWalletSession({
        provider: 'evm',
        providerLabel: evmLabel,
        address,
        chainLabel: mapEvmChainLabel(chainIdHex || '0x1'),
        verified: true,
        signatureHash,
        connectedAt: new Date().toISOString(),
      });
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('rejected') || msg.includes('4001')) {
        setAuthError('Podpis kryptograficzny w portfelu został odrzucony przez użytkownika.');
      } else {
        setAuthError(`Nie udało się połączyć portfela EVM: ${msg.slice(0, 120)}`);
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectSolanaWallet = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    setProviderSetupHint(null);
    const { hasSolana, solanaLabel } = detectInjectedWallets();
    if (!hasSolana || !window.solana) {
      setAuthError(
        'Nie wykryto portfela Phantom (Solana). Zainstaluj rozszerzenie lub podłącz adres w trybie tylko do odczytu.',
      );
      setSigningIn(false);
      return false;
    }
    try {
      const resp = await window.solana.connect();
      const address = resp.publicKey.toString();
      let verified = false;
      let signatureHash: string | undefined;

      if (typeof window.solana.signMessage === 'function') {
        const { nonce, statement } = await requestServerNonce();
        const msgText = `${statement}\nDomena: ${window.location.host}\nAdres: ${address}\nNonce: ${nonce}`;
        const signed = await window.solana.signMessage(new TextEncoder().encode(msgText), 'utf8');
        const sigBytes = signed instanceof Uint8Array ? signed : signed.signature;
        const sigHex = Array.from(sigBytes, (b) => b.toString(16).padStart(2, '0')).join('');
        signatureHash = await consumeServerNonce(nonce, address, sigHex);
        verified = true;
      }

      setWalletSession({
        provider: 'solana',
        providerLabel: solanaLabel,
        address,
        chainLabel: 'Solana Mainnet',
        verified,
        signatureHash,
        connectedAt: new Date().toISOString(),
      });
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setAuthError(`Połączenie Phantom przerwane: ${msg.slice(0, 120)}`);
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectReadOnlyWallet = useCallback((rawAddress: string) => {
    const clean = rawAddress.trim();
    if (isValidEvmAddress(clean)) {
      setWalletSession({
        provider: 'readonly',
        providerLabel: 'Adres rozliczeniowy (tylko odczyt)',
        address: clean,
        chainLabel: 'EVM (Ethereum / L2)',
        verified: false,
        connectedAt: new Date().toISOString(),
      });
      setAuthError(null);
      return true;
    }
    if (isValidSolanaAddress(clean)) {
      setWalletSession({
        provider: 'readonly',
        providerLabel: 'Adres rozliczeniowy (tylko odczyt)',
        address: clean,
        chainLabel: 'Solana',
        verified: false,
        connectedAt: new Date().toISOString(),
      });
      setAuthError(null);
      return true;
    }
    setAuthError('Podaj poprawny adres EVM (0x… 42 znaki) lub Solana (Base58, 32–44 znaki).');
    return false;
  }, []);

  const disconnectWallet = useCallback(() => {
    setWalletSession(null);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setHasAdminDoc(false);
    setWalletSession(null);
    ghostRecordRef.current = null;
    setGhostIdentity(null);
  }, []);

  // Emergency Zero-Leak Panic Wipe: clears in-memory keys, wallet session, WebRTC/chat rooms, optional sign-out
  const panicWipeSession = useCallback(async () => {
    window.dispatchEvent(new CustomEvent('gd-panic-wipe'));
    ghostRecordRef.current = null;
    setGhostIdentity(null);
    setWalletSession(null);
    setPrivacyMask(true);
    setAuthError(null);
    setProviderSetupHint(null);
    try {
      sessionStorage.clear();
    } catch {
      // ignore restricted iframe storage
    }
    if (auth.currentUser) {
      await signOut(auth);
      setProfile(null);
      setHasAdminDoc(false);
    }
  }, []);

  const updateCompanyInfo = useCallback(
    async (companyName: string, nip: string) => {
      if (!user) return;
      const userPath = `users/${user.uid}`;
      const cleanCompany = sanitizeText(companyName, 160);
      const cleanNip = normalizeNip(nip);
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          companyName: cleanCompany,
          nip: cleanNip,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev ? { ...prev, companyName: cleanCompany, nip: cleanNip } : prev,
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        authMethod,
        isAdmin,
        isVerifiedOwner,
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
        togglePrivacyMask: () => setPrivacyMask((v) => !v),
        panicWipeSession,
        logout,
        updateCompanyInfo,
        clearAuthError: () => {
          setAuthError(null);
          setProviderSetupHint(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
