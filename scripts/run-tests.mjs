import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const names = Object.keys(scripts).filter(name => name.startsWith('test:'))
const targets = new Set(names.flatMap(name => scripts[name].split(/\s+/)))
const orphans = readdirSync(new URL('.', import.meta.url))
  .filter(file => /^test-.*\.mjs$/.test(file))
  .map(file => `scripts/${file}`)
  .filter(path => !targets.has(path))
if (orphans.length) {
  console.error(`Orphan test scripts not wired into package.json test:*:\n${orphans.join('\n')}`)
  process.exit(1)
}
const failed = []
for (const name of names) {
  console.log(`\n▶ npm run ${name}`)
  const { status } = spawnSync('npm', ['run', '--silent', name], { stdio: 'inherit' })
  if (status !== 0) failed.push(name)
}
console.log(failed.length ? `\n✗ ${failed.length}/${names.length} failed: ${failed.join(', ')}` : `\n✓ ${names.length}/${names.length} test scripts passed`)
process.exit(failed.length ? 1 : 0)
