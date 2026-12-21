import QRCode from 'qrcode';
import { type LabelFrameStyle } from '../types';

export const QR_LABEL_SIZE = 945; // 8x8 cm at 300 DPI (8 / 2.54 * 300 = 944.88 -> 945 px)
export const QR_PREVIEW_SIZE = 360; // Low-res preview only for unpaid users

const DARK_LOGO_SRC = '/brand/qrrod-logo-dark.png';

export interface LabelCarInput {
  clubId: string;
  clubName: string;
  nickname: string;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitFontText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  initialSize: number,
  minSize: number,
  weight: string,
  family: string,
): number {
  let size = initialSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  return minSize;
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

export async function renderQrLabelCanvas(
  canvas: HTMLCanvasElement,
  car: LabelCarInput,
  style: LabelFrameStyle = 'standard',
): Promise<boolean> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  canvas.width = QR_LABEL_SIZE;
  canvas.height = QR_LABEL_SIZE;

  const cleanClubId = (car.clubId || 'CLB-0000').trim().toUpperCase();
  const labelUrl = `qrrod.com/${cleanClubId}`;
  const fullUrl = `https://${labelUrl}`;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with fallback fonts
    }
  }

  const logoImg = await loadImage(DARK_LOGO_SRC);

  // 1. Matte charcoal background
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, QR_LABEL_SIZE, QR_LABEL_SIZE);

  // Top Racing Red motorsport stripe (exact logo red #C81D1D)
  ctx.fillStyle = '#C81D1D';
  ctx.fillRect(0, 0, QR_LABEL_SIZE, style === 'pro_gold' ? 24 : 16);

  // Clean outer Swiss border
  ctx.strokeStyle = style === 'pro_gold' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = style === 'pro_gold' ? 5 : 3;
  drawRoundedRect(ctx, 32, 44, QR_LABEL_SIZE - 64, QR_LABEL_SIZE - 76, 24);
  ctx.stroke();

  if (style === 'pro_gold') {
    // Minimal red corner ticks for Motorsport Pro edition
    ctx.strokeStyle = '#C81D1D';
    ctx.lineWidth = 6;
    const len = 44;
    const top = 44;
    const bottom = QR_LABEL_SIZE - 32;
    const left = 32;
    const right = QR_LABEL_SIZE - 32;
    ctx.beginPath();
    ctx.moveTo(left + len, top);
    ctx.lineTo(left, top);
    ctx.lineTo(left, top + len);
    ctx.moveTo(right - len, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, top + len);
    ctx.moveTo(left + len, bottom);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left, bottom - len);
    ctx.moveTo(right - len, bottom);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right, bottom - len);
    ctx.stroke();
  }

  const centerX = QR_LABEL_SIZE / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 2. Crisp QRRod Brand Logo (red Q + white QRRod) centered at top inside frame
  if (logoImg && logoImg.naturalWidth > 0) {
    const logoH = 44;
    const logoW = (logoImg.naturalWidth / logoImg.naturalHeight) * logoH;
    if (style === 'pro_gold') {
      // Balance logo left + PRO pill right cleanly at top row
      ctx.drawImage(logoImg, 68, 72, logoW, logoH);
      ctx.fillStyle = '#C81D1D';
      drawRoundedRect(ctx, QR_LABEL_SIZE - 262, 77, 194, 34, 6);
      ctx.fill();
      ctx.font = '700 17px "Chakra Petch", "IBM Plex Sans Thai", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('CLUB PRO EDITION', QR_LABEL_SIZE - 165, 95);
    } else {
      ctx.drawImage(logoImg, centerX - logoW / 2, 70, logoW, logoH);
    }
  } else if (style === 'pro_gold') {
    ctx.fillStyle = '#C81D1D';
    drawRoundedRect(ctx, centerX - 110, 74, 220, 32, 6);
    ctx.fill();
    ctx.font = '700 17px "Chakra Petch", "IBM Plex Sans Thai", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('CLUB PRO EDITION', centerX, 91);
  }

  // 3. Club Name
  const clubName = (car.clubName || 'CLUBROD MEMBER').trim().toUpperCase();
  const clubNameSize = fitFontText(
    ctx,
    clubName,
    QR_LABEL_SIZE - 160,
    28,
    18,
    '600',
    '"IBM Plex Sans Thai", "Chakra Petch", sans-serif',
  );
  ctx.font = `600 ${clubNameSize}px "IBM Plex Sans Thai", "Chakra Petch", sans-serif`;
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText(clubName, centerX, 146);

  // 4. Club ID
  const clubIdSize = fitFontText(
    ctx,
    cleanClubId,
    QR_LABEL_SIZE - 160,
    74,
    42,
    '700',
    '"Chakra Petch", "JetBrains Mono", monospace',
  );
  ctx.font = `700 ${clubIdSize}px "Chakra Petch", "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(cleanClubId, centerX, 206);

  // Thin red accent bar
  ctx.fillStyle = '#C81D1D';
  ctx.fillRect(centerX - 60, 250, 120, 4);

  // 5. High-contrast QR box (well clear of logo and footer text)
  const qrSize = 408;
  const qrPad = 22;
  const qrBoxSize = qrSize + qrPad * 2;
  const qrBoxX = (QR_LABEL_SIZE - qrBoxSize) / 2;
  const qrBoxY = 276;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 16);
  ctx.fill();

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, fullUrl, {
    width: qrSize,
    margin: 1,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#111111',
      light: '#FFFFFF',
    },
  });
  ctx.drawImage(qrCanvas, qrBoxX + qrPad, qrBoxY + qrPad, qrSize, qrSize);

  // 6. Car Nickname
  const nickname = (car.nickname || 'MEMBER CAR').trim();
  const nicknameSize = fitFontText(
    ctx,
    nickname,
    QR_LABEL_SIZE - 160,
    36,
    24,
    '700',
    '"IBM Plex Sans Thai", "Chakra Petch", sans-serif',
  );
  ctx.font = `700 ${nicknameSize}px "IBM Plex Sans Thai", "Chakra Petch", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(nickname, centerX, 774);

  // 7. Short permanent scan link
  ctx.font = '600 28px "Chakra Petch", "JetBrains Mono", monospace';
  ctx.fillStyle = '#D4D4D8';
  ctx.fillText(labelUrl, centerX, 826);

  // 8. Tiny scan instruction
  ctx.font = '400 20px "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText('สแกนเพื่อแจ้งเตือนด่วน · ไม่เปิดเผยเบอร์โทร', centerX, 872);

  return true;
}

