import { loadEnv } from 'vite'

const env = { ...loadEnv('production', process.cwd(), 'VITE_'), ...process.env }
const required = [
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_DATABASE_URL',
]
const missing = required.filter(key => !env[key])
if (missing.length) {
  console.error(`Missing Firebase web configuration: ${missing.join(', ')}`)
  process.exit(1)
}
if (env.VITE_FIREBASE_PROJECT_ID !== process.env.FIREBASE_PROJECT) {
  console.error('VITE_FIREBASE_PROJECT_ID must match FIREBASE_PROJECT')
  process.exit(1)
}
