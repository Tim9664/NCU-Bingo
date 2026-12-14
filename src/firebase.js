import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, setPersistence, browserLocalPersistence, signInWithPopup } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyD7TX1uIRbeq6Zmq1Fk2MDiDoEwKslUVr4",
  authDomain: "ncu-bingo.firebaseapp.com",
  projectId: "ncu-bingo",
  storageBucket: "ncu-bingo.firebasestorage.app",
  messagingSenderId: "1034655168111",
  appId: "1:1034655168111:web:ce61de3d097787f223bf9a"
};

export const firebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
export const storage = getStorage(firebaseApp);
const googleProvider = new GoogleAuthProvider();

export const authReady = setPersistence(auth, browserLocalPersistence).catch(error => {
  console.warn("Firebase Auth persistence could not be enabled.", error);
});
export const observeAuth = callback => onAuthStateChanged(auth, callback);
export async function signInWithGoogle() {
  await authReady;
  return (await signInWithPopup(auth, googleProvider)).user;
}
