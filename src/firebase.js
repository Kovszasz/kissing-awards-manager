import { getDatabase, connectDatabaseEmulator } from 'firebase/database'
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions'
import { app, projectId, emulator } from './firebaseClient'

export { auth, db, storage } from './firebaseClient'
export const functions = getFunctions(app)
export const realtime = getDatabase(app, emulator
  ? `https://${projectId}-default-rtdb.firebaseio.com`
  : import.meta.env.VITE_FIREBASE_DATABASE_URL)
if (emulator) {
  connectDatabaseEmulator(realtime, '127.0.0.1', 9000)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}
export const call = (name, data) => httpsCallable(functions, name, { timeout: 540000 })(data).then(result => result.data)
