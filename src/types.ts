export type CarStatus = 'parked' | 'driving';
export type CarPlan = 'free' | 'pro';
export type LabelFrameStyle = 'standard' | 'pro_gold';

export interface CarRecord {
  clubId: string;
  clubName: string;
  nickname: string;
  ownerUid: string;
  status: CarStatus;
  allowAlerts: boolean;
  allowChats: boolean;
  autoReply: string;
  parkingNote?: string;
  parkingSpot?: string;
  showParkingSpot?: boolean;
  plan?: CarPlan;
  downloadUnlocked?: boolean;
  proPlanType?: PackageType;
  frameStyle?: LabelFrameStyle;
  suspended?: boolean;
  ephemeralEnabled?: boolean;
  evCharging?: EvChargingState;
  rescuePassport?: RescuePassport;
}

export interface EvChargingState {
  active: boolean;
  batteryPct: number;
  etaText: string;
  updatedAt?: number;
}

export interface RescuePassport {
  enabled: boolean;
  evModelAndCutOff: string;
  rescueSheetUrl?: string;
  bloodType: string;
  allergiesConditions: string;
  emergencyContact: string;
  pin?: string;
}

export type VehicleBadgeKind = 'club' | 'general';

export function getVehicleBadge(clubId: string): { kind: VehicleBadgeKind; label: string } {
  const normalized = (clubId || '').trim().toUpperCase();
  if (normalized.startsWith('CLB-')) {
    return { kind: 'club', label: 'Club Verified (สมาชิกคลับรถ)' };
  }
  return { kind: 'general', label: 'Verified Member (รถทั่วไป)' };
}

export const EV_QUEUE_PREFIX = '[EV-Queue]';
export const EV_READY_PREFIX = '[EV-Ready]';
export const RESCUE_ACCESS_PREFIX = '[Rescue-Access]';

export function isEvQueueReason(reason: string): boolean {
  return reason.trim().startsWith(EV_QUEUE_PREFIX) || reason.trim().startsWith(EV_READY_PREFIX);
}

export function isRescueAccessReason(reason: string): boolean {
  return reason.trim().startsWith(RESCUE_ACCESS_PREFIX);
}

export type PackageType = 'pro_yearly' | 'pro_lifetime' | 'tag_random' | 'tag_custom';
export type OrderStatus = 'pending' | 'approved' | 'rejected';
export type ReportStatus = 'open' | 'suspended' | 'dismissed';

export interface PricingPackage {
  type: PackageType;
  tier: 'pro' | 'physical';
  title: string;
  price: number;
  subtitle: string;
  requiresShipping: boolean;
  allowsCustomClubId: boolean;
}

export const ORDER_EXPIRY_MINUTES = 30;
export const ORDER_EXPIRY_MS = ORDER_EXPIRY_MINUTES * 60 * 1000;

export const PRICING_PACKAGES: Record<PackageType, PricingPackage> = {
  pro_yearly: {
    type: 'pro_yearly',
    tier: 'pro',
    title: 'Pro Digital รายปี',
    price: 149,
    subtitle: '149 บาท / ปี · ปลดล็อกไฟล์ PNG 300 DPI และฟีเจอร์ครบชุด',
    requiresShipping: false,
    allowsCustomClubId: false,
  },
  pro_lifetime: {
    type: 'pro_lifetime',
    tier: 'pro',
    title: 'Pro Digital ตลอดชีพ',
    price: 299,
    subtitle: '299 บาท / จ่ายครั้งเดียว · ปลดล็อกไฟล์ PNG 300 DPI และฟีเจอร์ครบชุด',
    requiresShipping: false,
    allowsCustomClubId: false,
  },
  tag_random: {
    type: 'tag_random',
    tier: 'physical',
    title: 'Physical Tag (สุ่มเลข)',
    price: 199,
    subtitle: 'สติกเกอร์ PVC กันน้ำเคลือบด้านสีดำ-แดง 8×8 ซม. (สุ่มเลข + แถมฟรี Pro Digital)',
    requiresShipping: true,
    allowsCustomClubId: false,
  },
  tag_custom: {
    type: 'tag_custom',
    tier: 'physical',
    title: 'Physical Tag (เลือกเลขสวย)',
    price: 390,
    subtitle: 'สติกเกอร์ PVC กันน้ำเคลือบด้านสีดำ-แดง 8×8 ซม. (เลือกเลขเอง + แถมฟรี Pro Digital)',
    requiresShipping: true,
    allowsCustomClubId: true,
  },
};

