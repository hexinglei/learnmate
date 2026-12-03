import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { build } from 'rolldown'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const outDir = path.join(root, '.verify')
const outFile = path.join(outDir, 'verify.cjs')

await build({
  input: [path.join(here, 'verify.ts')],
  output: { dir: outDir, format: 'cjs', entryFileNames: 'verify.cjs' },
  platform: 'node',
})

// stdio: 'inherit' 是刻意的——沙箱下捕获管道会失败
const res = spawnSync(process.execPath, [outFile], { stdio: 'inherit' })
process.exit(res.status ?? 1)
