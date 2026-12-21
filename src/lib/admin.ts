import { type User } from 'firebase/auth';

// Default initial admin email from project owner context.
// You can additionally lock access by exact Firebase Auth UIDs using VITE_ADMIN_UIDS (comma-separated).
export const PAYMENT_ADMIN_EMAIL = 'carclubthai@gmail.com';
const DEFAULT_ADMIN_EMAILS = [PAYMENT_ADMIN_EMAIL];

export function getConfiguredAdminUids(): string[] {
  const raw = import.meta.env.VITE_ADMIN_UIDS;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export function isAdminUser(user: User | null): boolean {
  if (!user) return false;
  const uidList = getConfiguredAdminUids();
  if (uidList.length > 0 && uidList.includes(user.uid)) {
    return true;
  }
  const email = (user.email || '').trim().toLowerCase();
  if (email && user.emailVerified && DEFAULT_ADMIN_EMAILS.includes(email)) {
    return true;
  }
  return false;
}

export function isPaymentSettingsAdmin(user: User | null): boolean {
  if (!user) return false;
  const email = (user.email || '').trim().toLowerCase();
  return Boolean(email && user.emailVerified && email === PAYMENT_ADMIN_EMAIL);
}
