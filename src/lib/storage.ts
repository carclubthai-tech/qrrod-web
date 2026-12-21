import { normalizeClubId } from '../types';

const MY_CLUBS_KEY_PREFIX = 'qca_my_clubs_';
const ACTIVE_CLUB_KEY_PREFIX = 'qca_active_club_';
const COOLDOWN_KEY_PREFIX = 'qca_alert_cd_';
const SPOTTED_CD_KEY_PREFIX = 'qca_spotted_cd_';
const PARKING_META_PREFIX = 'qca_parking_meta_';

export interface LocalParkingMeta {
  parkingNote?: string;
  parkingSpot?: string;
  showParkingSpot?: boolean;
}

export function getSavedClubIds(uid: string): string[] {
  try {
    const raw = localStorage.getItem(`${MY_CLUBS_KEY_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.map((id) => normalizeClubId(String(id))).filter(Boolean)));
  } catch {
    return [];
  }
}

export function saveClubId(uid: string, clubId: string): string[] {
  const normalized = normalizeClubId(clubId);
  if (!normalized) return getSavedClubIds(uid);
  const existing = getSavedClubIds(uid);
  const updated = Array.from(new Set([normalized, ...existing]));
  try {
    localStorage.setItem(`${MY_CLUBS_KEY_PREFIX}${uid}`, JSON.stringify(updated));
    localStorage.setItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`, normalized);
  } catch {
    // ignore storage errors
  }
  return updated;
}

export function removeSavedClubId(uid: string, clubId: string): string[] {
  const normalized = normalizeClubId(clubId);
  const updated = getSavedClubIds(uid).filter((id) => id !== normalized);
  try {
    localStorage.setItem(`${MY_CLUBS_KEY_PREFIX}${uid}`, JSON.stringify(updated));
    const active = localStorage.getItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`);
    if (active === normalized) {
      if (updated[0]) {
        localStorage.setItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`, updated[0]);
      } else {
        localStorage.removeItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`);
      }
    }
  } catch {
    // ignore storage errors
  }
  return updated;
}

export function getActiveClubId(uid: string): string | null {
  try {
    const active = localStorage.getItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`);
    if (active) return normalizeClubId(active);
    const list = getSavedClubIds(uid);
    return list[0] ?? null;
  } catch {
    return null;
  }
}

export function setActiveClubId(uid: string, clubId: string): void {
  const normalized = normalizeClubId(clubId);
  try {
    if (normalized) {
      localStorage.setItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`, normalized);
    } else {
      localStorage.removeItem(`${ACTIVE_CLUB_KEY_PREFIX}${uid}`);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAlertCooldownRemaining(clubId: string): number {
  try {
    const raw = localStorage.getItem(`${COOLDOWN_KEY_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until)) return 0;
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  } catch {
    return 0;
  }
}

export function setAlertCooldown(clubId: string, seconds: number): void {
  try {
    localStorage.setItem(
      `${COOLDOWN_KEY_PREFIX}${normalizeClubId(clubId)}`,
      String(Date.now() + seconds * 1000),
    );
  } catch {
    // ignore storage errors
  }
}

