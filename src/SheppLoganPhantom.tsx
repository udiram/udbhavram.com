import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { displayRange, filteredBackProjection, phantomImage, projectionAngles, rmse, sinogram } from './sheppLogan'
import type { AmplitudeSet, ReconFilter } from './sheppLogan'

const SIZE = 160
// The analytic phantom is drawn at twice the RMSE grid so the skull ellipse edge stays smooth.
const DISPLAY_SIZE = 320
const filters: { id: ReconFilter; label: string }[] = [
  { id: 'ramp', label: 'Ramp' },
  { id: 'hann', label: 'Hann' },
  { id: 'shepp-logan', label: 'Shepp–Logan' },
]
const amplitudeSets: { id: AmplitudeSet; label: string }[] = [
  { id: 'modified', label: 'Modified' },
  { id: 'original', label: 'Original 1974' },
]

function paint(canvas: HTMLCanvasElement | null, values: Float32Array, width: number, height: number, [low, high]: readonly [number, number]) {
  const context = canvas?.getContext('2d')
  if (!context) return
  const image = context.createImageData(width, height)
  const span = high - low
  for (let index = 0, offset = 0; index < values.length; index++, offset += 4) {
    const grey = ((values[index] - low) / span) * 255
    image.data[offset] = grey
    image.data[offset + 1] = grey
    image.data[offset + 2] = grey
    image.data[offset + 3] = 255
  }
  context.putImageData(image, 0, 0)
}

