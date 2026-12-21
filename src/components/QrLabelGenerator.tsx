import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crown, Download, Lock, Package, Printer } from 'lucide-react';
import { StickerSpecNote } from './StickerSpecNote';
import {
  renderQrLabelCanvas,
  renderQrLabelPreviewCanvas,
} from '../lib/qrLabelCanvas';
import {
  isCarPro,
  isDownloadUnlocked,
  type CarRecord,
  type LabelFrameStyle,
  type PackageType,
} from '../types';

interface QrLabelGeneratorProps {
  car: CarRecord;
  onStartCheckout?: (pkg: PackageType) => void;
  onRequestUpgrade?: () => void;
}

/**
 * High-resolution 945×945 px (300 DPI) printable label canvas.
 * Mounted strictly ONLY when car.plan === 'pro' || car.downloadUnlocked === true.
 */
function UnlockedQrLabel({
  car,
  isPro,
  onStartCheckout,
}: {
  car: CarRecord;
  isPro: boolean;
  onStartCheckout?: (pkg: PackageType) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [frameStyle, setFrameStyle] = useState<LabelFrameStyle>(isPro ? 'pro_gold' : 'standard');

  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setReady(false);
      await renderQrLabelCanvas(canvas, car, frameStyle);
      if (!cancelled) setReady(true);
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [car.clubId, car.clubName, car.nickname, frameStyle]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas || !isDownloadUnlocked(car)) return;
    const dataUrl = canvas.toDataURL('image/png', 1.0);
    const safeId = (car.clubId || 'TAG').replace(/[^A-Z0-9-]/gi, '').toUpperCase();
    const link = document.createElement('a');
    link.download = `QR-${safeId}-945x945.png`;
    link.href = dataUrl;
    link.click();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
        <span>ปลดล็อกไฟล์พิมพ์ 300 DPI ไม่มีลายน้ำแล้ว</span>
      </div>

      {/* Frame Style Selector */}
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-1">
        <button
          type="button"
          onClick={() => setFrameStyle('standard')}
          className={`min-h-[38px] rounded-md px-2 text-xs font-semibold transition-colors ${
            frameStyle === 'standard'
              ? 'bg-[#111111] text-white'
              : 'text-[#52525B] hover:text-[#111111]'
          }`}
        >
          กรอบมาตรฐาน
        </button>
        <button
          type="button"
          onClick={() => setFrameStyle('pro_gold')}
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors ${
            frameStyle === 'pro_gold'
              ? 'bg-[#DC2626] text-white'
              : 'text-[#52525B] hover:text-[#111111]'
          }`}
        >
          <Crown className="h-3.5 w-3.5" />
          <span>กรอบ Motorsport Pro</span>
        </button>
      </div>

      <div className="physical-tag mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-xl bg-[#111111]">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-label={`ป้าย QR Code สำหรับพิมพ์ ${car.clubId}`}
        />
      </div>

      <div className="flex flex-col items-center justify-between gap-1 text-xs text-[#52525B] sm:flex-row">
        <span className="font-mono font-medium text-[#111111] tabular-nums">
          8×8 ซม. · 945×945 px (300 DPI)
        </span>
        <span>รองรับเครื่องพิมพ์ TSC TE310</span>
      </div>

      <button
        type="button"
        disabled={!ready}
        onClick={handleDownload}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
      >
        <Download className="h-4 w-4" />
        ดาวน์โหลดไฟล์สำหรับพิมพ์ (945×945 px)
      </button>

      <StickerSpecNote compact />

      {onStartCheckout && (
        <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5">
          <p className="text-xs font-semibold text-[#111111]">
            ต้องการสั่งป้ายสติกเกอร์จริงเคลือบด้าน 8×8 ซม. จัดส่งถึงบ้าน?
          </p>
          <button
            type="button"
            onClick={() => onStartCheckout('tag_random')}
            className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
          >
            <Printer className="h-3.5 w-3.5 text-[#DC2626]" />
            สั่งพิมพ์ป้ายจริงจาก QRRod (199 บาท)
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Low-resolution watermarked preview for unpaid accounts (plan === 'free').
 * High-res 945×945 px canvas and download handlers are never mounted in the DOM.
 */
function LockedPreviewLabel({
  car,
  onStartCheckout,
  onRequestUpgrade,
}: {
  car: CarRecord;
  onStartCheckout?: (pkg: PackageType) => void;
  onRequestUpgrade?: () => void;
}) {
  const previewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    void renderQrLabelPreviewCanvas(canvas, car);
  }, [car.clubId, car.clubName, car.nickname]);

  const triggerCheckout = (pkg: PackageType) => {
    if (onStartCheckout) {
      onStartCheckout(pkg);
    } else if (onRequestUpgrade) {
      onRequestUpgrade();
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="physical-tag relative mx-auto aspect-square w-full max-w-[320px] select-none overflow-hidden rounded-xl bg-[#111111]"
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={previewRef}
          className="pointer-events-none block h-full w-full select-none"
          aria-label={`ตัวอย่างป้ายแบบมีลายน้ำสำหรับรถ ${car.clubId}`}
        />
        {/* Extra non-canvas diagonal lock badge for instant visual clarity */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-center gap-1.5 rounded-md border border-white/20 bg-black/75 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-white backdrop-blur-[1px]">
          <Lock className="h-3 w-3 shrink-0 text-[#DC2626]" />
          <span>PREVIEW · ชำระเงินเพื่อปลดล็อกไฟล์พิมพ์</span>
        </div>
      </div>

      <p className="text-center text-[11px] leading-relaxed text-[#52525B]">
        ภาพด้านบนเป็นตัวอย่างความละเอียดต่ำพร้อมลายน้ำ ปิดกั้นการดาวน์โหลดไฟล์ 945×945 px จนกว่าจะชำระเงินและได้รับการอนุมัติ
      </p>

      {/* 2 Explicit Paid Options */}
      <div className="space-y-3 pt-1">
        {/* Option 1 (Recommended): Physical Printed Sticker */}
        <div className="rounded-xl border-2 border-[#DC2626] bg-[#FEF2F2]/60 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <div>
                <p className="text-[11px] font-bold tracking-wide text-[#DC2626]">
                  ทางเลือกที่ 1 (แนะนำ)
                </p>
                <h3 className="text-sm font-bold leading-snug text-[#111111]">
                  สั่งพิมพ์ป้ายจริงจาก QRRod
                </h3>
                <p className="mt-0.5 text-xs text-[#52525B]">
                  เคลือบด้าน 8×8 ซม. พิมพ์คมชัด จัดส่งถึงบ้าน (พร้อมปลดล็อก Club Pro + ไฟล์พิมพ์)
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => triggerCheckout('tag_random')}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-3 text-xs font-bold text-white transition-colors hover:bg-[#B91C1C]"
            >
              สั่งพิมพ์สุ่มเลข · ฿199
            </button>
            <button
              type="button"
              onClick={() => triggerCheckout('tag_custom')}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#111111] px-3 text-xs font-bold text-white transition-colors hover:bg-[#27272A]"
            >
              เลือกเลขสวยเอง · ฿390
            </button>
          </div>
        </div>

        {/* Option 2: Self-print PNG Unlock */}
        <div className="rounded-xl border border-[#D4D4D8] bg-white p-4">
          <div className="flex items-start gap-2.5">
            <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]" />
            <div>
              <p className="text-[11px] font-bold tracking-wide text-[#52525B]">
                ทางเลือกที่ 2
              </p>
              <h3 className="text-sm font-bold leading-snug text-[#111111]">
                ดาวน์โหลดไฟล์ไปพิมพ์เอง
              </h3>
              <p className="mt-0.5 text-xs text-[#52525B]">
                ไฟล์ PNG 300 DPI (945×945 px) ไม่มีลายน้ำ ปลดล็อกทันทีเมื่อแอดมินอนุมัติยอดโอน
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => triggerCheckout('pro_yearly')}
              className="inline-flex min-h-[42px] w-full items-center justify-center rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
            >
              ปลดล็อกรายปี · ฿149
            </button>
            <button
              type="button"
              onClick={() => triggerCheckout('pro_lifetime')}
              className="inline-flex min-h-[42px] w-full items-center justify-center rounded-lg border border-[#DC2626] bg-white px-3 text-xs font-bold text-[#DC2626] transition-colors hover:bg-[#DC2626] hover:text-white"
            >
              ตลอดชีพ · ฿299
            </button>
          </div>
        </div>
      </div>

      <StickerSpecNote compact />
    </div>
  );
}

export function QrLabelGenerator({
  car,
  onStartCheckout,
  onRequestUpgrade,
}: QrLabelGeneratorProps) {
  const unlocked = isDownloadUnlocked(car);
  const isPro = isCarPro(car);

  if (!unlocked) {
    return (
      <LockedPreviewLabel
        car={car}
        onStartCheckout={onStartCheckout}
        onRequestUpgrade={onRequestUpgrade}
      />
    );
  }

  return (
    <UnlockedQrLabel
      car={car}
      isPro={isPro}
      onStartCheckout={onStartCheckout}
    />
  );
}
