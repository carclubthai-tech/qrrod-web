import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { ArrowUpRight, Check, Copy, Heart, RefreshCw } from 'lucide-react';
import { getEphemeralTokenState } from '../lib/ephemeral';

interface ClubTagMockupProps {
  clubName?: string;
  clubId?: string;
  nickname?: string;
  scanCount?: number;
}

export function ClubTagMockup({
  clubName = 'CLUBROD BANGKOK',
  clubId = 'CLB-3898',
  nickname = 'BlackGT-3898',
  scanCount = 14,
}: ClubTagMockupProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [dynamicMode, setDynamicMode] = useState(false);
  const [ephemeral, setEphemeral] = useState(() => getEphemeralTokenState(clubId));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!dynamicMode) return;
    setEphemeral(getEphemeralTokenState(clubId));
    const timer = window.setInterval(() => {
      setEphemeral(getEphemeralTokenState(clubId));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [dynamicMode, clubId]);

  const activeUrl = dynamicMode ? ephemeral.ephemeralUrl : `https://qrrod.com/${clubId}`;
  const displayUrl = dynamicMode ? `qrrod.com/${clubId}?t=${ephemeral.token}` : `qrrod.com/${clubId}`;
  const targetRoute = dynamicMode ? `/${clubId}?t=${ephemeral.token}` : `/${clubId}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(activeUrl, {
      width: 360,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#111111',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Fallback container handles empty state cleanly
      });
    return () => {
      active = false;
    };
  }, [activeUrl]);

  const handleCopyTempLink = () => {
    void navigator.clipboard?.writeText(ephemeral.ephemeralUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto w-full max-w-[336px] space-y-3">
      {/* Physical Matte Black Motorsport Tag with Natural Desk Shadow */}
      <Link
        to={targetRoute}
        aria-label={`เปิดตัวอย่างป้าย ${clubId}`}
        className="physical-tag group block overflow-hidden rounded-xl transition-transform duration-200 ease-out hover:-translate-y-0.5"
      >
        {/* Top Flat Racing Red Stripe */}
        <div aria-hidden="true" className="h-1.5 w-full bg-[#DC2626]" />

        <div className="px-6 py-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex w-full items-center justify-between gap-2">
              <img
                src="/brand/qrrod-logo-dark.png"
                alt="QRRod"
                className="block h-5 w-auto shrink-0"
              />
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
            </div>

            <p className="mt-3 truncate font-display text-[11px] font-semibold tracking-[0.14em] text-zinc-400">
              {clubName}
            </p>

            <p className="mt-1 font-mono text-[2.25rem] font-bold leading-none tracking-[0.04em] text-white tabular-nums">
              {clubId}
            </p>

            <div className="my-4 h-[2px] w-10 bg-[#DC2626]" />

            <div className="rounded-lg bg-white p-2.5">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code สำหรับ ${clubId}`}
                  className="block h-44 w-44"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center bg-zinc-100 font-mono text-xs text-zinc-600">
                  {clubId}
                </div>
              )}
            </div>

            <p className="mt-4 font-display text-sm font-bold tracking-wide text-white">
              {nickname}
            </p>
            <p className="mt-0.5 max-w-full truncate font-mono text-[11px] tracking-wide text-zinc-400">
              {displayUrl}
            </p>

            {dynamicMode ? (
              <div className="mt-3.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                <RefreshCw className="h-3 w-3 text-[#DC2626]" />
                <span>รหัสใหม่ในอีก {ephemeral.formattedCountdown}</span>
              </div>
            ) : (
              <div className="mt-3.5 flex items-center gap-2 text-xs text-zinc-200">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#DC2626]" />
                <span>จอดอยู่ · พร้อมรับแจ้งเตือน</span>
              </div>
            )}

            <div className="mt-4 flex w-full items-center justify-center gap-1.5 border-t border-white/15 pt-3 text-[11px] text-zinc-400">
              <Heart className="h-3 w-3 text-[#DC2626]" />
              <span>
                ถูกสแกน/ทักทายแล้ว{' '}
                <strong className="font-mono font-semibold text-white tabular-nums">
                  {scanCount}
                </strong>{' '}
                ครั้ง
              </span>
            </div>
          </div>
        </div>
      </Link>

      {/* Interactive Dynamic Ephemeral Token Control */}
      <div className="swiss-card flex flex-col gap-2 rounded-xl px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#111111]">
              Dynamic Ephemeral Token
            </p>
            <p className="text-[11px] text-[#52525B]">สลับรหัสทุก 15 นาที</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={dynamicMode}
            onClick={() => setDynamicMode((prev) => !prev)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              dynamicMode ? 'bg-[#DC2626]' : 'bg-[#D4D4D8]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
                dynamicMode ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        {dynamicMode && (
          <button
            type="button"
            onClick={handleCopyTempLink}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-[#F7F7F8] px-3 text-[11px] font-semibold text-[#111111] transition-colors hover:border-[#111111]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#DC2626]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'คัดลอกลิงก์ชั่วคราวแล้ว' : 'คัดลอกลิงก์ชั่วคราว (?t=...)'}
          </button>
        )}
      </div>
    </div>
  );
}