export default function SheppLoganPhantom() {
  const [amplitudeSet, setAmplitudeSet] = useState<AmplitudeSet>('modified')
  const [projections, setProjections] = useState(180)
  const [angleRange, setAngleRange] = useState(180)
  const [filter, setFilter] = useState<ReconFilter>('ramp')
  const [active, setActive] = useState(false)
  const section = useRef<HTMLElement>(null)
  const phantomCanvas = useRef<HTMLCanvasElement>(null)
  const sinogramCanvas = useRef<HTMLCanvasElement>(null)
  const reconCanvas = useRef<HTMLCanvasElement>(null)
  const titleId = useId()
  const filterName = useId()
  const setName = useId()

  // Compute only once the module is near the viewport, so it never competes with the hero.
  useEffect(() => {
    const node = section.current
    if (!node || active) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setActive(true) }, { rootMargin: '300px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [active])

  const phantom = useMemo(() => (active ? phantomImage(SIZE, amplitudeSet) : null), [active, amplitudeSet])
  const phantomDisplay = useMemo(() => (active ? phantomImage(DISPLAY_SIZE, amplitudeSet) : null), [active, amplitudeSet])
  const angles = useMemo(() => projectionAngles(projections, angleRange), [projections, angleRange])
  const sino = useMemo(() => (active ? sinogram(SIZE, amplitudeSet, angles) : null), [active, amplitudeSet, angles])
  const recon = useMemo(() => (sino ? filteredBackProjection(sino, SIZE, angles, filter) : null), [sino, angles, filter])
  const error = phantom && recon ? rmse(phantom, recon, SIZE) : null
  const range = displayRange[amplitudeSet]

  useEffect(() => {
    if (phantomDisplay) paint(phantomCanvas.current, phantomDisplay, DISPLAY_SIZE, DISPLAY_SIZE, range)
  }, [phantomDisplay, range])
  useEffect(() => {
    if (!sino) return
    let peak = 0
    for (const value of sino) peak = Math.max(peak, value)
    paint(sinogramCanvas.current, sino, SIZE, projections, [0, peak || 1])
  }, [sino, projections])
  useEffect(() => {
    if (recon) paint(reconCanvas.current, recon, SIZE, SIZE, range)
  }, [recon, range])

  const windowLabel = `display ${range[0].toFixed(2)}–${range[1].toFixed(2)}`

  return (
    <section className="phantom section" ref={section} aria-labelledby={titleId} data-ready={recon ? 'true' : 'false'} data-filter={filter} data-amplitudes={amplitudeSet} data-projections={projections} data-angle-range={angleRange}>
      <div className="wrap">
        <div className="phantom-intro">
          <span className="ct-eyebrow">Reconstruction</span>
          <h2 id={titleId}>How a CT image is computed.</h2>
          <p>
            A scanner never photographs a slice. It measures line integrals of attenuation from many angles, a sinogram, and the image is reconstructed from them.
            Here the Shepp–Logan head phantom, ten ellipses defined exactly, is projected with its closed-form Radon transform and rebuilt by filtered back-projection in your browser.
          </p>
          <p className="phantom-note"><strong>Mathematical phantom.</strong> Not patient data and not a clinical image.</p>
        </div>

        <div className="phantom-controls">
          <fieldset>
            <legend>Filter</legend>
            <div className="ct-presets" role="radiogroup" aria-label="Reconstruction filter">
              {filters.map(item => (
                <label key={item.id}>
                  <input type="radio" name={filterName} value={item.id} checked={filter === item.id} onChange={() => setFilter(item.id)} />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Amplitudes</legend>
            <div className="ct-presets" role="radiogroup" aria-label="Ellipse amplitudes">
              {amplitudeSets.map(item => (
                <label key={item.id}>
                  <input type="radio" name={setName} value={item.id} checked={amplitudeSet === item.id} onChange={() => setAmplitudeSet(item.id)} />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="phantom-slider">
            <span>Projections</span>
            <input type="range" min="4" max="360" step="1" value={projections} onChange={event => setProjections(Number(event.currentTarget.value))} aria-valuetext={`${projections} projections`} />
            <output>{projections}</output>
          </label>
          <label className="phantom-slider">
            <span>Angle range</span>
            <input type="range" min="20" max="180" step="5" value={angleRange} onChange={event => setAngleRange(Number(event.currentTarget.value))} aria-valuetext={`${angleRange} degrees`} />
            <output>{angleRange}°</output>
          </label>
        </div>

        <div className="phantom-panels">
          <figure>
            <div className="phantom-well phantom-well-display"><canvas ref={phantomCanvas} width={DISPLAY_SIZE} height={DISPLAY_SIZE} role="img" aria-label={`Shepp–Logan phantom, ${amplitudeSet} amplitudes, drawn at ${DISPLAY_SIZE} by ${DISPLAY_SIZE}; RMSE uses ${SIZE} by ${SIZE} samples`} /></div>
            <figcaption><strong>Phantom f(x, y)</strong><span>x, y ∈ [−1, 1] · {DISPLAY_SIZE}² · {windowLabel}</span></figcaption>
          </figure>
          <figure>
            <div className="phantom-well phantom-well-sinogram"><canvas ref={sinogramCanvas} width={SIZE} height={projections} role="img" aria-label={`Sinogram, ${projections} projections over ${angleRange} degrees`} /></div>
            <figcaption><strong>Sinogram p(s, θ)</strong><span>s ∈ [−1, 1] → · θ 0–{angleRange}° ↓ · {projections} views</span></figcaption>
          </figure>
          <figure>
            <div className="phantom-well"><canvas ref={reconCanvas} width={SIZE} height={SIZE} role="img" aria-label={`Filtered back-projection with the ${filter} filter${error !== null ? `, RMSE ${error.toFixed(3)}` : ''}`} /></div>
            <figcaption><strong>FBP reconstruction</strong><span>{filters.find(item => item.id === filter)?.label} filter · RMSE <output className="phantom-rmse">{error !== null ? error.toFixed(3) : '—'}</output></span></figcaption>
          </figure>
        </div>
        <p className="phantom-credit">Ellipses: Shepp &amp; Logan, IEEE Trans. Nucl. Sci. 21(3), 1974; modified contrast as in Toft (1996), Kak &amp; Slaney and skimage.data.shepp_logan_phantom. RMSE is against the sampled phantom inside the unit circle.</p>
      </div>
    </section>
  )
}
