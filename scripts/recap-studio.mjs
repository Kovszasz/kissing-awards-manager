// Resolve private gs:// media for Remotion Studio without putting a service
// account or reusable download URLs in exported props or in a Hosting build.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { loadEnv } from 'vite'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectStorageEmulator, getBytes, getStorage, ref } from 'firebase/storage'
import { readConfig, storagePath } from '../recap/src/model.ts'

async function login(auth) {
  let hidden = false
  const output = new Writable({
    write(chunk, _, next) {
      if (!hidden) process.stdout.write(chunk)
      next()
    },
  })
  const prompt = createInterface({ input: process.stdin, output, terminal: true })
  try {
    const email = await prompt.question('Dashboard email: ')
    process.stdout.write('Password: ')
    hidden = true
    const password = await prompt.question('')
    process.stdout.write('\n')
    const { user } = await signInWithEmailAndPassword(auth, email.trim(), password)
    if ((await user.getIdTokenResult()).claims.dashboard !== true)
      throw new Error('Dashboard access required.')
  } finally {
    prompt.close()
  }
}

function extension(bytes) {
  const magic = Buffer.from(bytes, 0, Math.min(12, bytes.byteLength))
  if (magic.toString('ascii', 4, 8) === 'ftyp') return 'mp4'
  if (magic.toString('ascii', 8) === 'WEBP') return 'webp'
  if (magic[0] === 0x89) return 'png'
  if (magic[0] === 0x1a) return 'webm'
  return 'jpg'
}

async function prepare(config, dir, bucket, storage) {
  const sources = [
    ...new Set(
      [
        ...config.members.map((member) => member.avatar),
        ...config.stories.flatMap((story) => (story.media || []).map((item) => item.src)),
      ].filter(Boolean)
    ),
  ]
  const paths = new Map()
  // Bound simultaneous media downloads and use generated filenames.
  for (let i = 0; i < sources.length; i += 4) {
    await Promise.all(
      sources.slice(i, i + 4).map(async (src, offset) => {
        const file = ref(storage, storagePath(src, bucket, config.year))
        const bytes = await getBytes(file, 100 * 1024 ** 2)
        const name = 'media-' + (i + offset) + '.' + extension(bytes)
        await writeFile(join(dir, name), new Uint8Array(bytes))
        paths.set(src, name)
      })
    )
  }
  for (const member of config.members) if (member.avatar) member.avatar = paths.get(member.avatar)
  for (const story of config.stories)
    for (const item of story.media || []) item.src = paths.get(item.src)
}

async function start() {
  if (!process.stdin.isTTY) throw new Error('Run Studio in an interactive terminal to sign in.')
  if (!process.argv[2]) throw new Error('Use npm run studio:recap -- path/to/recap.json')
  const env = loadEnv('development', process.cwd(), 'VITE_')
  const emulator = env.VITE_USE_EMULATORS !== 'false'
  const bucket = env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-kissing-awards.appspot.com'
  const exported = JSON.parse(await readFile(resolve(process.argv[2]), 'utf8'))
  const config = readConfig(exported.config, exported.config?.year, bucket)
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
    projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-kissing-awards',
    storageBucket: bucket,
  })
  const dir = await mkdtemp(join(tmpdir(), 'kissing-recap-'))
  const media = join(dir, 'assets')
  const props = join(dir, 'props.json')
  try {
    try {
      const auth = getAuth(app)
      const storage = getStorage(app)
      if (emulator) {
        connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
        connectStorageEmulator(storage, '127.0.0.1', 9199)
      }
      console.log(
        'Preparing ' +
          config.year +
          ' for ' +
          (emulator ? 'Firebase emulators' : app.options.projectId)
      )
      await login(auth)
      await mkdir(media)
      await prepare(config, media, bucket, storage)
      await writeFile(props, JSON.stringify({ config }))
    } finally {
      await deleteApp(app)
    }

    const child = spawn(
      'remotion',
      ['studio', '--no-open', '--force-new', '--props=' + props, '--public-dir=' + media],
      { cwd: 'recap', stdio: 'inherit' }
    )
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal))
    const [code] = await once(child, 'exit')
    process.exitCode = code || 0
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

start().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
