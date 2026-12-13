import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getStorage, connectStorageEmulator } from 'firebase/storage'
import { getDatabase, connectDatabaseEmulator } from 'firebase/database'
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions'
const emulator = import.meta.env.VITE_USE_EMULATORS !== 'false'
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-kissing-awards'
const app = initializeApp({ apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-key', authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, projectId, storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-kissing-awards.appspot.com', appId: import.meta.env.VITE_FIREBASE_APP_ID || 'demo-app' })
export const auth = getAuth(app), db = getFirestore(app), storage = getStorage(app), functions = getFunctions(app)
export const realtime = getDatabase(app, emulator
  ? `https://${projectId}-default-rtdb.firebaseio.com`
  : import.meta.env.VITE_FIREBASE_DATABASE_URL)
if (emulator) {
  connectDatabaseEmulator(realtime, '127.0.0.1', 9000)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectStorageEmulator(storage, '127.0.0.1', 9199)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}
export const call = (name, data) => httpsCallable(functions, name, { timeout: 540000 })(data).then(result => result.data)
