import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { Bell, Heart, MessageSquare, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { db } from '../lib/firebase';
import {
  getChatLastReadMap,
  getNotificationPermission,
  playAlertSound,
  requestNotificationPermission,
  setAppBadgeCount,
  setChatLastRead,
  showBrowserNotification,
  triggerVibration,
  type AlertSoundVariant,
  type BrowserNotificationState,
} from '../lib/notifications';
import {
  isSpottedReason,
  stripSpottedPrefix,
  type AlertRecord,
  type DirectChatDoc,
} from '../types';

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  timeText: string;
  variant: AlertSoundVariant;
  url?: string;
}

interface AlertCenterContextValue {
  permission: BrowserNotificationState;
  requestPermission: () => Promise<BrowserNotificationState>;
  unreadAlertsCount: number;
  unreadChatsCount: number;
  unreadChatIds: Record<string, number>;
  totalUnreadCount: number;
  markChatAsRead: (chatId: string, latestMsgMs?: number) => void;
  sendTestAlert: () => Promise<void>;
  triggerLocalToast: (item: Omit<ToastItem, 'id' | 'timeText'>) => void;
}

const AlertCenterContext = createContext<AlertCenterContextValue | null>(null);

function formatNowTime(): string {
  return new Date().toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function stripTitleBadge(title: string): string {
  return title.replace(/^\(\d+\)\s*/, '');
}

export function AlertCenterProvider({ children }: { children: ReactNode }) {
  const { user, authReady, activeCar } = useAuth();

  const [permission, setPermission] = useState<BrowserNotificationState>(() =>
    getNotificationPermission(),
  );
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const [chatsSnapshot, setChatsSnapshot] = useState<DirectChatDoc[]>([]);
  const [chatReadMap, setChatReadMap] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const alertsInitializedRef = useRef(false);

  const seenChatMsgIdsRef = useRef<Set<string>>(new Set());
  const chatsInitializedRef = useRef(false);

  const baseTitleRef = useRef<string>('QRRod');

  // Load persisted chat read timestamps for current user
  useEffect(() => {
    if (user) {
      setChatReadMap(getChatLastReadMap(user.uid));
    } else {
      setChatReadMap({});
      setUnreadAlertsCount(0);
      setChatsSnapshot([]);
    }
    alertsInitializedRef.current = false;
    seenAlertIdsRef.current = new Set();
    chatsInitializedRef.current = false;
    seenChatMsgIdsRef.current = new Set();
  }, [user]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (item: Omit<ToastItem, 'id' | 'timeText'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: ToastItem = {
        ...item,
        id,
        timeText: formatNowTime(),
      };
      setToasts((prev) => [entry, ...prev].slice(0, 4));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 8000);
    },
    [],
  );

  const fireAlertChannels = useCallback(
    (payload: {
      title: string;
      body: string;
      variant: AlertSoundVariant;
      url: string;
      tag: string;
      silent?: boolean;
    }) => {
      // (a) In-App Notification Popup (red-black toast)
      pushToast({
        title: payload.title,
        body: payload.body,
        variant: payload.variant,
        url: payload.url,
      });

      // (b) Web Audio API chime + device vibration (skip sound for spotted when driving)
      if (!payload.silent) {
        playAlertSound(payload.variant);
        triggerVibration(payload.variant);
      }

      // (c) Browser Notification API (shows even when user switches tabs)
      if (!payload.silent) {
        void showBrowserNotification({
          title: payload.title,
          body: payload.body,
          tag: payload.tag,
          url: payload.url,
        });
      }
    },
    [pushToast],
  );

  // Realtime listener: cars/{clubId}/alerts
  useEffect(() => {
    if (!authReady || !user || !activeCar?.clubId) {
      setUnreadAlertsCount(0);
      alertsInitializedRef.current = false;
      seenAlertIdsRef.current = new Set();
      return;
    }

    alertsInitializedRef.current = false;
    seenAlertIdsRef.current = new Set();

    const clubId = activeCar.clubId;
    const isDriving = activeCar.status === 'driving';
    const alertsQuery = query(
      collection(db, 'cars', clubId, 'alerts'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );

    const unsub = onSnapshot(
      alertsQuery,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AlertRecord, 'id'>),
        }));
        setUnreadAlertsCount(docs.filter((a) => !a.read).length);

        if (!alertsInitializedRef.current) {
          for (const d of docs) {
            seenAlertIdsRef.current.add(d.id);
          }
          alertsInitializedRef.current = true;
          return;
        }

        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const id = change.doc.id;
          if (seenAlertIdsRef.current.has(id)) continue;
          seenAlertIdsRef.current.add(id);

          const data = change.doc.data() as Omit<AlertRecord, 'id'>;
          if (data.read) continue;

          const rawReason = data.reason || 'มีการแจ้งเตือนใหม่';
          const spotted = isSpottedReason(rawReason);
          const cleanBody = spotted ? stripSpottedPrefix(rawReason) : rawReason;

          fireAlertChannels({
            title: spotted
              ? `คำชมรถใหม่ · ${clubId}`
              : `แจ้งเตือนด่วน · ${clubId}`,
            body: cleanBody,
            variant: spotted ? 'spotted' : 'urgent',
            url: '/dashboard',
            tag: `alert-${clubId}-${id}`,
            silent: spotted && isDriving,
          });
        }
      },
      () => {
        // Errors are displayed cleanly inside DashboardPage alerts panel
      },
    );

    return unsub;
  }, [authReady, user, activeCar?.clubId, activeCar?.status, fireAlertChannels]);

  // Realtime listener: direct_chats
  useEffect(() => {
    if (!authReady || !user) {
      setChatsSnapshot([]);
      chatsInitializedRef.current = false;
      seenChatMsgIdsRef.current = new Set();
      return;
    }

    const chatsQuery = query(
      collection(db, 'direct_chats'),
      where('ownerUids', 'array-contains', user.uid),
      limit(30),
    );

    const unsub = onSnapshot(
      chatsQuery,
      (snap) => {
        const rows: DirectChatDoc[] = snap.docs.map((d) => {
          const data = d.data() as Partial<DirectChatDoc>;
          return {
            id: d.id,
            ownerUids: Array.isArray(data.ownerUids) ? data.ownerUids : [],
            clubIds: Array.isArray(data.clubIds) ? data.clubIds : [],
            messages: Array.isArray(data.messages) ? data.messages : [],
          };
        });
        setChatsSnapshot(rows);

        if (!chatsInitializedRef.current) {
          for (const chat of rows) {
            for (const m of chat.messages) {
              seenChatMsgIdsRef.current.add(`${chat.id}:${m.id}`);
            }
          }
          chatsInitializedRef.current = true;
          return;
        }

        const currentPath =
          typeof window !== 'undefined' ? window.location.pathname : '';
        const tabHidden =
          typeof document !== 'undefined' && document.visibilityState === 'hidden';

        for (const chat of rows) {
          const lastMsg = chat.messages[chat.messages.length - 1];
          if (!lastMsg) continue;
          const key = `${chat.id}:${lastMsg.id}`;
          if (seenChatMsgIdsRef.current.has(key)) continue;

          for (const m of chat.messages) {
            seenChatMsgIdsRef.current.add(`${chat.id}:${m.id}`);
          }

          if (lastMsg.senderUid === user.uid) continue;

          const viewingThisRoom = currentPath === `/chat/${chat.id}`;
          if (viewingThisRoom && !tabHidden) continue;

          fireAlertChannels({
            title: `ข้อความใหม่จาก ${lastMsg.senderClubId}`,
            body: lastMsg.text,
            variant: 'chat',
            url: `/chat/${chat.id}`,
            tag: `chat-${chat.id}-${lastMsg.id}`,
          });
        }
      },
      () => {
        // Errors are displayed cleanly inside DashboardPage / ChatRoomPage
      },
    );

    return unsub;
  }, [authReady, user, fireAlertChannels]);

  const unreadChatIds = useMemo(() => {
    const map: Record<string, number> = {};
    if (!user) return map;
    for (const chat of chatsSnapshot) {
      const readAt = chatReadMap[chat.id] ?? 0;
      const count = chat.messages.filter(
        (m) => m.senderUid !== user.uid && m.createdAt > readAt,
      ).length;
      if (count > 0) {
        map[chat.id] = count;
      }
    }
    return map;
  }, [chatsSnapshot, chatReadMap, user]);

  const unreadChatsCount = useMemo(
    () => Object.values(unreadChatIds).reduce((sum, n) => sum + n, 0),
    [unreadChatIds],
  );

  const totalUnreadCount = unreadAlertsCount + unreadChatsCount;

  // Keep browser tab title badge synced: "(1) QRRod" or "(N) Page — QRRod"
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const applyBadge = () => {
      const cleanTitle = stripTitleBadge(document.title || baseTitleRef.current);
      if (cleanTitle) {
        baseTitleRef.current = cleanTitle;
      }
      const nextTitle =
        totalUnreadCount > 0 ? `(${totalUnreadCount}) ${baseTitleRef.current}` : baseTitleRef.current;
      if (document.title !== nextTitle) {
        document.title = nextTitle;
      }
    };

    applyBadge();
    setAppBadgeCount(totalUnreadCount);

    const titleEl = document.querySelector('title');
    if (!titleEl) return;
    const observer = new MutationObserver(() => {
      const currentClean = stripTitleBadge(document.title);
      if (currentClean && currentClean !== baseTitleRef.current) {
        baseTitleRef.current = currentClean;
      }
      const expected =
        totalUnreadCount > 0 ? `(${totalUnreadCount}) ${baseTitleRef.current}` : baseTitleRef.current;
      if (document.title !== expected) {
        document.title = expected;
      }
    });
    observer.observe(titleEl, { childList: true });
    return () => observer.disconnect();
  }, [totalUnreadCount]);

  const requestPermission = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      playAlertSound('chat');
      pushToast({
        title: 'เปิดรับแจ้งเตือนบนมือถือแล้ว',
        body: 'ระบบจะส่งเสียง สั่น และเด้งแจ้งเตือนเมื่อมีคนสแกนรถของคุณ',
        variant: 'chat',
        url: '/dashboard',
      });
    }
    return result;
  }, [pushToast]);

  const markChatAsRead = useCallback(
    (chatId: string, latestMsgMs?: number) => {
      if (!user) return;
      const ts = latestMsgMs ?? Date.now();
      setChatReadMap(setChatLastRead(user.uid, chatId, ts));
    },
    [user],
  );

  const sendTestAlert = useCallback(async () => {
    const label = activeCar?.clubId || 'CLB-3898';
    pushToast({
      title: `ทดสอบแจ้งเตือนด่วน · ${label}`,
      body: 'จอดขวาง — ระบบเสียง สั่น และ Notification ทำงานปกติพร้อมใช้งานจริง',
      variant: 'urgent',
      url: '/dashboard',
    });
    playAlertSound('urgent');
    triggerVibration('urgent');
    if (permission === 'granted') {
      await showBrowserNotification({
        title: `QRRod · ทดสอบแจ้งเตือน (${label})`,
        body: 'จอดขวาง — ระบบแจ้งเตือนบนมือถือพร้อมใช้งานแล้ว',
        tag: `test-${Date.now()}`,
        url: '/dashboard',
      });
    }
  }, [activeCar?.clubId, permission, pushToast]);

  const value = useMemo(
    () => ({
      permission,
      requestPermission,
      unreadAlertsCount,
      unreadChatsCount,
      unreadChatIds,
      totalUnreadCount,
      markChatAsRead,
      sendTestAlert,
      triggerLocalToast: pushToast,
    }),
    [
      permission,
      requestPermission,
      unreadAlertsCount,
      unreadChatsCount,
      unreadChatIds,
      totalUnreadCount,
      markChatAsRead,
      sendTestAlert,
      pushToast,
    ],
  );

  return (
    <AlertCenterContext.Provider value={value}>
      {children}

      {/* Red-Black Standalone In-App Notification Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="assertive"
          aria-atomic="false"
          className="pointer-events-none fixed inset-x-3 top-[4.5rem] z-[60] flex flex-col gap-2.5 sm:inset-x-auto sm:right-5 sm:w-full sm:max-w-sm"
        >
          {toasts.map((toast) => {
            const Icon =
              toast.variant === 'chat'
                ? MessageSquare
                : toast.variant === 'spotted'
                  ? Heart
                  : Bell;
            return (
              <div
                key={toast.id}
                role="alert"
                className="pointer-events-auto overflow-hidden rounded-xl border border-[#DC2626] bg-[#111111] text-white shadow-2xl"
              >
                <div className="h-1 w-full bg-[#DC2626]" />
                <div className="flex items-start gap-3 p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white">
                    <Icon className="h-4 w-4" />
                  </div>
                  <Link
                    to={toast.url || '/dashboard'}
                    className="min-w-0 flex-1"
                    onClick={() => dismissToast(toast.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-display text-xs font-bold tracking-wide text-white">
                        {toast.title}
                      </p>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-400 tabular-nums">
                        {toast.timeText}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-zinc-200 line-clamp-2">
                      {toast.body}
                    </p>
                  </Link>
                  <button
                    type="button"
                    aria-label="ปิดการแจ้งเตือน"
                    onClick={() => dismissToast(toast.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AlertCenterContext.Provider>
  );
}

export function useAlertCenter(): AlertCenterContextValue {
  const ctx = useContext(AlertCenterContext);
  if (!ctx) {
    throw new Error('useAlertCenter must be used within AlertCenterProvider');
  }
  return ctx;
}
