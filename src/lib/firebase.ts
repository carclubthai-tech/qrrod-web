import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBOz-T3PafEeZFYRSHHj0PkdVpP-7HoAiE',
  authDomain: 'qr-car-alert.firebaseapp.com',
  projectId: 'qr-car-alert',
  storageBucket: 'qr-car-alert.firebasestorage.app',
  messagingSenderId: '846496189241',
  appId: '1:846496189241:web:833698965e60db6184f6e8',
  measurementId: 'G-SG6TRG86ZB',
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractFirestoreCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): Error {
  const code = extractFirestoreCode(error) || 'unknown';
  const safePath = path ? path.slice(0, 120) : null;
  const errInfo = {
    code,
    operationType,
    path: safePath,
    authenticated: Boolean(auth.currentUser),
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return new Error(JSON.stringify(errInfo));
}

export function getFriendlyFirestoreError(error: unknown): string {
  const code = extractFirestoreCode(error);
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'permission-denied' || message.includes('permission-denied') || message.includes('Missing or insufficient permissions')) {
    return 'ไม่มีสิทธิ์เข้าถึงข้อมูลนี้ กรุณาตรวจสอบบัญชีที่เข้าสู่ระบบ หรือสถานะเจ้าของรถ';
  }
  if (code === 'unavailable' || message.includes('offline')) {
    return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
  }
  if (code === 'resource-exhausted' || message.includes('Quota exceeded')) {
    return 'โควตาการใช้งานฐานข้อมูลเต็มชั่วคราว กรุณาลองใหม่อีกครั้งภายหลัง';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'ยกเลิกการเข้าสู่ระบบด้วย Google';
  }
  if (code === 'auth/popup-blocked') {
    return 'เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ กรุณาอนุญาตป๊อปอัปแล้วลองใหม่';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'โดเมนนี้ยังไม่ได้เปิดอนุญาตใน Firebase Authentication → Authorized domains';
  }
  return 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง';
}