export interface OrderRecord {
  id: string;
  orderId: string;
  buyerUid?: string;
  ownerUid: string;
  userEmail: string;
  clubId: string;
  clubName: string;
  nickname: string;
  packageType: PackageType;
  packageLabel: string;
  baseAmount: number;
  uniqueAmount: number;
  satang: number;
  status: OrderStatus;
  txRef?: string;
  slipDataUrl?: string;
  rejectReason?: string;
  printStatus?: 'queued' | 'printed';
  desiredClubId?: string;
  recipientName?: string;
  shippingPhone?: string;
  shippingAddress?: string;
  pdpaAccepted: boolean;
  expiresAt?: number;
  createdAt?: { seconds: number; nanoseconds: number } | number | null;
  updatedAt?: { seconds: number; nanoseconds: number } | number | null;
  submittedAt?: { seconds: number; nanoseconds: number } | number | null;
  reviewedAt?: { seconds: number; nanoseconds: number } | number | null;
  reviewedByUid?: string;
}

export interface ReportRecord {
  id: string;
  reporterUid: string;
  reportedClubId: string;
  chatId: string;
  reason: string;
  status: ReportStatus;
  createdAt?: { seconds: number; nanoseconds: number } | number | null;
  reviewedAt?: { seconds: number; nanoseconds: number } | number | null;
  reviewedByUid?: string;
}

export function isCarPro(car?: CarRecord | null): boolean {
  return car?.plan === 'pro';
}

export function isDownloadUnlocked(car?: CarRecord | null): boolean {
  return car?.plan === 'pro' || car?.downloadUnlocked === true;
}

export function generateUniqueDecimalAmount(basePrice: number): { uniqueAmount: number; satang: number } {
  const satang = Math.floor(Math.random() * 99) + 1; // 01..99 so decimal is always distinct from .00
  const uniqueAmount = Number((basePrice + satang / 100).toFixed(2));
  return { uniqueAmount, satang };
}

export function generateOrderId(): string {
  const now = new Date();
  const ymd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `ORD-${ymd}-${rand}`;
}

export function generateRandomClubCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `CLB-${num}`;
}

export function formatBaht(amount: number): string {
  return amount.toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export interface AlertRecord {
  id: string;
  reason: string;
  createdAt?: { seconds: number; nanoseconds: number } | number | null;
  read?: boolean;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderClubId: string;
  text: string;
  createdAt: number;
  isAutoReply?: boolean;
}

export interface DirectChatDoc {
  id: string;
  ownerUids: string[];
  clubIds: string[];
  messages: ChatMessage[];
}

export const QUICK_ALERT_REASONS = [
  'จอดขวาง',
  'ลืมปิดไฟ',
  'ประตูปิดไม่สนิท',
  'กระจกเปิดอยู่',
  'รถถูกเฉี่ยวชน',
  'สัญญาณกันขโมยดัง',
  'มีพฤติกรรมน่าสงสัยใกล้รถ',
] as const;

export const SPOTTED_COMPLIMENTS = [
  'รถสวยจัด!',
  'ล้อโหดมาก',
  'เพื่อนร่วมคลับทักทาย',
  'สีหล่อสะดุดตา',
  'เซ็ตอัพเนียนมาก',
] as const;

export const SMART_PARKING_PRESETS = [
  'ปลดเกียร์ว่างไว้แล้ว',
  'แวะซื้อของ 5 นาที',
  'เข้าประชุมยาว',
  'ยินดีคุยเรื่องของแต่ง',
] as const;

export const SPOTTED_PREFIX = '[Spotted]';

export function isSpottedReason(reason: string): boolean {
  return reason.trim().startsWith(SPOTTED_PREFIX);
}

export function stripSpottedPrefix(reason: string): string {
  return reason.replace(/^\[Spotted\]\s*/i, '').trim();
}

export const DEFAULT_AUTO_REPLY = 'กำลังขับรถอยู่ครับ สะดวกแล้วจะรีบตอบกลับทันที';

export const MAX_CHAT_MESSAGES = 40;
export const ALERT_COOLDOWN_SECONDS = 30;
export const SPOTTED_COOLDOWN_SECONDS = 10;
export const DRIVE_SAFE_SPEED_KMH = 15;

export function normalizeClubId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function makeChatId(clubIdA: string, clubIdB: string): string {
  const a = normalizeClubId(clubIdA);
  const b = normalizeClubId(clubIdB);
  return [a, b].sort().join('_');
}

export function parseChatId(chatId: string): [string, string] | null {
  const parts = chatId.split('_').map(normalizeClubId).filter(Boolean);
  if (parts.length !== 2 || parts[0] === parts[1]) {
    return null;
  }
  return [parts[0], parts[1]];
}

export function formatRelativeTime(
  value?: { seconds: number; nanoseconds: number } | number | null,
): string {
  if (!value) return 'เมื่อสักครู่';
  const ms = typeof value === 'number' ? value : value.seconds * 1000;
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'เมื่อสักครู่';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชั่วโมงที่แล้ว`;
  const date = new Date(ms);
  return date.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMessageTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
