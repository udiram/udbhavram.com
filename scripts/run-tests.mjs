import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const names = Object.keys(scripts).filter(name => name.startsWith('test:'))
const failed = []
for (const name of names) {
  console.log(`\n▶ npm run ${name}`)
  const { status } = spawnSync('npm', ['run', '--silent', name], { stdio: 'inherit' })
  if (status !== 0) failed.push(name)
}
console.log(failed.length ? `\n✗ ${failed.length}/${names.length} failed: ${failed.join(', ')}` : `\n✓ ${names.length}/${names.length} test scripts passed`)
process.exit(failed.length ? 1 : 0)
