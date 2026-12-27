import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyDPy8KNhV9JvgaTXu_A-rf4VYSHHdqFHN0',
  authDomain: 'locket-gold-store.firebaseapp.com',
  projectId: 'locket-gold-store',
  storageBucket: 'locket-gold-store.firebasestorage.app',
  messagingSenderId: '623284939921',
  appId: '1:623284939921:web:76389823c66bd44e5c6330',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'vi';

const googleProvider = new GoogleAuthProvider();

export async function signInWithGooglePopup() {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user.getIdToken();
}

export function formatVietnamPhoneE164(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('84')) return `+${digits}`;
  if (digits.startsWith('0')) return `+84${digits.slice(1)}`;
  return `+84${digits}`;
}

export async function sendFirebasePhoneOtp(phoneRaw, containerId = 'recaptcha-container') {
  if (window.lgRecaptchaVerifier) {
    try {
      window.lgRecaptchaVerifier.clear();
    } catch {
      // ignore
    }
    window.lgRecaptchaVerifier = null;
  }
  const verifier = new RecaptchaVerifier(auth, containerId, { size: 'normal' });
  window.lgRecaptchaVerifier = verifier;
  const e164 = formatVietnamPhoneE164(phoneRaw);
  return signInWithPhoneNumber(auth, e164, verifier);
}
