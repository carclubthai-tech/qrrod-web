import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Download, Share2, X } from 'lucide-react';
import { type CarRecord } from '../types';

interface SpottedShareModalProps {
  car: CarRecord;
  compliment: string;
  onClose: () => void;
}

const CARD_W = 1080;
const CARD_H = 1350;
const DARK_LOGO_SRC = '/brand/qrrod-logo-dark.png';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  weight: string,
  family: string,
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

export function SpottedShareModal({ car, compliment, onClose }: SpottedShareModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const renderCard = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = CARD_W;
      canvas.height = CARD_H;

      if (document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // continue with fallback fonts
        }
      }
      if (cancelled) return;

      // Crisp Matte Charcoal Editorial Card
      ctx.fillStyle = '#111111';
      ctx.fillRect(0, 0, CARD_W, CARD_H);

      // Top Racing Red Motorsport Stripe
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(0, 0, CARD_W, 28);

      // Subtle architectural frame
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, 52, 64, CARD_W - 104, CARD_H - 116, 28);
      ctx.stroke();

      const cx = CARD_W / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Dark-mode QRRod logo (red Q + white QRRod)
      const logoImg = await loadImage(DARK_LOGO_SRC);
      if (cancelled) return;
      if (logoImg && logoImg.naturalHeight > 0) {
        const logoH = 48;
        const logoW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * logoH);
        ctx.drawImage(logoImg, cx - logoW / 2, 102, logoW, logoH);
      }

      // Top Club Name
      ctx.font = '600 28px "Chakra Petch", "IBM Plex Sans Thai", sans-serif';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText(car.clubName.toUpperCase(), cx, 188);

      // Main Headline
      const spottedLine = `Spotted @ ${car.clubId}`;
      const spottedSize = fitFont(
        ctx,
        spottedLine,
        CARD_W - 220,
        78,
        44,
        '700',
        '"Chakra Petch", "IBM Plex Sans Thai", sans-serif',
      );
      ctx.font = `700 ${spottedSize}px "Chakra Petch", "IBM Plex Sans Thai", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(spottedLine, cx, 266);

      // Flat Racing Red Rule
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(cx - 72, 336, 144, 6);

      // Crisp QR Box
      const qrSize = 400;
      const qrPad = 28;
      const boxSize = qrSize + qrPad * 2;
      const boxX = (CARD_W - boxSize) / 2;
      const boxY = 394;

      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 20);
      ctx.fill();

      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, `https://qrrod.com/${car.clubId}`, {
        width: qrSize,
        margin: 1,
        errorCorrectionLevel: 'H',
        color: { dark: '#111111', light: '#FFFFFF' },
      });
      if (cancelled) return;
      ctx.drawImage(qrCanvas, boxX + qrPad, boxY + qrPad, qrSize, qrSize);

      // Car nickname
      const nicknameSize = fitFont(
        ctx,
        car.nickname,
        CARD_W - 220,
        52,
        32,
        '700',
        '"Chakra Petch", "IBM Plex Sans Thai", sans-serif',
      );
      ctx.font = `700 ${nicknameSize}px "Chakra Petch", "IBM Plex Sans Thai", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(car.nickname, cx, 932);

      // Selected compliment banner
      if (compliment.trim()) {
        const quote = `“${compliment.trim()}”`;
        const quoteSize = fitFont(
          ctx,
          quote,
          CARD_W - 260,
          44,
          28,
          '600',
          '"IBM Plex Sans Thai", "Chakra Petch", sans-serif',
        );
        ctx.font = `600 ${quoteSize}px "IBM Plex Sans Thai", "Chakra Petch", sans-serif`;
        ctx.fillStyle = '#DC2626';
        drawRoundedRect(ctx, 180, 995, CARD_W - 360, 88, 14);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(quote, cx, 1040);
      }

      // Footer
      ctx.font = '600 30px "Chakra Petch", monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`qrrod.com/${car.clubId}`, cx, 1170);

      ctx.font = '400 24px "IBM Plex Sans Thai", sans-serif';
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText('สแกนเพื่อแจ้งเตือนหรือทักทายเจ้าของรถ · ไม่เปิดเผยเบอร์โทร', cx, 1222);

      setReady(true);
    };

    setReady(false);
    void renderCard();
    return () => {
      cancelled = true;
    };
  }, [car.clubId, car.clubName, car.nickname, compliment]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `Spotted-${car.clubId}.png`;
    link.href = canvas.toDataURL('image/png', 1.0);
    link.click();
    setStatusMessage('บันทึกรูปภาพการ์ดลงเครื่องแล้ว');
    window.setTimeout(() => setStatusMessage(null), 2500);
  };

  const handleShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const shareText = `Spotted @ ${car.clubId} (${car.nickname})${compliment ? ` — ${compliment}` : ''} · https://qrrod.com/${car.clubId}`;

    try {
      if (navigator.share) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png', 1.0),
        );
        if (blob) {
          const file = new File([blob], `Spotted-${car.clubId}.png`, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `Spotted @ ${car.clubId}`,
              text: shareText,
              files: [file],
            });
            setStatusMessage('เปิดหน้าแชร์เรียบร้อยแล้ว');
            return;
          }
        }
        await navigator.share({
          title: `Spotted @ ${car.clubId}`,
          text: shareText,
          url: `https://qrrod.com/${car.clubId}`,
        });
        setStatusMessage('แชร์ข้อความเรียบร้อยแล้ว');
        return;
      }
      handleDownload();
    } catch {
      // User cancelled share sheet or unsupported
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="แชร์การ์ด Spotted"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#111111]">
              แชร์การ์ด Spotted @ {car.clubId}
            </h3>
            <p className="text-xs text-[#52525B]">ขนาด 4:5 พร้อมโพสต์ลง Story / โซเชียลมีเดีย</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] transition-colors hover:border-[#111111] hover:text-[#111111]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="physical-tag mx-auto aspect-[4/5] w-full max-w-[300px] overflow-hidden rounded-xl bg-[#111111]">
          <canvas ref={canvasRef} className="block h-full w-full" />
        </div>

        <p className="mt-3 text-center text-[11px] leading-relaxed text-[#52525B]">
          เพื่อความเป็นส่วนตัว โปรดอย่าถ่ายติดป้ายทะเบียนหรือบุคคลอื่นโดยไม่ได้รับอนุญาต
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!ready}
            onClick={() => void handleShare()}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            แชร์การ์ด
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={handleDownload}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#111111] bg-white px-4 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            บันทึกรูป
          </button>
        </div>

        {statusMessage && (
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            {statusMessage}
          </p>
        )}
      </div>
    </div>
  );
}
