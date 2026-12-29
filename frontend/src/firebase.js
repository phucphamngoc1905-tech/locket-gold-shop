import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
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
