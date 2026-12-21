import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CheckoutModal } from '../components/CheckoutModal';
import { PricingPlans } from '../components/PricingPlans';
import { useAuth } from '../contexts/AuthContext';
import { isCarPro, type PackageType } from '../types';

export function PricingPage() {
  const { user, activeCar, signingIn, signInWithGoogle, authError } = useAuth();
  const [checkoutPkg, setCheckoutPkg] = useState<PackageType | null>(null);
  const [loginPromptPkg, setLoginPromptPkg] = useState<PackageType | null>(null);

  useEffect(() => {
    document.title = 'แพ็กเกจสมาชิก & สั่งพิมพ์ป้าย — QRRod';
  }, []);

  const handleSelectPackage = (pkg: PackageType) => {
    if (!user) {
      setLoginPromptPkg(pkg);
      return;
    }
    setCheckoutPkg(pkg);
  };

  const handleSignInAndContinue = async () => {
    const signedIn = await signInWithGoogle();
    if (signedIn && loginPromptPkg) {
      setCheckoutPkg(loginPromptPkg);
      setLoginPromptPkg(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <PricingPlans
          isActivePro={isCarPro(activeCar)}
          onSelectPackage={handleSelectPackage}
        />
      </div>

      {/* Login Gate Modal — required before viewing checkout confirmation or creating any order */}
      {loginPromptPkg && !user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="กรุณาเข้าสู่ระบบด้วย Google ก่อนสั่งซื้อ"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setLoginPromptPkg(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
              <Lock className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-[#111111]">
              เข้าสู่ระบบด้วย Google ก่อนดำเนินการสั่งซื้อ
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#52525B]">
              เพื่อความปลอดภัยของข้อมูลการชำระเงิน ระบบจะสร้างคำสั่งซื้อและแสดง PromptPay QR เฉพาะบัญชีที่ยืนยันตัวตนแล้วเท่านั้น
            </p>
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleSignInAndContinue()}
              className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60"
            >
              {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google เพื่อไปต่อ'}
            </button>
            <button
              type="button"
              onClick={() => setLoginPromptPkg(null)}
              className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-lg border border-[#D4D4D8] bg-white text-xs font-semibold text-[#52525B] hover:border-[#111111] hover:text-[#111111]"
            >
              ปิด
            </button>
            {authError && <p className="mt-3 text-xs font-medium text-[#DC2626]">{authError}</p>}
          </div>
        </div>
      )}

      {checkoutPkg && user && (
        <CheckoutModal
          user={user}
          activeCar={activeCar}
          packageType={checkoutPkg}
          onClose={() => setCheckoutPkg(null)}
        />
      )}
    </AppShell>
  );
}
