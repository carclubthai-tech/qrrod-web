import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react';
import { getEphemeralTokenState } from '../lib/ephemeral';

interface DynamicQrWidgetProps {
  clubId: string;
  enabled: boolean;
  onToggle: (next: boolean) => void;
  saving?: boolean;
}

export function DynamicQrWidget({ clubId, enabled, onToggle, saving = false }: DynamicQrWidgetProps) {
  const [ephemeral, setEphemeral] = useState(() => getEphemeralTokenState(clubId));
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setEphemeral(getEphemeralTokenState(clubId));
    if (!enabled) return;
    const timer = window.setInterval(() => {
      setEphemeral(getEphemeralTokenState(clubId));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clubId, enabled]);

  useEffect(() => {
    if (!enabled) {
      setQrUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(ephemeral.ephemeralUrl, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: { dark: '#111111', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        // leave empty on error
      });
    return () => {
      active = false;
    };
  }, [enabled, ephemeral.ephemeralUrl]);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(ephemeral.ephemeralUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#111111]">
            <RefreshCw className="h-4 w-4 text-[#DC2626]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#111111]">
              Dynamic Ephemeral Token (สลับรหัสทุก 15 นาที)
            </p>
            <p className="mt-0.5 text-xs text-[#52525B]">
              สำหรับเปิดบนจอมือถือ/หน้าจอรถเพื่อป้องกันคนถ่ายรูป QR ไปสแปม (ไฟล์สติกเกอร์ TSC ยังคงใช้ลิงก์ถาวร)
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          disabled={saving}
          onClick={() => onToggle(!enabled)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
            enabled ? 'bg-[#DC2626]' : 'bg-[#D4D4D8]'
          }`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-all ${
              enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="flex flex-col items-center gap-4 border-t border-[#E5E7EB] pt-4 sm:flex-row">
          <div className="shrink-0 rounded-lg border border-[#E5E7EB] bg-white p-2">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`Dynamic QR Code สำหรับ ${clubId}`}
                className="block h-32 w-32"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-32 w-32 items-center justify-center text-xs text-[#52525B]">
                {clubId}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
            <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#111111] tabular-nums">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>รหัสใหม่ในอีก {ephemeral.formattedCountdown}</span>
            </div>

            <p className="break-all rounded-lg border border-[#D4D4D8] bg-white px-3 py-2 font-mono text-xs text-[#111111]">
              qrrod.com/{clubId}?t={ephemeral.token}
            </p>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#DC2626]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'คัดลอกลิงก์ชั่วคราวแล้ว' : 'คัดลอกลิงก์ชั่วคราว'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
