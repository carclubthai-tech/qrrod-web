import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Crown,
  ExternalLink,
  Heart,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Shield,
  Trash2,
  Volume2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CheckoutModal } from '../components/CheckoutModal';
import { DynamicQrWidget } from '../components/DynamicQrWidget';
import { EvChargingPanel } from '../components/EvChargingPanel';
import { PricingPlans } from '../components/PricingPlans';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { QrLabelGenerator } from '../components/QrLabelGenerator';
import { RescuePassportPanel } from '../components/RescuePassportPanel';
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
  getLocalEphemeralEnabled,
  getLocalParkingMeta,
  saveLocalEphemeralEnabled,
  saveLocalParkingMeta,
} from '../lib/storage';
import {
  detectSensitiveInfo,
  isHighRiskParkingNote,
  isValidClubId,
  sanitizeText,
} from '../lib/security';
import {
  DEFAULT_AUTO_REPLY,
  formatBaht,
  formatRelativeTime,
  isCarPro,
  isSpottedReason,
  makeChatId,
  normalizeClubId,
  SMART_PARKING_PRESETS,
  stripSpottedPrefix,
  type AlertRecord,
  type CarRecord,
  type CarStatus,
  type DirectChatDoc,
  type OrderRecord,
  type PackageType,
} from '../types';

const TEST_PRESETS: Record<string, { clubId: string; clubName: string; nickname: string }> = {
  'CLB-3898': {
    clubId: 'CLB-3898',
    clubName: 'ClubRod Bangkok',
    nickname: 'BlackGT-3898',
  },
  'CLB-1042': {
    clubId: 'CLB-1042',
    clubName: 'ClubRod Bangkok',
    nickname: 'RedSedan-1042',
  },
  'QRR-1024': {
    clubId: 'QRR-1024',
    clubName: 'QRRod Member',
    nickname: 'SilverEV-1024',
  },
};

