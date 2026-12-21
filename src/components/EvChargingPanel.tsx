import { useEffect, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { BatteryCharging, CheckCircle2, PlugZap } from 'lucide-react';
import { db, extractFirestoreCode } from '../lib/firebase';
import { sanitizeText } from '../lib/security';
import { getLocalEvCharging, saveLocalEvCharging } from '../lib/storage';
import { EV_READY_PREFIX, type CarRecord, type EvChargingState } from '../types';

interface EvChargingPanelProps {
  car: CarRecord;
  onUpdated: (nextCar: CarRecord) => void;
}

export function EvChargingPanel({ car, onUpdated }: EvChargingPanelProps) {
  const initial = car.evCharging ?? getLocalEvCharging(car.clubId) ?? {
    active: false,
    batteryPct: 45,
    etaText: '19:30 น.',
  };

  const [active, setActive] = useState<boolean>(Boolean(initial.active));
  const [batteryPct, setBatteryPct] = useState<string>(String(initial.batteryPct ?? 45));
  const [etaText, setEtaText] = useState<string>(initial.etaText || '19:30 น.');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const synced = car.evCharging ?? getLocalEvCharging(car.clubId);
    setActive(Boolean(synced?.active));
    setBatteryPct(String(synced?.batteryPct ?? 45));
    setEtaText(synced?.etaText || '19:30 น.');
    setNotice(null);
  }, [car.clubId, car.evCharging]);

  const persistEvState = async (next: EvChargingState, silentMessage: string) => {
    setSaving(true);
    setNotice(null);
    saveLocalEvCharging(car.clubId, next);
    onUpdated({ ...car, evCharging: next });

    try {
      await updateDoc(doc(db, 'cars', car.clubId), { evCharging: next });
      setNotice(silentMessage);
    } catch (err) {
      const code = extractFirestoreCode(err);
      if (code === 'permission-denied') {
        setNotice(`${silentMessage} (บันทึกไว้ในเครื่องนี้แล้ว)`);
      } else {
        setNotice(`${silentMessage} (สำรองไว้ในเครื่องแล้ว)`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCharging = async (nextActive: boolean) => {
    const parsedPct = Math.max(0, Math.min(100, Math.round(Number(batteryPct) || 0)));
    const cleanEta = sanitizeText(etaText, 40) || 'ไม่ระบุเวลา';
    setActive(nextActive);
    setBatteryPct(String(parsedPct));
    setEtaText(cleanEta);

    await persistEvState(
      { active: nextActive, batteryPct: parsedPct, etaText: cleanEta, updatedAt: Date.now() },
      nextActive
        ? `เปิดสถานะกำลังชาร์จ (${parsedPct}% · คาดว่าเต็ม ${cleanEta}) เรียบร้อยแล้ว`
        : 'ปิดโหมด EV Charging Queue แล้ว',
    );
  };

  const handleFinishUnplug = async () => {
    setActive(false);
    await persistEvState(
      { active: false, batteryPct: 100, etaText: 'ถอดสายแล้ว', updatedAt: Date.now() },
      'บันทึกการถอดสายและส่งสัญญาณแจ้งคิวถัดไปแบบเงียบ (Silent Ping) แล้ว',
    );
    try {
      await addDoc(collection(db, 'cars', car.clubId, 'alerts'), {
        reason: sanitizeText(`${EV_READY_PREFIX} รถถอดสายชาร์จแล้ว ช่องชาร์จว่างพร้อมสำหรับคิวถัดไป`, 200),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking silent notification
    }
  };

  return (
    <section className="swiss-card space-y-4 rounded-xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
            <BatteryCharging className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#111111]">
              EV Charging Queue (มารยาทแท่นชาร์จ)
            </h2>
            <p className="mt-0.5 text-xs text-[#52525B]">
              แสดง % แบตเตอรี่และเวลาคาดว่าเต็มบนหน้าสแกน เพื่อให้รถคันถัดไปกดจองคิวชาร์จต่อได้
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={active}
          disabled={saving}
          onClick={() => void handleSaveCharging(!active)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
            active ? 'bg-emerald-600' : 'bg-[#D4D4D8]'
          }`}
        >
          <span
            className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-all ${
              active ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="ev-battery-pct" className="block text-xs font-medium text-[#52525B]">
            % แบตเตอรี่ปัจจุบัน
          </label>
          <input
            id="ev-battery-pct"
            type="number"
            min={0}
            max={100}
            value={batteryPct}
            onChange={(e) => setBatteryPct(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 font-mono text-sm text-[#111111] focus:border-[#111111] focus:outline-none tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="ev-eta" className="block text-xs font-medium text-[#52525B]">
            เวลาคาดว่าชาร์จเต็ม
          </label>
          <input
            id="ev-eta"
            type="text"
            maxLength={40}
            value={etaText}
            onChange={(e) => setEtaText(e.target.value)}
            placeholder="เช่น 19:30 น. หรือ อีก 25 นาที"
            className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-sm text-[#111111] placeholder:text-[#71717A] focus:border-[#111111] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveCharging(active)}
          className="inline-flex h-10 items-center justify-center rounded-lg border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white disabled:opacity-60"
        >
          อัปเดตสถานะชาร์จ
        </button>

        {active && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleFinishUnplug()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <PlugZap className="h-3.5 w-3.5" />
            ถอดสาย / แจ้งคิวถัดไปเงียบๆ
          </button>
        )}
      </div>

      {notice && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </p>
      )}
    </section>
  );
}
