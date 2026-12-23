import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Building2,
  Car,
  Compass,
  Eye,
  EyeOff,
  Gem,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquareLock,
  Plane,
  Shield,
  ShoppingBag,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './firebase';
import { useAuth } from './context/AuthContext';
import {
  SHOWCASE_API_CONNECTORS,
  SHOWCASE_AUDIT_LOGS,
  SHOWCASE_MARKETPLACE_ASSETS,
  SHOWCASE_PROOFS,
} from './data/catalog';
import {
  ApiConnector,
  AppSection,
  AssetAuthenticityProof,
  AssetCategory,
  AssetModerationStatus,
  BagItem,
  ConnectorMode,
  DoorToDoorJourney,
  EvLeasingApplication,
  FleetModerationStatus,
  FleetUnit,
  ImageKey,
  JourneySegment,
  LeasingStatus,
  MarketplaceAsset,
  MarketplaceOrder,
  PlannedMapRoute,
  ProofType,
  RideStatus,
  StayReservation,
  StayStatus,
  UserProfile,
  UserRole,
  VerificationAuditLog,
  VipRide,
} from './types';
import { formatWalletAddress, maskPii } from './utils/ghostCrypto';
import { OverviewSection } from './components/OverviewSection';
import { RidesSection } from './components/RidesSection';
import { LiveMapSection } from './components/LiveMapSection';
import { SecureCommsSection } from './components/SecureCommsSection';
import { JourneysSection } from './components/JourneysSection';
import { StaysSection } from './components/StaysSection';
import { FleetSection } from './components/FleetSection';
import { MarketplaceSection } from './components/MarketplaceSection';
import { LeasingSection } from './components/LeasingSection';
import { PrivacyWalletSection } from './components/PrivacyWalletSection';
import { AdminSection } from './components/AdminSection';
import { BagDrawer } from './components/BagDrawer';
import { LoginPage } from './components/LoginPage';

const NAV_ITEMS: { id: AppSection; label: string; group: string; icon: typeof Car }[] = [
  { id: 'overview', label: 'Przegląd', group: 'Start', icon: LayoutDashboard },
  { id: 'rides', label: 'Przewozy VIP', group: 'Mobilność', icon: Car },
  { id: 'live_map', label: 'Mapa trasy (Live)', group: 'Mobilność', icon: MapPin },
  { id: 'comms', label: 'Komunikator i Video', group: 'Łączność', icon: MessageSquareLock },
  { id: 'journeys', label: 'Podróże Door-to-Door', group: 'Mobilność', icon: Plane },
  { id: 'stays', label: 'Noclegi 5★ API', group: 'Mobilność', icon: Building2 },
  { id: 'fleet', label: 'Flota i lotnictwo', group: 'Sieć', icon: Compass },
  { id: 'marketplace', label: 'Marketplace i SHA-256', group: 'Aktywa', icon: Gem },
  { id: 'leasing', label: 'Leasing EV', group: 'Finanse', icon: Zap },
  { id: 'privacy_wallet', label: 'Krypto i prywatność', group: 'Bezpieczeństwo', icon: Wallet },
  { id: 'admin', label: 'Panel Administratora', group: 'Nadzór', icon: Shield },
];

const SECTION_BREADCRUMBS: Record<AppSection, string> = {
  overview: 'Ghost Drive / Przegląd',
  rides: 'Ghost Drive / Przewozy VIP i akcesoria',
  live_map: 'Ghost Drive / Cyfrowa mapa i GPS Live',
  comms: 'Ghost Drive / Szyfrowany komunikator E2EE i Video P2P',
  journeys: 'Ghost Drive / Podróże Door-to-Door',
  stays: 'Ghost Drive / Noclegi globalne',
  fleet: 'Ghost Drive / Flota, lotnictwo i jachty',
  marketplace: 'Ghost Drive / Marketplace i proweniencja',
  leasing: 'Ghost Drive / Cyfrowe centrum leasingu EV',
  privacy_wallet: 'Ghost Drive / Portfele krypto i anonimowe logowanie GD',
  admin: 'Ghost Drive / Panel Administratora',
};

function imageKeyForCat(cat: AssetCategory): ImageKey {
  if (cat === 'watch') return 'watchPerfume';
  if (cat === 'perfume') return 'editorial_perfume';
  if (cat === 'jewelry') return 'editorial_jewelry';
  if (cat === 'penthouse' || cat === 'real_estate') return 'penthouse';
  if (cat === 'vehicle') return 'evLeasing';
  if (cat === 'vintage_car') return 'editorial_vintage';
  if (cat === 'helicopter') return 'aviation';
  return 'yacht';
}