export function DashboardPage() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    myCars,
    activeCar,
    loadingCars,
    signInWithGoogle,
    selectActiveClub,
    registerLocalCar,
    removeLocalCar,
    refreshMyCars,
  } = useAuth();
  const {
    permission: notifPermission,
    requestPermission: requestNotifPermission,
    unreadChatIds,
    unreadChatsCount,
    sendTestAlert,
  } = useAlertCenter();

  const [formClubId, setFormClubId] = useState('');
  const [formClubName, setFormClubName] = useState('');
  const [formNickname, setFormNickname] = useState('');
  const [pdpaConsent, setPdpaConsent] = useState(false);
  const [savingCar, setSavingCar] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);

  const [lookupId, setLookupId] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [autoReplyDraft, setAutoReplyDraft] = useState(DEFAULT_AUTO_REPLY);
  const [savingReply, setSavingReply] = useState(false);
  const [replySaved, setReplySaved] = useState(false);

  const [parkingNoteDraft, setParkingNoteDraft] = useState('');
  const [parkingSpotDraft, setParkingSpotDraft] = useState('');
  const [showParkingSpotDraft, setShowParkingSpotDraft] = useState(false);
  const [savingParking, setSavingParking] = useState(false);
  const [parkingNotice, setParkingNotice] = useState<string | null>(null);
  const [parkingError, setParkingError] = useState<string | null>(null);
  const [confirmDeleteCar, setConfirmDeleteCar] = useState(false);
  const [deletingCar, setDeletingCar] = useState(false);
  const [togglingDnd, setTogglingDnd] = useState(false);

  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [chats, setChats] = useState<DirectChatDoc[]>([]);
  const [chatsError, setChatsError] = useState<string | null>(null);

  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [checkoutPkg, setCheckoutPkg] = useState<PackageType | null>(null);
  const [resumingOrder, setResumingOrder] = useState<OrderRecord | null>(null);
  const [togglingEphemeral, setTogglingEphemeral] = useState(false);

  const isActivePro = isCarPro(activeCar);
  const hasAnyProCar = myCars.some((c) => isCarPro(c));

  const scrollToPricing = () => {
    const el = document.getElementById('pricing');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    document.title = 'จัดการรถของฉัน — QRRod';
    if (window.location.hash === '#pricing') {
      window.setTimeout(scrollToPricing, 250);
    }
  }, []);

  useEffect(() => {
    if (activeCar && !showNewForm) {
      const localMeta = getLocalParkingMeta(activeCar.clubId);
      setFormClubId(activeCar.clubId);
      setFormClubName(activeCar.clubName);
      setFormNickname(activeCar.nickname);
      setAutoReplyDraft(activeCar.autoReply || DEFAULT_AUTO_REPLY);
      setParkingNoteDraft(activeCar.parkingNote ?? localMeta.parkingNote ?? '');
      setParkingSpotDraft(activeCar.parkingSpot ?? localMeta.parkingSpot ?? '');
      setShowParkingSpotDraft(
        typeof activeCar.showParkingSpot === 'boolean'
          ? activeCar.showParkingSpot
          : Boolean(localMeta.showParkingSpot),
      );
      setParkingNotice(null);
    }
  }, [activeCar, showNewForm]);

  useEffect(() => {
    if (!authReady || !user || !activeCar) {
      setAlerts([]);
      return;
    }

    const alertsQuery = query(
      collection(db, 'cars', activeCar.clubId, 'alerts'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );

    const unsub = onSnapshot(
      alertsQuery,
      (snap) => {
        setAlertsError(null);
        const rows: AlertRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AlertRecord, 'id'>),
        }));
        setAlerts(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `cars/${activeCar.clubId}/alerts`);
        setAlertsError(getFriendlyFirestoreError(err));
      },
    );

    return unsub;
  }, [authReady, user, activeCar?.clubId]);

  useEffect(() => {
    if (!authReady || !user) {
      setChats([]);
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
        setChatsError(null);
        const rows: DirectChatDoc[] = snap.docs.map((d) => {
          const data = d.data() as Partial<DirectChatDoc>;
          return {
            id: d.id,
            ownerUids: Array.isArray(data.ownerUids) ? data.ownerUids : [],
            clubIds: Array.isArray(data.clubIds) ? data.clubIds : [],
            messages: Array.isArray(data.messages) ? data.messages : [],
          };
        });
        setChats(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'direct_chats');
        setChatsError(getFriendlyFirestoreError(err));
      },
    );

    return unsub;
  }, [authReady, user]);

  // Realtime single-doc listener so admin approval (plan: 'pro' / downloadUnlocked: true)
  // immediately unlocks the watermark-free 945×945 px label without manual reload.
  useEffect(() => {
    if (!authReady || !user || !activeCar?.clubId) return;
    const carRef = doc(db, 'cars', activeCar.clubId);
    const unsub = onSnapshot(
      carRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as CarRecord;
        if (data.ownerUid !== user.uid) return;
        const hasUnlockChanged =
          data.plan !== activeCar.plan ||
          data.downloadUnlocked !== activeCar.downloadUnlocked ||
          data.suspended !== activeCar.suspended ||
          data.frameStyle !== activeCar.frameStyle;
        if (hasUnlockChanged) {
          registerLocalCar({
            ...activeCar,
            ...data,
            clubId: data.clubId || activeCar.clubId,
          });
        }
      },
      () => {
        // Ignore transient errors on single-doc listener
      },
    );
    return unsub;
  }, [
    authReady,
    user,
    activeCar?.clubId,
    activeCar?.plan,
    activeCar?.downloadUnlocked,
    activeCar?.suspended,
    activeCar?.frameStyle,
    registerLocalCar,
  ]);

  useEffect(() => {
    if (!authReady || !user) {
      setMyOrders([]);
      return;
    }

    const ordersQuery = query(
      collection(db, 'orders'),
      where('ownerUid', '==', user.uid),
      limit(20),
    );

    const unsub = onSnapshot(
      ordersQuery,
      (snap) => {
        setOrdersError(null);
        const rows: OrderRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        rows.sort((a, b) => {
          const msA =
            typeof a.createdAt === 'number'
              ? a.createdAt
              : (a.createdAt?.seconds ?? 0) * 1000;
          const msB =
            typeof b.createdAt === 'number'
              ? b.createdAt
              : (b.createdAt?.seconds ?? 0) * 1000;
          return msB - msA;
        });
        setMyOrders(rows);
      },
      (err) => {
        const code = extractFirestoreCode(err);
        if (code === 'permission-denied') {
          setOrdersError('ไม่สามารถโหลดรายการบิลได้ (กรุณาตรวจสอบ Firestore Rules สำหรับ orders)');
        } else {
          handleFirestoreError(err, OperationType.LIST, 'orders');
          setOrdersError(getFriendlyFirestoreError(err));
        }
      },
    );

    return unsub;
  }, [authReady, user]);

  const applyPreset = (id: 'CLB-3898' | 'CLB-1042' | 'QRR-1024') => {
    const preset = TEST_PRESETS[id];
    setShowNewForm(true);
    setFormClubId(preset.clubId);
    setFormClubName(preset.clubName);
    setFormNickname(preset.nickname);
    setSaveError(null);
    setSaveMessage(null);
  };

  const handleToggleEphemeral = async (next: boolean) => {
    if (!activeCar) return;
    setTogglingEphemeral(true);
    saveLocalEphemeralEnabled(activeCar.clubId, next);
    registerLocalCar({ ...activeCar, ephemeralEnabled: next });
    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId), { ephemeralEnabled: next });
    } catch {
      // Mirrored locally if strict rules restrict extra fields
    } finally {
      setTogglingEphemeral(false);
    }
  };

  const handleSaveCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanClubId = normalizeClubId(formClubId);
    const cleanClubName = sanitizeText(formClubName, 60);
    const cleanNickname = sanitizeText(formNickname, 50);

    if (!cleanClubId || !cleanClubName || !cleanNickname) {
      setSaveError('กรุณากรอกรหัสสมาชิก ชื่อคลับ และชื่อเล่นรถให้ครบถ้วน');
      return;
    }
    if (!pdpaConsent) {
      setSaveError('กรุณาติ๊กยินยอมเงื่อนไขความเป็นส่วนตัวก่อนบันทึกข้อมูลรถ');
      return;
    }
    if (!isValidClubId(cleanClubId)) {
      setSaveError('รหัสสมาชิกต้องประกอบด้วย A-Z, 0-9 หรือ - ความยาว 3–20 ตัวอักษร');
      return;
    }
    const sensitiveClub = detectSensitiveInfo(cleanClubName) || detectSensitiveInfo(cleanNickname);
    if (sensitiveClub) {
      setSaveError(sensitiveClub);
      return;
    }

    setSavingCar(true);
    setSaveError(null);
    setSaveMessage(null);

    try {
      const carRef = doc(db, 'cars', cleanClubId);
      const existingSnap = await getDoc(carRef);

      if (existingSnap.exists()) {
        const existing = existingSnap.data() as CarRecord;
        if (existing.ownerUid !== user.uid) {
          setSaveError(`รหัส ${cleanClubId} ถูกลงทะเบียนโดยบัญชีอื่นแล้ว กรุณาใช้รหัสอื่น`);
          return;
        }
        const updated: CarRecord = {
          ...existing,
          clubId: cleanClubId,
          clubName: cleanClubName,
          nickname: cleanNickname,
          ownerUid: user.uid,
          status: existing.status === 'driving' ? 'driving' : 'parked',
          allowAlerts: existing.allowAlerts !== false,
          allowChats: existing.allowChats !== false,
          autoReply: existing.autoReply || DEFAULT_AUTO_REPLY,
        };
        await updateDoc(carRef, {
          clubName: updated.clubName,
          nickname: updated.nickname,
        });
        registerLocalCar(updated);
      } else {
        if (myCars.length >= 1 && !hasAnyProCar) {
          setSaveError('แพ็กเกจ Free ลงทะเบียนได้สูงสุด 1 คัน กรุณาอัปเกรดเป็น Club Pro เพื่อเพิ่มรถคันต่อไป');
          return;
        }
        const newCar: CarRecord = {
          clubId: cleanClubId,
          clubName: cleanClubName,
          nickname: cleanNickname,
          ownerUid: user.uid,
          status: 'parked',
          allowAlerts: true,
          allowChats: true,
          autoReply: DEFAULT_AUTO_REPLY,
          plan: 'free',
        };
        await setDoc(carRef, newCar);
        registerLocalCar(newCar);
      }

      setShowNewForm(false);
      setSaveMessage(`บันทึกข้อมูลรถ ${cleanClubId} เรียบร้อยแล้ว`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `cars/${cleanClubId}`);
      setSaveError(getFriendlyFirestoreError(err));
    } finally {
      setSavingCar(false);
    }
  };

  const handleLoadOwnedCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleaned = normalizeClubId(lookupId);
    if (!cleaned) return;
    setLookupError(null);
    const owned = await refreshMyCars(cleaned);
    if (!owned.some((c) => c.clubId === cleaned)) {
      setLookupError(`ไม่พบรถรหัส ${cleaned} ที่เป็นของบัญชีนี้`);
    } else {
      setLookupId('');
      setShowNewForm(false);
    }
  };

  const handleToggleField = async (
    field: 'status' | 'allowAlerts' | 'allowChats',
    value: CarStatus | boolean,
  ) => {
    if (!user || !activeCar) return;
    setSaveError(null);
    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId), { [field]: value });
      registerLocalCar({ ...activeCar, [field]: value });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cars/${activeCar.clubId}`);
      setSaveError(getFriendlyFirestoreError(err));
    }
  };

  const persistParkingMeta = async (patch: {
    parkingNote?: string;
    parkingSpot?: string;
    showParkingSpot?: boolean;
  }) => {
    if (!activeCar) return;
    setSavingParking(true);
    setParkingNotice(null);
    setParkingError(null);

    const nextMeta = {
      parkingNote: sanitizeText(
        patch.parkingNote !== undefined ? patch.parkingNote : parkingNoteDraft,
        60,
      ),
      parkingSpot: sanitizeText(
        patch.parkingSpot !== undefined ? patch.parkingSpot : parkingSpotDraft,
        80,
      ),
      showParkingSpot:
        patch.showParkingSpot !== undefined ? patch.showParkingSpot : showParkingSpotDraft,
    };

    const piiWarning =
      detectSensitiveInfo(nextMeta.parkingNote) ||
      (nextMeta.showParkingSpot ? detectSensitiveInfo(nextMeta.parkingSpot) : null);
    if (piiWarning) {
      setParkingError(piiWarning);
      setSavingParking(false);
      return;
    }

    saveLocalParkingMeta(activeCar.clubId, nextMeta);
    registerLocalCar({
      ...activeCar,
      parkingNote: nextMeta.parkingNote,
      parkingSpot: nextMeta.parkingSpot,
      showParkingSpot: nextMeta.showParkingSpot,
    });

    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId), {
        parkingNote: nextMeta.parkingNote,
        parkingSpot: nextMeta.parkingSpot,
        showParkingSpot: nextMeta.showParkingSpot,
      });
      setParkingNotice('บันทึกสถานะและจุดจอดรถเรียบร้อยแล้ว');
    } catch (err) {
      const code = extractFirestoreCode(err);
      if (code === 'permission-denied') {
        setParkingNotice('บันทึกไว้ในเครื่องนี้แล้ว (Rules ปัจจุบันจำกัดฟิลด์เพิ่มเติมบน Cloud)');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `cars/${activeCar.clubId}`);
        setParkingNotice('บันทึกไว้ในเครื่องนี้แล้ว');
      }
    } finally {
      setSavingParking(false);
    }
  };

  const isStealthDndActive = Boolean(activeCar && !activeCar.allowAlerts && !activeCar.allowChats);

  const handleToggleStealthDnd = async () => {
    if (!user || !activeCar) return;
    const enableDnd = !isStealthDndActive;
    setTogglingDnd(true);
    setSaveError(null);
    setParkingNotice(null);

    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId), {
        allowAlerts: !enableDnd,
        allowChats: !enableDnd,
      });

      const updatedCar: CarRecord = {
        ...activeCar,
        allowAlerts: !enableDnd,
        allowChats: !enableDnd,
        ...(enableDnd ? { parkingNote: '', showParkingSpot: false } : {}),
      };
      registerLocalCar(updatedCar);

      if (enableDnd) {
        setParkingNoteDraft('');
        setShowParkingSpotDraft(false);
        await persistParkingMeta({ parkingNote: '', showParkingSpot: false });
        setParkingNotice('เปิดโหมด Stealth/Do Not Disturb แล้ว: ปิดรับแจ้งเตือน แชท และซ่อนจุดจอดทั้งหมดทันที');
      } else {
        setParkingNotice('ปิดโหมด Stealth/Do Not Disturb แล้ว: กลับมาเปิดรับแจ้งเตือนและแชทตามปกติ');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cars/${activeCar.clubId}`);
      setSaveError(getFriendlyFirestoreError(err));
    } finally {
      setTogglingDnd(false);
    }
  };

  const handleDeleteCurrentCar = async () => {
    if (!user || !activeCar) return;
    setDeletingCar(true);
    setSaveError(null);
    try {
      await deleteDoc(doc(db, 'cars', activeCar.clubId));
      saveLocalParkingMeta(activeCar.clubId, {});
      removeLocalCar(activeCar.clubId);
      setConfirmDeleteCar(false);
      setSaveMessage(`ลบข้อมูลรถ ${activeCar.clubId} เรียบร้อยแล้ว`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cars/${activeCar.clubId}`);
      setSaveError(getFriendlyFirestoreError(err));
    } finally {
      setDeletingCar(false);
    }
  };

  const handleSaveAutoReply = async () => {
    if (!user || !activeCar) return;
    const trimmed = autoReplyDraft.trim() || DEFAULT_AUTO_REPLY;
    setSavingReply(true);
    setReplySaved(false);
    setSaveError(null);
    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId), { autoReply: trimmed });
      registerLocalCar({ ...activeCar, autoReply: trimmed });
      setAutoReplyDraft(trimmed);
      setReplySaved(true);
      window.setTimeout(() => setReplySaved(false), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cars/${activeCar.clubId}`);
      setSaveError(getFriendlyFirestoreError(err));
    } finally {
      setSavingReply(false);
    }
  };

  const handleMarkAlertRead = async (alertId: string) => {
    if (!activeCar) return;
    try {
      await updateDoc(doc(db, 'cars', activeCar.clubId, 'alerts', alertId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cars/${activeCar.clubId}/alerts/${alertId}`);
      setAlertsError(getFriendlyFirestoreError(err));
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    if (!activeCar) return;
    try {
      await deleteDoc(doc(db, 'cars', activeCar.clubId, 'alerts', alertId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cars/${activeCar.clubId}/alerts/${alertId}`);
      setAlertsError(getFriendlyFirestoreError(err));
    }
  };

  const unreadAlertsCount = alerts.filter((a) => !a.read).length;
  const spottedCount = alerts.filter((a) => isSpottedReason(a.reason)).length;
  const urgentCount = alerts.length - spottedCount;

  return (
    <AppShell>
      {!authReady ? (
        <div className="swiss-card rounded-xl p-12 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
          <p className="mt-4 text-sm text-[#52525B]">กำลังตรวจสอบสถานะบัญชี...</p>
        </div>
      ) : !user ? (
        <div className="space-y-10">
          <div className="swiss-card mx-auto max-w-md rounded-xl p-8 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-[#111111] text-white">
              <Car className="h-7 w-7" />
            </div>
            <h1 className="mt-5 font-display text-2xl font-bold text-[#111111]">จัดการรถของฉัน</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
              เข้าสู่ระบบด้วยบัญชี Google เพื่อลงทะเบียนรหัสสมาชิกคลับ รับแจ้งเตือนด่วน แชทกับเพื่อนร่วมคลับ และสั่งพิมพ์ป้าย QR 8×8 ซม.
            </p>
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="mt-6 inline-flex min-h-[50px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
            >
              {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
            </button>
            {authError && <p className="mt-3 text-xs font-medium text-[#DC2626]">{authError}</p>}
          </div>

          <PricingPlans
            headingId="pricing"
            onSelectPackage={() => {
              void signInWithGoogle();
            }}
          />
        </div>
      ) : (
        <div className="space-y-7">
          {/* Header & Car Switcher */}
          <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium text-[#52525B]">{user.email}</p>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#111111] sm:text-3xl">
                จัดการรถของฉัน
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {myCars.map((car) => {
                const selected = !showNewForm && activeCar?.clubId === car.clubId;
                return (
                  <button
                    key={car.clubId}
                    type="button"
                    onClick={() => {
                      selectActiveClub(car.clubId);
                      setShowNewForm(false);
                      setSaveMessage(null);
                      setSaveError(null);
                    }}
                    className={`h-10 rounded-lg border px-3.5 font-mono text-xs font-bold tracking-wider whitespace-nowrap transition-colors ${
                      selected
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                    }`}
                  >
                    {car.clubId}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  if (myCars.length >= 1 && !hasAnyProCar) {
                    scrollToPricing();
                    return;
                  }
                  setShowNewForm(true);
                  setFormClubId('');
                  setFormClubName('ClubRod Bangkok');
                  setFormNickname('');
                  setSaveError(null);
                  setSaveMessage(null);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-xs font-semibold text-[#111111] whitespace-nowrap transition-colors hover:border-[#111111]"
              >
                {myCars.length >= 1 && !hasAnyProCar ? (
                  <Lock className="h-3.5 w-3.5 text-[#DC2626]" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-[#DC2626]" />
                )}
                เพิ่มรถใหม่
              </button>
            </div>
          </div>

          {activeCar?.suspended && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
              <div>
                <p className="font-bold">รถรหัส {activeCar.clubId} ถูกระงับการใช้งานชั่วคราว</p>
                <p className="mt-0.5 text-xs text-[#991B1B]/90">
                  ผู้ดูแลระบบได้ปิดการแจ้งเตือนและแชทชั่วคราวเนื่องจากพบรายงานความไม่ปลอดภัย
                </p>
              </div>
            </div>
          )}

          {activeCar && (
            <div className="swiss-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-5 py-3.5">
              <div className="flex items-center gap-2.5 text-sm text-[#111111]">
                {isActivePro ? (
                  <Crown className="h-5 w-5 text-[#DC2626]" />
                ) : (
                  <Lock className="h-4 w-4 text-[#52525B]" />
                )}
                <span>
                  แพ็กเกจปัจจุบันของ <strong className="font-mono">{activeCar.clubId}</strong>:{' '}
                  <strong className={isActivePro ? 'text-[#DC2626]' : 'text-[#111111]'}>
                    {isActivePro ? 'Club Pro' : 'Free (ฟรี)'}
                  </strong>
                </span>
              </div>
              {!isActivePro && (
                <button
                  type="button"
                  onClick={scrollToPricing}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                >
                  <Crown className="h-3.5 w-3.5" />
                  อัปเกรดเป็น Club Pro
                </button>
              )}
            </div>
          )}

          {/* Standalone Native Alert & PWA Banner */}
          <div className="swiss-card flex flex-col justify-between gap-3.5 rounded-xl px-5 py-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626]">
                <BellRing className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#111111]">
                  ระบบแจ้งเตือนในตัว QRRod (ไม่ต้องใช้ LINE)
                </p>
                <p className="mt-0.5 text-xs text-[#52525B]">
                  {notifPermission === 'granted'
                    ? 'เปิดรับแจ้งเตือนบนมือถือแล้ว — ส่งเสียง สั่น และเด้งเตือนทันทีเมื่อมีคนสแกนรถหรือทักแชท'
                    : notifPermission === 'denied'
                      ? 'เบราว์เซอร์ปิดกั้นการแจ้งเตือนอยู่ กรุณาเปิดสิทธิ์ในการตั้งค่าไซต์เพื่อรับเตือนแม้สลับแท็บ'
                      : notifPermission === 'unsupported'
                        ? 'ยังใช้ Pop-up และเสียงเตือนภายในเว็บได้ทันที (เบราว์เซอร์นี้ไม่รองรับ Push Notification)'
                        : 'เปิดสิทธิ์รับแจ้งเตือนบนมือถือและเพิ่มไปยังหน้าจอโฮมเพื่อรับเตือนด่วนแบบเรียลไทม์'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void requestNotifPermission()}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-bold text-white whitespace-nowrap transition-colors hover:bg-[#B91C1C]"
                >
                  <Bell className="h-3.5 w-3.5" />
                  เปิดรับแจ้งเตือนบนมือถือ
                </button>
              )}
              <button
                type="button"
                onClick={() => void sendTestAlert()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white px-3.5 text-xs font-semibold text-[#111111] whitespace-nowrap transition-colors hover:bg-[#111111] hover:text-white"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#DC2626]" />
                ทดสอบเสียงและการแจ้งเตือน
              </button>
              <PWAInstallButton compact />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Column */}
            <div className="space-y-6 lg:col-span-7">
              {/* Register / Edit Car Card */}
              <section className="swiss-card rounded-xl p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#111111]">
                    {showNewForm || !activeCar ? 'ลงทะเบียนรถใหม่' : 'แก้ไขข้อมูลรถ'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[#52525B]">กรอกด่วน:</span>
                    <button
                      type="button"
                      onClick={() => applyPreset('CLB-3898')}
                      className="rounded-md border border-[#D4D4D8] bg-[#F7F7F8] px-2 py-1 font-mono font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                    >
                      CLB-3898
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('CLB-1042')}
                      className="rounded-md border border-[#D4D4D8] bg-[#F7F7F8] px-2 py-1 font-mono font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                    >
                      CLB-1042
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('QRR-1024')}
                      className="rounded-md border border-[#D4D4D8] bg-[#F7F7F8] px-2 py-1 font-mono font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                    >
                      QRR-1024
                    </button>
                  </div>
                </div>

                <form onSubmit={(e) => void handleSaveCar(e)} className="mt-5 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="car-club-id" className="block text-xs font-medium text-[#52525B]">
                        รหัสสมาชิกคลับ / QRRod ID
                      </label>
                      <input
                        id="car-club-id"
                        type="text"
                        required
                        disabled={!showNewForm && Boolean(activeCar)}
                        value={formClubId}
                        onChange={(e) => setFormClubId(e.target.value.toUpperCase())}
                        placeholder="CLB-3898"
                        className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 font-mono text-sm font-bold tracking-wider text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none disabled:bg-[#F7F7F8] disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label htmlFor="car-club-name" className="block text-xs font-medium text-[#52525B]">
                        ชื่อคลับ
                      </label>
                      <input
                        id="car-club-name"
                        type="text"
                        required
                        maxLength={60}
                        value={formClubName}
                        onChange={(e) => setFormClubName(e.target.value)}
                        placeholder="ClubRod Bangkok"
                        className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="car-nickname" className="block text-xs font-medium text-[#52525B]">
                      ชื่อเล่นรถ (แสดงแทนชื่อจริงเพื่อความเป็นส่วนตัว)
                    </label>
                    <input
                      id="car-nickname"
                      type="text"
                      required
                      maxLength={50}
                      value={formNickname}
                      onChange={(e) => setFormNickname(e.target.value)}
                      placeholder="เช่น BlackGT-3898"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                    />
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5 text-xs leading-relaxed text-[#111111]">
                    <input
                      type="checkbox"
                      checked={pdpaConsent}
                      onChange={(e) => {
                        setPdpaConsent(e.target.checked);
                        if (e.target.checked && saveError) setSaveError(null);
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#DC2626]"
                    />
                    <span>
                      ยินยอมให้แสดงเฉพาะชื่อคลับ รหัสสมาชิก และชื่อเล่นรถบนหน้าสแกนสาธารณะ (ไม่เปิดเผยชื่อจริง เบอร์โทร หรือเลขทะเบียน)
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingCar || !pdpaConsent}
                      className="inline-flex h-11 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#71717A]"
                    >
                      {savingCar ? 'กำลังบันทึก...' : 'บันทึกข้อมูลรถ'}
                    </button>
                    {activeCar && !showNewForm && (
                      <Link
                        to={`/${activeCar.clubId}`}
                        className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white px-4 text-xs font-semibold text-[#111111] transition-colors hover:border-[#111111]"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[#DC2626]" />
                        ดูหน้าสแกนรถ
                      </Link>
                    )}
                  </div>

                  {saveMessage && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {saveMessage}
                    </p>
                  )}
                  {saveError && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {saveError}
                    </p>
                  )}
                </form>

                <form
                  onSubmit={(e) => void handleLoadOwnedCar(e)}
                  className="mt-5 flex flex-col gap-2 border-t border-[#E5E7EB] pt-4 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    value={lookupId}
                    onChange={(e) => {
                      setLookupId(e.target.value.toUpperCase());
                      setLookupError(null);
                    }}
                    placeholder="ดึงรถเดิมจากอุปกรณ์อื่น (ใส่ Club ID)"
                    className="h-10 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-3 font-mono text-xs text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loadingCars}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-xs font-semibold text-[#111111] whitespace-nowrap transition-colors hover:border-[#111111]"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#DC2626]" />
                    โหลดรถเดิม
                  </button>
                </form>
                {lookupError && <p className="mt-2 text-xs font-medium text-[#DC2626]">{lookupError}</p>}
              </section>

              {/* Smart Parking Status & Switches + Auto-Reply */}
              {activeCar && (
                <section className="swiss-card space-y-5 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#111111]">
                      สถานะรถและการรับแจ้งเตือน ({activeCar.clubId})
                    </h2>
                    <span className="text-xs text-[#52525B]">
                      {activeCar.status === 'driving' ? 'ล็อกแชทอัตโนมัติทำงานอยู่' : 'พร้อมรับข้อความ'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleField('status', 'parked')}
                      className={`min-h-[42px] rounded-md text-sm font-semibold transition-colors ${
                        activeCar.status === 'parked'
                          ? 'bg-[#111111] text-white'
                          : 'text-[#52525B] hover:text-[#111111]'
                      }`}
                    >
                      จอดอยู่
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleField('status', 'driving')}
                      className={`min-h-[42px] rounded-md text-sm font-semibold transition-colors ${
                        activeCar.status === 'driving'
                          ? 'bg-[#DC2626] text-white'
                          : 'text-[#52525B] hover:text-[#111111]'
                      }`}
                    >
                      กำลังขับรถ
                    </button>
                  </div>

                  <div className="space-y-2.5 border-t border-[#E5E7EB] pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#111111]">
                        ข้อความสถานะด่วนบนหน้าสแกน (Smart Parking Status)
                      </p>
                      {parkingNoteDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setParkingNoteDraft('');
                            void persistParkingMeta({ parkingNote: '' });
                          }}
                          className="text-xs font-medium text-[#52525B] hover:text-[#111111]"
                        >
                          ล้างข้อความ
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {SMART_PARKING_PRESETS.map((preset) => {
                        const selected = parkingNoteDraft === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={savingParking}
                            onClick={() => {
                              setParkingNoteDraft(preset);
                              void persistParkingMeta({ parkingNote: preset });
                            }}
                            className={`min-h-[38px] rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                              selected
                                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                      <input
                        type="text"
                        maxLength={60}
                        value={parkingNoteDraft}
                        onChange={(e) => setParkingNoteDraft(e.target.value)}
                        placeholder="หรือพิมพ์สถานะสั้นๆ เอง เช่น รอแฟนหน้าห้าง"
                        className="h-10 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-xs text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingParking}
                        onClick={() => void persistParkingMeta({ parkingNote: parkingNoteDraft.trim() })}
                        className="inline-flex h-10 items-center justify-center rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] whitespace-nowrap hover:bg-[#111111] hover:text-white"
                      >
                        ตั้งสถานะ
                      </button>
                    </div>

                    {isHighRiskParkingNote(parkingNoteDraft) && (
                      <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          คำแนะนำกันโจรกรรม: การแจ้งสาธารณะว่าไม่อยู่รถนานๆ อาจเพิ่มความเสี่ยง แนะนำให้หลีกเลี่ยงในลานจอดเปลี่ยว
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="divide-y divide-[#E5E7EB] border-t border-[#E5E7EB]">
                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-semibold text-[#111111]">รับแจ้งเตือนด่วน</p>
                        <p className="text-xs text-[#52525B]">ให้บุคคลทั่วไปสแกนและส่งแจ้งเตือนจอดขวาง/ลืมปิดไฟได้</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeCar.allowAlerts}
                        onClick={() => void handleToggleField('allowAlerts', !activeCar.allowAlerts)}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                          activeCar.allowAlerts ? 'bg-[#DC2626]' : 'bg-[#D4D4D8]'
                        }`}
                      >
                        <span
                          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                            activeCar.allowAlerts ? 'left-6' : 'left-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-semibold text-[#111111]">เปิดรับแชทเพื่อนร่วมคลับ</p>
                        <p className="text-xs text-[#52525B]">อนุญาตให้สมาชิกที่มีรหัสคลับเปิดห้องแชทตรง</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeCar.allowChats}
                        onClick={() => void handleToggleField('allowChats', !activeCar.allowChats)}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                          activeCar.allowChats ? 'bg-[#DC2626]' : 'bg-[#D4D4D8]'
                        }`}
                      >
                        <span
                          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                            activeCar.allowChats ? 'left-6' : 'left-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[#E5E7EB] pt-4">
                    <label htmlFor="auto-reply-input" className="block text-sm font-semibold text-[#111111]">
                      ข้อความตอบกลับอัตโนมัติขณะขับรถ (Auto-Reply)
                    </label>
                    <p className="mt-1 text-xs text-[#52525B]">
                      จะถูกส่งเมื่อคุณกดปุ่มตอบกลับอัตโนมัติบนหน้าจอล็อก Drive-Safe Guard
                    </p>
                    <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="auto-reply-input"
                        type="text"
                        maxLength={200}
                        value={autoReplyDraft}
                        onChange={(e) => setAutoReplyDraft(e.target.value)}
                        className="h-11 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingReply}
                        onClick={() => void handleSaveAutoReply()}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-[#111111] bg-white px-5 text-sm font-semibold text-[#111111] whitespace-nowrap transition-colors hover:bg-[#111111] hover:text-white disabled:opacity-60"
                      >
                        {savingReply ? 'กำลังบันทึก...' : replySaved ? 'บันทึกแล้ว' : 'บันทึกข้อความ'}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* My Parking Spot Card */}
              {activeCar && (
                <section className="swiss-card space-y-4 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111]">
                        <MapPin className="h-5 w-5 text-[#DC2626]" />
                      </div>
                      <div>
                        <h2 className="flex flex-wrap items-center gap-2 font-display text-base font-bold text-[#111111]">
                          <span>บันทึกจุดจอดรถส่วนตัว (My Parking Spot)</span>
                          {!isActivePro && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                              <Lock className="h-3 w-3" /> PRO
                            </span>
                          )}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#52525B]">
                          จดจำชั้นและเสาที่จอดกันลืม และเลือกได้ว่าจะให้คนที่สแกนรถเห็นหรือไม่
                        </p>
                      </div>
                    </div>
                  </div>

                  {!isActivePro ? (
                    <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 sm:flex-row sm:items-center">
                      <p className="flex items-center gap-2 text-xs text-[#52525B]">
                        <Lock className="h-4 w-4 shrink-0 text-[#DC2626]" />
                        ฟีเจอร์บันทึกจุดจอดส่วนตัวจำกัดสำหรับสมาชิก Club Pro
                      </p>
                      <button
                        type="button"
                        onClick={scrollToPricing}
                        className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#DC2626] px-3.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                      >
                        อัปเกรดเป็น Club Pro
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          maxLength={80}
                          value={parkingSpotDraft}
                          onChange={(e) => setParkingSpotDraft(e.target.value)}
                          placeholder="เช่น ชั้น B2 เสา C4 ใกล้ทางเข้าห้าง"
                          className="h-11 flex-1 rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingParking}
                          onClick={() => void persistParkingMeta({ parkingSpot: parkingSpotDraft.trim() })}
                          className="inline-flex h-11 items-center justify-center rounded-lg bg-[#111111] px-5 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#27272A] disabled:opacity-60"
                        >
                          บันทึกจุดจอด
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-[#E5E7EB] pt-3.5">
                        <div>
                          <p className="text-sm font-semibold text-[#111111]">
                            สถานะจุดจอด: {showParkingSpotDraft ? 'สาธารณะ (ผู้สแกนมองเห็น)' : 'Private (เห็นเฉพาะฉัน)'}
                          </p>
                          <p className="text-xs text-[#52525B]">
                            {showParkingSpotDraft
                              ? 'เปิดให้คนที่สแกน QR มองเห็นตำแหน่งจอดรถได้'
                              : 'ค่าเริ่มต้นซ่อนไว้เฉพาะบัญชีเจ้าของรถเท่านั้น'}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={showParkingSpotDraft}
                          onClick={() => {
                            const next = !showParkingSpotDraft;
                            setShowParkingSpotDraft(next);
                            void persistParkingMeta({ showParkingSpot: next });
                          }}
                          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                            showParkingSpotDraft ? 'bg-[#DC2626]' : 'bg-[#D4D4D8]'
                          }`}
                        >
                          <span
                            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                              showParkingSpotDraft ? 'left-6' : 'left-1'
                            }`}
                          />
                        </button>
                      </div>

                      {parkingError && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {parkingError}
                        </p>
                      )}

                      {parkingNotice && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          {parkingNotice}
                        </p>
                      )}
                    </>
                  )}
                </section>
              )}

              {/* Anti-Theft & Privacy Control Center */}
              {activeCar && (
                <section className="swiss-card space-y-4 rounded-xl p-5 sm:p-6">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111]">
                      <Shield className="h-5 w-5 text-[#111111]" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-[#111111]">
                        ความปลอดภัยและโหมดกันโจรกรรม
                      </h2>
                      <p className="mt-0.5 text-xs text-[#52525B]">
                        จำกัดข้อมูลที่เปิดเผยสู่สาธารณะให้เหลือน้อยที่สุด และจัดการสิทธิ์ข้อมูลของคุณได้ตลอดเวลา
                      </p>
                    </div>
                  </div>

                  {!isActivePro && !isStealthDndActive ? (
                    <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111111]">
                          <Lock className="h-4 w-4 text-[#DC2626]" />
                          โหมดปิดรับการติดต่อชั่วคราว (Stealth)
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B]">
                          ปลดล็อกในแพ็กเกจ Club Pro เพื่อปิดทั้งแจ้งเตือน แชท และจุดจอดในปุ่มเดียว
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={scrollToPricing}
                        className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#DC2626] px-3.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                      >
                        อัปเกรดเป็น Club Pro
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4">
                      <div>
                        <p className="text-sm font-semibold text-[#111111]">
                          โหมดปิดรับการติดต่อชั่วคราว (Stealth/Do Not Disturb)
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525B]">
                          {isStealthDndActive
                            ? 'ปิดรับทั้งแจ้งเตือนด่วนและแชททั้งหมด รวมถึงซ่อนจุดจอดแล้ว'
                            : 'เมื่อเปิดจะปิดรับทั้งแจ้งเตือนด่วนและแชททั้งหมดทันที'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isStealthDndActive}
                        disabled={togglingDnd || savingParking}
                        onClick={() => void handleToggleStealthDnd()}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
                          isStealthDndActive ? 'bg-[#111111]' : 'bg-[#D4D4D8]'
                        }`}
                      >
                        <span
                          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                            isStealthDndActive ? 'left-6' : 'left-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  <div className="border-t border-[#E5E7EB] pt-3">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCar(true)}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                      ลบข้อมูลรถของฉันถาวร
                    </button>
                  </div>
                </section>
              )}

              {/* Recent Quick Alerts & Spotted Inbox */}
              {activeCar && (
                <section className="swiss-card rounded-xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#111111]">
                      <Bell className="h-4 w-4 text-[#DC2626]" />
                      <span>แจ้งเตือน &amp; คำชมล่าสุด</span>
                      {unreadAlertsCount > 0 && (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#DC2626] px-1.5 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                          {unreadAlertsCount}
                        </span>
                      )}
                    </h2>
                    <span className="text-xs text-[#52525B] tabular-nums">
                      ยังไม่อ่าน {unreadAlertsCount} · แจ้งเตือน {urgentCount} · ชมรถ {spottedCount}
                    </span>
                  </div>

                  {alertsError && (
                    <p className="mt-3 text-xs font-medium text-[#DC2626]">{alertsError}</p>
                  )}

                  {alerts.length === 0 ? (
                    <p className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-5 text-center text-xs text-[#52525B]">
                      ยังไม่มีรายการแจ้งเตือนหรือคำชมสำหรับรถ {activeCar.clubId}
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-[#E5E7EB]">
                      {alerts.map((alert) => {
                        const spotted = isSpottedReason(alert.reason);
                        const displayReason = spotted
                          ? stripSpottedPrefix(alert.reason)
                          : alert.reason;
                        return (
                          <div
                            key={alert.id}
                            className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p
                                className={`flex items-center gap-1.5 text-sm font-semibold ${
                                  alert.read
                                    ? 'text-[#71717A]'
                                    : spotted
                                      ? 'text-[#DC2626]'
                                      : 'text-[#111111]'
                                }`}
                              >
                                {spotted && <Heart className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />}
                                <span>{displayReason}</span>
                              </p>
                              <p className="mt-0.5 text-xs text-[#52525B]">
                                {spotted ? 'Spotted · ' : ''}
                                {formatRelativeTime(alert.createdAt)} ·{' '}
                                {alert.read ? 'อ่านแล้ว' : 'ยังไม่เปิดอ่าน'}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {!alert.read && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkAlertRead(alert.id)}
                                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  อ่านแล้ว
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteAlert(alert.id)}
                                aria-label="ลบรายการ"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] transition-colors hover:border-[#DC2626] hover:text-[#DC2626]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Direct Chats List */}
              <section className="swiss-card rounded-xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex flex-wrap items-center gap-2 font-display text-base font-bold text-[#111111]">
                    <MessageSquare className="h-4 w-4 text-[#DC2626]" />
                    <span>ห้องแชทเพื่อนร่วมคลับ</span>
                    {unreadChatsCount > 0 && (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#DC2626] px-1.5 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                        {unreadChatsCount}
                      </span>
                    )}
                    {!isActivePro && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        <Lock className="h-3 w-3" /> PRO
                      </span>
                    )}
                  </h2>
                  <span className="text-xs text-[#52525B] tabular-nums">{chats.length} ห้อง</span>
                </div>

                {!isActivePro ? (
                  <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 sm:flex-row sm:items-center">
                    <p className="flex items-center gap-2 text-xs text-[#52525B]">
                      <Lock className="h-4 w-4 shrink-0 text-[#DC2626]" />
                      แชทตรงพร้อม Drive-Safe Guard และอ่านออกเสียง จำกัดเฉพาะสมาชิก Club Pro
                    </p>
                    <button
                      type="button"
                      onClick={scrollToPricing}
                      className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#DC2626] px-3.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                    >
                      อัปเกรดเป็น Club Pro
                    </button>
                  </div>
                ) : (
                  <>
                    {chatsError && (
                      <p className="mt-3 text-xs font-medium text-[#DC2626]">{chatsError}</p>
                    )}

                    {chats.length === 0 ? (
                      <div className="mt-4 space-y-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-5 text-center">
                        <p className="text-xs text-[#52525B]">
                          ยังไม่มีห้องแชทกับเพื่อนร่วมคลับ ลองสแกนรถสมาชิกคันอื่นเพื่อเริ่มทักทาย
                        </p>
                        {activeCar && (activeCar.clubId === 'CLB-3898' || activeCar.clubId === 'CLB-1042') && (
                          <Link
                            to={`/chat/${makeChatId('CLB-1042', 'CLB-3898')}`}
                            className="inline-flex h-9 items-center rounded-lg border border-[#111111] bg-white px-3 font-mono text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                          >
                            เปิดห้องทดสอบ CLB-1042_CLB-3898
                          </Link>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 divide-y divide-[#E5E7EB]">
                        {chats.map((chat) => {
                          const lastMsg = chat.messages[chat.messages.length - 1];
                          const otherClub =
                            chat.clubIds.find((c) => c !== activeCar?.clubId) || chat.id;
                          const unreadInRoom = unreadChatIds[chat.id] ?? 0;
                          return (
                            <Link
                              key={chat.id}
                              to={`/chat/${chat.id}`}
                              className="-mx-2 flex items-center justify-between gap-4 rounded-lg px-2 py-3.5 transition-colors hover:bg-[#F7F7F8]"
                            >
                              <div className="min-w-0">
                                <p className="flex items-center gap-2 font-mono text-sm font-bold tracking-wider text-[#111111]">
                                  <span>{otherClub}</span>
                                  {unreadInRoom > 0 && (
                                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                                      {unreadInRoom}
                                    </span>
                                  )}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-[#52525B]">
                                  {lastMsg
                                    ? `${lastMsg.senderClubId}: ${lastMsg.text}`
                                    : 'ยังไม่มีข้อความ'}
                                </p>
                              </div>
                              <span className="shrink-0 text-xs font-semibold text-[#DC2626]">เปิดแชท</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* OEM V2X Panels */}
              {activeCar && (
                <>
                  <EvChargingPanel car={activeCar} onUpdated={registerLocalCar} />
                  <RescuePassportPanel car={activeCar} onUpdated={registerLocalCar} />
                </>
              )}
            </div>

            {/* Right Column: QR Label Generator + Dynamic Ephemeral QR */}
            <aside className="lg:col-span-5 space-y-6">
              <div className="swiss-card sticky top-20 space-y-5 rounded-xl p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#DC2626]" />
                  <h2 className="font-display text-base font-bold text-[#111111]">
                    ตัวสร้างป้าย QR Code (8×8 ซม.)
                  </h2>
                </div>

                {activeCar ? (
                  <>
                    <QrLabelGenerator
                      car={activeCar}
                      onStartCheckout={(pkg) => {
                        setResumingOrder(null);
                        setCheckoutPkg(pkg);
                      }}
                      onRequestUpgrade={scrollToPricing}
                    />
                    <DynamicQrWidget
                      clubId={activeCar.clubId}
                      enabled={
                        typeof activeCar.ephemeralEnabled === 'boolean'
                          ? activeCar.ephemeralEnabled
                          : getLocalEphemeralEnabled(activeCar.clubId)
                      }
                      saving={togglingEphemeral}
                      onToggle={(next) => void handleToggleEphemeral(next)}
                    />
                  </>
                ) : (
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-8 text-center">
                    <QrCode className="mx-auto h-10 w-10 text-[#A1A1AA]" />
                    <p className="mt-3 text-sm text-[#52525B]">
                      ลงทะเบียนรถทางด้านซ้ายก่อน เพื่อดูตัวอย่างป้าย QR และเลือกสั่งพิมพ์ป้ายจริงหรือปลดล็อกไฟล์พิมพ์ 300 DPI
                    </p>
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* 3-Tier Pricing & Upgrade Section */}
          <div className="pt-4">
            <PricingPlans
              headingId="pricing"
              isActivePro={isActivePro}
              onSelectPackage={(pkg) => {
                setResumingOrder(null);
                setCheckoutPkg(pkg);
              }}
            />
          </div>

          {/* Latest Order Status Panel */}
          <section className="swiss-card rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#111111]">
                <Receipt className="h-4 w-4 text-[#DC2626]" />
                สถานะบิลสั่งซื้อล่าสุดของคุณ
              </h2>
              <span className="text-xs text-[#52525B] tabular-nums">{myOrders.length} รายการ</span>
            </div>

            {ordersError && <p className="mt-3 text-xs font-medium text-amber-800">{ordersError}</p>}

            {myOrders.length === 0 ? (
              <p className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-5 text-center text-xs text-[#52525B]">
                ยังไม่มีประวัติคำสั่งซื้อ เลือกแพ็กเกจด้านบนเพื่อชำระผ่าน PromptPay QR ได้ทันที
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#E5E7EB]">
                {myOrders.map((ord) => {
                  const statusLabel =
                    ord.status === 'approved'
                      ? 'อนุมัติแล้ว'
                      : ord.status === 'rejected'
                        ? 'ปฏิเสธ'
                        : 'รอตรวจสอบสลิป';
                  const statusColor =
                    ord.status === 'approved'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : ord.status === 'rejected'
                        ? 'border-red-200 bg-[#FEF2F2] text-[#B91C1C]'
                        : 'border-amber-200 bg-amber-50 text-amber-900';
                  return (
                    <div
                      key={ord.id}
                      className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#111111]">
                            {ord.orderId}
                          </span>
                          <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusColor}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-[#111111]">
                          {ord.packageLabel} · <span className="font-mono">{ord.clubId}</span>
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#52525B]">
                          ยอดโอน ฿{formatBaht(ord.uniqueAmount)}
                          {ord.txRef ? ` · Ref: ${ord.txRef}` : ''}
                          {ord.rejectReason ? ` · เหตุผล: ${ord.rejectReason}` : ''}
                        </p>
                      </div>

                      {ord.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setResumingOrder(ord);
                            setCheckoutPkg(ord.packageType);
                          }}
                          className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[#111111] bg-white px-3.5 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                        >
                          {ord.txRef || ord.slipDataUrl ? 'ดู QR / แก้สลิป' : 'เปิด QR ชำระเงิน'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {checkoutPkg && user && (
        <CheckoutModal
          user={user}
          activeCar={activeCar}
          packageType={checkoutPkg}
          existingOrder={resumingOrder}
          onClose={() => {
            setCheckoutPkg(null);
            setResumingOrder(null);
          }}
        />
      )}

      {/* Permanent Delete Car Confirmation Modal */}
      {confirmDeleteCar && activeCar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการลบข้อมูลรถถาวร"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !deletingCar && setConfirmDeleteCar(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#111111]">
                  ยืนยันลบข้อมูลรถของฉันถาวร
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#52525B]">
                  คุณต้องการลบข้อมูลรถรหัส{' '}
                  <span className="font-mono font-bold text-[#111111]">{activeCar.clubId}</span>{' '}
                  ออกจากระบบอย่างถาวรหรือไม่? เมื่อลบแล้วหน้าสแกนสาธารณะของรหัสนี้จะหยุดทำงานทันทีและไม่สามารถกู้คืนได้
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={deletingCar}
                onClick={() => setConfirmDeleteCar(false)}
                className="inline-flex min-h-[46px] items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-4 text-sm font-semibold text-[#111111] hover:border-[#111111] disabled:opacity-60"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deletingCar}
                onClick={() => void handleDeleteCurrentCar()}
                className="inline-flex min-h-[46px] items-center justify-center rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {deletingCar ? 'กำลังลบ...' : 'ยืนยันลบถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