export async function renderQrLabelPreviewCanvas(
  canvas: HTMLCanvasElement,
  car: LabelCarInput,
): Promise<boolean> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  canvas.width = QR_PREVIEW_SIZE;
  canvas.height = QR_PREVIEW_SIZE;

  const cleanClubId = (car.clubId || 'CLB-0000').trim().toUpperCase();
  const labelUrl = `qrrod.com/${cleanClubId}`;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with fallback fonts
    }
  }

  const logoImg = await loadImage(DARK_LOGO_SRC);
  const cx = QR_PREVIEW_SIZE / 2;

  // 1. Matte charcoal background
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, QR_PREVIEW_SIZE, QR_PREVIEW_SIZE);

  // Top Racing Red stripe
  ctx.fillStyle = '#C81D1D';
  ctx.fillRect(0, 0, QR_PREVIEW_SIZE, 6);

  // Outer frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 12, 16, QR_PREVIEW_SIZE - 24, QR_PREVIEW_SIZE - 28, 10);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Brand Logo
  if (logoImg && logoImg.naturalWidth > 0) {
    const logoH = 17;
    const logoW = (logoImg.naturalWidth / logoImg.naturalHeight) * logoH;
    ctx.drawImage(logoImg, cx - logoW / 2, 26, logoW, logoH);
  }

  // Club Name & ID
  const clubName = (car.clubName || 'CLUBROD MEMBER').trim().toUpperCase();
  ctx.font = '600 10px "IBM Plex Sans Thai", "Chakra Petch", sans-serif';
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText(clubName.slice(0, 28), cx, 55);

  const clubIdSize = fitFontText(
    ctx,
    cleanClubId,
    QR_PREVIEW_SIZE - 60,
    28,
    16,
    '700',
    '"Chakra Petch", "JetBrains Mono", monospace',
  );
  ctx.font = `700 ${clubIdSize}px "Chakra Petch", "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(cleanClubId, cx, 79);

  ctx.fillStyle = '#C81D1D';
  ctx.fillRect(cx - 24, 96, 48, 2);

  // Low-res QR box (intentionally blurred & watermarked to deter screenshots)
  const qrSize = 154;
  const qrPad = 9;
  const qrBoxSize = qrSize + qrPad * 2;
  const qrBoxX = (QR_PREVIEW_SIZE - qrBoxSize) / 2;
  const qrBoxY = 106;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 8);
  ctx.fill();

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, `https://qrrod.com/${cleanClubId}?preview=1`, {
    width: qrSize,
    margin: 1,
    errorCorrectionLevel: 'L',
    color: {
      dark: '#52525B',
      light: '#FFFFFF',
    },
  });

  ctx.save();
  ctx.filter = 'blur(1.4px)';
  ctx.globalAlpha = 0.65;
  ctx.drawImage(qrCanvas, qrBoxX + qrPad, qrBoxY + qrPad, qrSize, qrSize);
  ctx.restore();

  // Footer text
  const nickname = (car.nickname || 'MEMBER CAR').trim();
  ctx.font = '700 14px "IBM Plex Sans Thai", "Chakra Petch", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(nickname.slice(0, 24), cx, 297);

  ctx.font = '600 11px "Chakra Petch", "JetBrains Mono", monospace';
  ctx.fillStyle = '#D4D4D8';
  ctx.fillText(labelUrl, cx, 317);

  ctx.font = '400 8px "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText('สแกนเพื่อแจ้งเตือนด่วน · ไม่เปิดเผยเบอร์โทร', cx, 334);

  // Diagonal anti-piracy watermark overlay directly across QR Code
  ctx.save();
  ctx.translate(cx, qrBoxY + qrBoxSize / 2);
  ctx.rotate(-Math.PI / 6);

  // Dark translucent band behind main watermark for crisp legibility
  ctx.fillStyle = 'rgba(17, 17, 17, 0.84)';
  ctx.fillRect(-260, -19, 520, 38);
  ctx.strokeStyle = 'rgba(220, 38, 38, 0.9)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-260, -19, 520, 38);

  ctx.font = '700 13px "IBM Plex Sans Thai", "Chakra Petch", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('PREVIEW - ชำระเงินเพื่อปลดล็อกไฟล์พิมพ์', 0, 1);

  // Repeating secondary diagonal marks over top & bottom of QR
  ctx.font = '700 10px "Chakra Petch", "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = 'rgba(220, 38, 38, 0.72)';
  ctx.fillText('QRROD PREVIEW · DO NOT PRINT · UNPAID', 0, -56);
  ctx.fillText('QRROD PREVIEW · DO NOT PRINT · UNPAID', 0, 56);
  ctx.fillText('PREVIEW · UNLOCK 945×945 PX', 0, -106);
  ctx.fillText('PREVIEW · UNLOCK 945×945 PX', 0, 106);
  ctx.restore();

  return true;
}

export async function downloadQrLabelPng(
  car: LabelCarInput,
  style: LabelFrameStyle = 'standard',
): Promise<void> {
  const offscreen = document.createElement('canvas');
  await renderQrLabelCanvas(offscreen, car, style);
  const dataUrl = offscreen.toDataURL('image/png', 1.0);
  const safeId = (car.clubId || 'TAG').replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  const link = document.createElement('a');
  link.download = `QR-${safeId}-945x945.png`;
  link.href = dataUrl;
  link.click();
}
