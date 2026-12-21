// Standard EMVCo Merchant-Presented QR payload generator for Thai PromptPay
// Spec: BOT / EMVCo QRCPS with CRC-16/CCITT-FALSE checksum

import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

export const PAYMENT_SETTINGS_COLLECTION = 'settings';
export const PAYMENT_SETTINGS_DOC_ID = 'payment';

export type PromptPaySource = 'firestore' | 'env' | 'none';

export function sanitizePromptPayId(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function isValidPromptPayId(raw: string): boolean {
  const digits = sanitizePromptPayId(raw);
  return digits.length === 10 || digits.length === 13;
}

export function getPromptPayId(): string {
  const configured = import.meta.env.VITE_PROMPTPAY_ID;
  if (typeof configured !== 'string') return '';
  return sanitizePromptPayId(configured);
}

export function isPromptPayConfigured(): boolean {
  return getPromptPayId().length >= 9;
}

export function isUsingDemoPromptPay(): boolean {
  return !isPromptPayConfigured();
}

/**
 * Fetches PromptPay receiver ID from Firestore `settings/payment` first.
 * Only reads `promptpayId` (never reads or exposes `accountName`).
 * Falls back to `import.meta.env.VITE_PROMPTPAY_ID` if missing or unreadable.
 */
export async function resolveCheckoutPromptPayId(): Promise<{
  promptpayId: string;
  source: PromptPaySource;
}> {
  try {
    const snap = await getDoc(doc(db, PAYMENT_SETTINGS_COLLECTION, PAYMENT_SETTINGS_DOC_ID));
    if (snap.exists()) {
      const data = snap.data() as { promptpayId?: unknown };
      const rawId = typeof data.promptpayId === 'string' ? data.promptpayId : '';
      const cleanId = sanitizePromptPayId(rawId);
      if (isValidPromptPayId(cleanId)) {
        return { promptpayId: cleanId, source: 'firestore' };
      }
    }
  } catch {
    // Fall back silently to env variable if Firestore settings doc cannot be read
  }

  const envId = getPromptPayId();
  if (envId.length >= 9) {
    return { promptpayId: envId, source: 'env' };
  }

  return { promptpayId: '', source: 'none' };
}

export function maskPromptPayId(id: string): string {
  const digits = sanitizePromptPayId(id);
  if (digits.length < 4) return '****';
  return `••••••${digits.slice(-4)}`;
}

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

function formatTarget(rawId: string): { subTag: string; value: string } {
  const digits = rawId.replace(/[^0-9]/g, '');
  if (digits.length >= 15) {
    return { subTag: '03', value: digits.slice(0, 15) }; // e-Wallet ID
  }
  if (digits.length >= 13) {
    return { subTag: '02', value: digits.slice(0, 13) }; // National ID / Tax ID
  }
  // Thai mobile number -> 0066 + number without leading 0
  const local = digits.startsWith('0') ? digits.slice(1) : digits.startsWith('66') ? digits.slice(2) : digits;
  return { subTag: '01', value: `0066${local}`.padStart(13, '0') };
}

function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPromptPayPayload(targetId: string, amountBaht?: number): string {
  const target = formatTarget(targetId);
  const merchantAccount = tlv('00', 'A000000677010111') + tlv(target.subTag, target.value);

  const segments = [
    tlv('00', '01'), // Payload Format Indicator
    tlv('01', amountBaht && amountBaht > 0 ? '12' : '11'), // 12 = Dynamic (locked amount), 11 = Static
    tlv('29', merchantAccount), // PromptPay Merchant Account Info
    tlv('58', 'TH'), // Country Code
    tlv('53', '764'), // Currency THB
  ];

  if (amountBaht && Number.isFinite(amountBaht) && amountBaht > 0) {
    segments.push(tlv('54', amountBaht.toFixed(2)));
  }

  const body = `${segments.join('')}6304`;
  return `${body}${crc16CcittFalse(body)}`;
}
