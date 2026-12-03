import assert from 'node:assert/strict'
import { amplitudes, ellipses, filteredBackProjection, phantomImage, projectionAngles, rmse, sinogram } from '../src/sheppLogan.ts'

const degrees = Math.PI / 180
// Point value of the analytic phantom.
const valueAt = (set, x, y) => ellipses.reduce((sum, ellipse, index) => {
  const c = Math.cos(ellipse.phi * degrees)
  const s = Math.sin(ellipse.phi * degrees)
  const u = ((x - ellipse.x0) * c + (y - ellipse.y0) * s) / ellipse.a
  const v = (-(x - ellipse.x0) * s + (y - ellipse.y0) * c) / ellipse.b
  return u * u + v * v <= 1 ? sum + amplitudes[set][index] : sum
}, 0)

// The ten-ellipse table and both amplitude sets (Shepp & Logan 1974; Toft 1996).
assert.equal(ellipses.length, 10)
assert.deepEqual(amplitudes.original, [2, -0.98, -0.02, -0.02, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01])
assert.deepEqual(amplitudes.modified, [1, -0.8, -0.2, -0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1])
assert.ok(Math.abs(valueAt('modified', 0, -0.3) - 0.2) < 1e-12, 'brain matter is 0.2 in the modified phantom')
assert.ok(Math.abs(valueAt('original', 0, -0.3) - 1.02) < 1e-12, 'brain matter is 1.02 in the original phantom')
assert.ok(Math.abs(valueAt('modified', 0, 0.89) - 1) < 1e-12, 'skull is 1.0')

const n = 128
const image = phantomImage(n, 'modified')
for (let row = 0; row < n; row += 7) {
  for (let column = 0; column < n; column += 7) {
    const x = (2 * column + 1) / n - 1
    const y = 1 - (2 * row + 1) / n
    assert.ok(Math.abs(image[row * n + column] - valueAt('modified', x, y)) < 1e-6, `pixel (${row}, ${column}) samples the analytic phantom`)
  }
}

// Closed-form Radon transform against a numerical line integral.
const angles = projectionAngles(180, 180)
const sino = sinogram(n, 'modified', angles)
for (const [angleIndex, detector] of [[0, 64], [30, 40], [90, 70], [137, 90]]) {
  const theta = angles[angleIndex] * degrees
  const t = (detector + 0.5 - n / 2) / (n / 2)
  let integral = 0
  const steps = 20000
  for (let step = 0; step < steps; step++) {
    const along = -1 + (2 * (step + 0.5)) / steps
    integral += valueAt('modified', t * Math.cos(theta) - along * Math.sin(theta), t * Math.sin(theta) + along * Math.cos(theta)) * (2 / steps)
  }
  const exact = sino[angleIndex * n + detector] / (n / 2)
  assert.ok(Math.abs(exact - integral) < 2e-3, `p(${t.toFixed(3)}, ${angles[angleIndex]}°) = ${exact.toFixed(4)} matches numerical ${integral.toFixed(4)}`)
}

// FBP recovers flat-region values without bias and converges as views increase.
const meanNear = (values, cx, cy, radius) => {
  let sum = 0
  let count = 0
  for (let row = 0; row < n; row++) for (let column = 0; column < n; column++) {
    const x = (2 * column + 1) / n - 1
    const y = 1 - (2 * row + 1) / n
    if (Math.hypot(x - cx, y - cy) < radius) { sum += values[row * n + column]; count++ }
  }
  return sum / count
}
const errors = {}
for (const filter of ['ramp', 'hann', 'shepp-logan']) {
  const recon = filteredBackProjection(sino, n, angles, filter)
  assert.ok(Math.abs(meanNear(recon, 0, -0.3, 0.06) - meanNear(image, 0, -0.3, 0.06)) < 0.01, `${filter} FBP preserves the flat-region value`)
  assert.ok(Math.abs(meanNear(recon, 0, 0.35, 0.08) - 0.3) < 0.01, `${filter} FBP recovers the 0.3 ventricle region`)
  errors[filter] = rmse(image, recon, n)
}
assert.ok(errors.ramp < 0.08 && errors['shepp-logan'] < 0.08 && errors.hann < 0.11, JSON.stringify(errors))
const sparse = projectionAngles(12, 180)
assert.ok(rmse(image, filteredBackProjection(sinogram(n, 'modified', sparse), n, sparse, 'ramp'), n) > errors.ramp * 1.5, 'few views streak')
const limited = projectionAngles(180, 90)
assert.ok(rmse(image, filteredBackProjection(sinogram(n, 'modified', limited), n, limited, 'ramp'), n) > errors.ramp * 1.5, 'limited angle degrades')

console.log(`PASS Shepp–Logan: 10-ellipse table, analytic sampling, closed-form Radon vs numerical line integrals, unbiased FBP (RMSE ramp ${errors.ramp.toFixed(4)}, hann ${errors.hann.toFixed(4)}, shepp-logan ${errors['shepp-logan'].toFixed(4)}), sparse and limited-angle degradation.`)
