const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g;
const HTML_TAG_RE = /<[^>]*>/g;
const CLUB_ID_RE = /^[A-Z0-9-]{3,20}$/;

// Detects Thai mobile/landline numbers, emails, and 13-digit national IDs
const THAI_PHONE_RE = /(?:\+66|0)[68923457]\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const THAI_ID_RE = /\b\d{1}[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d{1}\b/;

const HIGH_RISK_AWAY_KEYWORDS = ['ประชุมยาว', 'ไม่อยู่', 'ต่างจังหวัด', 'ค้างคืน', 'บิน', 'ต่างประเทศ'];

const GPS_CONSENT_KEY = 'qca_gps_speed_consent';

export function sanitizeText(raw: string, maxLength: number): string {
  return raw
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function isValidClubId(clubId: string): boolean {
  return CLUB_ID_RE.test(clubId);
}

export function detectSensitiveInfo(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (THAI_PHONE_RE.test(value)) {
    return 'ตรวจพบเบอร์โทรศัพท์ กรุณาลบออกเพื่อป้องกันการเปิดเผยข้อมูลส่วนตัว';
  }
  if (EMAIL_RE.test(value)) {
    return 'ตรวจพบอีเมล กรุณาลบออกเพื่อป้องกันการเปิดเผยข้อมูลส่วนตัว';
  }
  if (THAI_ID_RE.test(value)) {
    return 'ตรวจพบเลขประจำตัว 13 หลัก กรุณาลบออกทันทีเพื่อความปลอดภัย';
  }
  return null;
}

export function isHighRiskParkingNote(note: string): boolean {
  const clean = note.trim();
  if (!clean) return false;
  return HIGH_RISK_AWAY_KEYWORDS.some((kw) => clean.includes(kw));
}

export function getGpsSpeedConsent(): boolean {
  try {
    return localStorage.getItem(GPS_CONSENT_KEY) === 'granted';
  } catch {
    return false;
  }
}

export function setGpsSpeedConsent(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(GPS_CONSENT_KEY, 'granted');
    } else {
      localStorage.removeItem(GPS_CONSENT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function isSafeExternalUrl(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

