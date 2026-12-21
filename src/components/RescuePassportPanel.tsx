import { useEffect, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, Clock, HeartPulse, Lock } from 'lucide-react';
import { db, extractFirestoreCode } from '../lib/firebase';
import { detectSensitiveInfo, isSafeExternalUrl, sanitizeText } from '../lib/security';
import {
  getLocalRescueAccessLogs,
  getLocalRescuePassport,
  saveLocalRescuePassport,
  type RescueAccessLogEntry,
} from '../lib/storage';
import { formatRelativeTime, type CarRecord, type RescuePassport } from '../types';

interface RescuePassportPanelProps {
  car: CarRecord;
  onUpdated: (nextCar: CarRecord) => void;
}

const BLOOD_TYPES = ['ไม่ระบุ', 'A', 'B', 'AB', 'O', 'A (Rh-)', 'B (Rh-)', 'AB (Rh-)', 'O (Rh-)'] as const;

export function RescuePassportPanel({ car, onUpdated }: RescuePassportPanelProps) {
  const initial = car.rescuePassport ?? getLocalRescuePassport(car.clubId) ?? {
    enabled: false,
    evModelAndCutOff: '',
    rescueSheetUrl: '',
    bloodType: 'ไม่ระบุ',
    allergiesConditions: '',
    emergencyContact: '',
    pin: '',
  };

  const [enabled, setEnabled] = useState<boolean>(Boolean(initial.enabled));
  const [evModelAndCutOff, setEvModelAndCutOff] = useState(initial.evModelAndCutOff || '');
  const [rescueSheetUrl, setRescueSheetUrl] = useState(initial.rescueSheetUrl || '');
  const [bloodType, setBloodType] = useState(initial.bloodType || 'ไม่ระบุ');
  const [allergiesConditions, setAllergiesConditions] = useState(initial.allergiesConditions || '');
  const [emergencyContact, setEmergencyContact] = useState(initial.emergencyContact || '');
  const [pin, setPin] = useState(initial.pin || '');
  const [accessLogs, setAccessLogs] = useState<RescueAccessLogEntry[]>([]);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const synced = car.rescuePassport ?? getLocalRescuePassport(car.clubId);
    setEnabled(Boolean(synced?.enabled));
    setEvModelAndCutOff(synced?.evModelAndCutOff || '');
    setRescueSheetUrl(synced?.rescueSheetUrl || '');
    setBloodType(synced?.bloodType || 'ไม่ระบุ');
    setAllergiesConditions(synced?.allergiesConditions || '');
    setEmergencyContact(synced?.emergencyContact || '');
    setPin(synced?.pin || '');
    setAccessLogs(getLocalRescueAccessLogs(car.clubId));
    setNotice(null);
    setError(null);
  }, [car.clubId, car.rescuePassport]);

  const handleSave = async (overrideEnabled?: boolean) => {
    setError(null);
    setNotice(null);

    const nextEnabled = overrideEnabled !== undefined ? overrideEnabled : enabled;
    const cleanModel = sanitizeText(evModelAndCutOff, 140);
    const cleanUrl = rescueSheetUrl.trim();
    const cleanAllergies = sanitizeText(allergiesConditions, 200);
    const cleanContact = sanitizeText(emergencyContact, 60);
    const cleanPin = pin.replace(/[^0-9]/g, '').slice(0, 6);

    if (cleanUrl && !isSafeExternalUrl(cleanUrl)) {
      setError('ลิงก์ Rescue Sheet ต้องขึ้นต้นด้วย https:// หรือ http:// เท่านั้น');
      return;
    }

    const idCheck = detectSensitiveInfo(cleanModel);
    if (idCheck) {
      setError(idCheck);
      return;
    }

    if (cleanPin && cleanPin.length < 4) {
      setError('รหัส PIN สำหรับกู้ภัยต้องมีความยาว 4–6 หลัก หรือเว้นว่างไว้');
      return;
    }

    const payload: RescuePassport = {
      enabled: nextEnabled,
      evModelAndCutOff: cleanModel,
      ...(cleanUrl ? { rescueSheetUrl: cleanUrl } : {}),
      bloodType: sanitizeText(bloodType, 20) || 'ไม่ระบุ',
      allergiesConditions: cleanAllergies,
      emergencyContact: cleanContact,
      ...(cleanPin ? { pin: cleanPin } : {}),
    };

    setSaving(true);
    setEnabled(nextEnabled);
    saveLocalRescuePassport(car.clubId, payload);
    onUpdated({ ...car, rescuePassport: payload });

    try {
      await updateDoc(doc(db, 'cars', car.clubId), { rescuePassport: payload });
      setNotice(
        nextEnabled
          ? 'บันทึกและเปิดใช้งานข้อมูลกู้ภัยฉุกเฉินแล้ว (ซ่อนจากคนทั่วไปจนกว่าจะยืนยัน Rescue Mode)'
          : 'ปิดการแสดงผลข้อมูลกู้ภัยฉุกเฉินเรียบร้อยแล้ว',
      );
    } catch (err) {
      const code = extractFirestoreCode(err);
      if (code === 'permission-denied') {
        setNotice('บันทึกไว้ในเครื่องนี้แล้ว (ซ่อนจากหน้าสแกนสาธารณะ)');
      } else {
        setNotice('สำรองข้อมูลไว้ในเครื่องเรียบร้อยแล้ว');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="swiss-card space-y-4 rounded-xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-[#FEF2F2] text-[#DC2626]">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#111111]">
              ข้อมูลฉุกเฉินและกู้ภัย (ปิดเป็นค่าเริ่มต้น)
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              First-Responder Rescue Passport — ไม่แสดงต่อคนทั่วไป เปิดเฉพาะเจ้าหน้าที่ที่ยืนยันเหตุฉุกเฉินและบันทึกเวลาเข้าถึง
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          disabled={saving}
          onClick={() => void handleSave(!enabled)}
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

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="rescue-model" className="block text-xs font-medium text-[#52525B]">
            รุ่นรถ / จุดตัดไฟ EV (Rescue Cut-Off Note)
          </label>
          <input
            id="rescue-model"
            type="text"
            maxLength={140}
            value={evModelAndCutOff}
            onChange={(e) => setEvModelAndCutOff(e.target.value)}
            placeholder="เช่น BYD Seal AWD · High-Voltage Loop ใต้ฝากระโปรงฝั่งขวา"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rescue-sheet-url" className="block text-xs font-medium text-[#52525B]">
            Rescue Sheet URL (ไม่บังคับ, https://)
          </label>
          <input
            id="rescue-sheet-url"
            type="url"
            value={rescueSheetUrl}
            onChange={(e) => setRescueSheetUrl(e.target.value)}
            placeholder="https://example.com/rescue-sheet.pdf"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-xs text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rescue-blood" className="block text-xs font-medium text-[#52525B]">
            กรุ๊ปเลือด
          </label>
          <select
            id="rescue-blood"
            value={bloodType}
            onChange={(e) => setBloodType(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
          >
            {BLOOD_TYPES.map((bt) => (
              <option key={bt} value={bt}>
                {bt}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="rescue-allergies" className="block text-xs font-medium text-[#52525B]">
            โรคประจำตัว / ยาที่แพ้
          </label>
          <input
            id="rescue-allergies"
            type="text"
            maxLength={200}
            value={allergiesConditions}
            onChange={(e) => setAllergiesConditions(e.target.value)}
            placeholder="เช่น ไม่มี / แพ้ยา Penicillin"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rescue-contact" className="block text-xs font-medium text-[#52525B]">
            เบอร์ติดต่อฉุกเฉิน (ซ่อนจากสาธารณะ)
          </label>
          <input
            id="rescue-contact"
            type="text"
            maxLength={60}
            value={emergencyContact}
            onChange={(e) => setEmergencyContact(e.target.value)}
            placeholder="เช่น 08x-xxx-xxxx (ครอบครัว)"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rescue-pin" className="block text-xs font-medium text-[#52525B]">
            รหัสปลดล็อกเพิ่มเติม (PIN 4–6 หลัก, ไม่บังคับ)
          </label>
          <input
            id="rescue-pin"
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            placeholder="เว้นว่าง = ยืนยันเหตุฉุกเฉิน"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 font-mono text-sm text-[#111111] placeholder:font-sans placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white disabled:opacity-60"
        >
          <Lock className="h-3.5 w-3.5" />
          บันทึกข้อมูลกู้ภัย
        </button>
        <span className="text-[11px] text-[#52525B]">
          สถานะ: {enabled ? 'เปิดใช้งาน (ต้องยืนยันก่อนปลดล็อก)' : 'ปิดเป็นค่าเริ่มต้น'}
        </span>
      </div>

      {error && (
        <p className="flex items-start gap-1.5 text-xs font-medium text-[#DC2626]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {notice && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </p>
      )}

      {accessLogs.length > 0 && (
        <div className="border-t border-[#E5E7EB] pt-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#111111]">
            <Clock className="h-3.5 w-3.5 text-[#DC2626]" />
            ประวัติการเปิดดูข้อมูลกู้ภัย (Access Log)
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-[#52525B]">
            {accessLogs.slice(0, 5).map((entry) => (
              <li key={entry.at} className="font-mono tabular-nums">
                {formatRelativeTime(entry.at)} · {entry.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
