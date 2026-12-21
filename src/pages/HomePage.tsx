import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Car, ChevronRight, QrCode, ScanLine, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ClubTagMockup } from '../components/ClubTagMockup';
import { makeChatId, normalizeClubId } from '../types';

export function HomePage() {
  const navigate = useNavigate();
  const [clubCode, setClubCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'QRRod.com | ป้าย QR แจ้งเตือนรถไม่เปิดเผยเบอร์โทร & Drive-Safe Guard';
  }, []);

  const handleOpenCar = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeClubId(clubCode);
    if (!cleaned) {
      setError('กรุณากรอกรหัสรถ เช่น QRR-1024 หรือ CLB-3898');
      return;
    }
    setError(null);
    navigate(`/${cleaned}`);
  };

  return (
    <AppShell>
      <div className="space-y-14 py-2 sm:space-y-18 sm:py-6">
        {/* Hero Split: Clean Swiss Motorsport Grid + Physical Matte Black Tag */}
        <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="order-2 text-left lg:order-1 lg:col-span-7">
            <div className="mb-5 h-1 w-10 bg-[#DC2626]" aria-hidden="true" />

            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-[#111111] text-balance sm:text-5xl lg:text-[3.6rem]">
              QRRod ป้ายรถอัจฉริยะ
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-[#52525B] sm:text-[17px]">
              สแกนแจ้งเตือนเจ้าของรถได้ทันที ไม่ต้องแปะเบอร์โทรหน้ารถ พร้อมระบบ Drive-Safe Guard ป้องกันการพิมพ์ขณะขับขี่
            </p>

            {/* Single Flat Racing Red Primary CTA */}
            <div className="mt-8 flex flex-col items-start gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/dashboard"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] active:bg-[#991B1B] whitespace-nowrap"
                >
                  สร้างป้ายของฉัน
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/CLB-3898"
                  className="inline-flex h-12 items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors hover:border-[#111111] whitespace-nowrap"
                >
                  ดูตัวอย่างหน้าสแกน
                </Link>
              </div>
              <p className="text-xs text-[#52525B]">
                รองรับทั้งรถทั่วไป <span className="font-mono font-semibold text-[#111111]">QRR-xxxx</span> และคลับรถ{' '}
                <span className="font-mono font-semibold text-[#111111]">CLB-xxxx</span>
              </p>
            </div>

            {/* Unified Swiss Quick Scan Bar */}
            <form
              onSubmit={handleOpenCar}
              className="mt-8 max-w-md border-t border-[#E5E7EB] pt-6"
              aria-label="ค้นหาและสแกนรหัสรถ"
            >
              <label htmlFor="quick-scan-id" className="block text-xs font-semibold text-[#111111]">
                เปิดหน้าป้ายด้วยรหัสรถ
              </label>
              <div className="scan-bar mt-2 flex h-12 items-center rounded-lg pl-3.5 pr-1">
                <ScanLine aria-hidden="true" className="h-4 w-4 shrink-0 text-[#71717A]" />
                <input
                  id="quick-scan-id"
                  type="text"
                  value={clubCode}
                  onChange={(e) => {
                    setClubCode(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                  placeholder="กรอกรหัสรถ เช่น CLB-3898"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-sm font-semibold tracking-wider text-[#111111] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#71717A] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="เปิดดูป้ายรถ"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#111111] text-white transition-colors hover:bg-[#DC2626]"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              {error && <p className="mt-2 text-xs font-medium text-[#DC2626]">{error}</p>}

              <div className="mt-2.5 flex items-center gap-3 text-xs text-[#52525B]">
                <span>ลองสแกน:</span>
                <Link
                  to="/CLB-3898"
                  className="font-mono font-semibold text-[#111111] underline decoration-[#D4D4D8] underline-offset-4 transition-colors hover:decoration-[#DC2626]"
                >
                  CLB-3898
                </Link>
                <span aria-hidden="true" className="text-[#D4D4D8]">/</span>
                <Link
                  to="/CLB-1042"
                  className="font-mono font-semibold text-[#111111] underline decoration-[#D4D4D8] underline-offset-4 transition-colors hover:decoration-[#DC2626]"
                >
                  CLB-1042
                </Link>
              </div>
            </form>
          </div>

          <div className="order-1 lg:order-2 lg:col-span-5">
            <ClubTagMockup
              clubName="CLUBROD BANGKOK"
              clubId="CLB-3898"
              nickname="BlackGT-3898"
            />
          </div>
        </section>

        {/* Swiss Feature Grid — Crisp White Cards with 1px Borders */}
        <section aria-label="จุดเด่นระบบ" className="border-t border-[#E5E7EB] pt-10">
          <div className="grid gap-4 md:grid-cols-3">
            <Link
              to="/CLB-3898"
              className="swiss-card-hover group flex items-center gap-4 rounded-xl px-5 py-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111] transition-colors group-hover:bg-[#DC2626] group-hover:text-white">
                <QrCode className="h-[18px] w-[18px]" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-[15px] font-bold text-[#111111]">
                  สแกนแจ้งเตือนไว
                </h2>
                <p className="mt-0.5 truncate text-xs text-[#52525B]">
                  ปลอดภัย ไม่เปิดเผยเบอร์โทร
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#111111]" />
            </Link>

            <Link
              to={`/chat/${makeChatId('CLB-1042', 'CLB-3898')}`}
              className="swiss-card-hover group flex items-center gap-4 rounded-xl px-5 py-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111] transition-colors group-hover:bg-[#DC2626] group-hover:text-white">
                <ShieldCheck className="h-[18px] w-[18px]" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-[15px] font-bold text-[#111111]">
                  Drive-Safe Guard
                </h2>
                <p className="mt-0.5 truncate text-xs text-[#52525B]">
                  ล็อกแชทเมื่อขับขี่ + อ่านออกเสียง
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#111111]" />
            </Link>

            <Link
              to="/dashboard"
              className="swiss-card-hover group flex items-center gap-4 rounded-xl px-5 py-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5] text-[#111111] transition-colors group-hover:bg-[#DC2626] group-hover:text-white">
                <Car className="h-[18px] w-[18px]" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-[15px] font-bold text-[#111111]">
                  ป้ายดิจิทัล &amp; สติกเกอร์
                </h2>
                <p className="mt-0.5 truncate text-xs text-[#52525B]">
                  ใช้ได้ทั้งรถทั่วไปและคลับรถ
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#111111]" />
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
