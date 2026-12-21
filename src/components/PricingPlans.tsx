import { Check, Crown, Lock, Tag } from 'lucide-react';
import { StickerSpecNote } from './StickerSpecNote';
import { type PackageType } from '../types';

interface PricingPlansProps {
  isActivePro?: boolean;
  onSelectPackage: (pkg: PackageType) => void;
  headingId?: string;
}

/**
 * Pure package & pricing display (Free / Pro Digital / Physical Tag).
 * Strictly NEVER displays any PromptPay ID, bank account name, or QR code.
 */
export function PricingPlans({
  isActivePro = false,
  onSelectPackage,
  headingId,
}: PricingPlansProps) {
  return (
    <section id={headingId} className="scroll-mt-20 space-y-5">
      <div className="border-t border-[#E5E7EB] pt-8">
        <div className="mb-3 h-1 w-8 bg-[#DC2626]" aria-hidden="true" />
        <h2 className="font-display text-2xl font-bold text-[#111111]">
          แพ็กเกจสมาชิก &amp; ป้ายสติกเกอร์ QRRod
        </h2>
        <p className="mt-1 text-sm text-[#52525B]">
          แสดงเฉพาะรายละเอียดแพ็กเกจและราคา — ข้อมูลและ QR ชำระเงินจะสร้างขึ้นเฉพาะรายการหลังคุณเข้าสู่ระบบและกดยืนยันคำสั่งซื้อเท่านั้น
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Tier 1: Free */}
        <div className="swiss-card flex flex-col justify-between rounded-xl p-6">
          <div>
            <span className="font-mono text-xs font-bold tracking-wider text-[#52525B]">
              FREE
            </span>
            <h3 className="mt-1 font-display text-xl font-bold text-[#111111]">ฟรี</h3>
            <p className="mt-2 font-mono text-3xl font-bold text-[#111111]">฿0</p>
            <ul className="mt-5 space-y-2.5 text-sm text-[#52525B]">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>ลงทะเบียนรถได้ 1 คัน (QRR-xxxx หรือ CLB-xxxx)</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>แจ้งเตือนด่วนพื้นฐาน (ไม่ต้องล็อกอิน)</span>
              </li>
              <li className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#52525B]" />
                <span>
                  แสดงเฉพาะพรีวิวป้ายที่มีลายน้ำ &ldquo;PREVIEW - ชำระเงินเพื่อปลดล็อกไฟล์พิมพ์&rdquo;
                </span>
              </li>
            </ul>
          </div>
          <div className="mt-6 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] py-2.5 text-center text-xs font-semibold text-[#52525B]">
            {isActivePro ? 'แพ็กเกจเริ่มต้น' : 'ใช้งานได้ฟรีทันที'}
          </div>
        </div>

        {/* Tier 2: Pro Digital (Matte Black Feature Card) */}
        <div className="physical-tag flex flex-col justify-between overflow-hidden rounded-xl">
          <div className="h-1.5 w-full bg-[#DC2626]" />
          <div className="flex h-full flex-col justify-between p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-bold tracking-wider text-white">
                  <Crown className="h-3.5 w-3.5 text-[#DC2626]" /> PRO DIGITAL
                </span>
                <span className="rounded bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">
                  ยอดนิยม
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-bold text-white">
                ปลดล็อกไฟล์ &amp; ฟีเจอร์ครบ
              </h3>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-white">฿149</span>
                <span className="text-xs text-zinc-400">/ ปี หรือ ฿299 ตลอดชีพ</span>
              </div>
              <ul className="mt-5 space-y-2.5 text-sm text-zinc-200">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>ปลดล็อกดาวน์โหลดไฟล์ PNG 945×945 px (300 DPI) ไม่มีลายน้ำ</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>แชทตรงพร้อมระบบ Drive-Safe Guard</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>Dynamic QR (สลับรหัสทุก 15 นาที)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>EV Charging Queue และ Rescue Passport</span>
                </li>
              </ul>
            </div>

            <div className="mt-6 grid gap-2.5">
              <button
                type="button"
                onClick={() => onSelectPackage('pro_yearly')}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-white/30 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                เลือก Pro Digital รายปี — 149 บาท
              </button>
              <button
                type="button"
                onClick={() => onSelectPackage('pro_lifetime')}
                className="inline-flex min-h-[46px] w-full items-center justify-center rounded-lg bg-[#DC2626] px-4 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C]"
              >
                เลือกตลอดชีพ — 299 บาท (คุ้มสุด)
              </button>
            </div>
          </div>
        </div>

        {/* Tier 3: Physical Tag */}
        <div className="swiss-card flex flex-col justify-between rounded-xl p-6">
          <div>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold tracking-wider text-[#111111]">
              <Tag className="h-3.5 w-3.5 text-[#DC2626]" /> PHYSICAL TAG
            </span>
            <h3 className="mt-1 font-display text-xl font-bold text-[#111111]">
              ป้ายสติกเกอร์ PVC จริง
            </h3>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold text-[#111111]">฿199</span>
              <span className="text-xs text-[#52525B]">สุ่มเลข / ฿390 เลือกเลขสวย</span>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-[#52525B]">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>ป้ายสติกเกอร์ PVC กันน้ำเคลือบด้านสีดำ-แดง ขนาด 8×8 ซม. พิมพ์ 300 DPI จัดส่งถึงบ้าน</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>แถมฟรีสิทธิ์ Pro Digital เต็มรูปแบบ</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>เลือกได้ระหว่างสุ่มเลขหรือจองรหัสเลขสวยเอง</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 grid gap-2.5">
            <button
              type="button"
              onClick={() => onSelectPackage('tag_random')}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#D4D4D8] bg-white px-4 text-sm font-semibold text-[#111111] transition-colors hover:border-[#111111]"
            >
              สั่งป้ายสุ่มเลข — 199 บาท
            </button>
            <button
              type="button"
              onClick={() => onSelectPackage('tag_custom')}
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-lg bg-[#111111] px-4 text-sm font-bold text-white transition-colors hover:bg-[#27272A]"
            >
              เลือกเลขสวยเอง — 390 บาท
            </button>
          </div>
        </div>
      </div>

      <StickerSpecNote />
    </section>
  );
}
