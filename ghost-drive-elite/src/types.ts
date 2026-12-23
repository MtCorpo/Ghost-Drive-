export type AppSection =
  | 'overview'
  | 'rides'
  | 'live_map'
  | 'comms'
  | 'journeys'
  | 'stays'
  | 'fleet'
  | 'marketplace'
  | 'leasing'
  | 'privacy_wallet'
  | 'admin';

export type AuthMethod = 'google' | 'email' | 'firebase_anon' | 'wallet' | 'ghost_id' | null;

export interface GhostIdentityPublic {
  alias: string;
  fingerprint: string;
  publicKeyHex: string;
  createdAt: string;
}

export interface WalletSession {
  provider: 'evm' | 'solana' | 'readonly';
  providerLabel: string;
  address: string;
  chainLabel: string;
  verified: boolean;
  signatureHash?: string;
  connectedAt: string;
}

export interface PlannedMapRoute {
  pickup: string;
  dropoff: string;
  waypoints: string[];
  distanceKm?: number;
  durationMinutes?: number;
  roomCode?: string;
}

export type UserRole = 'client' | 'partner' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  companyName?: string;
  nip?: string;
  role: UserRole;
  verifiedOwner: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DiscretionLevel = 'standard' | 'ghost_nda' | 'armored_escort';
export type RideStatus = 'pending' | 'confirmed' | 'en_route' | 'completed' | 'cancelled';

