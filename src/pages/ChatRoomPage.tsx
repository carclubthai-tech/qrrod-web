import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Car,
  CheckCircle2,
  Flag,
  Gauge,
  Lock,
  MessageSquareReply,
  Navigation,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../contexts/AuthContext';
import { useAlertCenter } from '../contexts/AlertCenterContext';
import {
  db,
  extractFirestoreCode,
  getFriendlyFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  getGpsSpeedConsent,
  sanitizeText,
  setGpsSpeedConsent,
} from '../lib/security';
import {
  blockClub,
  getBlockedClubs,
  saveModerationReport,
  unblockClub,
} from '../lib/storage';
import {
  DEFAULT_AUTO_REPLY,
  DRIVE_SAFE_SPEED_KMH,
  formatMessageTime,
  isCarPro,
  isSpottedReason,
  makeChatId,
  MAX_CHAT_MESSAGES,
  parseChatId,
  type CarRecord,
  type ChatMessage,
  type DirectChatDoc,
} from '../types';

const CHAT_SEND_THROTTLE_MS = 1500;
const REPORT_REASONS = [
  'ก่อกวน / ส่งข้อความสแปม',
  'ถ้อยคำไม่สุภาพหรือไม่เหมาะสม',
  'หลอกลวง / มิจฉาชีพ',
  'คุกคามความเป็นส่วนตัว',
] as const;

