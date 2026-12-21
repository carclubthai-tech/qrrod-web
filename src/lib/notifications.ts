// Standalone Native Alert helpers: Web Audio API chime, device vibration,
// Browser Notification API, and read-state tracking for direct_chats.

export type AlertSoundVariant = 'urgent' | 'chat' | 'spotted';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Play a crisp short notification chime synthesized purely with the Web Audio API
 * (no external MP3 files required).
 */
export function playAlertSound(variant: AlertSoundVariant = 'urgent'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Browsers may block autoplay before first user gesture
      });
    }

    const now = ctx.currentTime;
    const tones =
      variant === 'urgent'
        ? [
            { freq: 880, start: 0, dur: 0.13, gain: 0.22 },
            { freq: 1174.66, start: 0.16, dur: 0.22, gain: 0.24 },
          ]
        : variant === 'chat'
          ? [
              { freq: 659.25, start: 0, dur: 0.11, gain: 0.16 },
              { freq: 987.77, start: 0.12, dur: 0.16, gain: 0.14 },
            ]
          : [{ freq: 783.99, start: 0, dur: 0.14, gain: 0.12 }];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = variant === 'urgent' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);

      gain.gain.setValueAtTime(0.0001, now + tone.start);
      gain.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.dur + 0.02);
    }
  } catch {
    // Never break UI if audio output is restricted
  }
}

export function triggerVibration(variant: AlertSoundVariant = 'urgent'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (variant === 'urgent') {
      navigator.vibrate([180, 80, 220]);
    } else if (variant === 'chat') {
      navigator.vibrate([120, 60, 120]);
    } else {
      navigator.vibrate([80]);
    }
  } catch {
    // Vibration not permitted or unsupported
  }
}

export type BrowserNotificationState = 'unsupported' | 'default' | 'granted' | 'denied';

export function getNotificationPermission(): BrowserNotificationState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function showBrowserNotification(options: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const targetUrl = options.url || '/dashboard';
  const notifOptions: NotificationOptions & { renotify?: boolean } = {
    body: options.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: options.tag || `qrrod-${Date.now()}`,
    renotify: true,
    data: { url: targetUrl },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, notifOptions);
        return true;
      }
    }
  } catch {
    // Fallback to direct Notification constructor below
  }

  try {
    const notif = new Notification(options.title, notifOptions);
    notif.onclick = () => {
      window.focus();
      if (window.location.pathname !== targetUrl) {
        window.location.assign(targetUrl);
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function setAppBadgeCount(count: number): void {
  try {
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count).catch(() => {});
    } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // App Badging API is optional
  }
}

const CHAT_READ_PREFIX = 'qrrod_chat_read_';

export function getChatLastReadMap(uid: string): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(`${CHAT_READ_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function setChatLastRead(uid: string, chatId: string, timestampMs: number): Record<string, number> {
  const current = getChatLastReadMap(uid);
  const nextValue = Math.max(current[chatId] ?? 0, timestampMs);
  const updated = { ...current, [chatId]: nextValue };
  try {
    window.localStorage.setItem(`${CHAT_READ_PREFIX}${uid}`, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
  return updated;
}

export function registerQrrServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failure should never block the app
    });
  });
}