export interface VipRide {
  id: string;
  ownerId: string;
  pickup: string;
  dropoff: string;
  waypoints: string[];
  scheduledAt: string;
  vehicleClass: string;
  discretionLevel: DiscretionLevel;
  accessories: string[];
  estimatedPricePln: number;
  platformCommissionPln: number;
  status: RideStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type SegmentMode = 'limousine' | 'fbo_transfer' | 'private_jet' | 'commercial_first' | 'helicopter' | 'marine_transfer' | 'yacht';
export type SegmentStatus = 'scheduled' | 'confirmed' | 'en_route' | 'completed';

export interface JourneySegment {
  id: string;
  mode: SegmentMode;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  operator: string;
  apiConnector: string;
  costEur: number;
  status: SegmentStatus;
}

export type JourneyStatus = 'draft' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';

export interface DoorToDoorJourney {
  id: string;
  ownerId: string;
  title: string;
  departureDate: string;
  passengers: number;
  totalDurationMinutes: number;
  estimatedTotalEur: number;
  status: JourneyStatus;
  segments: JourneySegment[];
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type StayCategory = 'hotel_5' | 'penthouse' | 'residence';
export type StayStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';

export interface StayProperty {
  id: string;
  name: string;
  city: string;
  country: string;
  category: StayCategory;
  nightlyRateEur: number;
  areaSqm: number;
  maxGuests: number;
  apiConnector: string;
  connectorMode: 'demo_sandbox' | 'live_connected';
  highlights: string[];
  imageKey: ImageKey;
  description: string;
}

export interface StayReservation {
  id: string;
  ownerId: string;
  propertyId: string;
  propertyName: string;
  city: string;
  category: StayCategory;
  apiConnector: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  totalEur: number;
  status: StayStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type FleetUnitType = 'chauffeur_partner' | 'ground_ev' | 'private_jet' | 'helicopter' | 'yacht';
export type FleetModerationStatus = 'pending' | 'active' | 'paused' | 'rejected';

export interface FleetUnit {
  id: string;
  ownerId: string;
  name: string;
  unitType: FleetUnitType;
  baseCity: string;
  registrationCode: string;
  capacity: number;
  rateEur: number;
  rateUnit: 'hour' | 'day' | 'leg';
  ownership: 'own' | 'partner_api';
  apiProvider: string;
  moderationStatus: FleetModerationStatus;
  specNote?: string;
  imageKey?: ImageKey;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type AssetBoardType = 'boutique' | 'asset_board';
export type AssetCategory =
  | 'perfume'
  | 'jewelry'
  | 'watch'
  | 'real_estate'
  | 'penthouse'
  | 'vehicle'
  | 'vintage_car'
  | 'helicopter'
  | 'yacht';

export type AssetModerationStatus = 'pending' | 'approved' | 'rejected' | 'sold';
export type AuthenticityStatus = 'unverified' | 'pending_review' | 'verified' | 'rejected';

export interface MarketplaceAsset {
  id: string;
  ownerId: string;
  ownerDisplayName: string;
  boardType: AssetBoardType;
  category: AssetCategory;
  title: string;
  subtitle: string;
  description: string;
  location: string;
  year: number;
  serialOrRef: string;
  priceEur: number;
  imageKey: ImageKey;
  sourceExchange: string;
  moderationStatus: AssetModerationStatus;
  authenticityStatus: AuthenticityStatus;
  latestProofHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type ProofType =
  | 'manufacturer_cert'
  | 'archive_extract'
  | 'vin_title'
  | 'appraiser_valuation'
  | 'land_registry'
  | 'aviation_marine_registry';

export type ProofVerificationStatus = 'pending_review' | 'verified' | 'rejected';

export interface AssetAuthenticityProof {
  id: string;
  assetId: string;
  assetTitle: string;
  assetCategory: string;
  ownerId: string;
  ownerDisplayName: string;
  proofType: ProofType;
  serialNumber: string;
  issuingAuthority: string;
  issueDate: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  vaultUri?: string;
  verificationStatus: ProofVerificationStatus;
  reviewerNote?: string;
  verifiedBy?: string;
  receiptCode: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export type AuditAction =
  | 'proof_submitted'
  | 'hash_verified_ok'
  | 'hash_mismatch'
  | 'approved'
  | 'rejected';

export interface VerificationAuditLog {
  id: string;
  proofId: string;
  assetId: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  sha256Hash: string;
  note: string;
  createdAt?: unknown;
  isShowcase?: boolean;
}

export type LeasingStatus =
  | 'submitted'
  | 'nip_verified'
  | 'lessor_review'
  | 'approved'
  | 'contract_signed'
  | 'rejected';

export interface EvLeasingApplication {
  id: string;
  ownerId: string;
  vehicleName: string;
  vehiclePricePln: number;
  lessorPartner: string;
  companyName: string;
  nip: string;
  krsOrCeidg: string;
  licenseNumber: string;
  docSha256Hash?: string;
  termMonths: number;
  downPaymentPct: number;
  buyoutPct: number;
  annualKmLimit: number;
  monthlyRatePln: number;
  platformMarginPln: number;
  nonRecourseAccepted: boolean;
  status: LeasingStatus;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export interface MarketplaceOrder {
  id: string;
  ownerId: string;
  itemCount: number;
  itemsSummary: string;
  totalEur: number;
  deliveryNote: string;
  status: 'placed' | 'confirmed' | 'dispatched' | 'delivered' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ConnectorDomain = 'stays' | 'exchanges' | 'chauffeurs' | 'aviation' | 'yachts' | 'leasing';
export type ConnectorMode = 'demo_sandbox' | 'live_connected' | 'disabled';

export interface ApiConnector {
  id: string;
  name: string;
  domain: ConnectorDomain;
  endpointUrl: string;
  mode: ConnectorMode;
  statusLabel: string;
  commissionPct: number;
  lastSyncNote?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isShowcase?: boolean;
}

export interface BagItem {
  id: string;
  title: string;
  categoryLabel: string;
  priceEur: number;
  quantity: number;
  source: 'accessory' | 'marketplace';
}

export type ImageKey =
  | 'hero'
  | 'aviation'
  | 'yacht'
  | 'penthouse'
  | 'watchPerfume'
  | 'evLeasing'
  | 'editorial_perfume'
  | 'editorial_jewelry'
  | 'editorial_vintage'
  | 'editorial_accessory';
