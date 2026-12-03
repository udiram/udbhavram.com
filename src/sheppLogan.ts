// Shepp-Logan head phantom, its exact Radon transform, and filtered back-projection.
//
// Ellipse table (Shepp & Logan 1974; modified amplitudes from Toft 1996, as used by
// Kak & Slaney and skimage.data.shepp_logan_phantom). Coordinates are on [-1, 1]²
// with y pointing up; φ is the counter-clockwise angle of the a-axis from +x.
//
//   #   A(modified)  A(original)    a       b       x0      y0      φ (deg)
//   1      1.0         2.0        0.69    0.92    0       0         0
//   2     -0.8        -0.98       0.6624  0.874   0      -0.0184    0
//   3     -0.2        -0.02       0.11    0.31    0.22    0       -18
//   4     -0.2        -0.02       0.16    0.41   -0.22    0        18
//   5      0.1         0.01       0.21    0.25    0       0.35      0
//   6      0.1         0.01       0.046   0.046   0       0.1       0
//   7      0.1         0.01       0.046   0.046   0      -0.1       0
//   8      0.1         0.01       0.046   0.023  -0.08   -0.605     0
//   9      0.1         0.01       0.023   0.023   0      -0.606     0
//  10      0.1         0.01       0.023   0.046   0.06   -0.605     0
//
// Amplitudes add where ellipses overlap. The sinogram is computed from the closed-form
// line integral of each ellipse, not by sampling the pixel image.

export type Ellipse = { a: number; b: number; x0: number; y0: number; phi: number }
export type AmplitudeSet = 'modified' | 'original'
export type ReconFilter = 'ramp' | 'hann' | 'shepp-logan'

export const ellipses: readonly Ellipse[] = [
  { a: 0.69, b: 0.92, x0: 0, y0: 0, phi: 0 },
  { a: 0.6624, b: 0.874, x0: 0, y0: -0.0184, phi: 0 },
  { a: 0.11, b: 0.31, x0: 0.22, y0: 0, phi: -18 },
  { a: 0.16, b: 0.41, x0: -0.22, y0: 0, phi: 18 },
  { a: 0.21, b: 0.25, x0: 0, y0: 0.35, phi: 0 },
  { a: 0.046, b: 0.046, x0: 0, y0: 0.1, phi: 0 },
  { a: 0.046, b: 0.046, x0: 0, y0: -0.1, phi: 0 },
  { a: 0.046, b: 0.023, x0: -0.08, y0: -0.605, phi: 0 },
  { a: 0.023, b: 0.023, x0: 0, y0: -0.606, phi: 0 },
  { a: 0.023, b: 0.046, x0: 0.06, y0: -0.605, phi: 0 },
]

export const amplitudes: Record<AmplitudeSet, readonly number[]> = {
  modified: [1, -0.8, -0.2, -0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
  original: [2, -0.98, -0.02, -0.02, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
}

/** Display range that shows the internal structure for each amplitude set. */
export const displayRange: Record<AmplitudeSet, readonly [number, number]> = {
  modified: [0, 1],
  original: [1, 1.04],
}

const degrees = Math.PI / 180

/** n × n image, row 0 at the top (y = +1). Pixel centres sample the analytic phantom. */
export function phantomImage(n: number, set: AmplitudeSet): Float32Array {
  const image = new Float32Array(n * n)
  const values = amplitudes[set]
  ellipses.forEach((ellipse, index) => {
    const cos = Math.cos(ellipse.phi * degrees)
    const sin = Math.sin(ellipse.phi * degrees)
    for (let row = 0; row < n; row++) {
      const y = 1 - (2 * row + 1) / n - ellipse.y0
      for (let column = 0; column < n; column++) {
        const x = (2 * column + 1) / n - 1 - ellipse.x0
        const u = (x * cos + y * sin) / ellipse.a
        const v = (-x * sin + y * cos) / ellipse.b
        if (u * u + v * v <= 1) image[row * n + column] += values[index]
      }
    }
  })
  return image
}

export function projectionAngles(count: number, rangeDegrees: number): Float64Array {
  const angles = new Float64Array(count)
  for (let index = 0; index < count; index++) angles[index] = (index * rangeDegrees) / count
  return angles
}

/**
 * Exact Radon transform of the phantom: one column per angle, n detector bins with the
 * pixel pitch, centred on the rotation axis. Values are line integrals in pixel lengths,
 * so filtered back-projection returns the phantom's own attenuation values.
 * Layout: sinogram[angleIndex * n + detector].
 */
export function sinogram(n: number, set: AmplitudeSet, anglesDegrees: Float64Array): Float32Array {
  const output = new Float32Array(anglesDegrees.length * n)
  const values = amplitudes[set]
  const half = n / 2
  anglesDegrees.forEach((angle, angleIndex) => {
    const theta = angle * degrees
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    ellipses.forEach((ellipse, index) => {
      const shift = ellipse.x0 * cos + ellipse.y0 * sin
      const local = theta - ellipse.phi * degrees
      const radius2 = (ellipse.a * Math.cos(local)) ** 2 + (ellipse.b * Math.sin(local)) ** 2
      for (let detector = 0; detector < n; detector++) {
        const t = (detector + 0.5 - half) / half - shift
        const remaining = radius2 - t * t
        if (remaining > 0) output[angleIndex * n + detector] += values[index] * ((2 * ellipse.a * ellipse.b * Math.sqrt(remaining)) / radius2) * half
      }
    })
  })
  return output
}

function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const size = re.length
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / length
    const wr = Math.cos(angle)
    const wi = Math.sin(angle)
    for (let start = 0; start < size; start += length) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < length / 2; k++) {
        const a = start + k
        const b = a + length / 2
        const tr = re[b] * cr - im[b] * ci
        const ti = re[b] * ci + im[b] * cr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
        const next = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = next
      }
    }
  }
  if (inverse) for (let i = 0; i < size; i++) { re[i] /= size; im[i] /= size }
}

