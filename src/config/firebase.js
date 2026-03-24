import { initializeApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from 'firebase/firestore';
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getStorage } from 'firebase/storage';

// Your web app's Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyBmHHcRAad9pF0wlTxG9T9xG92q0CK-brU",
    authDomain: "hertz-dental-system.firebaseapp.com",
    projectId: "hertz-dental-system",
    storageBucket: "hertz-dental-system.firebasestorage.app",
    messagingSenderId: "630990645049",
    appId: "1:630990645049:web:195a301787e223ec7caae8"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Services
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Enable Firestore persistence
if (typeof window !== 'undefined') {
    enableIndexedDbPersistence(db).catch((err) => {
        if (err.code === 'failed-precondition') {
            console.warn('[Firestore] Multi-tab persistence disabled');
        } else if (err.code === 'unimplemented') {
            console.warn('[Firestore] Browser does not support persistence');
        }
    });
}

// Enable Auth persistence
setPersistence(auth, browserLocalPersistence)
    .catch(err => console.error('[FirebaseConfig] Auth persistence error:', err));

export default app;