// Downloads the models once and checks each file is exactly the one this was tested with.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { MODEL_FILES } from './model-files.js'

const dir = join(process.env.STEG_HOME ?? join(homedir(), '.steg'), 'models')
const size = bytes =>
  bytes > 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${Math.ceil(bytes / 1e6)} MB`

async function matches(path, sha256) {
  if (!(await stat(path).catch(() => null))) return false
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex') === sha256
}

console.log(
  `Downloading ${size(MODEL_FILES.reduce((sum, file) => sum + file.bytes, 0))} once. After this the journal never needs the internet.`,
)
for (const { path, url, bytes, sha256 } of MODEL_FILES) {
  const target = join(dir, path)
  if (await matches(target, sha256)) {
    console.log(`${path}: already here`)
    continue
  }
  await mkdir(dirname(target), { recursive: true })
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`${path} could not be downloaded (${response.status}).`)
  let received = 0
  let shown = 0
  const progress = new Transform({
    transform(chunk, _, next) {
      received += chunk.length
      const percent = Math.floor((received / bytes) * 100)
      if (process.stdout.isTTY && percent > shown)
        process.stdout.write(`\r${path}: ${(shown = percent)}%`)
      next(null, chunk)
    },
  })
  const partial = `${target}.part`
  await pipeline(
    Readable.fromWeb(response.body),
    progress,
    createWriteStream(partial),
  )
  if (!(await matches(partial, sha256))) {
    await rm(partial)
    throw new Error(`${path} didn’t arrive in one piece. Run setup again.`)
  }
  await rename(partial, target)
  console.log(`\r${path}: ${size(bytes)}`)
}
console.log('Ready. Start your journal with: npm start')
