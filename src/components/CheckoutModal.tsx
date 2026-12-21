import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { StickerSpecNote } from './StickerSpecNote';
import {
  db,
  getFriendlyFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { compressSlipImage, isSafeSlipDataUrl } from '../lib/imageUtils';
import {
  buildPromptPayPayload,
  resolveCheckoutPromptPayId,
} from '../lib/promptpay';
import { detectSensitiveInfo, isValidClubId, sanitizeText } from '../lib/security';
import {
  formatBaht,
  generateOrderId,
  generateRandomClubCode,
  generateUniqueDecimalAmount,
  normalizeClubId,
  ORDER_EXPIRY_MINUTES,
  ORDER_EXPIRY_MS,
  PRICING_PACKAGES,
  type CarRecord,
  type OrderRecord,
  type PackageType,
} from '../types';

function resolveOrderExpiresAt(ord: OrderRecord): number {
  if (typeof ord.expiresAt === 'number' && ord.expiresAt > 0) {
    return ord.expiresAt;
  }
  if (typeof ord.createdAt === 'number' && ord.createdAt > 0) {
    return ord.createdAt + ORDER_EXPIRY_MS;
  }
  if (ord.createdAt && typeof ord.createdAt === 'object' && 'seconds' in ord.createdAt) {
    return ord.createdAt.seconds * 1000 + ORDER_EXPIRY_MS;
  }
  return Date.now() + ORDER_EXPIRY_MS;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface CheckoutModalProps {
  user: User;
  activeCar: CarRecord | null;
  packageType: PackageType;
  existingOrder?: OrderRecord | null;
  onClose: () => void;
  onOrderUpdated?: (orderId: string) => void;
}

export function CheckoutModal({
  user,
  activeCar,
  packageType,
  existingOrder,
  onClose,
  onOrderUpdated,
}: CheckoutModalProps) {
  const pkg = PRICING_PACKAGES[existingOrder?.packageType ?? packageType];

  const [order, setOrder] = useState<OrderRecord | null>(existingOrder ?? null);
  const [clubIdInput, setClubIdInput] = useState(
    existingOrder?.clubId || activeCar?.clubId || '',
  );
  const [clubNameInput, setClubNameInput] = useState(
    existingOrder?.clubName || activeCar?.clubName || 'ClubRod Bangkok',
  );
  const [nicknameInput, setNicknameInput] = useState(
    existingOrder?.nickname || activeCar?.nickname || '',
  );
  const [desiredClubId, setDesiredClubId] = useState(existingOrder?.desiredClubId || '');

  const [recipientName, setRecipientName] = useState(existingOrder?.recipientName || '');
  const [shippingPhone, setShippingPhone] = useState(existingOrder?.shippingPhone || '');
  const [shippingAddress, setShippingAddress] = useState(existingOrder?.shippingAddress || '');

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [txRef, setTxRef] = useState(existingOrder?.txRef || '');
  const [slipDataUrl, setSlipDataUrl] = useState(existingOrder?.slipDataUrl || '');
  const [compressingSlip, setCompressingSlip] = useState(false);
  const [submittingSlip, setSubmittingSlip] = useState(false);
  const [slipSuccess, setSlipSuccess] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [promptPayId, setPromptPayId] = useState('');
  const [loadingPromptPay, setLoadingPromptPay] = useState(true);
  const hasConfiguredPromptPay = promptPayId.length >= 9;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    setLoadingPromptPay(true);
    void resolveCheckoutPromptPayId()
      .then((res) => {
        if (!active) return;
        setPromptPayId(res.promptpayId);
      })
      .finally(() => {
        if (active) setLoadingPromptPay(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const expiresAtMs = useMemo(
    () => (order ? resolveOrderExpiresAt(order) : 0),
    [order],
  );
  const remainingMs = order ? Math.max(0, expiresAtMs - nowMs) : 0;
  const isOrderExpired = Boolean(order && order.status === 'pending' && !slipSuccess && remainingMs <= 0);

  useEffect(() => {
    if (!order || order.status !== 'pending' || slipSuccess) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order, slipSuccess]);

  useEffect(() => {
    if (!order || isOrderExpired || !hasConfiguredPromptPay || !qrCanvasRef.current) return;
    const payload = buildPromptPayPayload(promptPayId, order.uniqueAmount);
    void QRCode.toCanvas(qrCanvasRef.current, payload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#111111',
        light: '#FFFFFF',
      },
    });
  }, [order, isOrderExpired, hasConfiguredPromptPay, promptPayId]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!acceptedTerms) {
      setError('กรุณาติ๊กยอมรับเงื่อนไขการให้บริการและนโยบาย PDPA ก่อนสร้างคำสั่งซื้อ');
      return;
    }

    const cleanClubName = sanitizeText(clubNameInput, 60);
    const cleanNickname = sanitizeText(nicknameInput, 50);

    if (!cleanClubName || !cleanNickname) {
      setError('กรุณากรอกชื่อคลับและชื่อเล่นรถให้ครบถ้วน');
      return;
    }

    const piiCheck = detectSensitiveInfo(cleanClubName) || detectSensitiveInfo(cleanNickname);
    if (piiCheck) {
      setError(piiCheck);
      return;
    }

    let resolvedClubId = normalizeClubId(clubIdInput);
    let resolvedDesired = '';

    if (pkg.allowsCustomClubId) {
      resolvedDesired = normalizeClubId(desiredClubId);
      if (!resolvedDesired || !isValidClubId(resolvedDesired)) {
        setError('กรุณาระบุเลขสวยที่ต้องการ (A-Z, 0-9 หรือ - ความยาว 3–20 ตัวอักษร)');
        return;
      }
      resolvedClubId = resolvedDesired;
    } else if (pkg.type === 'tag_random' && !resolvedClubId) {
      resolvedClubId = generateRandomClubCode();
    } else if (!resolvedClubId || !isValidClubId(resolvedClubId)) {
      setError('กรุณาระบุรหัสสมาชิกคลับ (Club ID) ให้ถูกต้อง เช่น CLB-3898');
      return;
    }

    let cleanRecipient = '';
    let cleanPhone = '';
    let cleanAddress = '';

    if (pkg.requiresShipping) {
      cleanRecipient = sanitizeText(recipientName, 80);
      cleanPhone = sanitizeText(shippingPhone, 25).replace(/[^0-9+\-\s]/g, '').trim();
      cleanAddress = sanitizeText(shippingAddress, 240);
      if (!cleanRecipient || cleanPhone.length < 9 || cleanAddress.length < 10) {
        setError('กรุณากรอกชื่อผู้รับ เบอร์โทรติดต่อ และที่อยู่จัดส่งให้ครบถ้วน');
        return;
      }
    }

    setCreatingOrder(true);
    try {
      const orderId = generateOrderId();
      const { uniqueAmount, satang } = generateUniqueDecimalAmount(pkg.price);
      const expiresAt = Date.now() + ORDER_EXPIRY_MS;

      const newOrderPayload = {
        orderId,
        buyerUid: user.uid,
        ownerUid: user.uid,
        userEmail: sanitizeText(user.email || '', 120),
        clubId: resolvedClubId,
        clubName: cleanClubName,
        nickname: cleanNickname,
        packageType: pkg.type,
        packageLabel: pkg.title,
        baseAmount: pkg.price,
        uniqueAmount,
        satang,
        status: 'pending' as const,
        txRef: '',
        slipDataUrl: '',
        printStatus: pkg.requiresShipping ? ('queued' as const) : undefined,
        ...(resolvedDesired ? { desiredClubId: resolvedDesired } : {}),
        ...(pkg.requiresShipping
          ? {
              recipientName: cleanRecipient,
              shippingPhone: cleanPhone,
              shippingAddress: cleanAddress,
            }
          : {}),
        pdpaAccepted: true,
        expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const firestoreData = Object.fromEntries(
        Object.entries(newOrderPayload).filter(([, v]) => v !== undefined),
      );

      await setDoc(doc(db, 'orders', orderId), firestoreData);

      setNowMs(Date.now());
      setOrder({
        id: orderId,
        orderId,
        buyerUid: user.uid,
        ownerUid: user.uid,
        userEmail: newOrderPayload.userEmail,
        clubId: resolvedClubId,
        clubName: cleanClubName,
        nickname: cleanNickname,
        packageType: pkg.type,
        packageLabel: pkg.title,
        baseAmount: pkg.price,
        uniqueAmount,
        satang,
        status: 'pending',
        txRef: '',
        slipDataUrl: '',
        desiredClubId: resolvedDesired || undefined,
        recipientName: cleanRecipient || undefined,
        shippingPhone: cleanPhone || undefined,
        shippingAddress: cleanAddress || undefined,
        pdpaAccepted: true,
        expiresAt,
      });
      onOrderUpdated?.(orderId);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'orders');
      setError(getFriendlyFirestoreError(err));
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleCopyAmount = () => {
    if (!order) return;
    const text = order.uniqueAmount.toFixed(2);
    void navigator.clipboard?.writeText(text);
    setCopiedAmount(true);
    window.setTimeout(() => setCopiedAmount(false), 2000);
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressingSlip(true);
    try {
      const compressed = await compressSlipImage(file);
      setSlipDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปสลิปได้');
    } finally {
      setCompressingSlip(false);
      e.target.value = '';
    }
  };

  const handleSubmitSlip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    if (isOrderExpired) {
      setError('คำสั่งซื้อหมดอายุแล้ว กรุณากดยืนยันรายการใหม่');
      return;
    }
    setError(null);

    const cleanTxRef = sanitizeText(txRef, 80);
    if (!cleanTxRef && !slipDataUrl) {
      setError('กรุณากรอกเลขอ้างอิงสลิป (Transaction Ref) หรือแนบรูปสลิปการโอนเงินอย่างน้อย 1 อย่าง');
      return;
    }

    if (slipDataUrl && !isSafeSlipDataUrl(slipDataUrl)) {
      setError('รูปแบบไฟล์รูปสลิปไม่ถูกต้อง กรุณาอัปโหลดใหม่');
      return;
    }

    setSubmittingSlip(true);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        txRef: cleanTxRef,
        slipDataUrl: slipDataUrl || '',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setOrder((prev) => (prev ? { ...prev, txRef: cleanTxRef, slipDataUrl } : prev));
      setSlipSuccess(true);
      onOrderUpdated?.(order.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      setError(getFriendlyFirestoreError(err));
    } finally {
      setSubmittingSlip(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ชำระเงินแพ็กเกจ QRRod"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-wider text-[#DC2626]">
              {order ? `ORDER ${order.orderId}` : 'ยืนยันคำสั่งซื้อ'}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-[#111111]">
              {pkg.title}
            </h3>
            <p className="text-xs text-[#52525B]">{pkg.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!order ? (
          <form onSubmit={(e) => void handleCreateOrder(e)} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {!pkg.allowsCustomClubId && (
                <div>
                  <label htmlFor="ord-club-id" className="block text-xs font-medium text-[#52525B]">
                    รหัสสมาชิก (Club ID){pkg.type === 'tag_random' ? ' · เว้นว่างเพื่อสุ่มเลข' : ''}
                  </label>
                  <input
                    id="ord-club-id"
                    type="text"
                    value={clubIdInput}
                    onChange={(e) => setClubIdInput(e.target.value.toUpperCase())}
                    placeholder={pkg.type === 'tag_random' ? 'สุ่มให้อัตโนมัติ' : 'CLB-3898'}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 font-mono text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              )}

              {pkg.allowsCustomClubId && (
                <div>
                  <label htmlFor="ord-custom-id" className="block text-xs font-semibold text-[#DC2626]">
                    เลือกเลขสวยที่ต้องการ
                  </label>
                  <input
                    id="ord-custom-id"
                    type="text"
                    required
                    value={desiredClubId}
                    onChange={(e) => setDesiredClubId(e.target.value.toUpperCase())}
                    placeholder="เช่น CLB-8888"
                    className="mt-1 h-10 w-full rounded-lg border border-[#DC2626] bg-white px-3 font-mono text-sm font-bold text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="ord-club-name" className="block text-xs font-medium text-[#52525B]">
                  ชื่อคลับบนป้าย
                </label>
                <input
                  id="ord-club-name"
                  type="text"
                  required
                  maxLength={60}
                  value={clubNameInput}
                  onChange={(e) => setClubNameInput(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ord-nickname" className="block text-xs font-medium text-[#52525B]">
                ชื่อเล่นรถ (แสดงแทนชื่อจริง)
              </label>
              <input
                id="ord-nickname"
                type="text"
                required
                maxLength={50}
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="เช่น BlackGT-3898"
                className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
              />
            </div>

            {pkg.requiresShipping && (
              <div className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4">
                <p className="text-xs font-bold text-[#111111]">
                  ข้อมูลจัดส่งป้ายสติกเกอร์ TSC (เก็บเป็นความลับในคำสั่งซื้อเท่านั้น)
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ord-recipient" className="block text-xs font-medium text-[#52525B]">
                      ชื่อ-นามสกุลผู้รับ
                    </label>
                    <input
                      id="ord-recipient"
                      type="text"
                      required
                      maxLength={80}
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-phone" className="block text-xs font-medium text-[#52525B]">
                      เบอร์โทรสำหรับจัดส่ง
                    </label>
                    <input
                      id="ord-phone"
                      type="tel"
                      required
                      maxLength={20}
                      value={shippingPhone}
                      onChange={(e) => setShippingPhone(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 font-mono text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="ord-address" className="block text-xs font-medium text-[#52525B]">
                    ที่อยู่จัดส่งพร้อมรหัสไปรษณีย์
                  </label>
                  <textarea
                    id="ord-address"
                    required
                    rows={2}
                    maxLength={240}
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5 text-xs leading-relaxed text-[#52525B]">
              <div className="flex items-center gap-1.5 font-bold text-[#111111]">
                <ShieldCheck className="h-4 w-4 text-[#DC2626]" />
                <span>เงื่อนไขการสั่งซื้อและคุ้มครองข้อมูลส่วนบุคคล (PDPA)</span>
              </div>
              <p className="mt-1.5">
                ข้อมูลการชำระเงิน สลิปโอนเงิน และที่อยู่จัดส่งจะเข้าถึงได้เฉพาะบัญชีของคุณและผู้ดูแลระบบเท่านั้น ไม่มีการเผยแพร่บนหน้าสแกนสาธารณะ เมื่อกดยืนยัน ระบบจะสร้างบิลที่มีอายุ {ORDER_EXPIRY_MINUTES} นาทีพร้อมยอดทศนิยมเฉพาะรายการ
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 font-medium text-[#111111]">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (e.target.checked) setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#DC2626]"
                />
                <span>ฉันได้อ่านและยอมรับเงื่อนไขการสั่งซื้อและนโยบาย PDPA</span>
              </label>
            </div>

            <StickerSpecNote compact />

            {error && (
              <p className="flex items-start gap-1.5 text-xs font-medium text-[#DC2626]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={creatingOrder || !acceptedTerms}
              className="inline-flex min-h-[50px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#71717A]"
            >
              {creatingOrder
                ? 'กำลังสร้างคำสั่งซื้อ...'
                : `ยืนยันสร้างคำสั่งซื้อ (แสดง QR ชำระเงิน) · ฿${pkg.price}`}
            </button>
          </form>
        ) : isOrderExpired ? (
          <div className="mt-5 space-y-4 rounded-xl border border-red-200 bg-[#FEF2F2] p-6 text-center">
            <Clock className="mx-auto h-10 w-10 text-[#DC2626]" />
            <div>
              <h4 className="font-display text-lg font-bold text-[#111111]">
                คำสั่งซื้อหมดอายุ กรุณากดยืนยันรายการใหม่
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">
                ระบบซ่อน QR Code ชำระเงินของบิล <span className="font-mono font-semibold text-[#111111]">{order.orderId}</span> อัตโนมัติเมื่อครบ {ORDER_EXPIRY_MINUTES} นาที เพื่อความปลอดภัยของรายการชำระเงิน
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOrder(null);
                setError(null);
                setSlipSuccess(false);
                setTxRef('');
                setSlipDataUrl('');
              }}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C]"
            >
              <RefreshCw className="h-4 w-4" />
              ยืนยันรายการใหม่
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* PromptPay QR Box — strictly shows ONLY QR Code, unique decimal amount, and countdown */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] p-5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-xs font-bold tracking-wider text-[#111111]">
                  สแกน PromptPay QR เพื่อชำระเงิน
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-red-200 bg-[#FEF2F2] px-2 py-0.5 font-mono text-[11px] font-bold text-[#DC2626] tabular-nums">
                  <Clock className="h-3 w-3" />
                  หมดอายุใน {formatCountdown(remainingMs)}
                </span>
              </div>

              {loadingPromptPay ? (
                <div className="mx-auto mt-3 flex h-[220px] w-[220px] flex-col items-center justify-center rounded-lg border border-[#E5E7EB] bg-white p-4 text-xs text-[#52525B]">
                  <div className="mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#DC2626]" />
                  <span>กำลังเตรียม QR ชำระเงิน...</span>
                </div>
              ) : hasConfiguredPromptPay ? (
                <div className="mx-auto mt-3 inline-block rounded-lg border border-[#E5E7EB] bg-white p-2">
                  <canvas
                    ref={qrCanvasRef}
                    className="block h-[220px] w-[220px]"
                    aria-label="PromptPay QR Code เฉพาะคำสั่งซื้อนี้"
                  />
                </div>
              ) : (
                <div className="mx-auto mt-3 flex h-[180px] max-w-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-[#A1A1AA] bg-white p-4 text-xs text-[#52525B]">
                  <AlertTriangle className="mb-2 h-6 w-6 text-[#DC2626]" />
                  <p className="font-semibold text-[#111111]">ยังไม่ได้ตั้งค่า PromptPay สำหรับรับชำระเงิน</p>
                  <p className="mt-1 text-[11px]">
                    กรุณาติดต่อผู้ดูแลระบบเพื่อเปิดใช้งานการรับชำระเงินก่อนโอน
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-col items-center gap-1">
                <p className="text-xs text-[#52525B]">ยอดโอนทศนิยมเฉพาะรายการนี้</p>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-3xl font-bold text-[#DC2626] tabular-nums">
                    ฿{formatBaht(order.uniqueAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAmount}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#111111] bg-white px-2.5 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                  >
                    {copiedAmount ? <Check className="h-3.5 w-3.5 text-[#DC2626]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedAmount ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-[#52525B]">
                  เพื่อความปลอดภัย ระบบไม่แสดงชื่อ-นามสกุลจริงหรือเบอร์โทรศัพท์บนหน้าชำระเงิน
                </p>
              </div>
            </div>

            {slipSuccess ? (
              <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-700" />
                <div>
                  <p className="text-sm font-bold text-emerald-900">ส่งหลักฐานการโอนเงินเรียบร้อยแล้ว</p>
                  <p className="mt-1 text-xs text-emerald-800">
                    สถานะบิล: <strong>รอตรวจสอบสลิป</strong> · แอดมินจะอนุมัติสิทธิ์ให้ทันทีหลังตรวจยอดเงิน
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#111111] text-sm font-bold text-white hover:bg-[#27272A]"
                >
                  กลับไปหน้าแดชบอร์ด
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitSlip(e)} className="space-y-4">
                <div>
                  <label htmlFor="slip-tx-ref" className="block text-xs font-medium text-[#52525B]">
                    เลขอ้างอิงสลิป (Transaction Ref / รหัสอ้างอิงจากแอปธนาคาร)
                  </label>
                  <input
                    id="slip-tx-ref"
                    type="text"
                    maxLength={80}
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    placeholder="เช่น 20261220XXXXXX"
                    className="mt-1 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 font-mono text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <p className="text-xs font-medium text-[#52525B]">
                    อัปโหลดรูปสลิป (ระบบย่อขนาดรูปในเครื่องอัตโนมัติก่อนบันทึก)
                  </p>
                  <label className="mt-1.5 flex min-h-[84px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#A1A1AA] bg-[#F7F7F8] p-3 text-center transition-colors hover:border-[#111111]">
                    <ImagePlus className="h-5 w-5 text-[#DC2626]" />
                    <span className="text-xs font-semibold text-[#111111]">
                      {compressingSlip
                        ? 'กำลังย่อขนาดสลิป...'
                        : slipDataUrl
                          ? 'เปลี่ยนรูปสลิปการโอนเงิน'
                          : 'แตะเพื่อเลือกรูปสลิป (JPG / PNG / WebP)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleSlipFileChange(e)}
                      className="sr-only"
                    />
                  </label>

                  {slipDataUrl && isSafeSlipDataUrl(slipDataUrl) && (
                    <div className="mt-3 overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-2">
                      <img
                        src={slipDataUrl}
                        alt="ตัวอย่างสลิปที่ย่อขนาดแล้ว"
                        className="mx-auto max-h-52 rounded-md object-contain"
                      />
                    </div>
                  )}
                </div>

                {error && (
                  <p className="flex items-start gap-1.5 text-xs font-medium text-[#DC2626]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingSlip || compressingSlip}
                  className="inline-flex min-h-[50px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-55"
                >
                  {submittingSlip ? 'กำลังส่งหลักฐาน...' : 'ยืนยันการแจ้งโอนเงิน'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
