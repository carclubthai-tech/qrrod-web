import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  Lock,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../contexts/AuthContext';
import { isAdminUser, isPaymentSettingsAdmin, PAYMENT_ADMIN_EMAIL } from '../lib/admin';
import {
  db,
  extractFirestoreCode,
  getFriendlyFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { isSafeSlipDataUrl } from '../lib/imageUtils';
import {
  isValidPromptPayId,
  PAYMENT_SETTINGS_COLLECTION,
  PAYMENT_SETTINGS_DOC_ID,
  sanitizePromptPayId,
} from '../lib/promptpay';
import { downloadQrLabelPng } from '../lib/qrLabelCanvas';
import { sanitizeText } from '../lib/security';
import {
  formatBaht,
  formatRelativeTime,
  type OrderRecord,
  type ReportRecord,
} from '../types';

type AdminTab = 'print_queue' | 'download_queue' | 'orders' | 'reports' | 'payment_settings';

function sortByCreatedDesc<T extends { createdAt?: { seconds: number; nanoseconds: number } | number | null }>(
  list: T[],
): T[] {
  return [...list].sort((a, b) => {
    const msA = typeof a.createdAt === 'number' ? a.createdAt : (a.createdAt?.seconds ?? 0) * 1000;
    const msB = typeof b.createdAt === 'number' ? b.createdAt : (b.createdAt?.seconds ?? 0) * 1000;
    return msB - msA;
  });
}

export function AdminPortalPage() {
  const { user, authReady, signingIn, signInWithGoogle, authError } = useAuth();
  const isAdmin = isAdminUser(user);
  const canManagePayment = isPaymentSettingsAdmin(user);

  const [tab, setTab] = useState<AdminTab>('download_queue');
  const [orderFilter, setOrderFilter] = useState<'pending' | 'all'>('pending');
  const [downloadFilter, setDownloadFilter] = useState<'pending' | 'all'>('pending');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [reportsError, setReportsError] = useState<string | null>(null);

  const [promptpayIdInput, setPromptpayIdInput] = useState('');
  const [accountNameInput, setAccountNameInput] = useState('');
  const [paymentUpdatedAt, setPaymentUpdatedAt] = useState<
    { seconds: number; nanoseconds: number } | number | null
  >(null);
  const [loadingPaymentSettings, setLoadingPaymentSettings] = useState(false);
  const [savingPaymentSettings, setSavingPaymentSettings] = useState(false);
  const [paymentSettingsError, setPaymentSettingsError] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<OrderRecord | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('ยอดโอนไม่ตรง หรือไม่พบสลิปในระบบ');

  useEffect(() => {
    document.title = 'Admin Portal — QRRod';
    let robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const created = !robots;
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    const prevContent = robots.content;
    robots.content = 'noindex, nofollow';
    return () => {
      if (created && robots) {
        robots.remove();
      } else if (robots) {
        robots.content = prevContent;
      }
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    const q = query(collection(db, 'orders'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOrdersError(null);
        const rows: OrderRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        setOrders(sortByCreatedDesc(rows));
      },
      (err) => {
        const code = extractFirestoreCode(err);
        if (code === 'permission-denied') {
          setOrdersError('Firestore Rules ปฏิเสธการอ่าน orders — กรุณาอัปเดตสิทธิ์แอดมินบน Firebase Rules');
        } else {
          handleFirestoreError(err, OperationType.LIST, 'orders');
          setOrdersError(getFriendlyFirestoreError(err));
        }
      },
    );
    return unsub;
  }, [authReady, user, isAdmin]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) return;
    const q = query(collection(db, 'reports'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReportsError(null);
        const rows: ReportRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReportRecord, 'id'>),
        }));
        setReports(sortByCreatedDesc(rows));
      },
      (err) => {
        const code = extractFirestoreCode(err);
        if (code === 'permission-denied') {
          setReportsError('Firestore Rules ปฏิเสธการอ่าน reports — กรุณาอัปเดตสิทธิ์แอดมินบน Firebase Rules');
        } else {
          handleFirestoreError(err, OperationType.LIST, 'reports');
          setReportsError(getFriendlyFirestoreError(err));
        }
      },
    );
    return unsub;
  }, [authReady, user, isAdmin]);

  useEffect(() => {
    if (!authReady || !user || !canManagePayment) {
      setPromptpayIdInput('');
      setAccountNameInput('');
      setPaymentUpdatedAt(null);
      return;
    }

    let cancelled = false;
    setLoadingPaymentSettings(true);
    setPaymentSettingsError(null);

    void getDoc(doc(db, PAYMENT_SETTINGS_COLLECTION, PAYMENT_SETTINGS_DOC_ID))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as {
            promptpayId?: unknown;
            accountName?: unknown;
            updatedAt?: { seconds: number; nanoseconds: number } | number | null;
          };
          setPromptpayIdInput(
            typeof data.promptpayId === 'string' ? sanitizePromptPayId(data.promptpayId) : '',
          );
          setAccountNameInput(typeof data.accountName === 'string' ? data.accountName : '');
          setPaymentUpdatedAt(data.updatedAt ?? null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const code = extractFirestoreCode(err);
        if (code === 'permission-denied') {
          setPaymentSettingsError(
            'Firestore Rules ปฏิเสธการอ่าน settings/payment — กรุณาอัปเดตสิทธิ์ให้บัญชีแอดมินบน Firebase Rules',
          );
        } else {
          handleFirestoreError(err, OperationType.GET, 'settings/payment');
          setPaymentSettingsError(getFriendlyFirestoreError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPaymentSettings(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, canManagePayment]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setActionError(null);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManagePayment) return;

    setPaymentSettingsError(null);
    const cleanPromptPayId = sanitizePromptPayId(promptpayIdInput);
    const cleanAccountName = sanitizeText(accountNameInput, 100);

    if (!isValidPromptPayId(cleanPromptPayId)) {
      setPaymentSettingsError(
        'กรุณากรอกหมายเลข PromptPay เป็นตัวเลข 10 หลัก (เบอร์โทร) หรือ 13 หลัก (บัตรประชาชน) เท่านั้น',
      );
      return;
    }

    if (!cleanAccountName) {
      setPaymentSettingsError('กรุณากรอกชื่อบัญชีสำหรับใช้ตรวจสอบภายใน');
      return;
    }

    setSavingPaymentSettings(true);
    try {
      await setDoc(
        doc(db, PAYMENT_SETTINGS_COLLECTION, PAYMENT_SETTINGS_DOC_ID),
        {
          promptpayId: cleanPromptPayId,
          accountName: cleanAccountName,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setPromptpayIdInput(cleanPromptPayId);
      setAccountNameInput(cleanAccountName);
      setPaymentUpdatedAt(Date.now());
      showToast('บันทึกการตั้งค่าการรับเงิน (PromptPay) ลง Firestore เรียบร้อยแล้ว');
    } catch (err) {
      const code = extractFirestoreCode(err);
      if (code === 'permission-denied') {
        setPaymentSettingsError(
          'Firestore Rules ปฏิเสธการบันทึก settings/payment — กรุณาตรวจสอบสิทธิ์ของบัญชีอีเมล ' +
            PAYMENT_ADMIN_EMAIL,
        );
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'settings/payment');
        setPaymentSettingsError(getFriendlyFirestoreError(err));
      }
    } finally {
      setSavingPaymentSettings(false);
    }
  };

  const handleApproveOrder = async (order: OrderRecord) => {
    if (!user) return;
    setBusyId(order.id);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'approved',
        reviewedAt: serverTimestamp(),
        reviewedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });

      const targetClubId = (order.desiredClubId || order.clubId || '').trim().toUpperCase();
      if (targetClubId) {
        const carRef = doc(db, 'cars', targetClubId);
        const carSnap = await getDoc(carRef);
        if (carSnap.exists()) {
          await updateDoc(carRef, {
            plan: 'pro',
            downloadUnlocked: true,
            proPlanType: order.packageType,
            frameStyle: 'pro_gold',
          });
          showToast(
            `อนุมัติ ${order.orderId} และปลดล็อกสิทธิ์ Club Pro + ไฟล์พิมพ์ 945×945 px ให้ ${targetClubId} แล้ว`,
          );
        } else {
          showToast(
            `อนุมัติ ${order.orderId} แล้ว (ยังไม่มีเอกสารรถ ${targetClubId} ในระบบ ลูกค้าสามารถลงทะเบียนหรือส่งพิมพ์ป้ายได้ทันที)`,
          );
        }
      } else {
        showToast(`อนุมัติคำสั่งซื้อ ${order.orderId} แล้ว`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      setActionError(getFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!user || !rejectTarget) return;
    const cleanReason = sanitizeText(rejectReasonInput, 140) || 'ไม่พบยอดโอนที่ตรงกัน';
    setBusyId(rejectTarget.id);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'orders', rejectTarget.id), {
        status: 'rejected',
        rejectReason: cleanReason,
        reviewedAt: serverTimestamp(),
        reviewedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
      showToast(`ปฏิเสธคำสั่งซื้อ ${rejectTarget.orderId} แล้ว`);
      setRejectTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${rejectTarget.id}`);
      setActionError(getFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPrintPng = async (order: OrderRecord) => {
    setBusyId(order.id);
    setActionError(null);
    try {
      await downloadQrLabelPng(
        {
          clubId: order.desiredClubId || order.clubId,
          clubName: order.clubName,
          nickname: order.nickname,
        },
        'pro_gold',
      );
      showToast(`ดาวน์โหลด PNG 945×945 px สำหรับ ${order.desiredClubId || order.clubId} แล้ว`);
    } catch {
      setActionError('ไม่สามารถสร้างไฟล์ PNG ได้ กรุณาลองอีกครั้ง');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePrinted = async (order: OrderRecord) => {
    setBusyId(order.id);
    setActionError(null);
    const nextStatus = order.printStatus === 'printed' ? 'queued' : 'printed';
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        printStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextStatus === 'printed'
          ? `ทำเครื่องหมายพิมพ์ป้าย ${order.orderId} เสร็จแล้ว`
          : `ย้าย ${order.orderId} กลับเข้าคิวพิมพ์แล้ว`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      setActionError(getFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspendCarFromReport = async (report: ReportRecord, suspend: boolean) => {
    if (!user) return;
    setBusyId(report.id);
    setActionError(null);
    try {
      const carRef = doc(db, 'cars', report.reportedClubId);
      const carSnap = await getDoc(carRef);
      if (carSnap.exists()) {
        await updateDoc(carRef, {
          suspended: suspend,
          allowAlerts: !suspend,
          allowChats: !suspend,
        });
      }
      await updateDoc(doc(db, 'reports', report.id), {
        status: suspend ? 'suspended' : 'dismissed',
        reviewedAt: serverTimestamp(),
        reviewedByUid: user.uid,
      });
      showToast(
        suspend
          ? `ระงับรถ/บัญชี ${report.reportedClubId} ชั่วคราวเรียบร้อยแล้ว`
          : `ยกเลิกการระงับ ${report.reportedClubId} เรียบร้อยแล้ว`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${report.id}`);
      setActionError(getFriendlyFirestoreError(err));
    } finally {
      setBusyId(null);
    }
  };

  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const displayedOrders =
    orderFilter === 'pending' ? orders.filter((o) => o.status === 'pending') : orders;
  const physicalQueueOrders = orders.filter(
    (o) => o.packageType === 'tag_random' || o.packageType === 'tag_custom',
  );
  const physicalPendingCount = physicalQueueOrders.filter(
    (o) => o.printStatus !== 'printed',
  ).length;
  const downloadQueueOrders = orders.filter(
    (o) => o.packageType === 'pro_yearly' || o.packageType === 'pro_lifetime',
  );
  const downloadPendingCount = downloadQueueOrders.filter((o) => o.status === 'pending').length;
  const displayedDownloadOrders =
    downloadFilter === 'pending'
      ? downloadQueueOrders.filter((o) => o.status === 'pending')
      : downloadQueueOrders;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;

  return (
    <AppShell>
      {!authReady ? (
        <div className="swiss-card rounded-xl p-12 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
          <p className="mt-4 text-sm text-[#52525B]">กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...</p>
        </div>
      ) : !user ? (
        <div className="swiss-card mx-auto max-w-md rounded-xl p-8 text-center">
          <ShieldAlert className="mx-auto h-11 w-11 text-[#DC2626]" />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#111111]">
            Admin Portal
          </h1>
          <p className="mt-2 text-sm text-[#52525B]">
            พื้นที่เฉพาะผู้ดูแลระบบ กรุณาเข้าสู่ระบบด้วยบัญชีแอดมินที่ได้รับอนุญาต
          </p>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="mt-6 inline-flex min-h-[50px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60"
          >
            {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google'}
          </button>
          {authError && <p className="mt-3 text-xs font-medium text-[#DC2626]">{authError}</p>}
        </div>
      ) : !isAdmin ? (
        <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-8 text-center">
          <Ban className="mx-auto h-11 w-11 text-[#DC2626]" />
          <h1 className="mt-4 font-display text-xl font-bold text-[#111111]">
            ไม่มีสิทธิ์เข้าถึงหน้าผู้ดูแลระบบ
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
            บัญชี <span className="font-mono font-semibold text-[#DC2626]">{user.email}</span> ไม่ได้อยู่ในรายชื่อแอดมินที่ได้รับอนุญาต
          </p>
          <div className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3 text-left text-xs text-[#52525B]">
            <p className="font-semibold text-[#111111]">UID ของบัญชีนี้ (สำหรับตั้งค่า VITE_ADMIN_UIDS / Rules):</p>
            <p className="mt-1 break-all font-mono text-[#111111]">{user.uid}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Admin Header */}
          <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-5 sm:flex-row sm:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider text-[#DC2626]">
                <ShieldCheck className="h-4 w-4" />
                ADMIN PORTAL · PRIVATE
              </span>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#111111] sm:text-3xl">
                ศูนย์ควบคุมแอดมิน QRRod
              </h1>
              <p className="mt-1 text-xs text-[#52525B]">
                เข้าสู่ระบบโดย {user.email} · UID: <span className="font-mono">{user.uid.slice(0, 10)}…</span>
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="swiss-card rounded-lg px-3.5 py-2">
                <p className="font-mono text-lg font-bold text-[#111111] tabular-nums">{physicalPendingCount}</p>
                <p className="text-[10px] font-medium text-[#52525B]">รอพิมพ์ TSC</p>
              </div>
              <div className="swiss-card rounded-lg px-3.5 py-2">
                <p className="font-mono text-lg font-bold text-[#111111] tabular-nums">{downloadPendingCount}</p>
                <p className="text-[10px] font-medium text-[#52525B]">รออนุมัติไฟล์</p>
              </div>
              <div className="rounded-lg border border-red-200 bg-[#FEF2F2] px-3.5 py-2">
                <p className="font-mono text-lg font-bold text-[#DC2626] tabular-nums">{openReportsCount}</p>
                <p className="text-[10px] font-medium text-[#991B1B]">รายงานเปิดอยู่</p>
              </div>
            </div>
          </div>

          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{notice}</span>
            </div>
          )}

          {actionError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Separated Queue Switcher */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('download_queue')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                tab === 'download_queue'
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
              }`}
            >
              <Download className="h-4 w-4" />
              คิวอนุมัติปลดล็อกดาวน์โหลดไฟล์ ({downloadPendingCount})
            </button>

            <button
              type="button"
              onClick={() => setTab('print_queue')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                tab === 'print_queue'
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
              }`}
            >
              <Printer className="h-4 w-4" />
              คิวรอพิมพ์ส่งจริง (TSC TE310) ({physicalPendingCount})
            </button>

            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                tab === 'orders'
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
              }`}
            >
              <Receipt className="h-4 w-4" />
              บิลทั้งหมด ({pendingOrdersCount})
            </button>

            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                tab === 'reports'
                  ? 'border-[#DC2626] bg-[#DC2626] text-white'
                  : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              ความปลอดภัย &amp; รายงาน ({openReportsCount})
            </button>

            {canManagePayment && (
              <button
                type="button"
                onClick={() => setTab('payment_settings')}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors ${
                  tab === 'payment_settings'
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#D4D4D8] bg-white text-[#111111] hover:border-[#111111]'
                }`}
              >
                <CreditCard className="h-4 w-4 text-[#DC2626]" />
                ตั้งค่าการรับเงิน (PromptPay)
              </button>
            )}
          </div>

          {/* TAB 1: Pending Orders & Slip Review */}
          {tab === 'orders' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#111111]">
                  รายการคำสั่งซื้อและสลิปโอนเงิน
                </h2>
                <div className="flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setOrderFilter('pending')}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      orderFilter === 'pending'
                        ? 'bg-[#111111] text-white'
                        : 'text-[#52525B]'
                    }`}
                  >
                    เฉพาะรอตรวจสอบ
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderFilter('all')}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      orderFilter === 'all'
                        ? 'bg-[#111111] text-white'
                        : 'text-[#52525B]'
                    }`}
                  >
                    ทั้งหมด
                  </button>
                </div>
              </div>

              {ordersError && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                  {ordersError}
                </p>
              )}

              {displayedOrders.length === 0 ? (
                <div className="swiss-card rounded-xl p-8 text-center text-sm text-[#52525B]">
                  ไม่มีรายการคำสั่งซื้อในหมวดนี้
                </div>
              ) : (
                <div className="grid gap-4">
                  {displayedOrders.map((ord) => {
                    const hasSafeSlip = isSafeSlipDataUrl(ord.slipDataUrl);
                    const isBusy = busyId === ord.id;
                    return (
                      <article
                        key={ord.id}
                        className="swiss-card rounded-xl p-5 space-y-4"
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[#111111]">
                                {ord.orderId}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                  ord.status === 'approved'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : ord.status === 'rejected'
                                      ? 'border-red-200 bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'border-amber-200 bg-amber-50 text-amber-900'
                                }`}
                              >
                                {ord.status === 'approved'
                                  ? 'อนุมัติแล้ว'
                                  : ord.status === 'rejected'
                                    ? 'ปฏิเสธ'
                                    : 'รอตรวจสอบสลิป'}
                              </span>
                              <span className="text-xs text-[#52525B]">
                                {formatRelativeTime(ord.createdAt)}
                              </span>
                            </div>

                            <p className="text-sm font-semibold text-[#111111]">
                              {ord.packageLabel} — <span className="font-mono text-[#DC2626]">{ord.desiredClubId || ord.clubId}</span> ({ord.nickname})
                            </p>
                            <p className="text-xs text-[#52525B]">
                              คลับ: {ord.clubName} · บัญชี: {ord.userEmail || ord.buyerUid || ord.ownerUid}
                            </p>
                            <p className="font-mono text-xs text-[#111111]">
                              Ref สลิป: {ord.txRef || 'ยังไม่กรอก'}
                            </p>
                            {ord.recipientName && (
                              <p className="text-xs text-[#52525B]">
                                จัดส่ง: {ord.recipientName} · {ord.shippingPhone} · {ord.shippingAddress}
                              </p>
                            )}
                          </div>

                          <div className="text-left sm:text-right shrink-0">
                            <p className="text-[11px] text-[#52525B]">ยอดโอนทศนิยม</p>
                            <p className="font-mono text-2xl font-bold text-[#DC2626] tabular-nums">
                              ฿{formatBaht(ord.uniqueAmount)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E5E7EB] pt-3.5">
                          {hasSafeSlip && ord.slipDataUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewSlipUrl(ord.slipDataUrl || null)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#111111] bg-white px-3.5 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              ดูรูปสลิป
                            </button>
                          )}

                          {ord.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApproveOrder(ord)}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-55"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isBusy ? 'กำลังดำเนินการ...' : 'อนุมัติ (เปิด Pro ทันที)'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectTarget(ord);
                                  setRejectReasonInput('ยอดโอนไม่ตรง หรือไม่พบสลิปในระบบ');
                                }}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 text-xs font-semibold text-[#B91C1C] hover:border-[#DC2626] disabled:opacity-55"
                              >
                                <X className="h-3.5 w-3.5" />
                                ปฏิเสธ
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB: Digital File Download Unlock Queue */}
          {tab === 'download_queue' && (
            <section className="space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#111111]">
                    คิวอนุมัติปลดล็อกดาวน์โหลดไฟล์ (PNG 300 DPI)
                  </h2>
                  <p className="text-xs text-[#52525B]">
                    กดอนุมัติคลิกเดียวเพื่อตั้งค่าสถานะรถเป็น plan: pro และ downloadUnlocked: true ให้ลูกค้าดาวน์โหลดไฟล์ไม่มีลายน้ำทันที
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white p-1 text-xs self-start">
                  <button
                    type="button"
                    onClick={() => setDownloadFilter('pending')}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      downloadFilter === 'pending'
                        ? 'bg-[#111111] text-white'
                        : 'text-[#52525B]'
                    }`}
                  >
                    เฉพาะรออนุมัติ
                  </button>
                  <button
                    type="button"
                    onClick={() => setDownloadFilter('all')}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      downloadFilter === 'all'
                        ? 'bg-[#111111] text-white'
                        : 'text-[#52525B]'
                    }`}
                  >
                    ทั้งหมด
                  </button>
                </div>
              </div>

              {ordersError && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                  {ordersError}
                </p>
              )}

              {displayedDownloadOrders.length === 0 ? (
                <div className="swiss-card rounded-xl p-8 text-center text-sm text-[#52525B]">
                  ไม่มีรายการรออนุมัติปลดล็อกดาวน์โหลดไฟล์ในหมวดนี้
                </div>
              ) : (
                <div className="grid gap-4">
                  {displayedDownloadOrders.map((ord) => {
                    const hasSafeSlip = isSafeSlipDataUrl(ord.slipDataUrl);
                    const isBusy = busyId === ord.id;
                    const targetClubId = ord.desiredClubId || ord.clubId;
                    return (
                      <article key={ord.id} className="swiss-card rounded-xl p-5 space-y-4">
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[#111111]">
                                {ord.orderId}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                  ord.status === 'approved'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : ord.status === 'rejected'
                                      ? 'border-red-200 bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'border-amber-200 bg-amber-50 text-amber-900'
                                }`}
                              >
                                {ord.status === 'approved'
                                  ? 'ปลดล็อกไฟล์แล้ว'
                                  : ord.status === 'rejected'
                                    ? 'ปฏิเสธ'
                                    : 'รออนุมัติไฟล์พิมพ์'}
                              </span>
                              <span className="text-xs text-[#52525B]">
                                {formatRelativeTime(ord.createdAt)}
                              </span>
                            </div>

                            <p className="text-sm font-semibold text-[#111111]">
                              {ord.packageLabel} —{' '}
                              <span className="font-mono text-[#DC2626]">{targetClubId}</span> (
                              {ord.nickname})
                            </p>
                            <p className="text-xs text-[#52525B]">
                              คลับ: {ord.clubName} · บัญชี: {ord.userEmail || ord.buyerUid || ord.ownerUid}
                            </p>
                            <p className="font-mono text-xs text-[#111111]">
                              Ref สลิป: {ord.txRef || 'ยังไม่กรอก'}
                            </p>
                          </div>

                          <div className="text-left sm:text-right shrink-0">
                            <p className="text-[11px] text-[#52525B]">ยอดโอนทศนิยม</p>
                            <p className="font-mono text-2xl font-bold text-[#DC2626] tabular-nums">
                              ฿{formatBaht(ord.uniqueAmount)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E5E7EB] pt-3.5">
                          {hasSafeSlip && ord.slipDataUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewSlipUrl(ord.slipDataUrl || null)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#111111] bg-white px-3.5 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              ดูรูปสลิป
                            </button>
                          )}

                          {ord.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApproveOrder(ord)}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-55"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {isBusy
                                  ? 'กำลังปลดล็อก...'
                                  : 'อนุมัติ & ปลดล็อกไฟล์พิมพ์ทันที'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectTarget(ord);
                                  setRejectReasonInput('ยอดโอนไม่ตรง หรือไม่พบสลิปในระบบ');
                                }}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-[#FEF2F2] px-4 text-xs font-semibold text-[#B91C1C] hover:border-[#DC2626] disabled:opacity-55"
                              >
                                <X className="h-3.5 w-3.5" />
                                ปฏิเสธ
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB: TSC TE310 Physical Print Queue */}
          {tab === 'print_queue' && (
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111111]">
                  คิวรอพิมพ์ส่งจริง (TSC TE310 · 8×8 ซม.)
                </h2>
                <p className="text-xs text-[#52525B]">
                  ตรวจสลิป อนุมัติสิทธิ์ และดาวน์โหลดไฟล์ PNG 945×945 px (300 DPI) เพื่อสั่งพิมพ์ส่งจริงได้ในคลิกเดียว
                </p>
              </div>

              {physicalQueueOrders.length === 0 ? (
                <div className="swiss-card rounded-xl p-8 text-center text-sm text-[#52525B]">
                  ยังไม่มีรายการสั่งพิมพ์ป้ายจริงในคิว
                </div>
              ) : (
                <div className="grid gap-4">
                  {physicalQueueOrders.map((ord) => {
                    const targetClubId = ord.desiredClubId || ord.clubId;
                    const isPrinted = ord.printStatus === 'printed';
                    const isBusy = busyId === ord.id;
                    const hasSafeSlip = isSafeSlipDataUrl(ord.slipDataUrl);
                    return (
                      <article
                        key={ord.id}
                        className="swiss-card flex flex-col justify-between gap-4 rounded-xl p-5 lg:flex-row lg:items-center"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-base font-bold text-[#111111]">
                              {targetClubId}
                            </span>
                            <span className="font-mono text-xs font-bold text-[#DC2626] tabular-nums">
                              ฿{formatBaht(ord.uniqueAmount)}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                ord.status === 'approved'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : ord.status === 'rejected'
                                    ? 'border-red-200 bg-[#FEF2F2] text-[#B91C1C]'
                                    : 'border-amber-200 bg-amber-50 text-amber-900'
                              }`}
                            >
                              ชำระเงิน:{' '}
                              {ord.status === 'approved'
                                ? 'อนุมัติแล้ว'
                                : ord.status === 'rejected'
                                  ? 'ปฏิเสธ'
                                  : 'รอตรวจสลิป'}
                            </span>
                            {isPrinted && (
                              <span className="rounded bg-[#111111] px-2 py-0.5 text-[11px] font-semibold text-white">
                                พิมพ์แล้ว
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-medium text-[#111111]">
                            {ord.clubName} · {ord.nickname} ({ord.packageLabel})
                          </p>
                          <p className="text-xs text-[#52525B]">
                            ผู้รับ: {ord.recipientName || '-'} · {ord.shippingPhone || '-'}
                          </p>
                          <p className="text-xs text-[#52525B]">
                            ที่อยู่: {ord.shippingAddress || '-'}
                          </p>
                          <p className="font-mono text-xs text-[#52525B]">
                            Ref สลิป: {ord.txRef || 'ยังไม่กรอก'}
                          </p>
                        </div>

                        <div className="flex flex-col gap-2 shrink-0 lg:w-72">
                          <div className="flex gap-2">
                            {hasSafeSlip && ord.slipDataUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewSlipUrl(ord.slipDataUrl || null)}
                                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                ดูสลิป
                              </button>
                            )}
                            {ord.status === 'pending' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApproveOrder(ord)}
                                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-55"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                อนุมัติ &amp; ปลดล็อก
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDownloadPrintPng(ord)}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-55"
                          >
                            <Download className="h-4 w-4" />
                            ดาวน์โหลด PNG 945×945 px (300 DPI)
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePrinted(ord)}
                            className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white px-3 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-[#DC2626]" />
                            {isPrinted ? 'ย้ายกลับคิวพิมพ์' : 'ทำเครื่องหมายพิมพ์แล้ว'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Safety & Reports */}
          {tab === 'reports' && (
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111111]">
                  ความปลอดภัย &amp; รายงานผู้ใช้ (Reports)
                </h2>
                <p className="text-xs text-[#52525B]">
                  ตรวจสอบรายการที่สมาชิกกด Report/Block และระงับรถ/บัญชีที่มีพฤติกรรมไม่เหมาะสมได้ทันที
                </p>
              </div>

              {reportsError && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                  {reportsError}
                </p>
              )}

              {reports.length === 0 ? (
                <div className="swiss-card rounded-xl p-8 text-center text-sm text-[#52525B]">
                  ยังไม่มีรายการรายงานความปลอดภัยในระบบ
                </div>
              ) : (
                <div className="grid gap-4">
                  {reports.map((rep) => {
                    const isSuspended = rep.status === 'suspended';
                    const isBusy = busyId === rep.id;
                    return (
                      <article
                        key={rep.id}
                        className="swiss-card flex flex-col justify-between gap-4 rounded-xl p-5 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#DC2626]">
                              เป้าหมาย: {rep.reportedClubId}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                isSuspended
                                  ? 'border-red-200 bg-[#FEF2F2] text-[#B91C1C]'
                                  : rep.status === 'dismissed'
                                    ? 'border-[#E5E7EB] bg-[#F7F7F8] text-[#52525B]'
                                    : 'border-amber-200 bg-amber-50 text-amber-900'
                              }`}
                            >
                              {isSuspended ? 'ระงับแล้ว' : rep.status === 'dismissed' ? 'ปิดเรื่องแล้ว' : 'รอตรวจสอบ'}
                            </span>
                            <span className="text-xs text-[#52525B]">
                              {formatRelativeTime(rep.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#111111]">เหตุผล: {rep.reason}</p>
                          <p className="font-mono text-xs text-[#52525B]">
                            ห้องแชท: {rep.chatId}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 shrink-0">
                          {isSuspended ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSuspendCarFromReport(rep, false)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-55"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              ยกเลิกระงับ
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSuspendCarFromReport(rep, true)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-55"
                            >
                              <Ban className="h-4 w-4" />
                              ระงับรถ/บัญชีชั่วคราว (Suspend)
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB: Payment Settings (strictly restricted to carclubthai@gmail.com) */}
          {tab === 'payment_settings' && canManagePayment && (
            <section className="space-y-4">
              <div className="swiss-card rounded-xl p-6 max-w-2xl space-y-5">
                <div className="border-b border-[#E5E7EB] pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-[#FEF2F2] border border-red-200 px-2 py-0.5 font-mono text-[11px] font-bold text-[#DC2626]">
                      <Lock className="h-3 w-3" />
                      OWNER ONLY
                    </span>
                    <span className="font-mono text-[11px] text-[#52525B]">
                      {PAYMENT_ADMIN_EMAIL}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-lg font-bold text-[#111111]">
                    ตั้งค่าการรับเงิน (PromptPay)
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
                    บันทึกหมายเลข PromptPay ลง Firestore (<span className="font-mono">settings/payment</span>) เพื่อนำไปสร้าง QR Code ชำระเงินอัตโนมัติ โดยไม่เปิดเผยชื่อบัญชีหรือเบอร์โทรต่อผู้ใช้ทั่วไป
                  </p>
                </div>

                {loadingPaymentSettings ? (
                  <div className="flex items-center gap-3 py-6 text-sm text-[#52525B]">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
                    <span>กำลังโหลดข้อมูลการรับเงินเดิมจาก Firestore...</span>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSavePaymentSettings(e)} className="space-y-4">
                    <div>
                      <label
                        htmlFor="admin-promptpay-id"
                        className="block text-xs font-semibold text-[#111111]"
                      >
                        หมายเลข PromptPay (เบอร์โทร 10 หลัก หรือบัตรประชาชน 13 หลัก)
                      </label>
                      <input
                        id="admin-promptpay-id"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        required
                        maxLength={13}
                        value={promptpayIdInput}
                        onChange={(e) => {
                          setPromptpayIdInput(sanitizePromptPayId(e.target.value).slice(0, 13));
                          if (paymentSettingsError) setPaymentSettingsError(null);
                        }}
                        placeholder="เช่น 0812345678 หรือ 1100200300400"
                        className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 font-mono text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-[#52525B]">
                        กรอกตัวเลขล้วนเท่านั้น ({promptpayIdInput.length} หลัก — รองรับ 10 หรือ 13 หลัก)
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-account-name"
                        className="block text-xs font-semibold text-[#111111]"
                      >
                        ชื่อบัญชี (เก็บไว้ตรวจสอบภายในเท่านั้น)
                      </label>
                      <input
                        id="admin-account-name"
                        type="text"
                        autoComplete="off"
                        required
                        maxLength={100}
                        value={accountNameInput}
                        onChange={(e) => {
                          setAccountNameInput(e.target.value);
                          if (paymentSettingsError) setPaymentSettingsError(null);
                        }}
                        placeholder="ชื่อ-นามสกุล หรือชื่อบัญชีสำหรับตรวจสอบภายใน"
                        className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-[#52525B]">
                        เพื่อความเป็นส่วนตัว (PDPA) ชื่อบัญชีนี้จะไม่ถูกนำไปแสดงบนหน้าชำระเงินสาธารณะเด็ดขาด
                      </p>
                    </div>

                    {paymentUpdatedAt && (
                      <p className="text-[11px] text-[#52525B]">
                        อัปเดตล่าสุด: <span className="font-medium text-[#111111]">{formatRelativeTime(paymentUpdatedAt)}</span>
                      </p>
                    )}

                    {paymentSettingsError && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                        <span>{paymentSettingsError}</span>
                      </div>
                    )}

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={savingPaymentSettings}
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-6 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
                      >
                        <Save className="h-4 w-4" />
                        {savingPaymentSettings ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า PromptPay'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Slip Zoom Modal */}
      {previewSlipUrl && isSafeSlipDataUrl(previewSlipUrl) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ดูรูปสลิปโอนเงิน"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setPreviewSlipUrl(null)}
        >
          <div
            className="max-w-lg rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="font-display text-sm font-bold text-[#111111]">หลักฐานการโอนเงิน</span>
              <button
                type="button"
                onClick={() => setPreviewSlipUrl(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewSlipUrl}
              alt="รูปสลิปการโอนเงิน"
              className="max-h-[75svh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}

      {/* Reject Order Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ปฏิเสธคำสั่งซื้อ"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-[#111111]">
              ปฏิเสธคำสั่งซื้อ {rejectTarget.orderId}
            </h3>
            <p className="mt-1 text-xs text-[#52525B]">ระบุเหตุผลให้ลูกค้าทราบเพื่อส่งหลักฐานใหม่</p>
            <input
              type="text"
              maxLength={140}
              value={rejectReasonInput}
              onChange={(e) => setRejectReasonInput(e.target.value)}
              className="mt-4 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-sm text-[#111111] focus:border-[#DC2626] focus:outline-none"
            />
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="inline-flex h-11 items-center justify-center rounded-lg border border-[#D4D4D8] bg-white text-sm font-semibold text-[#111111]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => void handleConfirmReject()}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-[#DC2626] text-sm font-bold text-white hover:bg-[#B91C1C] disabled:opacity-55"
              >
                ยืนยันปฏิเสธ
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
