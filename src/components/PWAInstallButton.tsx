import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white font-semibold text-[#111111] whitespace-nowrap transition-colors hover:bg-[#111111] hover:text-white ${
          compact ? 'h-9 px-3 text-xs' : 'h-10 px-4 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 text-[#DC2626]" />
        <span>เพิ่มไปยังหน้าจอโฮม</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white font-semibold text-[#111111] whitespace-nowrap transition-colors hover:border-[#111111] ${
          compact ? 'h-9 px-3 text-xs' : 'h-10 px-4 text-xs'
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 text-[#DC2626]" />
        <span>{isIOS ? 'ติดตั้งลง iPhone' : 'วิธีเพิ่มแอปบนมือถือ'}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="วิธีเพิ่ม QRRod ไปยังหน้าจอโฮม"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="QRRod"
                  className="h-10 w-10 rounded-lg border border-[#E5E7EB]"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-[#111111]">
                    เพิ่ม QRRod ไปยังหน้าจอโฮม
                  </h3>
                  <p className="text-[11px] text-[#52525B]">ใช้งานเหมือนแอปจริง ไม่ต้องโหลดจากสโตร์</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="ปิด"
                onClick={() => setShowIOSGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#52525B]">
              {isIOS ? (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5">
                  <p className="font-bold text-[#111111]">iPhone / iPad (Safari)</p>
                  <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                    <li>
                      แตะปุ่ม <strong className="inline-flex items-center gap-1 text-[#111111]"><Share className="inline h-3.5 w-3.5" /> แชร์ (Share)</strong> ด้านล่างหน้าจอ
                    </li>
                    <li>
                      เลื่อนลงแล้วเลือก <strong className="text-[#111111]">เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                    </li>
                    <li>กด <strong className="text-[#111111]">เพิ่ม (Add)</strong> มุมขวาบน</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5">
                    <p className="font-bold text-[#111111]">Android (Chrome)</p>
                    <p className="mt-1">
                      แตะเมนู ⋮ มุมขวาบน แล้วเลือก <strong>ติดตั้งแอป / เพิ่มลงในหน้าจอหลัก</strong>
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5">
                    <p className="font-bold text-[#111111]">iPhone / iPad (Safari)</p>
                    <p className="mt-1">
                      แตะปุ่ม <strong>แชร์ (Share)</strong> แล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม</strong>
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#111111] text-xs font-bold text-white hover:bg-[#27272A]"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
}
