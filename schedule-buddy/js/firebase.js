// Firebase 연결 설정. 이 값은 비밀번호가 아니라 앱 주소 같은 공개 식별자예요.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot,
  serverTimestamp, Timestamp, writeBatch, increment, deleteField
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getMessaging, getToken, isSupported as messagingSupported } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js';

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

// 웹 푸시 공개 키 (공개용 값이에요)
export const VAPID_KEY = 'BMuHcTQX1L_0X5QeXnZXjoezYRw5pM9aI7dCX6bOnKmBYJKQuud3Mndpgb7y4SLhwU5dqi7zBrC_boDrcgsNOZM';

export {
  getMessaging, getToken, messagingSupported,
  GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot,
  serverTimestamp, Timestamp, writeBatch, increment, deleteField
};
