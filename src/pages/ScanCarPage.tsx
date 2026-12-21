import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import {
  AlertTriangle,
  BatteryCharging,
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  HeartPulse,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SpottedShareModal } from '../components/SpottedShareModal';
import { useAuth } from '../contexts/AuthContext';
import {
  db,
  getFriendlyFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { verifyEphemeralToken } from '../lib/ephemeral';
import {
  appendLocalRescueAccessLog,
  getAlertCooldownRemaining,
  getLocalEvCharging,
  getLocalParkingMeta,
  getLocalRescuePassport,
  getSpottedCooldownRemaining,
  setAlertCooldown,
  setSpottedCooldown,
} from '../lib/storage';
import {
  detectSensitiveInfo,
  isSafeExternalUrl,
  isValidClubId,
  sanitizeText,
} from '../lib/security';
import {
  ALERT_COOLDOWN_SECONDS,
  EV_QUEUE_PREFIX,
  getVehicleBadge,
  makeChatId,
  normalizeClubId,
  QUICK_ALERT_REASONS,
  RESCUE_ACCESS_PREFIX,
  SPOTTED_COMPLIMENTS,
  SPOTTED_COOLDOWN_SECONDS,
  SPOTTED_PREFIX,
  type CarRecord,
} from '../types';

export function ScanCarPage() {
  const { clubId: rawClubId } = useParams<{ clubId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const clubId = normalizeClubId(rawClubId || '');
  const ephemeralParam = searchParams.get('t');
  const tokenStatus = verifyEphemeralToken(clubId, ephemeralParam);

  const { user, activeCar, signingIn, signInWithGoogle, authError } = useAuth();

  const [car, setCar] = useState<CarRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Urgent Alert state
  const [selectedReason, setSelectedReason] = useState<string>(QUICK_ALERT_REASONS[0]);
  const [customNote, setCustomNote] = useState('');
  const [sendingAlert, setSendingAlert] = useState(false);
  const [alertSuccess, setAlertSuccess] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Viral Spotted state
  const [selectedCompliment, setSelectedCompliment] = useState<string>(SPOTTED_COMPLIMENTS[0]);
  const [sendingSpotted, setSendingSpotted] = useState(false);
  const [spottedSuccess, setSpottedSuccess] = useState<string | null>(null);
  const [spottedError, setSpottedError] = useState<string | null>(null);
  const [spottedCooldown, setSpottedCooldownState] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);

  // EV Charging Queue state
  const [evQueueNote, setEvQueueNote] = useState('');
  const [sendingEvQueue, setSendingEvQueue] = useState(false);
  const [evQueueSuccess, setEvQueueSuccess] = useState<string | null>(null);
  const [evQueueError, setEvQueueError] = useState<string | null>(null);

  // First-Responder Rescue Mode state
  const [showRescueModal, setShowRescueModal] = useState(false);
  const [rescueConfirmed, setRescueConfirmed] = useState(false);
  const [rescuePinInput, setRescuePinInput] = useState('');
  const [rescueUnlocked, setRescueUnlocked] = useState(false);
  const [rescueError, setRescueError] = useState<string | null>(null);
  const [rescueUnlockedAt, setRescueUnlockedAt] = useState<string | null>(null);

  const loadCar = useCallback(async () => {
    if (!clubId || !isValidClubId(clubId)) {
      setCar(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const snap = await getDoc(doc(db, 'cars', clubId));
      if (snap.exists()) {
        const data = snap.data() as CarRecord;
        // Trust boundary: only merge local owner metadata if the signed-in user IS the owner
        const isOwnerViewing = Boolean(user && data.ownerUid === user.uid);
        const localMeta = isOwnerViewing ? getLocalParkingMeta(clubId) : {};
        const localEv = isOwnerViewing ? getLocalEvCharging(clubId) : null;
        const localRescue = isOwnerViewing ? getLocalRescuePassport(clubId) : null;
        // Strict privacy projection: never keep/display real name, email, or phone
        setCar({
          clubId: data.clubId || clubId,
          clubName: data.clubName || 'สมาชิก QRRod',
          nickname: data.nickname || 'ไม่ระบุชื่อเล่นรถ',
          ownerUid: data.ownerUid,
          status: data.status === 'driving' ? 'driving' : 'parked',
          allowAlerts: data.allowAlerts !== false,
          allowChats: data.allowChats !== false,
          autoReply: data.autoReply || '',
          parkingNote: data.parkingNote ?? localMeta.parkingNote ?? '',
          parkingSpot: data.parkingSpot ?? localMeta.parkingSpot ?? '',
          showParkingSpot:
            typeof data.showParkingSpot === 'boolean'
              ? data.showParkingSpot
              : Boolean(localMeta.showParkingSpot),
          plan: data.plan === 'pro' ? 'pro' : 'free',
          suspended: Boolean(data.suspended),
          evCharging: data.evCharging ?? localEv ?? undefined,
          rescuePassport: data.rescuePassport ?? localRescue ?? undefined,
        });
      } else {
        setCar(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `cars/${clubId}`);
      setLoadError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
    }
  }, [clubId, user]);

  useEffect(() => {
    void loadCar();
    setCooldown(getAlertCooldownRemaining(clubId));
    setSpottedCooldownState(getSpottedCooldownRemaining(clubId));
    setAlertSuccess(null);
    setAlertError(null);
    setSpottedSuccess(null);
    setSpottedError(null);
  }, [clubId, loadCar]);

  useEffect(() => {
    document.title = car ? `${car.clubId} · ${car.nickname} — QRRod` : `${clubId} — QRRod`;
  }, [car, clubId]);

  useEffect(() => {
    if (cooldown <= 0 && spottedCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown(getAlertCooldownRemaining(clubId));
      setSpottedCooldownState(getSpottedCooldownRemaining(clubId));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown, spottedCooldown, clubId]);

  const handleSendAlert = async (reasonOverride?: string) => {
    if (!car || !car.allowAlerts || sendingAlert || cooldown > 0) return;
    const baseReason = sanitizeText(reasonOverride ?? selectedReason, 80);
    const note = sanitizeText(customNote, 120);
    if (note) {
      const sensitiveWarning = detectSensitiveInfo(note);
      if (sensitiveWarning) {
        setAlertError(sensitiveWarning);
        return;
      }
    }
    const finalReason = sanitizeText(note ? `${baseReason} — ${note}` : baseReason, 200);

    if (!finalReason) {
      setAlertError('กรุณาเลือกเหตุผลการแจ้งเตือน');
      return;
    }

    setSendingAlert(true);
    setAlertError(null);
    setAlertSuccess(null);

    try {
      await addDoc(collection(db, 'cars', car.clubId, 'alerts'), {
        reason: finalReason,
        createdAt: serverTimestamp(),
      });
      setAlertCooldown(car.clubId, ALERT_COOLDOWN_SECONDS);
      setCooldown(ALERT_COOLDOWN_SECONDS);
      setAlertSuccess(`ส่งแจ้งเตือน "${finalReason.slice(0, 80)}" เรียบร้อยแล้ว`);
      setCustomNote('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cars/${car.clubId}/alerts`);
      setAlertError(getFriendlyFirestoreError(err));
    } finally {
      setSendingAlert(false);
    }
  };

  const handleSendSpotted = async (compliment: string) => {
    if (!car || sendingSpotted || spottedCooldown > 0) return;
    setSelectedCompliment(compliment);
    setSendingSpotted(true);
    setSpottedError(null);
    setSpottedSuccess(null);

    try {
      const safeCompliment = sanitizeText(`${SPOTTED_PREFIX} ${compliment}`, 200);
      await addDoc(collection(db, 'cars', car.clubId, 'alerts'), {
        reason: safeCompliment,
        createdAt: serverTimestamp(),
      });
      setSpottedCooldown(car.clubId, SPOTTED_COOLDOWN_SECONDS);
      setSpottedCooldownState(SPOTTED_COOLDOWN_SECONDS);
      setSpottedSuccess(`ส่งกำลังใจ "${compliment}" ให้เจ้าของรถ ${car.clubId} แล้ว`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cars/${car.clubId}/alerts`);
      setSpottedError(getFriendlyFirestoreError(err));
    } finally {
      setSendingSpotted(false);
    }
  };

  const handleJoinEvQueue = async () => {
    if (!car || sendingEvQueue) return;
    setEvQueueError(null);
    setEvQueueSuccess(null);
    const cleanNote = sanitizeText(evQueueNote, 80);
    if (cleanNote) {
      const pii = detectSensitiveInfo(cleanNote);
      if (pii) {
        setEvQueueError(pii);
        return;
      }
    }
    setSendingEvQueue(true);
    try {
      const msg = sanitizeText(
        cleanNote
          ? `${EV_QUEUE_PREFIX} ขอจองคิวชาร์จต่อ — ${cleanNote}`
          : `${EV_QUEUE_PREFIX} มีรถ EV กดจองคิวชาร์จต่อ (Silent Ping)`,
        200,
      );
      await addDoc(collection(db, 'cars', car.clubId, 'alerts'), {
        reason: msg,
        createdAt: serverTimestamp(),
      });
      setEvQueueNote('');
      setEvQueueSuccess('จองคิวชาร์จต่อเรียบร้อยแล้ว เจ้าของรถจะได้รับการแจ้งเตือนแบบเงียบเมื่อถอดสาย');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cars/${car.clubId}/alerts`);
      setEvQueueError(getFriendlyFirestoreError(err));
    } finally {
      setSendingEvQueue(false);
    }
  };

  const handleUnlockRescue = async () => {
    if (!car?.rescuePassport?.enabled) return;
    setRescueError(null);
    if (!rescueConfirmed) {
      setRescueError('กรุณาติ๊กยืนยันเงื่อนไขความจำเป็นฉุกเฉินก่อนเปิดข้อมูล');
      return;
    }
    const requiredPin = (car.rescuePassport.pin || '').trim();
    if (requiredPin && rescuePinInput.trim() !== requiredPin) {
      setRescueError('รหัส PIN กู้ภัยไม่ถูกต้อง');
      return;
    }

    const timeLabel = new Date().toLocaleString('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setRescueUnlocked(true);
    setRescueUnlockedAt(timeLabel);
    appendLocalRescueAccessLog(car.clubId, 'เปิดดูข้อมูล Rescue Mode (ยืนยันเหตุฉุกเฉินแล้ว)');

    // Record access timestamp in alerts inbox so owner always sees when Rescue Passport was opened
    try {
      await addDoc(collection(db, 'cars', car.clubId, 'alerts'), {
        reason: sanitizeText(`${RESCUE_ACCESS_PREFIX} มีการเปิดดูข้อมูลกู้ภัยฉุกเฉินเมื่อ ${timeLabel}`, 200),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Never block first responders if alert logging fails temporarily
    }
  };

  const handleOpenChat = () => {
    if (!car || !activeCar) return;
    const chatId = makeChatId(activeCar.clubId, car.clubId);
    navigate(`/chat/${chatId}`);
  };

  const isOwnerOfThisCar = Boolean(user && car && user.uid === car.ownerUid);
  const canChatWithOwner = Boolean(
    user && activeCar && car && !isOwnerOfThisCar && activeCar.clubId !== car.clubId && car.allowChats,
  );
  const visibleParkingSpot = Boolean(car?.showParkingSpot && car?.parkingSpot?.trim());
  const vehicleBadge = car ? getVehicleBadge(car.clubId) : null;
  const hasRescuePassport = Boolean(car?.rescuePassport?.enabled);

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-5">
        {loading ? (
          <div className="swiss-card rounded-xl p-10 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
            <p className="mt-4 text-sm text-[#52525B]">กำลังตรวจสอบข้อมูลรถรหัส {clubId}...</p>
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#DC2626]" />
            <h1 className="mt-3 text-lg font-bold text-[#111111]">ไม่สามารถโหลดข้อมูลรถได้</h1>
            <p className="mt-2 text-sm text-[#52525B]">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadCar()}
              className="mt-5 inline-flex h-11 items-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
            >
              ลองใหม่อีกครั้ง
            </button>
          </div>
        ) : !car ? (
          <div className="swiss-card rounded-xl p-8 text-center">
            <Car className="mx-auto h-10 w-10 text-[#111111]" />
            <h1 className="mt-3 text-xl font-bold text-[#111111]">
              ยังไม่พบข้อมูลรถรหัส <span className="font-mono text-[#DC2626]">{clubId}</span>
            </h1>
            <p className="mt-2 text-sm text-[#52525B]">
              รถคันนี้อาจยังไม่ได้ลงทะเบียนในระบบ หรือรหัสสมาชิกคลับไม่ถูกต้อง
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors hover:border-[#111111]"
              >
                กรอกรหัสอื่น
              </Link>
              <Link
                to="/dashboard"
                className="inline-flex h-11 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C]"
              >
                ลงทะเบียนรถคันนี้
              </Link>
            </div>
          </div>
        ) : car.suspended ? (
          <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#DC2626]" />
            <h1 className="mt-3 font-display text-xl font-bold text-[#111111]">
              บัญชีรถ {car.clubId} ถูกระงับชั่วคราว
            </h1>
            <p className="mt-2 text-sm text-[#52525B]">
              เพื่อความปลอดภัยของชุมชน ระบบได้ปิดการแจ้งเตือนและการติดต่อสำหรับรหัสนี้ชั่วคราว
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex h-11 items-center rounded-lg border border-[#D4D4D8] bg-white px-5 text-sm font-semibold text-[#111111] hover:border-[#111111]"
            >
              กลับหน้าแรก
            </Link>
          </div>
        ) : (
          <>
            {/* Physical Matte Black Identity Card — high contrast in bright sunlight */}
            <section className="physical-tag overflow-hidden rounded-xl">
              <div aria-hidden="true" className="h-1.5 w-full bg-[#DC2626]" />
              <div className="p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <img
                      src="/brand/qrrod-logo-dark.png"
                      alt="QRRod"
                      className="block h-5 w-auto shrink-0"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-xs font-semibold tracking-[0.12em] text-zinc-400">
                        {car.clubName.toUpperCase()}
                      </span>
                      {vehicleBadge && (
                        <span className="rounded border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white">
                          {vehicleBadge.label}
                        </span>
                      )}
                      {car.plan === 'pro' && (
                        <span className="rounded bg-[#DC2626] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white">
                          PRO
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowShareModal(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    แชร์การ์ด
                  </button>
                </div>

                {/* Zero-Knowledge Handshake Verification Strip */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs text-zinc-100">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                    เจ้าของรถยืนยันตัวตนแล้ว
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Zero-Knowledge · ไม่เปิดเผยชื่อ เบอร์โทร หรือทะเบียน
                  </span>
                </div>

                {/* Dynamic Ephemeral Token Status Notice */}
                {tokenStatus === 'valid' && (
                  <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    Dynamic Ephemeral Token ถูกต้อง (ลิงก์ชั่วคราว 15 นาที)
                  </p>
                )}
                {tokenStatus === 'expired' && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    รหัส QR ชั่วคราวนี้หมดอายุแล้ว กรุณาสแกนรหัสล่าสุดจากหน้าจอรถ
                  </p>
                )}

                <div className="mt-4">
                  <h1 className="font-mono text-4xl font-bold tracking-[0.04em] text-white tabular-nums sm:text-5xl">
                    {car.clubId}
                  </h1>
                  <p className="mt-1.5 font-display text-lg font-semibold text-zinc-200">
                    {car.nickname}
                  </p>
                </div>

                {/* Parking Status Bar */}
                <div
                  className={`mt-5 flex items-center gap-2.5 rounded-lg border px-4 py-3 ${
                    car.status === 'driving'
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                      : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      car.status === 'driving' ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                  <span className="text-sm font-semibold">
                    {car.status === 'driving'
                      ? 'กำลังขับรถ'
                      : car.parkingNote?.trim()
                        ? car.parkingNote.trim()
                        : 'จอดอยู่ / พร้อมรับแจ้งเตือน'}
                  </span>
                </div>

                {visibleParkingSpot && (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs text-white">
                    <MapPin className="h-4 w-4 shrink-0 text-[#DC2626]" />
                    <span className="text-zinc-400">จุดจอด:</span>
                    <span className="font-mono text-sm font-semibold tracking-wide text-white">
                      {car.parkingSpot}
                    </span>
                  </div>
                )}

                <p className="mt-4 flex items-center gap-1.5 text-xs text-zinc-400">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>ระบบไม่แสดงชื่อจริง เบอร์โทร หรือข้อมูลส่วนตัวของเจ้าของรถ</span>
                </p>
              </div>
            </section>

            {/* Section 1: Quick Alert (Placed high for immediate outdoor usability) */}
            <section className="swiss-card rounded-xl p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111111]">แจ้งเตือนด่วน</h2>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    ส่งข้อความแจ้งเจ้าของรถได้ทันทีโดยไม่ต้องเข้าสู่ระบบ
                  </p>
                </div>
                {cooldown > 0 && (
                  <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#DC2626] tabular-nums shrink-0">
                    <Clock className="h-3.5 w-3.5" />
                    <span>รอ {cooldown} วินาที</span>
                  </div>
                )}
              </div>

              {!car.allowAlerts ? (
                <div className="mt-5 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 text-sm text-[#52525B]">
                  เจ้าของรถปิดรับการแจ้งเตือนด่วนชั่วคราว
                </div>
              ) : (
                <>
                  <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {QUICK_ALERT_REASONS.map((reason) => {
                      const active = selectedReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setSelectedReason(reason)}
                          className={`min-h-[48px] rounded-lg border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                            active
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                          }`}
                        >
                          {reason}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4">
                    <label htmlFor="alert-note" className="block text-xs font-medium text-[#52525B]">
                      รายละเอียดเพิ่มเติม (ไม่บังคับ เช่น ชั้นจอดรถ หรือสีรถที่จอดขวาง)
                    </label>
                    <input
                      id="alert-note"
                      type="text"
                      maxLength={120}
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="เช่น จอดอยู่ชั้น B2 ใกล้ลิฟต์"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-4 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={sendingAlert || cooldown > 0}
                    onClick={() => void handleSendAlert()}
                    className="mt-5 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#71717A]"
                  >
                    <Send className="h-4 w-4" />
                    {sendingAlert
                      ? 'กำลังส่งแจ้งเตือน...'
                      : cooldown > 0
                        ? `ส่งได้อีกครั้งใน ${cooldown} วินาที`
                        : `ส่งแจ้งเตือน: ${selectedReason}`}
                  </button>

                  {cooldown > 0 && (
                    <div className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] px-4 py-2 font-mono text-xs font-semibold text-[#111111] tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-[#DC2626]" />
                      <span>ส่งแจ้งเตือนสำเร็จ · กรุณารอ Cooldown {cooldown} วินาที</span>
                    </div>
                  )}

                  <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-[#52525B]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                    <span>เพื่อความปลอดภัย การสแกนแจ้งเตือนจะไม่มีการเก็บชื่อหรือเบอร์โทรของผู้แจ้ง</span>
                  </p>

                  {alertSuccess && (
                    <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-900">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      <span>{alertSuccess}</span>
                    </div>
                  )}

                  {alertError && (
                    <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                      <span>{alertError}</span>
                    </div>
                  )}

                  <p className="mt-4 text-center text-[11px] leading-relaxed text-[#52525B]">
                    หากพบเหตุโจรกรรม งัดแงะ หรืออุบัติเหตุรุนแรง กรุณาแจ้งเจ้าหน้าที่ตำรวจ 191 หรือ จส.100 ควบคู่กับการแจ้งเจ้าของรถ
                  </p>
                </>
              )}
            </section>

            {/* EV Charging Queue Section */}
            {car.evCharging?.active && (
              <section className="swiss-card rounded-xl p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
                      <BatteryCharging className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-[#111111]">
                        กำลังชาร์จแบตเตอรี่ EV
                      </h2>
                      <p className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                        แบตเตอรี่ {car.evCharging.batteryPct}% · คาดว่าเต็ม {car.evCharging.etaText}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    maxLength={80}
                    value={evQueueNote}
                    onChange={(e) => setEvQueueNote(e.target.value)}
                    placeholder="โน้ตสั้นๆ (ไม่บังคับ เช่น รถสีขาวจอดรอข้างๆ)"
                    className="h-11 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingEvQueue}
                    onClick={() => void handleJoinEvQueue()}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#111111] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#27272A] disabled:opacity-60"
                  >
                    <BatteryCharging className="h-4 w-4" />
                    {sendingEvQueue ? 'กำลังส่งคิว...' : 'จองคิวชาร์จต่อ'}
                  </button>
                </div>

                {evQueueSuccess && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{evQueueSuccess}</span>
                  </p>
                )}
                {evQueueError && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{evQueueError}</span>
                  </p>
                )}
              </section>
            )}

            {/* Viral Section: Spotted / ส่งกำลังใจรถสวย */}
            <section className="swiss-card rounded-xl p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626]">
                    <Heart className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#111111]">
                      ทักทาย / ชมรถคันนี้
                    </h2>
                    <p className="text-xs text-[#52525B]">
                      กดส่งกำลังใจด่วนให้เจ้าของรถ หรือสร้างการ์ด Spotted แชร์ลงโซเชียล
                    </p>
                  </div>
                </div>
                {spottedCooldown > 0 && (
                  <span className="font-mono text-xs font-semibold text-[#DC2626] tabular-nums">
                    รอ {spottedCooldown} วินาที
                  </span>
                )}
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {SPOTTED_COMPLIMENTS.map((item) => {
                  const active = selectedCompliment === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      disabled={sendingSpotted || spottedCooldown > 0}
                      onClick={() => void handleSendSpotted(item)}
                      className={`min-h-[42px] rounded-lg border px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                        active
                          ? 'border-[#DC2626] bg-[#FEF2F2] font-semibold text-[#991B1B]'
                          : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>

              {spottedSuccess && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{spottedSuccess}</span>
                </div>
              )}

              {spottedError && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>{spottedError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[#111111] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
              >
                <Share2 className="h-4 w-4" />
                แชร์การ์ดนี้ (Share Card) — Spotted @ {car.clubId}
              </button>
            </section>

            {/* Section 2: Owner-to-Owner Club Member Chat */}
            <section className="swiss-card rounded-xl p-5 sm:p-7">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111]">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111111]">
                    ทักทายเจ้าของรถ (เฉพาะสมาชิกคลับ)
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#52525B]">
                    เฉพาะสมาชิกที่เข้าสู่ระบบและมีรหัสคลับแล้วเท่านั้น พร้อมระบบ Drive-Safe Guard ป้องกันการพิมพ์ขณะขับรถ
                  </p>
                </div>
              </div>

              <div className="mt-5">
                {!car.allowChats ? (
                  <p className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 text-sm text-[#52525B]">
                    เจ้าของรถปิดรับข้อความแชทชั่วคราว
                  </p>
                ) : isOwnerOfThisCar ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-[#52525B]">นี่คือรถของคุณเอง</p>
                    <Link
                      to="/dashboard"
                      className="inline-flex min-h-[46px] items-center justify-center rounded-lg border border-[#111111] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
                    >
                      เปิดหน้าจัดการรถของฉัน
                    </Link>
                  </div>
                ) : canChatWithOwner ? (
                  <button
                    type="button"
                    onClick={handleOpenChat}
                    className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-lg bg-[#111111] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#27272A]"
                  >
                    <MessageSquare className="h-4 w-4" />
                    เปิดห้องแชทตรง ({activeCar?.clubId} ↔ {car.clubId})
                  </button>
                ) : user && !activeCar ? (
                  <div className="space-y-3">
                    <p className="text-sm text-[#52525B]">
                      คุณเข้าสู่ระบบแล้ว กรุณาลงทะเบียนรหัสสมาชิกคลับของรถคุณก่อนเริ่มแชทกับเพื่อนร่วมคลับ
                    </p>
                    <Link
                      to="/dashboard"
                      className="inline-flex min-h-[46px] w-full items-center justify-center rounded-lg bg-[#111111] px-5 text-sm font-semibold text-white hover:bg-[#27272A]"
                    >
                      ลงทะเบียนรหัสสมาชิกคลับ
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void signInWithGoogle()}
                      className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-lg border border-[#111111] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white disabled:opacity-60"
                    >
                      {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google เพื่อเริ่มแชท'}
                    </button>
                    {authError && <p className="text-xs font-medium text-[#DC2626]">{authError}</p>}
                  </div>
                )}
              </div>
            </section>

            {/* Discreet First-Responder Rescue Mode Entry */}
            {hasRescuePassport && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowRescueModal(true);
                    setRescueError(null);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#DC2626]"
                >
                  <HeartPulse className="h-3.5 w-3.5 text-[#DC2626]" />
                  สำหรับเจ้าหน้าที่กู้ภัย / แพทย์ (Rescue Mode)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* First-Responder Rescue Passport Modal */}
      {showRescueModal && car?.rescuePassport?.enabled && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ข้อมูลกู้ภัยฉุกเฉิน Rescue Passport"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setShowRescueModal(false)}
        >
          <div
            className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3.5">
              <div className="flex items-center gap-2.5">
                <HeartPulse className="h-5 w-5 text-[#DC2626]" />
                <div>
                  <h3 className="font-display text-lg font-bold text-[#111111]">
                    Rescue Passport ({car.clubId})
                  </h3>
                  <p className="text-[11px] text-[#52525B]">เฉพาะเหตุฉุกเฉินและกู้ชีพเท่านั้น</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRescueModal(false)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!rescueUnlocked ? (
              <div className="mt-4 space-y-4">
                <p className="text-xs leading-relaxed text-[#52525B]">
                  ข้อมูลทางการแพทย์และจุดตัดไฟ EV ถูกปกป้องตาม PDPA และจะเปิดเผยเมื่อยืนยันความจำเป็นฉุกเฉินพร้อมบันทึกเวลาเข้าถึง (Access Log) แจ้งเจ้าของรถทันที
                </p>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-red-200 bg-[#FEF2F2] p-3 text-xs leading-relaxed text-[#111111]">
                  <input
                    type="checkbox"
                    checked={rescueConfirmed}
                    onChange={(e) => {
                      setRescueConfirmed(e.target.checked);
                      if (e.target.checked) setRescueError(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#DC2626]"
                  />
                  <span>
                    ยืนยันว่าฉันเข้าถึงข้อมูลนี้เพื่อเหตุฉุกเฉินหรือการช่วยชีวิตเท่านั้น และยอมรับการบันทึกเวลาการเข้าถึง
                  </span>
                </label>

                {car.rescuePassport.pin && (
                  <div>
                    <label htmlFor="rescue-unlock-pin" className="block text-xs font-medium text-[#52525B]">
                      กรอกรหัส PIN กู้ภัยที่เจ้าของรถตั้งไว้
                    </label>
                    <input
                      id="rescue-unlock-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={rescuePinInput}
                      onChange={(e) => setRescuePinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="mt-1 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-center font-mono text-lg tracking-[0.25em] text-[#111111] focus:border-[#DC2626] focus:outline-none"
                    />
                  </div>
                )}

                {rescueError && (
                  <p className="text-xs font-medium text-[#DC2626]">{rescueError}</p>
                )}

                <button
                  type="button"
                  onClick={() => void handleUnlockRescue()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white hover:bg-[#B91C1C]"
                >
                  <HeartPulse className="h-4 w-4" />
                  ปลดล็อกข้อมูล Rescue Passport
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3.5 text-sm">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[11px] font-medium text-emerald-900">
                  บันทึก Access Log แล้ว · เวลา {rescueUnlockedAt}
                </div>

                <div className="space-y-2.5 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 text-xs">
                  <div>
                    <p className="text-[#52525B]">รุ่นรถ / จุดตัดไฟ EV</p>
                    <p className="mt-0.5 text-sm font-semibold text-[#111111]">
                      {car.rescuePassport.evModelAndCutOff || 'ไม่ระบุ'}
                    </p>
                  </div>

                  {car.rescuePassport.rescueSheetUrl && isSafeExternalUrl(car.rescuePassport.rescueSheetUrl) && (
                    <div>
                      <a
                        href={car.rescuePassport.rescueSheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#DC2626] underline underline-offset-4"
                      >
                        เปิดเอกสาร Rescue Sheet
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 border-t border-[#E5E7EB] pt-2.5">
                    <div>
                      <p className="text-[#52525B]">กรุ๊ปเลือด</p>
                      <p className="mt-0.5 font-mono text-base font-bold text-[#DC2626]">
                        {car.rescuePassport.bloodType || 'ไม่ระบุ'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#52525B]">เบอร์ติดต่อฉุกเฉิน</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[#111111]">
                        {car.rescuePassport.emergencyContact || 'ไม่ระบุ'}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-[#E5E7EB] pt-2.5">
                    <p className="text-[#52525B]">โรคประจำตัว / ยาที่แพ้</p>
                    <p className="mt-0.5 text-sm text-[#111111]">
                      {car.rescuePassport.allergiesConditions || 'ไม่มีข้อมูล'}
                    </p>
                  </div>
                </div>

                <p className="text-center text-[11px] text-[#52525B]">
                  สายด่วนฉุกเฉิน: แพทย์ฉุกเฉิน <strong className="text-[#111111]">1669</strong> · ตำรวจ{' '}
                  <strong className="text-[#111111]">191</strong>
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setRescueUnlocked(false);
                    setRescueConfirmed(false);
                    setRescuePinInput('');
                    setShowRescueModal(false);
                  }}
                  className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-[#D4D4D8] bg-white text-xs font-semibold text-[#111111] hover:border-[#111111]"
                >
                  ปิดและล็อกข้อมูลอีกครั้ง
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showShareModal && car && (
        <SpottedShareModal
          car={car}
          compliment={selectedCompliment}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </AppShell>
  );
}