export function getSpottedCooldownRemaining(clubId: string): number {
  try {
    const raw = localStorage.getItem(`${SPOTTED_CD_KEY_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until)) return 0;
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  } catch {
    return 0;
  }
}

export function setSpottedCooldown(clubId: string, seconds: number): void {
  try {
    localStorage.setItem(
      `${SPOTTED_CD_KEY_PREFIX}${normalizeClubId(clubId)}`,
      String(Date.now() + seconds * 1000),
    );
  } catch {
    // ignore storage errors
  }
}

export function getLocalParkingMeta(clubId: string): LocalParkingMeta {
  try {
    const raw = localStorage.getItem(`${PARKING_META_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return {};
    return JSON.parse(raw) as LocalParkingMeta;
  } catch {
    return {};
  }
}

export function saveLocalParkingMeta(clubId: string, meta: LocalParkingMeta): void {
  try {
    localStorage.setItem(`${PARKING_META_PREFIX}${normalizeClubId(clubId)}`, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

const BLOCKED_CLUBS_PREFIX = 'qca_blocked_clubs_';
const REPORTS_PREFIX = 'qca_reports_';

export interface ModerationReport {
  chatId: string;
  reportedClubId: string;
  reason: string;
  createdAt: number;
}

export function getBlockedClubs(uid: string): string[] {
  try {
    const raw = localStorage.getItem(`${BLOCKED_CLUBS_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((id) => normalizeClubId(String(id))).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function blockClub(uid: string, clubId: string): string[] {
  const target = normalizeClubId(clubId);
  const next = Array.from(new Set([...getBlockedClubs(uid), target])).filter(Boolean);
  try {
    localStorage.setItem(`${BLOCKED_CLUBS_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function unblockClub(uid: string, clubId: string): string[] {
  const target = normalizeClubId(clubId);
  const next = getBlockedClubs(uid).filter((id) => id !== target);
  try {
    localStorage.setItem(`${BLOCKED_CLUBS_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function saveModerationReport(uid: string, report: ModerationReport): void {
  try {
    const raw = localStorage.getItem(`${REPORTS_PREFIX}${uid}`);
    const list: ModerationReport[] = raw ? JSON.parse(raw) : [];
    const next = [report, ...(Array.isArray(list) ? list : [])].slice(0, 50);
    localStorage.setItem(`${REPORTS_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

const EPHEMERAL_PREFIX = 'qca_ephemeral_';
const EV_CHARGING_PREFIX = 'qca_ev_charging_';
const RESCUE_PREFIX = 'qca_rescue_';
const RESCUE_LOGS_PREFIX = 'qca_rescue_logs_';

export interface LocalEvCharging {
  active: boolean;
  batteryPct: number;
  etaText: string;
  updatedAt?: number;
}

export interface LocalRescuePassport {
  enabled: boolean;
  evModelAndCutOff: string;
  rescueSheetUrl?: string;
  bloodType: string;
  allergiesConditions: string;
  emergencyContact: string;
  pin?: string;
}

export interface RescueAccessLogEntry {
  at: number;
  note: string;
}

export function getLocalEphemeralEnabled(clubId: string): boolean {
  try {
    return localStorage.getItem(`${EPHEMERAL_PREFIX}${normalizeClubId(clubId)}`) === '1';
  } catch {
    return false;
  }
}

export function saveLocalEphemeralEnabled(clubId: string, enabled: boolean): void {
  try {
    localStorage.setItem(`${EPHEMERAL_PREFIX}${normalizeClubId(clubId)}`, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getLocalEvCharging(clubId: string): LocalEvCharging | null {
  try {
    const raw = localStorage.getItem(`${EV_CHARGING_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return null;
    return JSON.parse(raw) as LocalEvCharging;
  } catch {
    return null;
  }
}

export function saveLocalEvCharging(clubId: string, state: LocalEvCharging): void {
  try {
    localStorage.setItem(`${EV_CHARGING_PREFIX}${normalizeClubId(clubId)}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function getLocalRescuePassport(clubId: string): LocalRescuePassport | null {
  try {
    const raw = localStorage.getItem(`${RESCUE_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return null;
    return JSON.parse(raw) as LocalRescuePassport;
  } catch {
    return null;
  }
}

export function saveLocalRescuePassport(clubId: string, passport: LocalRescuePassport): void {
  try {
    localStorage.setItem(`${RESCUE_PREFIX}${normalizeClubId(clubId)}`, JSON.stringify(passport));
  } catch {
    // ignore storage errors
  }
}

export function getLocalRescueAccessLogs(clubId: string): RescueAccessLogEntry[] {
  try {
    const raw = localStorage.getItem(`${RESCUE_LOGS_PREFIX}${normalizeClubId(clubId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RescueAccessLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function appendLocalRescueAccessLog(clubId: string, note: string): RescueAccessLogEntry[] {
  const existing = getLocalRescueAccessLogs(clubId);
  const next = [{ at: Date.now(), note }, ...existing].slice(0, 20);
  try {
    localStorage.setItem(`${RESCUE_LOGS_PREFIX}${normalizeClubId(clubId)}`, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