export function ChatRoomPage() {
  const { chatId: rawChatId } = useParams<{ chatId: string }>();
  const { user, authReady, signingIn, signInWithGoogle, authError } = useAuth();
  const { markChatAsRead } = useAlertCenter();

  const pair = useMemo(() => parseChatId(rawChatId || ''), [rawChatId]);
  const canonicalChatId = useMemo(
    () => (pair ? makeChatId(pair[0], pair[1]) : ''),
    [pair],
  );

  const [carsMap, setCarsMap] = useState<Record<string, CarRecord>>({});
  const [loadingCars, setLoadingCars] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatExists, setChatExists] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [autoReplySent, setAutoReplySent] = useState(false);
  const lastSendAtRef = useRef(0);

  // Moderation: Report / Block
  const [blockedClubs, setBlockedClubs] = useState<string[]>([]);
  const [showModerationModal, setShowModerationModal] = useState(false);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);

  // Drive-Safe Guard states (consent-first GPS monitoring)
  const [gpsConsent, setGpsConsentState] = useState<boolean>(() => getGpsSpeedConsent());
  const [gpsSpeedKmh, setGpsSpeedKmh] = useState(0);
  const [gpsAvailable, setGpsAvailable] = useState(true);
  const [simulateDriving, setSimulateDriving] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user) {
      setBlockedClubs(getBlockedClubs(user.uid));
    } else {
      setBlockedClubs([]);
    }
  }, [user]);

  useEffect(() => {
    if (!pair) {
      setLoadingCars(false);
      return;
    }
    let active = true;
    setLoadingCars(true);
    setLoadError(null);

    const loadParticipants = async () => {
      try {
        const nextMap: Record<string, CarRecord> = {};
        await Promise.all(
          pair.map(async (id) => {
            const snap = await getDoc(doc(db, 'cars', id));
            if (snap.exists()) {
              const data = snap.data() as CarRecord;
              nextMap[id] = { ...data, clubId: data.clubId || id };
            }
          }),
        );
        if (active) setCarsMap(nextMap);
      } catch (err) {
        if (active) {
          handleFirestoreError(err, OperationType.GET, `cars/${canonicalChatId}`);
          setLoadError(getFriendlyFirestoreError(err));
        }
      } finally {
        if (active) setLoadingCars(false);
      }
    };

    void loadParticipants();
    return () => {
      active = false;
    };
  }, [pair, canonicalChatId]);

  const myCar = useMemo(() => {
    if (!user) return null;
    return Object.values(carsMap).find((c) => c.ownerUid === user.uid) ?? null;
  }, [carsMap, user]);

  const peerCar = useMemo(() => {
    if (!myCar) return null;
    return Object.values(carsMap).find((c) => c.clubId !== myCar.clubId) ?? null;
  }, [carsMap, myCar]);

  const peerClubId = useMemo(() => {
    if (peerCar) return peerCar.clubId;
    if (!pair || !myCar) return '';
    return pair.find((id) => id !== myCar.clubId) ?? '';
  }, [peerCar, pair, myCar]);

  const isPeerBlocked = Boolean(peerClubId && blockedClubs.includes(peerClubId));

  const ownerUids = useMemo(() => {
    if (!pair) return [];
    const uids = pair.map((id) => carsMap[id]?.ownerUid).filter(Boolean) as string[];
    return Array.from(new Set(uids)).sort();
  }, [pair, carsMap]);

  const isParticipant = Boolean(user && myCar);
  const myCarIsPro = isCarPro(myCar);
  const peerChatsDisabled = Boolean(peerCar && peerCar.allowChats === false);

  const [liveMyStatus, setLiveMyStatus] = useState<'parked' | 'driving'>('parked');
  const [liveAutoReply, setLiveAutoReply] = useState(DEFAULT_AUTO_REPLY);

  useEffect(() => {
    if (!myCar) return;
    setLiveMyStatus(myCar.status === 'driving' ? 'driving' : 'parked');
    setLiveAutoReply(myCar.autoReply || DEFAULT_AUTO_REPLY);

    const unsub = onSnapshot(
      doc(db, 'cars', myCar.clubId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as CarRecord;
          setLiveMyStatus(data.status === 'driving' ? 'driving' : 'parked');
          setLiveAutoReply(data.autoReply || DEFAULT_AUTO_REPLY);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `cars/${myCar.clubId}`);
      },
    );
    return unsub;
  }, [myCar?.clubId]);

  useEffect(() => {
    document.title = peerCar
      ? `แชท ${peerCar.clubId} · ${peerCar.nickname} — QRRod`
      : 'ห้องแชทเจ้าของรถ — QRRod';
  }, [peerCar]);

  useEffect(() => {
    if (!authReady || !user || !isParticipant || !canonicalChatId) return;

    const chatRef = doc(db, 'direct_chats', canonicalChatId);
    const unsub = onSnapshot(
      chatRef,
      (snap) => {
        setChatError(null);
        if (snap.exists()) {
          setChatExists(true);
          const data = snap.data() as Partial<DirectChatDoc>;
          const list = Array.isArray(data.messages) ? data.messages : [];
          setMessages(list.slice(-MAX_CHAT_MESSAGES));
        } else {
          setChatExists(false);
          setMessages([]);
        }
      },
      (err) => {
        const code = extractFirestoreCode(err);
        if (code === 'permission-denied') {
          setChatExists(false);
          setChatError(null);
          return;
        }
        handleFirestoreError(err, OperationType.GET, `direct_chats/${canonicalChatId}`);
        setChatError(getFriendlyFirestoreError(err));
      },
    );

    return unsub;
  }, [authReady, user, isParticipant, canonicalChatId]);

  useEffect(() => {
    if (!gpsConsent) {
      setGpsSpeedKmh(0);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsAvailable(false);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsAvailable(true);
        const speedMs = pos.coords.speed;
        if (typeof speedMs === 'number' && Number.isFinite(speedMs) && speedMs >= 0) {
          setGpsSpeedKmh(Math.round(speedMs * 3.6));
        } else {
          setGpsSpeedKmh(0);
        }
      },
      () => {
        setGpsAvailable(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsConsent]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (!user || !isParticipant || !canonicalChatId || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest) {
      markChatAsRead(canonicalChatId, latest.createdAt);
    }
  }, [user, isParticipant, canonicalChatId, messages, markChatAsRead]);

  const effectiveSpeed = simulateDriving ? Math.max(gpsSpeedKmh, 42) : gpsSpeedKmh;
  const isDriveSafeLocked =
    simulateDriving || gpsSpeedKmh > DRIVE_SAFE_SPEED_KMH || liveMyStatus === 'driving';

  const handleToggleGpsConsent = (grant: boolean) => {
    setGpsSpeedConsent(grant);
    setGpsConsentState(grant);
    if (!grant) setGpsSpeedKmh(0);
  };

  const handleSubmitReport = async (alsoBlock: boolean) => {
    if (!user || !peerClubId) return;
    const cleanReason = sanitizeText(reportReason, 120);
    saveModerationReport(user.uid, {
      chatId: canonicalChatId,
      reportedClubId: peerClubId,
      reason: cleanReason,
      createdAt: Date.now(),
    });
    try {
      await addDoc(collection(db, 'reports'), {
        reporterUid: user.uid,
        reportedClubId: peerClubId,
        chatId: canonicalChatId,
        reason: cleanReason,
        status: 'open',
        createdAt: serverTimestamp(),
      });
    } catch {
      // Keep local moderation active even if rules are still being updated
    }
    if (alsoBlock) {
      setBlockedClubs(blockClub(user.uid, peerClubId));
      setModerationNotice(`รายงานและบล็อก ${peerClubId} เรียบร้อยแล้ว`);
    } else {
      setModerationNotice(`บันทึกรายงานผู้ใช้ ${peerClubId} แล้ว`);
    }
    setShowModerationModal(false);
    window.setTimeout(() => setModerationNotice(null), 4000);
  };

  const handleBlockOnly = () => {
    if (!user || !peerClubId) return;
    setBlockedClubs(blockClub(user.uid, peerClubId));
    setShowModerationModal(false);
    setModerationNotice(`บล็อกการรับส่งข้อความกับ ${peerClubId} แล้ว`);
    window.setTimeout(() => setModerationNotice(null), 4000);
  };

  const handleUnblockPeer = () => {
    if (!user || !peerClubId) return;
    setBlockedClubs(unblockClub(user.uid, peerClubId));
    setModerationNotice(`ปลดบล็อก ${peerClubId} แล้ว`);
    window.setTimeout(() => setModerationNotice(null), 3000);
  };

  const sendMessageInternal = useCallback(
    async (text: string, isAutoReply = false) => {
      if (!user || !myCar || !pair || !canonicalChatId || ownerUids.length === 0) return;
      if (isPeerBlocked) {
        setChatError('คุณได้บล็อกผู้ใช้นี้อยู่');
        return;
      }
      if (peerChatsDisabled && !isAutoReply) {
        setChatError('คู่สนทนาปิดรับข้อความแชทชั่วคราว');
        return;
      }

      const cleanText = sanitizeText(text, 500);
      if (!cleanText) return;

      const now = Date.now();
      if (!isAutoReply && now - lastSendAtRef.current < CHAT_SEND_THROTTLE_MS) {
        setChatError('กรุณารอสักครู่ก่อนส่งข้อความถัดไป');
        return;
      }

      setSending(true);
      setChatError(null);

      const newMsg: ChatMessage = {
        id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
        senderUid: user.uid,
        senderClubId: myCar.clubId,
        text: cleanText,
        createdAt: now,
        ...(isAutoReply ? { isAutoReply: true } : {}),
      };

      const nextMessages = [...messages, newMsg].slice(-MAX_CHAT_MESSAGES);
      const chatRef = doc(db, 'direct_chats', canonicalChatId);

      try {
        if (chatExists) {
          await updateDoc(chatRef, {
            messages: nextMessages,
          });
        } else {
          await setDoc(chatRef, {
            ownerUids,
            clubIds: [...pair].sort(),
            messages: nextMessages,
          });
          setChatExists(true);
        }
        lastSendAtRef.current = now;
        setMessages(nextMessages);
        if (!isAutoReply) {
          setDraft('');
        } else {
          setAutoReplySent(true);
          window.setTimeout(() => setAutoReplySent(false), 3000);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `direct_chats/${canonicalChatId}`);
        setChatError(getFriendlyFirestoreError(err));
      } finally {
        setSending(false);
      }
    },
    [user, myCar, pair, canonicalChatId, ownerUids, messages, chatExists, peerChatsDisabled, isPeerBlocked],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDriveSafeLocked || sending || peerChatsDisabled || isPeerBlocked) return;
    void sendMessageInternal(draft, false);
  };

  const handleSendAutoReply = () => {
    if (sending || isPeerBlocked) return;
    const replyText = sanitizeText(liveAutoReply || DEFAULT_AUTO_REPLY, 200);
    void sendMessageInternal(replyText, true);
  };

  const handleSpeakLatest = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setChatError('เบราว์เซอร์นี้ไม่รองรับการอ่านข้อความด้วยเสียง');
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const incoming = [...messages]
      .reverse()
      .find((m) => m.senderUid !== user?.uid && !isSpottedReason(m.text));
    const fallback = isDriveSafeLocked
      ? undefined
      : messages[messages.length - 1];
    const target = incoming ?? fallback;

    const spokenText = target
      ? `ข้อความจาก ${target.senderClubId}: ${target.text}`
      : 'ไม่มีข้อความสำคัญใหม่ขณะนี้ครับ';

    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'th-TH';
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.cancel();
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const lockReason = simulateDriving
    ? 'โหมดจำลองการขับขี่เปิดอยู่'
    : gpsSpeedKmh > DRIVE_SAFE_SPEED_KMH
      ? `ความเร็วปัจจุบัน ${gpsSpeedKmh} km/h เกิน ${DRIVE_SAFE_SPEED_KMH} km/h`
      : liveMyStatus === 'driving'
        ? 'สถานะรถของคุณตั้งเป็น "กำลังขับรถ"'
        : '';

  return (
    <AppShell hideFooter compact>
      <div className="mx-auto flex h-[calc(100svh-4rem)] max-w-4xl flex-col px-0 sm:px-6 sm:py-5">
        {!pair ? (
          <div className="swiss-card m-4 rounded-xl p-8 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#DC2626]" />
            <h1 className="mt-3 font-display text-lg font-bold text-[#111111]">รหัสห้องแชทไม่ถูกต้อง</h1>
            <p className="mt-2 text-sm text-[#52525B]">
              รูปแบบที่ถูกต้องคือ เช่น /chat/CLB-1042_CLB-3898
            </p>
            <Link
              to="/dashboard"
              className="mt-5 inline-flex h-11 items-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white hover:bg-[#B91C1C]"
            >
              กลับไปหน้าแดชบอร์ด
            </Link>
          </div>
        ) : !authReady || loadingCars ? (
          <div className="swiss-card m-4 rounded-xl p-10 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
            <p className="mt-4 text-sm text-[#52525B]">กำลังเปิดห้องแชทเจ้าของรถ...</p>
          </div>
        ) : !user ? (
          <div className="swiss-card m-4 rounded-xl p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-[#DC2626]" />
            <h1 className="mt-3 font-display text-lg font-bold text-[#111111]">กรุณาเข้าสู่ระบบเพื่อเข้าห้องแชท</h1>
            <p className="mt-2 text-sm text-[#52525B]">
              ห้องแชท <span className="font-mono font-semibold text-[#111111]">{canonicalChatId}</span>{' '}
              เปิดเฉพาะเจ้าของรถทั้ง 2 ฝ่ายเท่านั้น
            </p>
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="mt-5 inline-flex h-12 items-center rounded-lg bg-[#DC2626] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
            >
              {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
            </button>
            {authError && <p className="mt-3 text-xs font-medium text-[#DC2626]">{authError}</p>}
          </div>
        ) : loadError ? (
          <div className="m-4 rounded-xl border border-red-200 bg-white p-8 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#DC2626]" />
            <p className="mt-3 text-sm font-medium text-red-700">{loadError}</p>
          </div>
        ) : !isParticipant ? (
          <div className="swiss-card m-4 rounded-xl p-8 text-center">
            <Car className="mx-auto h-10 w-10 text-[#111111]" />
            <h1 className="mt-3 font-display text-lg font-bold text-[#111111]">คุณไม่ได้เป็นสมาชิกในห้องแชทนี้</h1>
            <p className="mt-2 text-sm text-[#52525B]">
              กรุณาตรวจสอบว่าคุณลงทะเบียนรถรหัส{' '}
              <span className="font-mono font-semibold text-[#111111]">{pair[0]}</span> หรือ{' '}
              <span className="font-mono font-semibold text-[#111111]">{pair[1]}</span> ด้วยบัญชีนี้แล้ว
            </p>
            <Link
              to="/dashboard"
              className="mt-5 inline-flex h-11 items-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white hover:bg-[#B91C1C]"
            >
              ไปที่หน้าจัดการรถ
            </Link>
          </div>
        ) : !myCarIsPro ? (
          <div className="swiss-card m-4 mx-auto max-w-lg rounded-xl p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-[#F4F4F5] text-[#111111]">
              <Lock className="h-7 w-7" />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-[#111111]">
              แชทตรงสงวนสิทธิ์สำหรับสมาชิก Club Pro
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
              อัปเกรดรถ <span className="font-mono font-semibold text-[#111111]">{myCar?.clubId}</span> เป็น Club Pro (149 บาท/ปี หรือ 299 บาทตลอดชีพ) เพื่อปลดล็อกแชทตรงพร้อมระบบ Drive-Safe Guard และอ่านออกเสียงอัตโนมัติ
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <Link
                to="/dashboard#pricing"
                className="inline-flex h-11 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white hover:bg-[#B91C1C]"
              >
                อัปเกรดเป็น Club Pro
              </Link>
              <Link
                to="/dashboard"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-5 text-sm font-semibold text-[#111111] hover:border-[#111111]"
              >
                กลับแดชบอร์ด
              </Link>
            </div>
          </div>
        ) : (
          <div className="relative flex flex-1 flex-col overflow-hidden bg-white sm:rounded-xl sm:border sm:border-[#E5E7EB]">
            {/* Chat Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <Link
                  to="/dashboard"
                  aria-label="กลับไปหน้าแดชบอร์ด"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#111111] transition-colors hover:border-[#111111]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-bold tracking-wider text-[#111111]">
                    {peerCar ? `${peerCar.clubId} · ${peerCar.nickname}` : pair.join(' ↔ ')}
                  </p>
                  <p className="truncate text-xs text-[#52525B]">
                    {peerCar ? peerCar.clubName : canonicalChatId}
                    {peerCar?.status === 'driving' ? ' · กำลังขับรถ' : ' · จอดอยู่'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  title={
                    !gpsConsent
                      ? 'ยังไม่เปิดอนุญาตวัดความเร็ว GPS'
                      : gpsAvailable
                        ? 'ตรวจวัดความเร็วในเครื่องผ่าน GPS'
                        : 'อุปกรณ์ไม่รองรับหรือปิด GPS'
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#111111] tabular-nums"
                >
                  <Gauge className="h-3.5 w-3.5 text-[#DC2626]" />
                  {effectiveSpeed} km/h
                </span>

                <button
                  type="button"
                  onClick={() => setSimulateDriving((prev) => !prev)}
                  className={`inline-flex h-9 items-center rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    simulateDriving
                      ? 'border-[#DC2626] bg-[#DC2626] text-white'
                      : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                  }`}
                >
                  {simulateDriving ? 'หยุดจำลอง' : 'จำลองขับขี่'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowModerationModal(true)}
                  title="รายงาน/บล็อกผู้ใช้"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-[#FEF2F2] px-2.5 text-xs font-semibold text-[#B91C1C] whitespace-nowrap transition-colors hover:border-[#DC2626]"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">รายงาน/บล็อก</span>
                </button>
              </div>
            </div>

            {/* PDPA GPS Consent Strip */}
            {!gpsConsent ? (
              <div className="flex flex-col items-start justify-between gap-2.5 border-b border-[#E5E7EB] bg-[#F7F7F8] px-4 py-2.5 text-xs sm:flex-row sm:items-center">
                <div className="flex items-start gap-2 text-[#52525B]">
                  <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                  <span>
                    อนุญาตให้วัดความเร็วรถเพื่อเปิด Drive-Safe Guard หรือไม่? (คำนวณในเครื่องเท่านั้น ไม่บันทึกและไม่ส่งพิกัด GPS)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleGpsConsent(true)}
                  className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[#111111] px-3 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#27272A]"
                >
                  อนุญาตวัดความเร็ว
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F7F7F8] px-4 py-1.5 text-[11px] text-[#52525B]">
                <span className="flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-[#DC2626]" />
                  วัดความเร็วในเครื่องเท่านั้น ไม่เก็บพิกัด GPS
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleGpsConsent(false)}
                  className="font-medium text-[#111111] underline-offset-2 hover:underline"
                >
                  ปิดสิทธิ์
                </button>
              </div>
            )}

            {moderationNotice && (
              <div className="flex items-center gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>{moderationNotice}</span>
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F7F7F8] px-4 py-5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
                  <p className="text-sm font-semibold text-[#111111]">
                    เริ่มต้นสนทนากับ {peerCar ? peerCar.nickname : 'สมาชิกคลับ'}
                  </p>
                  <p className="mt-1.5 text-xs text-[#52525B]">
                    เก็บเฉพาะข้อความล่าสุดสูงสุด {MAX_CHAT_MESSAGES} ข้อความ และจำกัดสิทธิ์เฉพาะคู่สนทนา 2 ฝ่ายเท่านั้น
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderUid === user.uid;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-1 font-mono text-[11px] text-[#52525B]">
                        {msg.senderClubId} · {formatMessageTime(msg.createdAt)}
                        {msg.isAutoReply ? ' · ตอบอัตโนมัติ' : ''}
                      </span>
                      <div
                        className={`max-w-[82%] break-words rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                          isMine
                            ? 'bg-[#111111] font-medium text-white'
                            : 'border border-[#E5E7EB] bg-white text-[#111111]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {isPeerBlocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-200 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
                <span className="flex items-center gap-1.5">
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  คุณได้บล็อก {peerClubId} อยู่ จึงไม่สามารถส่งข้อความได้
                </span>
                <button
                  type="button"
                  onClick={handleUnblockPeer}
                  className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#B91C1C]"
                >
                  ปลดบล็อก
                </button>
              </div>
            )}

            {peerChatsDisabled && !isPeerBlocked && (
              <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
                คู่สนทนาปิดรับข้อความแชทชั่วคราว (ยังสามารถส่งข้อความตอบกลับอัตโนมัติเมื่อจำเป็น)
              </div>
            )}

            {chatError && (
              <div className="border-t border-red-200 bg-[#FEF2F2] px-4 py-2 text-xs font-medium text-[#B91C1C]">
                {chatError}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 border-t border-[#E5E7EB] bg-white p-3"
            >
              <input
                type="text"
                disabled={isDriveSafeLocked || sending || peerChatsDisabled || isPeerBlocked}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={500}
                placeholder={
                  isPeerBlocked
                    ? 'ปลดบล็อกก่อนส่งข้อความ'
                    : isDriveSafeLocked
                      ? 'ล็อกช่องพิมพ์ชั่วคราวขณะขับขี่'
                      : peerChatsDisabled
                        ? 'คู่สนทนาปิดรับข้อความชั่วคราว'
                        : 'พิมพ์ข้อความถึงเพื่อนร่วมคลับ...'
                }
                className="h-12 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-4 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none disabled:bg-[#F7F7F8] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isDriveSafeLocked || sending || peerChatsDisabled || isPeerBlocked || !draft.trim()}
                aria-label="ส่งข้อความ"
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white transition-colors hover:bg-[#B91C1C] disabled:bg-[#E5E7EB] disabled:text-[#71717A]"
              >
                <Send className="h-5 w-5" />
              </button>
            </form>

            {/* Enhanced Drive-Safe Guard Safety Lock Overlay */}
            {isDriveSafeLocked && (
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="drive-safe-title"
                className="absolute inset-0 z-20 flex flex-col justify-between bg-[#111111] p-6 text-white sm:p-10"
              >
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="font-mono font-bold text-white tabular-nums">
                    <span className="mr-2 inline-block h-2 w-2 rounded-full bg-[#DC2626]" />
                    Drive-Safe Guard · {effectiveSpeed} km/h
                  </span>
                  {simulateDriving && (
                    <button
                      type="button"
                      onClick={() => setSimulateDriving(false)}
                      className="h-9 rounded-lg border border-white/30 px-3 font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      ปิดโหมดจำลอง
                    </button>
                  )}
                </div>

                <div className="my-auto max-w-lg self-center text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-xl bg-[#DC2626] text-white">
                    <ShieldAlert className="h-9 w-9" />
                  </div>
                  <h2
                    id="drive-safe-title"
                    className="mt-6 font-display text-2xl font-bold leading-snug text-white text-balance sm:text-3xl"
                  >
                    ตรวจพบการขับขี่ เพื่อความปลอดภัยกรุณาจอดรถก่อนใช้งาน
                  </h2>
                  <p className="mt-3 text-sm text-zinc-300">{lockReason}</p>
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <VolumeX className="h-3.5 w-3.5" />
                    ปิดเสียงแจ้งเตือนประเภททักทาย/Spotted ชั่วคราวขณะขับขี่
                  </p>
                </div>

                <div className="mx-auto grid w-full max-w-lg gap-3">
                  <button
                    type="button"
                    disabled={sending || isPeerBlocked}
                    onClick={handleSendAutoReply}
                    className="inline-flex min-h-[62px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#DC2626] px-5 py-3 text-base font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
                  >
                    <MessageSquareReply className="h-5 w-5 shrink-0" />
                    <span>
                      {autoReplySent ? 'ส่งข้อความตอบกลับอัตโนมัติแล้ว' : 'ส่งตอบกลับอัตโนมัติ'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSpeakLatest}
                    className="inline-flex min-h-[62px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="h-5 w-5 shrink-0 text-[#DC2626]" />
                        <span>หยุดอ่านข้อความ</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-5 w-5 shrink-0 text-white" />
                        <span>ฟังข้อความด้วยเสียง</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Report / Block Moderation Modal */}
            {showModerationModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="รายงานหรือบล็อกผู้ใช้"
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
                onClick={() => setShowModerationModal(false)}
              >
                <div
                  className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xl sm:p-6"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#111111]">
                        รายงาน / บล็อกผู้ใช้ {peerClubId}
                      </h3>
                      <p className="mt-1 text-xs text-[#52525B]">
                        ป้องกันการก่อกวน สแปม หรือข้อความไม่เหมาะสมในห้องแชท
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowModerationModal(false)}
                      aria-label="ปิด"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-2">
                    <p className="text-xs font-semibold text-[#111111]">เลือกเหตุผลการรายงาน</p>
                    {REPORT_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setReportReason(reason)}
                        className={`w-full rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                          reportReason === reason
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>

                  <div className="mt-5 grid gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleSubmitReport(true)}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white hover:bg-[#B91C1C]"
                    >
                      <Flag className="h-4 w-4" />
                      รายงานและบล็อกทันที
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSubmitReport(false)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-3 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                      >
                        รายงานอย่างเดียว
                      </button>
                      <button
                        type="button"
                        onClick={handleBlockOnly}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-[#FEF2F2] px-3 text-xs font-semibold text-[#B91C1C] hover:border-[#DC2626]"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        บล็อกอย่างเดียว
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
