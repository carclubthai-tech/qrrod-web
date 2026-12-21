export const EPHEMERAL_WINDOW_SECONDS = 15 * 60; // 15 minutes
export const EPHEMERAL_WINDOW_MS = EPHEMERAL_WINDOW_SECONDS * 1000;

export interface EphemeralTokenState {
  token: string;
  windowIndex: number;
  remainingSeconds: number;
  formattedCountdown: string;
  ephemeralUrl: string;
}

// Fast deterministic non-secret mixing hash for rotating 15-minute display tokens
function computeWindowToken(clubId: string, windowIndex: number): string {
  const input = `qrrod-v2x|${clubId.trim().toUpperCase()}|${windowIndex}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i * 31;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-4);
  const partB = (h2 >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-4);
  return `${partA}${partB}`;
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mm = Math.floor(clamped / 60);
  const ss = clamped % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function getEphemeralTokenState(clubId: string, nowMs = Date.now()): EphemeralTokenState {
  const cleanId = clubId.trim().toUpperCase();
  const windowIndex = Math.floor(nowMs / EPHEMERAL_WINDOW_MS);
  const nextBoundaryMs = (windowIndex + 1) * EPHEMERAL_WINDOW_MS;
  const remainingSeconds = Math.max(1, Math.ceil((nextBoundaryMs - nowMs) / 1000));
  const token = computeWindowToken(cleanId, windowIndex);
  return {
    token,
    windowIndex,
    remainingSeconds,
    formattedCountdown: formatCountdownMMSS(remainingSeconds),
    ephemeralUrl: `https://qrrod.com/${cleanId}?t=${token}`,
  };
}

export function verifyEphemeralToken(
  clubId: string,
  candidateToken?: string | null,
  nowMs = Date.now(),
): 'none' | 'valid' | 'expired' {
  const clean = (candidateToken || '').trim().toUpperCase();
  if (!clean) return 'none';
  const currentWindow = Math.floor(nowMs / EPHEMERAL_WINDOW_MS);
  const currentToken = computeWindowToken(clubId, currentWindow);
  const prevToken = computeWindowToken(clubId, currentWindow - 1); // 15-min grace for camera scan delay
  if (clean === currentToken || clean === prevToken) {
    return 'valid';
  }
  return 'expired';
}
