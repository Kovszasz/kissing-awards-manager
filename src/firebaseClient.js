import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getStorage, connectStorageEmulator } from 'firebase/storage'

const env = import.meta.env
export const emulator = env.VITE_USE_EMULATORS !== 'false'
export const projectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-kissing-awards'
export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-kissing-awards.appspot.com',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'demo-app',
})
export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
if (emulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)
}
