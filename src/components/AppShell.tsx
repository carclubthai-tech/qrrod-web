import { type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAlertCenter } from '../contexts/AlertCenterContext';
import { isPaymentSettingsAdmin } from '../lib/admin';

interface AppShellProps {
  children: ReactNode;
  hideFooter?: boolean;
  compact?: boolean;
}

export function AppShell({ children, hideFooter = false, compact = false }: AppShellProps) {
  const { user, signingIn, signInWithGoogle, signOutUser, activeCar } = useAuth();
  const { totalUnreadCount } = useAlertCenter();
  const location = useLocation();

  const isDashboard = location.pathname === '/dashboard';
  const isHome = location.pathname === '/';
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname === '/admin-portal-qr';
  const isOwnerAdmin = isPaymentSettingsAdmin(user);

  return (
    <div className="min-h-[100svh] flex flex-col bg-[#F7F7F8] text-[#111111]">
      <header className="sticky top-0 z-30 h-16 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          <Link
            to="/"
            aria-label="QRRod หน้าแรก"
            className="inline-flex items-center shrink-0 transition-opacity hover:opacity-80"
          >
            <img
              src="/brand/qrrod-logo-light.png"
              alt="QRRod"
              className="block h-7 w-auto sm:h-8"
              width={117}
              height={32}
            />
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-[#52525B] sm:flex">
            <Link
              to="/"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] ${
                isHome ? 'font-semibold text-[#111111]' : ''
              }`}
            >
              หน้าแรก
            </Link>
            <Link
              to="/CLB-3898"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] ${
                location.pathname === '/CLB-3898' ? 'font-semibold text-[#111111]' : ''
              }`}
            >
              ตัวอย่าง
            </Link>
            <Link
              to="/dashboard"
              className={`relative inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-[#111111] ${
                isDashboard ? 'font-semibold text-[#111111]' : ''
              }`}
            >
              <span>จัดการรถ</span>
              {totalUnreadCount > 0 && (
                <span
                  aria-label={`แจ้งเตือนยังไม่อ่าน ${totalUnreadCount} รายการ`}
                  className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums"
                >
                  {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                </span>
              )}
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <>
                <Link
                  to="/dashboard"
                  className="relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D4D4D8] bg-white px-3.5 font-mono text-xs font-semibold tracking-wider text-[#111111] whitespace-nowrap shrink-0 transition-colors hover:border-[#111111]"
                >
                  <span>{activeCar ? activeCar.clubId : 'แดชบอร์ด'}</span>
                  {totalUnreadCount > 0 && (
                    <span
                      aria-label={`แจ้งเตือนยังไม่อ่าน ${totalUnreadCount} รายการ`}
                      className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums sm:hidden"
                    >
                      {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                    </span>
                  )}
                </Link>
                {isOwnerAdmin && (
                  <Link
                    to="/admin"
                    aria-label="จัดการระบบ (Admin)"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      isAdminRoute
                        ? 'border-[#DC2626] bg-[#DC2626] text-white'
                        : 'border-[#111111] bg-[#111111] text-white hover:border-[#DC2626] hover:bg-[#DC2626]'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">จัดการระบบ (Admin)</span>
                    <span className="sm:hidden">Admin</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  title="ออกจากระบบ"
                  aria-label="ออกจากระบบ"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#52525B] transition-colors hover:border-[#111111] hover:text-[#111111]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="inline-flex h-9 items-center rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] whitespace-nowrap shrink-0 transition-colors hover:bg-[#111111] hover:text-white disabled:opacity-60"
              >
                {signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className={`flex-1 ${compact ? '' : 'mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12'}`}>
        {children}
      </main>

      {!hideFooter && (
        <footer className="mt-auto border-t border-[#111111] bg-[#111111] py-7 text-zinc-300">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs sm:flex-row sm:px-6">
            <div className="flex items-center gap-3">
              <Link to="/" aria-label="QRRod หน้าแรก" className="inline-flex items-center shrink-0">
                <img
                  src="/brand/qrrod-logo-dark.png"
                  alt="QRRod"
                  className="block h-5 w-auto"
                  width={73}
                  height={20}
                />
              </Link>
              <span className="text-zinc-500">· qrrod.com</span>
            </div>
            <div className="flex items-center gap-6">
              <Link to="/" className="transition-colors hover:text-white whitespace-nowrap">
                สแกนรหัสรถ
              </Link>
              <Link to="/dashboard" className="transition-colors hover:text-white whitespace-nowrap">
                จัดการรถของฉัน
              </Link>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
