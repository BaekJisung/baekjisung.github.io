// Firebase 연결 설정. 이 값은 비밀번호가 아니라 앱 주소 같은 공개 식별자예요.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot,
  serverTimestamp, Timestamp, writeBatch
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyA0gtmeMd7j1K46NZGB45JoaGs-ul93tic',
  authDomain: 'schedule-buddy-4180f.firebaseapp.com',
  projectId: 'schedule-buddy-4180f',
  storageBucket: 'schedule-buddy-4180f.firebasestorage.app',
  messagingSenderId: '799892466998',
  appId: '1:799892466998:web:964916bf6f8dc00e8f1797'
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'ko';

let firestore;
try {
  firestore = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  firestore = initializeFirestore(app, {});
}
export const db = firestore;

export {
  GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot,
  serverTimestamp, Timestamp, writeBatch
};