/**
 * Frequency response used by skimage.transform.iradon: the ramp built from its
 * band-limited spatial kernel (avoids the DC offset of a sampled |f|), then windowed.
 */
export function frequencyFilter(size: number, filter: ReconFilter): Float64Array {
  const kernel = new Float64Array(size)
  const imag = new Float64Array(size)
  kernel[0] = 0.25
  for (let index = 1; index < size; index += 2) {
    const distance = index <= size / 2 ? index : size - index
    kernel[index] = -1 / (Math.PI * distance) ** 2
  }
  fft(kernel, imag, false)
  const response = new Float64Array(size)
  for (let k = 0; k < size; k++) {
    let value = 2 * kernel[k]
    const frequency = (k < size / 2 ? k : k - size) / size
    if (filter === 'shepp-logan' && k > 0) {
      const omega = Math.PI * frequency
      value *= Math.sin(omega) / omega
    } else if (filter === 'hann') {
      // numpy.fft.fftshift(numpy.hanning(size)), as in skimage
      value *= 0.5 - 0.5 * Math.cos((2 * Math.PI * ((k + size / 2) % size)) / (size - 1))
    }
    response[k] = value
  }
  return response
}

/** Filtered back-projection onto an n × n grid (same orientation as phantomImage). */
export function filteredBackProjection(sino: Float32Array, n: number, anglesDegrees: Float64Array, filter: ReconFilter, angleLimit = anglesDegrees.length): Float32Array {
  const size = Math.max(64, 2 ** Math.ceil(Math.log2(2 * n)))
  const response = frequencyFilter(size, filter)
  const image = new Float32Array(n * n)
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const filtered = new Float64Array(n)
  const half = n / 2
  for (let angleIndex = 0; angleIndex < angleLimit; angleIndex++) {
    re.fill(0)
    im.fill(0)
    for (let detector = 0; detector < n; detector++) re[detector] = sino[angleIndex * n + detector]
    fft(re, im, false)
    for (let k = 0; k < size; k++) { re[k] *= response[k]; im[k] *= response[k] }
    fft(re, im, true)
    for (let detector = 0; detector < n; detector++) filtered[detector] = re[detector]
    const theta = anglesDegrees[angleIndex] * degrees
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    for (let row = 0; row < n; row++) {
      const y = half - row - 0.5
      for (let column = 0; column < n; column++) {
        const x = column + 0.5 - half
        const position = x * cos + y * sin + half - 0.5
        const lower = Math.floor(position)
        if (lower < 0 || lower >= n - 1) {
          if (lower === n - 1 && position === lower) image[row * n + column] += filtered[lower]
          continue
        }
        const weight = position - lower
        image[row * n + column] += filtered[lower] * (1 - weight) + filtered[lower + 1] * weight
      }
    }
  }
  // Riemann weight of each view: half the angular spacing (π / 2N for a full 180° scan).
  const spacing = anglesDegrees.length > 1 ? anglesDegrees[1] - anglesDegrees[0] : 180
  const scale = (spacing * degrees) / 2
  for (let index = 0; index < image.length; index++) image[index] *= scale
  return image
}

/** Root-mean-square difference inside the reconstruction circle. */
export function rmse(reference: Float32Array, estimate: Float32Array, n: number): number {
  let sum = 0
  let count = 0
  const half = n / 2
  for (let row = 0; row < n; row++) {
    for (let column = 0; column < n; column++) {
      const x = column + 0.5 - half
      const y = row + 0.5 - half
      if (x * x + y * y > half * half) continue
      const difference = reference[row * n + column] - estimate[row * n + column]
      sum += difference * difference
      count++
    }
  }
  return Math.sqrt(sum / count)
}
