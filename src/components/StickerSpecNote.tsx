import { Info } from 'lucide-react';

interface StickerSpecNoteProps {
  compact?: boolean;
}

export function StickerSpecNote({ compact = false }: StickerSpecNoteProps) {
  return (
    <div
      className={
        compact
          ? 'rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3.5 text-[11px] leading-relaxed text-[#52525B]'
          : 'rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs leading-relaxed text-[#52525B] sm:p-5'
      }
    >
      <p className="flex items-center gap-1.5 font-semibold text-[#111111]">
        <Info className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
        <span>หมายเหตุสติกเกอร์</span>
      </p>
      <ul className={compact ? 'mt-1.5 list-disc space-y-1 pl-5' : 'mt-2 list-disc space-y-1.5 pl-5'}>
        <li>
          <strong className="font-semibold text-[#111111]">ป้ายสั่งพิมพ์จริง:</strong>{' '}
          สติกเกอร์ PVC กันน้ำเคลือบด้าน ขนาด 8×8 ซม. พิมพ์คมชัด 300 DPI ลดแสงสะท้อน สแกนติดง่ายทั้งกลางวันและกลางคืน
        </li>
        <li>
          <strong className="font-semibold text-[#111111]">ไฟล์ดาวน์โหลดพิมพ์เอง:</strong>{' '}
          ไฟล์ PNG ความละเอียดสูง 945×945 px (แนะนำแจ้งร้านให้พิมพ์บนสติกเกอร์ PVC กันน้ำแบบด้าน ขนาด 8×8 ซม. สำหรับใช้งานส่วนตัวเท่านั้น)
        </li>
      </ul>
    </div>
  );
}