export default function App() {
  const {
    user,
    profile,
    authReady,
    isAdmin,
    isVerifiedOwner,
    signingIn,
    authError,
    privacyMask,
    ghostIdentity,
    walletSession,
    togglePrivacyMask,
    logout,
    clearAuthError,
  } = useAuth();

  const [section, setSection] = useState<AppSection>('overview');
  const [marketplaceSubTab, setMarketplaceSubTab] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [viewAsClient, setViewAsClient] = useState(false);
  const [activeRoomCode, setActiveRoomCode] = useState('GD-TRASA-VIP1');
  const [pendingMapRoute, setPendingMapRoute] = useState<PlannedMapRoute | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [showLogin, setShowLogin] = useState(true);

  // Listen to global Google Maps quota defense events (Case A demo key protection)
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Firestore collections
  const [rides, setRides] = useState<VipRide[]>([]);
  const [journeys, setJourneys] = useState<DoorToDoorJourney[]>([]);
  const [stays, setStays] = useState<StayReservation[]>([]);
  const [fleetUnits, setFleetUnits] = useState<FleetUnit[]>([]);
  const [publicAssets, setPublicAssets] = useState<MarketplaceAsset[]>([]);
  const [myAssets, setMyAssets] = useState<MarketplaceAsset[]>([]);
  const [adminAssets, setAdminAssets] = useState<MarketplaceAsset[]>([]);
  const [publicProofs, setPublicProofs] = useState<AssetAuthenticityProof[]>([]);
  const [myProofs, setMyProofs] = useState<AssetAuthenticityProof[]>([]);
  const [adminProofs, setAdminProofs] = useState<AssetAuthenticityProof[]>([]);
  const [auditLogs, setAuditLogs] = useState<VerificationAuditLog[]>([]);
  const [leasingApps, setLeasingApps] = useState<EvLeasingApplication[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [liveConnectors, setLiveConnectors] = useState<ApiConnector[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const uid = user?.uid ?? null;
  const effectiveAdmin = isAdmin && !viewAsClient;

  // One-time load of public approved catalog data (bounded with limit)
  const loadPublicData = useCallback(async () => {
    try {
      const [assetsSnap, proofsSnap, fleetSnap, logsSnap, connSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'marketplaceAssets'),
            where('moderationStatus', '==', 'approved'),
            limit(40),
          ),
        ),
        getDocs(
          query(
            collection(db, 'assetProofs'),
            where('verificationStatus', '==', 'verified'),
            limit(40),
          ),
        ),
        getDocs(
          query(
            collection(db, 'fleetUnits'),
            where('moderationStatus', '==', 'active'),
            limit(40),
          ),
        ),
        getDocs(
          query(
            collection(db, 'verificationLogs'),
            where('action', '==', 'approved'),
            limit(30),
          ),
        ),
        getDocs(
          query(
            collection(db, 'apiConnectors'),
            where('mode', '!=', 'disabled'),
            limit(20),
          ),
        ),
      ]);
      setPublicAssets(
        assetsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceAsset, 'id'>) })),
      );
      setPublicProofs(
        proofsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AssetAuthenticityProof, 'id'>),
        })),
      );
      setFleetUnits(
        fleetSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FleetUnit, 'id'>) })),
      );
      setAuditLogs(
        logsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerificationAuditLog, 'id'>) })),
      );
      setLiveConnectors(
        connSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApiConnector, 'id'>) })),
      );
    } catch {
      // Public catalog gracefully augments static showcase if rules block empty read
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  // Authenticated live subscriptions (strictly gated on authReady && uid, bounded with limit)
  useEffect(() => {
    if (!authReady || !uid) {
      setRides([]);
      setJourneys([]);
      setStays([]);
      setMyAssets([]);
      setAdminAssets([]);
      setMyProofs([]);
      setAdminProofs([]);
      setLeasingApps([]);
      setOrders([]);
      setAllUsers([]);
      return;
    }

    const unsubs: (() => void)[] = [];

    const ridesQ = isAdmin
      ? query(collection(db, 'rides'), limit(50))
      : query(collection(db, 'rides'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        ridesQ,
        (snap) => setRides(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VipRide, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'rides'),
      ),
    );

    const journeysQ = isAdmin
      ? query(collection(db, 'journeys'), limit(40))
      : query(collection(db, 'journeys'), where('ownerId', '==', uid), limit(40));
    unsubs.push(
      onSnapshot(
        journeysQ,
        (snap) =>
          setJourneys(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoorToDoorJourney, 'id'>) })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'journeys'),
      ),
    );

    const staysQ = isAdmin
      ? query(collection(db, 'stays'), limit(50))
      : query(collection(db, 'stays'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        staysQ,
        (snap) =>
          setStays(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StayReservation, 'id'>) })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'stays'),
      ),
    );

    const myAssetsQ = query(collection(db, 'marketplaceAssets'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        myAssetsQ,
        (snap) =>
          setMyAssets(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceAsset, 'id'>) })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'marketplaceAssets'),
      ),
    );

    const myProofsQ = query(collection(db, 'assetProofs'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        myProofsQ,
        (snap) =>
          setMyProofs(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AssetAuthenticityProof, 'id'>),
            })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'assetProofs'),
      ),
    );

    const leasingQ = isAdmin
      ? query(collection(db, 'leasingApplications'), limit(50))
      : query(collection(db, 'leasingApplications'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        leasingQ,
        (snap) =>
          setLeasingApps(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<EvLeasingApplication, 'id'>),
            })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'leasingApplications'),
      ),
    );

    const ordersQ = isAdmin
      ? query(collection(db, 'orders'), limit(50))
      : query(collection(db, 'orders'), where('ownerId', '==', uid), limit(50));
    unsubs.push(
      onSnapshot(
        ordersQ,
        (snap) =>
          setOrders(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceOrder, 'id'>) })),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'marketplaceAssets'), limit(50)),
          (snap) =>
            setAdminAssets(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceAsset, 'id'>) })),
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'marketplaceAssets'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'assetProofs'), limit(50)),
          (snap) =>
            setAdminProofs(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AssetAuthenticityProof, 'id'>),
              })),
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'assetProofs'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'fleetUnits'), limit(50)),
          (snap) =>
            setFleetUnits(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FleetUnit, 'id'>) })),
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'fleetUnits'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'verificationLogs'), limit(50)),
          (snap) =>
            setAuditLogs(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<VerificationAuditLog, 'id'>),
              })),
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'verificationLogs'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'apiConnectors'), limit(30)),
          (snap) =>
            setLiveConnectors(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ApiConnector, 'id'>) })),
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'apiConnectors'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(50)),
          (snap) => setAllUsers(snap.docs.map((d) => d.data() as UserProfile)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
        ),
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, isAdmin]);

  // Deduplicated merged views (Live Firestore + curated showcase)
  const mergedAssets = useMemo(() => {
    const map = new Map<string, MarketplaceAsset>();
    SHOWCASE_MARKETPLACE_ASSETS.forEach((a) => map.set(a.id, a));
    publicAssets.forEach((a) => map.set(a.id, a));
    myAssets.filter((a) => a.moderationStatus === 'approved').forEach((a) => map.set(a.id, a));
    if (isAdmin) {
      adminAssets.filter((a) => a.moderationStatus === 'approved').forEach((a) => map.set(a.id, a));
    }
    return Array.from(map.values());
  }, [publicAssets, myAssets, adminAssets, isAdmin]);

  const allAdminAssets = useMemo(() => {
    const map = new Map<string, MarketplaceAsset>();
    adminAssets.forEach((a) => map.set(a.id, a));
    myAssets.forEach((a) => map.set(a.id, a));
    return Array.from(map.values());
  }, [adminAssets, myAssets]);

  const mergedProofs = useMemo(() => {
    const map = new Map<string, AssetAuthenticityProof>();
    (isAdmin ? adminProofs : []).forEach((p) => map.set(p.id, p));
    myProofs.forEach((p) => map.set(p.id, p));
    publicProofs.forEach((p) => map.set(p.id, p));
    SHOWCASE_PROOFS.forEach((p) => {
      if (!map.has(p.id)) map.set(p.id, p);
    });
    return Array.from(map.values());
  }, [adminProofs, myProofs, publicProofs, isAdmin]);

  const mergedAuditLogs = useMemo(() => {
    const map = new Map<string, VerificationAuditLog>();
    auditLogs.forEach((l) => map.set(l.id, l));
    SHOWCASE_AUDIT_LOGS.forEach((l) => {
      if (!map.has(l.id)) map.set(l.id, l);
    });
    return Array.from(map.values());
  }, [auditLogs]);

  const mergedConnectors = useMemo(
    () => (liveConnectors.length > 0 ? liveConnectors : SHOWCASE_API_CONNECTORS),
    [liveConnectors],
  );

  // Bag helpers
  const addToBag = (item: Omit<BagItem, 'quantity'>) => {
    setBag((prev) => {
      const existing = prev.find((i) => i.id === item.id);
      if (existing) {
        return prev.map((i) => (i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { ...item, quantity: 1 }];
    });
    setBagOpen(true);
  };

  const updateBagQty = (id: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((i) => (i.id === id ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  };

  const removeFromBag = (id: string) => {
    setBag((prev) => prev.filter((i) => i.id !== id));
  };

  const rawUserName =
    ghostIdentity?.alias ||
    profile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    (walletSession ? formatWalletAddress(walletSession.address) : 'Klient VIP');
  const currentUserName = maskPii(rawUserName, privacyMask, 'name');
  const commsAlias =
    ghostIdentity?.alias ||
    (privacyMask ? 'GD-NDA-VIP' : rawUserName.slice(0, 28));

  // Firestore mutation handlers (strict blueprint conformance)
  const handleCreateRide = async (
    payload: Omit<VipRide, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'status'>,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'rides'), {
        ownerId: uid,
        pickup: payload.pickup,
        dropoff: payload.dropoff,
        waypoints: payload.waypoints.slice(0, 6),
        scheduledAt: payload.scheduledAt,
        vehicleClass: payload.vehicleClass,
        discretionLevel: payload.discretionLevel,
        accessories: payload.accessories.slice(0, 10),
        estimatedPricePln: payload.estimatedPricePln,
        platformCommissionPln: payload.platformCommissionPln,
        status: 'pending',
        notes: payload.notes || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'rides');
    }
  };

  const handleCancelRide = async (rideId: string) => {
    try {
      await updateDoc(doc(db, 'rides', rideId), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rides/${rideId}`);
    }
  };

  const handleSaveJourney = async (
    payload: Omit<DoorToDoorJourney, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'journeys'), {
        ownerId: uid,
        title: payload.title,
        departureDate: payload.departureDate,
        passengers: payload.passengers,
        totalDurationMinutes: payload.totalDurationMinutes,
        estimatedTotalEur: payload.estimatedTotalEur,
        status: 'confirmed',
        segments: payload.segments.slice(0, 12),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'journeys');
    }
  };

  const handleUpdateSegmentStatus = async (journeyId: string, segments: JourneySegment[]) => {
    try {
      await updateDoc(doc(db, 'journeys', journeyId), {
        segments: segments.slice(0, 12),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `journeys/${journeyId}`);
    }
  };

  const handleCreateStay = async (
    payload: Omit<StayReservation, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'stays'), {
        ownerId: uid,
        ...payload,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'stays');
    }
  };

  const handleCancelStay = async (stayId: string) => {
    try {
      await updateDoc(doc(db, 'stays', stayId), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stays/${stayId}`);
    }
  };

  const handleCreateFleetUnit = async (
    payload: Omit<FleetUnit, 'id' | 'ownerId' | 'moderationStatus' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'fleetUnits'), {
        ownerId: uid,
        ...payload,
        moderationStatus: isAdmin ? 'active' : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'fleetUnits');
    }
  };

  const handleCreateAsset = async (
    payload: Omit<
      MarketplaceAsset,
      'id' | 'ownerId' | 'ownerDisplayName' | 'moderationStatus' | 'authenticityStatus' | 'createdAt' | 'updatedAt'
    >,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'marketplaceAssets'), {
        ownerId: uid,
        ownerDisplayName: currentUserName,
        ...payload,
        moderationStatus: isAdmin ? 'approved' : 'pending',
        authenticityStatus: 'unverified',
        latestProofHash: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'marketplaceAssets');
    }
  };

  // Atomic batch write for Proof of Authenticity + Asset link + Audit Log
  const handleSubmitProof = async (payload: {
    mode: 'existing' | 'register_new';
    existingAsset?: MarketplaceAsset;
    newAsset?: {
      title: string;
      category: AssetCategory;
      serialOrRef: string;
      location: string;
      year: number;
      priceEur: number;
      subtitle: string;
      description: string;
    };
    proofType: ProofType;
    serialNumber: string;
    issuingAuthority: string;
    issueDate: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    vaultUri: string;
    receiptCode: string;
  }) => {
    if (!uid) return;
    const batch = writeBatch(db);
    let assetId = '';
    let assetTitle = '';
    let assetCategory = 'watch';

    if (payload.mode === 'existing' && payload.existingAsset) {
      assetId = payload.existingAsset.id;
      assetTitle = payload.existingAsset.title;
      assetCategory = payload.existingAsset.category;
      batch.update(doc(db, 'marketplaceAssets', assetId), {
        authenticityStatus: 'pending_review',
        latestProofHash: payload.sha256Hash,
        updatedAt: serverTimestamp(),
      });
    } else if (payload.newAsset) {
      const newAssetRef = doc(collection(db, 'marketplaceAssets'));
      assetId = newAssetRef.id;
      assetTitle = payload.newAsset.title;
      assetCategory = payload.newAsset.category;
      const isBoutique = ['watch', 'perfume', 'jewelry'].includes(payload.newAsset.category);
      batch.set(newAssetRef, {
        ownerId: uid,
        ownerDisplayName: currentUserName,
        boardType: isBoutique ? 'boutique' : 'asset_board',
        category: payload.newAsset.category,
        title: payload.newAsset.title,
        subtitle: payload.newAsset.subtitle,
        description: payload.newAsset.description,
        location: payload.newAsset.location,
        year: payload.newAsset.year,
        serialOrRef: payload.newAsset.serialOrRef,
        priceEur: payload.newAsset.priceEur,
        imageKey: imageKeyForCat(payload.newAsset.category),
        sourceExchange: 'Ghost Vault Verified Intake',
        moderationStatus: isAdmin ? 'approved' : 'pending',
        authenticityStatus: 'pending_review',
        latestProofHash: payload.sha256Hash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      throw new Error('Brak docelowego aktywa.');
    }

    const proofRef = doc(collection(db, 'assetProofs'));
    const proofDoc: Record<string, unknown> = {
      assetId,
      assetTitle,
      assetCategory,
      ownerId: uid,
      ownerDisplayName: currentUserName,
      proofType: payload.proofType,
      serialNumber: payload.serialNumber,
      issuingAuthority: payload.issuingAuthority,
      issueDate: payload.issueDate,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      fileSizeBytes: payload.fileSizeBytes,
      sha256Hash: payload.sha256Hash,
      verificationStatus: 'pending_review',
      receiptCode: payload.receiptCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.vaultUri) {
      proofDoc.vaultUri = payload.vaultUri;
    }
    batch.set(proofRef, proofDoc);

    const logRef = doc(collection(db, 'verificationLogs'));
    batch.set(logRef, {
      proofId: proofRef.id,
      assetId,
      actorId: uid,
      actorName: currentUserName,
      action: 'proof_submitted',
      sha256Hash: payload.sha256Hash,
      note: `Złożono dowód ${payload.receiptCode} (${payload.serialNumber}) dla ${assetTitle.slice(0, 80)}.`,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'assetProofs');
    }
  };

  const handleRecordIntegrityCheck = async (payload: {
    proofId: string;
    assetId: string;
    sha256Hash: string;
    matched: boolean;
    note: string;
  }) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'verificationLogs'), {
        proofId: payload.proofId,
        assetId: payload.assetId,
        actorId: uid,
        actorName: currentUserName,
        action: payload.matched ? 'hash_verified_ok' : 'hash_mismatch',
        sha256Hash: payload.sha256Hash,
        note: payload.note.slice(0, 300),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'verificationLogs');
    }
  };

  const handleReviewProof = async (
    proof: AssetAuthenticityProof,
    decision: 'verified' | 'rejected',
    note: string,
  ) => {
    if (!uid || !isAdmin) return;
    const batch = writeBatch(db);
    batch.update(doc(db, 'assetProofs', proof.id), {
      verificationStatus: decision,
      reviewerNote: note.slice(0, 500),
      verifiedBy: uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'marketplaceAssets', proof.assetId), {
      authenticityStatus: decision,
      latestProofHash: proof.sha256Hash,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(collection(db, 'verificationLogs')), {
      proofId: proof.id,
      assetId: proof.assetId,
      actorId: uid,
      actorName: `${currentUserName} (Audytor)`,
      action: decision === 'verified' ? 'approved' : 'rejected',
      sha256Hash: proof.sha256Hash,
      note: `${proof.receiptCode}: ${note}`.slice(0, 300),
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      void loadPublicData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `assetProofs/${proof.id}`);
    }
  };

  const handleSubmitLeasing = async (
    payload: Omit<
      EvLeasingApplication,
      'id' | 'ownerId' | 'status' | 'adminNote' | 'createdAt' | 'updatedAt'
    >,
  ) => {
    if (!uid) return;
    try {
      await addDoc(collection(db, 'leasingApplications'), {
        ownerId: uid,
        ...payload,
        docSha256Hash: payload.docSha256Hash || '',
        nonRecourseAccepted: true,
        status: 'submitted',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'leasingApplications');
    }
  };

  const handlePlaceOrder = async (deliveryNote: string) => {
    if (!uid || bag.length === 0) return;
    const itemCount = bag.reduce((s, i) => s + i.quantity, 0);
    const totalEur = bag.reduce((s, i) => s + i.priceEur * i.quantity, 0);
    const itemsSummary = bag
      .map((i) => `${i.quantity}× ${i.title}`)
      .join(', ')
      .slice(0, 500);
    try {
      await addDoc(collection(db, 'orders'), {
        ownerId: uid,
        itemCount,
        itemsSummary,
        totalEur,
        deliveryNote,
        status: 'placed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBag([]);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'orders');
    }
  };

  const handleModerateAsset = async (assetId: string, status: AssetModerationStatus) => {
    try {
      await updateDoc(doc(db, 'marketplaceAssets', assetId), {
        moderationStatus: status,
        updatedAt: serverTimestamp(),
      });
      void loadPublicData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `marketplaceAssets/${assetId}`);
    }
  };

  const handleModerateFleet = async (unitId: string, status: FleetModerationStatus) => {
    try {
      await updateDoc(doc(db, 'fleetUnits', unitId), {
        moderationStatus: status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `fleetUnits/${unitId}`);
    }
  };

  const handleUpdateLeasingStatus = async (
    appId: string,
    status: LeasingStatus,
    adminNote: string,
  ) => {
    try {
      await updateDoc(doc(db, 'leasingApplications', appId), {
        status,
        adminNote,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `leasingApplications/${appId}`);
    }
  };

  const handleUpdateRideStatus = async (rideId: string, status: RideStatus) => {
    try {
      await updateDoc(doc(db, 'rides', rideId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rides/${rideId}`);
    }
  };

  const handleUpdateStayStatus = async (stayId: string, status: StayStatus) => {
    try {
      await updateDoc(doc(db, 'stays', stayId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stays/${stayId}`);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: MarketplaceOrder['status']) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const handleSeedConnectors = async () => {
    if (!uid || !isAdmin) return;
    const batch = writeBatch(db);
    SHOWCASE_API_CONNECTORS.forEach((c) => {
      batch.set(doc(db, 'apiConnectors', c.id), {
        name: c.name,
        domain: c.domain,
        endpointUrl: c.endpointUrl,
        mode: c.mode,
        statusLabel: c.statusLabel,
        commissionPct: c.commissionPct,
        lastSyncNote: c.lastSyncNote || '',
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'apiConnectors');
    }
  };

  const handleUpdateConnectorMode = async (connector: ApiConnector, mode: ConnectorMode) => {
    if (!uid || !isAdmin) return;
    const statusLabel =
      mode === 'live_connected'
        ? 'Aktywny konektor'
        : mode === 'demo_sandbox'
          ? 'Tryb testowy / Demo'
          : 'Wyłączony';
    try {
      if (connector.isShowcase) {
        await setDoc(doc(db, 'apiConnectors', connector.id), {
          name: connector.name,
          domain: connector.domain,
          endpointUrl: connector.endpointUrl,
          mode,
          statusLabel,
          commissionPct: connector.commissionPct,
          lastSyncNote: 'Zaktualizowano przez administratora',
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'apiConnectors', connector.id), {
          mode,
          statusLabel,
          lastSyncNote: `Zmiana trybu: ${statusLabel}`,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `apiConnectors/${connector.id}`);
    }
  };

  const handleUpdateUserAccess = async (
    targetUid: string,
    role: UserRole,
    verifiedOwner: boolean,
  ) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role,
        verifiedOwner,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
    }
  };

  const navigateTo = (target: AppSection, subTab?: string) => {
    setSection(target);
    if (target === 'marketplace') {
      setMarketplaceSubTab(subTab);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const overviewStats = useMemo(
    () => ({
      activeJourneys: journeys.length + 1,
      vipRides: rides.length,
      verifiedAssets: mergedAssets.filter((a) => a.authenticityStatus === 'verified').length,
      leasingApps: leasingApps.length,
      portfolioValueEur: mergedAssets.reduce((sum, a) => sum + a.priceEur, 0),
      activeConnectors: mergedConnectors.filter((c) => c.mode !== 'disabled').length,
    }),
    [journeys.length, rides.length, mergedAssets, leasingApps.length, mergedConnectors],
  );

  const bagCount = bag.reduce((s, i) => s + i.quantity, 0);

  if (showLogin && !user && !ghostIdentity && !walletSession) {
    return (
      <LoginPage
        onBack={() => setShowLogin(false)}
        onLoginSuccess={() => {
          setShowLogin(false);
          navigateTo('overview');
        }}
        onGuestEnter={() => {
          setShowLogin(false);
          navigateTo('rides');
        }}
        onPartnerClick={() => {
          setShowLogin(false);
          navigateTo('fleet');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0B0D] text-[#F4F1EA] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[248px] shrink-0 border-r border-white/[0.08] bg-[#0B0C0F] fixed inset-y-0 left-0 z-30">
        <div className="h-16 px-6 flex items-center border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            className="font-serif-display text-2xl tracking-[0.04em] text-[#F4F1EA] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ghost Drive
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-6 px-3 space-y-1" aria-label="Nawigacja główna">
          {NAV_ITEMS.filter((item) => item.id !== 'admin' || isAdmin || !user).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] transition-colors text-left cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#181C23] text-[#C6A86B] font-medium'
                    : 'text-[#9B9CA3] hover:text-[#F4F1EA] hover:bg-white/[0.03]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C6A86B]' : 'text-[#6F727A]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account & Role Footer inside Sidebar */}
        <div className="p-4 border-t border-white/[0.08] space-y-2.5 text-xs">
          <button
            type="button"
            onClick={togglePrivacyMask}
            className={`w-full py-1.5 px-2.5 border text-[11px] flex items-center justify-between cursor-pointer ${
              privacyMask
                ? 'border-[#C6A86B]/60 text-[#C6A86B] bg-[#181C23]'
                : 'border-white/10 text-[#9B9CA3] hover:text-[#F4F1EA]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {privacyMask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              Maska PII
            </span>
            <span className="font-mono">{privacyMask ? 'ON' : 'OFF'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setViewAsClient((v) => !v)}
              className="w-full py-1.5 px-2.5 border border-white/10 text-[#9B9CA3] hover:text-[#F4F1EA] hover:border-[#C6A86B]/50 text-[11px] text-left cursor-pointer"
            >
              Perspektywa: {effectiveAdmin ? 'Administrator' : 'Klient / Partner'}
            </button>
          )}
          {user || ghostIdentity || walletSession ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="min-w-0">
                <p className="text-[#F4F1EA] font-medium truncate">{currentUserName}</p>
                <p className="text-[11px] text-[#6F727A] truncate">
                  {effectiveAdmin
                    ? 'Administrator MTC'
                    : ghostIdentity
                      ? 'Anonimowy Ghost ID'
                      : walletSession && !user
                        ? walletSession.chainLabel
                        : isVerifiedOwner
                          ? 'Zweryfikowany właściciel'
                          : 'Klient VIP'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void logout();
                  setShowLogin(true);
                }}
                className="p-2 text-[#9B9CA3] hover:text-[#F4F1EA] cursor-pointer shrink-0"
                aria-label="Wyloguj"
                title="Wyloguj"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-[#6F727A] leading-relaxed">
              Holding MTC / MicroTechCorp · Autonomiczny bilans
            </p>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] bg-[#0B0C0F] border-r border-white/10 flex flex-col h-full">
            <div className="h-14 px-5 flex items-center justify-between border-b border-white/[0.08]">
              <span className="font-serif-display text-xl text-[#F4F1EA]">Ghost Drive</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-[#9B9CA3] hover:text-[#F4F1EA]"
                aria-label="Zamknij menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.filter((item) => item.id !== 'admin' || isAdmin || !user).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 text-sm text-left ${
                      active ? 'bg-[#181C23] text-[#C6A86B]' : 'text-[#9B9CA3]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            {user && (
              <div className="p-4 border-t border-white/[0.08] flex items-center justify-between text-xs">
                <span className="truncate text-[#F4F1EA]">{currentUserName}</span>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                    setMobileMenuOpen(false);
                    setShowLogin(true);
                  }}
                  className="text-[#9B9CA3] hover:text-[#F4F1EA] underline"
                >
                  Wyloguj
                </button>
              </div>
            )}
          </div>
          <div
            className="flex-1 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-[248px] min-w-0 flex flex-col min-h-screen">
        {/* Sticky Top Google Maps Quota Exceeded Banner (Case A Demo Key Defense) */}
        {mapsQuotaExceeded && (
          <div className="sticky top-0 z-50 bg-[#1B1610] border-b border-[#FBBF24]/50 px-4 sm:px-6 lg:px-10 py-2.5 text-xs text-[#F4F1EA] flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" />
              Przekroczono limit bezpłatnego klucza Google Maps Platform lub wystąpił błąd autoryzacji.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C6A86B] underline underline-offset-4 hover:text-[#F4F1EA]"
              >
                Sprawdź instrukcję podpięcia własnego klucza
              </a>
            </span>
            <button
              type="button"
              onClick={() => setMapsQuotaExceeded(false)}
              className="text-[#9B9CA3] hover:text-[#F4F1EA] underline cursor-pointer shrink-0"
            >
              Ukryj
            </button>
          </div>
        )}

        {/* Clean 1-row Top Bar (SaaS Workspace Contract, <= 56px mobile) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-[#0A0B0D]/95 backdrop-blur border-b border-white/[0.08] px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#F4F1EA] cursor-pointer"
              aria-label="Otwórz menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="lg:hidden font-serif-display text-xl text-[#F4F1EA] whitespace-nowrap shrink-0">
              Ghost Drive
            </span>
            <p className="hidden lg:block text-xs text-[#9B9CA3] truncate whitespace-nowrap">
              {SECTION_BREADCRUMBS[section]}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="px-3 py-2 text-xs text-[#F4F1EA] hover:text-[#C6A86B] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Otwórz koszyk"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="font-mono tabular-nums">{bagCount}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => navigateTo(effectiveAdmin ? 'admin' : 'privacy_wallet')}
                className="px-4 py-2 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {effectiveAdmin ? 'Panel Admina' : 'Krypto i prywatność'}
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => navigateTo('privacy_wallet')}
                className="px-4 py-2 text-xs font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {signingIn
                  ? 'Logowanie...'
                  : ghostIdentity
                    ? ghostIdentity.alias
                    : walletSession
                      ? formatWalletAddress(walletSession.address)
                      : 'Dostęp / Ghost ID'}
              </button>
            )}
          </div>
        </header>

        {authError && (
          <div className="mx-4 sm:mx-6 lg:mx-10 mt-4 p-3.5 border border-[#F87171]/40 bg-[#13161B] text-xs text-[#F87171] flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-[#F4F1EA] underline cursor-pointer"
            >
              Zamknij
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 pt-8">
          {section === 'overview' && (
            <OverviewSection
              onNavigate={navigateTo}
              stats={overviewStats}
              isSignedIn={Boolean(user)}
              onSignIn={() => navigateTo('privacy_wallet')}
            />
          )}

          {section === 'rides' && (
            <RidesSection
              rides={rides}
              isSignedIn={Boolean(user)}
              privacyMask={privacyMask}
              initialRoute={pendingMapRoute}
              onClearInitialRoute={() => setPendingMapRoute(null)}
              onOpenLiveMap={() => navigateTo('live_map')}
              onOpenComms={(code) => {
                if (code) setActiveRoomCode(code);
                navigateTo('comms');
              }}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onCreateRide={handleCreateRide}
              onCancelRide={handleCancelRide}
              onAddToBag={addToBag}
            />
          )}

          {section === 'live_map' && (
            <LiveMapSection
              defaultAlias={commsAlias}
              privacyMask={privacyMask}
              roomCode={activeRoomCode}
              onRoomCodeChange={setActiveRoomCode}
              onTransferRouteToRide={(route) => {
                setPendingMapRoute(route);
                if (route.roomCode) setActiveRoomCode(route.roomCode);
                navigateTo('rides');
              }}
              onOpenComms={(code) => {
                setActiveRoomCode(code);
                navigateTo('comms');
              }}
            />
          )}

          {section === 'comms' && (
            <SecureCommsSection
              defaultAlias={commsAlias}
              initialRoomCode={activeRoomCode}
              onRoomCodeChange={setActiveRoomCode}
              onOpenLiveMap={(code) => {
                setActiveRoomCode(code);
                navigateTo('live_map');
              }}
            />
          )}

          {section === 'journeys' && (
            <JourneysSection
              journeys={journeys}
              isSignedIn={Boolean(user)}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onSaveJourney={handleSaveJourney}
              onUpdateSegmentStatus={handleUpdateSegmentStatus}
            />
          )}

          {section === 'stays' && (
            <StaysSection
              reservations={stays}
              isSignedIn={Boolean(user)}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onCreateReservation={handleCreateStay}
              onCancelReservation={handleCancelStay}
            />
          )}

          {section === 'fleet' && (
            <FleetSection
              units={fleetUnits}
              isSignedIn={Boolean(user)}
              isAdmin={effectiveAdmin}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onCreateUnit={handleCreateFleetUnit}
            />
          )}

          {section === 'marketplace' && (
            <MarketplaceSection
              assets={mergedAssets}
              ownerAssets={myAssets}
              proofs={mergedProofs}
              auditLogs={mergedAuditLogs}
              initialTab={marketplaceSubTab}
              isSignedIn={Boolean(user)}
              isVerifiedOwner={isVerifiedOwner}
              isAdmin={effectiveAdmin}
              currentUserName={currentUserName}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onAddToBag={addToBag}
              onCreateAsset={handleCreateAsset}
              onSubmitProof={handleSubmitProof}
              onRecordIntegrityCheck={handleRecordIntegrityCheck}
            />
          )}

          {section === 'leasing' && (
            <LeasingSection
              applications={leasingApps}
              isSignedIn={Boolean(user)}
              defaultCompanyName={profile?.companyName}
              defaultNip={profile?.nip}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              onSubmitApplication={handleSubmitLeasing}
            />
          )}

          {section === 'privacy_wallet' && <PrivacyWalletSection />}

          {section === 'admin' && (
            <AdminSection
              isSignedIn={Boolean(user)}
              isAdmin={effectiveAdmin}
              onRequireAuth={() => navigateTo('privacy_wallet')}
              proofs={mergedProofs}
              assets={allAdminAssets}
              fleetUnits={fleetUnits}
              leasingApps={leasingApps}
              rides={rides}
              stays={stays}
              orders={orders}
              connectors={mergedConnectors}
              users={allUsers}
              onReviewProof={handleReviewProof}
              onModerateAsset={handleModerateAsset}
              onModerateFleet={handleModerateFleet}
              onUpdateLeasingStatus={handleUpdateLeasingStatus}
              onUpdateRideStatus={handleUpdateRideStatus}
              onUpdateStayStatus={handleUpdateStayStatus}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onUpdateConnectorMode={handleUpdateConnectorMode}
              onSeedConnectors={handleSeedConnectors}
              onUpdateUserAccess={handleUpdateUserAccess}
            />
          )}
        </main>

        {/* Quiet Editorial Footer */}
        <footer className="border-t border-white/[0.08] px-4 sm:px-6 lg:px-10 py-6 text-xs text-[#6F727A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p>
            © {new Date().getFullYear()} Ghost Drive · Autonomiczna jednostka Holding MTC /
            MicroTechCorp
          </p>
          <p>
            Pełna separacja prawno-księgowa · Brak długu bankowego · Wyłączenie odpowiedzialności
            bilansowej za leasing
          </p>
        </footer>
      </div>

      <BagDrawer
        open={bagOpen}
        items={bag}
        isSignedIn={Boolean(user)}
        onClose={() => setBagOpen(false)}
        onUpdateQty={updateBagQty}
        onRemove={removeFromBag}
        onRequireAuth={() => {
          setBagOpen(false);
          navigateTo('privacy_wallet');
        }}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
  );
}
