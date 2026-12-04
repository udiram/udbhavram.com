import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import viewerData from './ctViewerData.json'
import { loadHu, loadLabels, structureAt } from './ctProbe'

const CT_INTRO_FIRST_LINE = 'Most of my research starts with images like this one.'

type Preset = { id: string; label: string; windowWidthHu: number; windowLevelHu: number }
type Probe = { x: number; y: number; hu: number | null; structure: string | null }

const frames = viewerData.frames
const { display, groups } = viewerData
const presets = display.presets as Preset[]
const crop = display.crop
const pixelCount = crop.w * crop.h
const structureLabel = new Map(viewerData.structures.map(item => [item.id, item.label]))
const structureColour = new Map(groups.flatMap(group => group.structures.map(id => [id, group.colour] as const)))
const primaryGroups = groups.filter(group => group.defaultOn)
const moreGroups = groups.filter(group => !group.defaultOn)
const defaultGroups = primaryGroups.map(group => group.id)
const scaleBarMm = 50
const scaleBarPercent = (scaleBarMm / display.pixelSpacingMm / crop.w) * 100
const tickCount = 24
const WIDTH_RANGE = [1, 4000] as const
const LEVEL_RANGE = [-1000, 1500] as const

// Shown until the first hover: a voxel inside the official liver mask on the default slice.
const defaultProbe: Probe = { x: 75, y: 110, hu: 71, structure: 'liver' }

const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, Math.round(value)))

function paint(canvas: HTMLCanvasElement, hu: Int16Array, width: number, level: number) {
  const context = canvas.getContext('2d')
  if (!context) return
  const image = context.createImageData(crop.w, crop.h)
  const low = level - width / 2
  const lut = new Uint8ClampedArray(6144)
  for (let index = 0; index < lut.length; index++) lut[index] = ((index - 2048 - low) / width) * 255
  const pixels = image.data
  for (let index = 0, offset = 0; index < pixelCount; index++, offset += 4) {
    const grey = lut[Math.min(6143, Math.max(0, hu[index] + 2048))]
    pixels[offset] = grey
    pixels[offset + 1] = grey
    pixels[offset + 2] = grey
    pixels[offset + 3] = 255
  }
  context.putImageData(image, 0, 0)
}

export default function RealCtViewer() {
  const [slice, setSlice] = useState(display.defaultIndex)
  const [presetId, setPresetId] = useState(display.defaultPreset)
  const [windowWidth, setWindowWidth] = useState(presets[0].windowWidthHu)
  const [windowLevel, setWindowLevel] = useState(presets[0].windowLevelHu)
  const [visibleGroups, setVisibleGroups] = useState<string[]>(defaultGroups)
  const [opacity, setOpacity] = useState(85)
  const [hu, setHu] = useState<{ slice: number; values: Int16Array } | null>(null)
  const [labels, setLabels] = useState<{ slice: number; contours: Record<string, string> }>({ slice: display.defaultIndex, contours: viewerData.defaultContours })
  const [active, setActive] = useState(false)
  const [slowLoading, setSlowLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [probe, setProbe] = useState<Probe | null>(defaultProbe)
  const [announcement, setAnnouncement] = useState('')
  const viewer = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; width: number; level: number; moved: boolean } | null>(null)
  const titleId = useId()
  const descriptionId = useId()
  const presetName = useId()
  const frame = frames[slice]
  const preset = presets.find(item => item.id === presetId)
  const ready = hu?.slice === slice && labels.slice === slice
  const contours = labels.slice === slice ? labels.contours : {}
  const visibleStructures = useMemo(() => groups.filter(group => visibleGroups.includes(group.id)).flatMap(group => group.structures), [visibleGroups])

  // Start fetching HU data only once the viewer is near the viewport, so the hero keeps network priority.
  useEffect(() => {
    const node = viewer.current
    if (!node || active) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setActive(true) }, { rootMargin: '400px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [active])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    const slow = window.setTimeout(() => { if (!cancelled) setSlowLoading(true) }, 180)
    Promise.all([loadHu(frame.hu, pixelCount), loadLabels(frame.labels)])
      .then(([values, frameLabels]) => {
        if (cancelled) return
        setHu({ slice, values })
        setLabels({ slice, contours: frameLabels.contours })
        setFailed(false)
        for (const neighbour of [slice - 1, slice + 1, slice + 2, slice - 2]) {
          const item = frames[neighbour]
          if (item) { loadHu(item.hu, pixelCount).catch(() => {}); loadLabels(item.labels).catch(() => {}) }
        }
      })
      .catch(() => { if (!cancelled) setFailed(true) })
      .finally(() => { window.clearTimeout(slow); if (!cancelled) setSlowLoading(false) })
    return () => { cancelled = true; window.clearTimeout(slow) }
  }, [active, slice, frame, retry])

  useEffect(() => {
    if (canvas.current && hu) paint(canvas.current, hu.values, windowWidth, windowLevel)
  }, [hu, windowWidth, windowLevel])

  const choosePreset = useCallback((item: Preset) => {
    setPresetId(item.id)
    setWindowWidth(item.windowWidthHu)
    setWindowLevel(item.windowLevelHu)
    setAnnouncement(`${item.label} window, W ${item.windowWidthHu}, L ${item.windowLevelHu}`)
  }, [])

  const setCustom = (width: number, level: number) => {
    setPresetId('custom')
    setWindowWidth(clamp(width, WIDTH_RANGE))
    setWindowLevel(clamp(level, LEVEL_RANGE))
  }

  const show = (next: number) => {
    const index = Math.min(frames.length - 1, Math.max(0, next))
    setSlice(index)
    setProbe(current => (current === defaultProbe ? null : current))
    setAnnouncement(`Slice ${index + 1} of ${frames.length}`)
  }

  const toggleGroup = (id: string, on: boolean) => setVisibleGroups(current => (on ? [...current, id] : current.filter(item => item !== id)))

  const readProbe = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * crop.w
    const y = ((event.clientY - rect.top) / rect.height) * crop.h
    const column = Math.floor(x)
    const row = Math.floor(y)
    if (column < 0 || row < 0 || column >= crop.w || row >= crop.h) return setProbe(null)
    setProbe({
      x: column + 0.5,
      y: row + 0.5,
      hu: hu?.slice === slice ? hu.values[row * crop.w + column] : null,
      structure: structureAt(contours, visibleStructures, column, row),
    })
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return
    viewer.current?.focus({ preventScroll: true })
    if (event.pointerType === 'touch') return readProbe(event)
    if (event.button !== 0) return
    drag.current = { x: event.clientX, y: event.clientY, width: windowWidth, level: windowLevel, moved: false }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (start && event.buttons & 1) {
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (start.moved || Math.abs(dx) + Math.abs(dy) > 3) {
        start.moved = true
        // Classic radiology drag: horizontal changes width, vertical changes level.
        setCustom(start.width + dx * 4, start.level + dy * 2)
        return
      }
    }
    if (event.pointerType !== 'touch') readProbe(event)
  }

  const endDrag = () => {
    if (drag.current?.moved) setAnnouncement(`Custom window, W ${windowWidth}, L ${windowLevel}`)
    drag.current = null
  }

  const onViewerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const target = event.target as HTMLElement
    const index = Number(event.key) - 1
    if (index >= 0 && index < presets.length) {
      event.preventDefault()
      choosePreset(presets[index])
      return
    }
    if (event.key === 'Escape') { setProbe(null); return }
    if (target !== event.currentTarget) return
    const step: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }
    if (event.key in step) { event.preventDefault(); show(slice + step[event.key]) }
    else if (event.key === 'Home') { event.preventDefault(); show(0) }
    else if (event.key === 'End') { event.preventDefault(); show(frames.length - 1) }
  }

  const onSliderKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'PageUp' && event.key !== 'PageDown') return
    event.preventDefault()
    show(slice + (event.key === 'PageUp' ? 5 : -5))
  }

  const probeLeft = probe ? (probe.x / crop.w) * 100 : 0
  const probeTop = probe ? (probe.y / crop.h) * 100 : 0
  const visibleOnSlice = groups.filter(group => visibleGroups.includes(group.id) && group.structures.some(id => contours[id]))
  const groupControl = (group: (typeof groups)[number]) => {
    const present = group.structures.some(id => contours[id])
    return (
      <label className="ct-organ" key={group.id} data-present={present ? 'true' : 'false'}>
        <input type="checkbox" checked={visibleGroups.includes(group.id)} onChange={event => toggleGroup(group.id, event.currentTarget.checked)} />
        <i aria-hidden="true" style={{ '--organ': group.colour } as CSSProperties} />
        <span>{group.label}</span>
      </label>
    )
  }

  return (
    <section className="ct-demo section" aria-labelledby={titleId}>
      <div className="wrap ct-demo-layout">
        <div className="ct-demo-copy">
          <span className="ct-eyebrow">Imaging</span>
          <h2 id={titleId}>Explore a CT scan.</h2>
          <p id={descriptionId}>
            {CT_INTRO_FIRST_LINE} Scrub through {frames.length} axial slices of a public chest-to-thigh CT, set the window yourself, and turn the dataset’s organ labels on and off.
          </p>
          <p className="ct-data-note">The image is real stored Hounsfield units, windowed in your browser. The coloured outlines are the dataset’s official reference masks, not a model prediction.</p>
          <a className="text-link" href="/research/organ-segmentation"><span>Related imaging research</span> <span aria-hidden="true">→</span></a>
        </div>

        <figure className="ct-figure home-reveal">
          <div className="ct-viewer" ref={viewer} tabIndex={0} role="group" aria-label="CT viewer" aria-describedby={descriptionId} onKeyDown={onViewerKeyDown} onFocus={() => setActive(true)} onPointerEnter={() => setActive(true)}>
            <div className="ct-viewer-heading">
              <div>
                <strong>Axial CT, case s0011</strong>
                <span className="ct-readout">Slice {slice + 1} / {frames.length} · source z {frame.sourceSlice} · {frame.zMm.toFixed(1)} mm</span>
              </div>
              <div className="ct-presets" role="radiogroup" aria-label="Window preset">
                {presets.map((item, index) => (
                  <label key={item.id} title={`${item.label}, W ${item.windowWidthHu} L ${item.windowLevelHu} (key ${index + 1})`}>
                    <input type="radio" name={presetName} value={item.id} checked={item.id === presetId} onChange={() => choosePreset(item)} />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="ct-canvas" data-slice={slice} data-source-slice={frame.sourceSlice} data-preset={presetId} data-window={`${windowWidth}/${windowLevel}`} data-organs={visibleGroups.join(' ')} data-loading={ready ? 'false' : 'true'}>
              <div className="ct-image-stage" style={{ aspectRatio: `${crop.w} / ${crop.h}` }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={event => { endDrag(); if (event.pointerType === 'touch') setProbe(null) }} onPointerCancel={() => { endDrag(); setProbe(null) }} onPointerLeave={() => { if (!drag.current) setProbe(null) }}>
                <img className="ct-preview" src={display.preview} width={crop.w} height={crop.h} draggable={false} loading="eager" fetchPriority="high" decoding="async" alt="" hidden={hu !== null} />
                <canvas
                  ref={canvas}
                  width={crop.w}
                  height={crop.h}
                  role="img"
                  aria-label={`Axial CT, slice ${slice + 1} of ${frames.length}, ${preset ? `${preset.label.toLowerCase()} window` : 'custom window'} W ${windowWidth} L ${windowLevel}${visibleOnSlice.length ? `, outlines: ${visibleOnSlice.map(group => group.label.toLowerCase()).join(', ')}` : ''}`}
                />
                {!failed && (
                  <svg className="ct-overlay" viewBox={`-0.5 -0.5 ${crop.w} ${crop.h}`} aria-hidden="true" focusable="false" style={{ opacity: opacity / 100 }}>
                    {visibleStructures.filter(id => contours[id]).map(id => (
                      <path key={`${slice}-${id}`} d={contours[id]} data-structure={id} style={{ '--organ': structureColour.get(id) } as CSSProperties} />
                    ))}
                  </svg>
                )}
                {probe && !failed && (
                  <svg className="ct-overlay ct-crosshair" viewBox={`0 0 ${crop.w} ${crop.h}`} aria-hidden="true" focusable="false">
                    <line x1={probe.x} y1={probe.y - 9} x2={probe.x} y2={probe.y - 3.5} />
                    <line x1={probe.x} y1={probe.y + 3.5} x2={probe.x} y2={probe.y + 9} />
                    <line x1={probe.x - 9} y1={probe.y} x2={probe.x - 3.5} y2={probe.y} />
                    <line x1={probe.x + 3.5} y1={probe.y} x2={probe.x + 9} y2={probe.y} />
                  </svg>
                )}
                <span className="ct-mark ct-mark-window">W {windowWidth} · L {windowLevel}</span>
                <span className="ct-mark ct-orientation ct-orientation-right" aria-hidden="true">R</span>
                <span className="ct-mark ct-orientation ct-orientation-left" aria-hidden="true">L</span>
                <span className="ct-scale" style={{ width: `${scaleBarPercent.toFixed(2)}%` }}><span>{scaleBarMm / 10} cm</span></span>
                {probe && probe.hu !== null && !failed && (
                  <span className="ct-hu" data-side={probeLeft > 60 ? 'left' : 'right'} style={probeLeft > 60 ? { right: `${100 - probeLeft}%`, top: `${probeTop}%` } : { left: `${probeLeft}%`, top: `${probeTop}%` }}>
                    {probe.hu} HU{probe.structure ? ` · ${structureLabel.get(probe.structure)}` : ''}
                  </span>
                )}
                {slowLoading && !failed && <span className="ct-image-status" role="status">Loading slice…</span>}
                {failed && <div className="ct-image-error" role="alert"><span>That slice could not load.</span><button type="button" onClick={() => { setFailed(false); setRetry(value => value + 1) }}>Try again</button></div>}
              </div>
            </div>

            <label className="slice-control">
              <span className="slice-label">Slice</span>
              <span className="ct-scrub" style={{ '--ct-progress': slice / (frames.length - 1) } as CSSProperties}>
                <span className="ct-scrub-track" aria-hidden="true" />
                <span className="ct-scrub-fill" aria-hidden="true" />
                <span className="ct-scrub-ticks" aria-hidden="true">
                  {Array.from({ length: tickCount }, (_, index) => <i key={index} style={{ '--ct-tick': index / (tickCount - 1) } as CSSProperties} />)}
                </span>
                <input
                  type="range"
                  min="0"
                  max={frames.length - 1}
                  step="1"
                  value={slice}
                  onChange={event => show(Number(event.currentTarget.value))}
                  onKeyDown={onSliderKeyDown}
                  aria-label="Slice"
                  aria-valuetext={`Slice ${slice + 1} of ${frames.length}, source z ${frame.sourceSlice}, ${frame.zMm.toFixed(1)} mm`}
                />
              </span>
              <output>{slice + 1} / {frames.length}</output>
            </label>

            <div className="ct-window-controls">
              <label>
                <span>Width</span>
                <input type="range" min={WIDTH_RANGE[0]} max={WIDTH_RANGE[1]} step="1" value={windowWidth} onChange={event => setCustom(Number(event.currentTarget.value), windowLevel)} aria-valuetext={`Window width ${windowWidth} HU`} />
                <output>{windowWidth}</output>
              </label>
              <label>
                <span>Level</span>
                <input type="range" min={LEVEL_RANGE[0]} max={LEVEL_RANGE[1]} step="1" value={windowLevel} onChange={event => setCustom(windowWidth, Number(event.currentTarget.value))} aria-valuetext={`Window level ${windowLevel} HU`} />
                <output>{windowLevel}</output>
              </label>
            </div>

            <fieldset className="ct-organs">
              <legend>Official organ labels</legend>
              <div className="ct-organ-list">{primaryGroups.map(groupControl)}</div>
              <details className="ct-more">
                <summary>More structures ({moreGroups.length})</summary>
                <div className="ct-organ-list">{moreGroups.map(groupControl)}</div>
              </details>
              <div className="ct-organ-tools">
                <label className="ct-opacity">
                  <span>Outline opacity</span>
                  <input type="range" min="0" max="100" step="5" value={opacity} onChange={event => setOpacity(Number(event.currentTarget.value))} aria-valuetext={`${opacity} percent`} />
                </label>
                <button type="button" className="ct-text-button" onClick={() => setVisibleGroups(visibleGroups.length ? [] : defaultGroups)}>{visibleGroups.length ? 'Hide all' : 'Show defaults'}</button>
                <span className="ct-keys" aria-hidden="true">← → slice · 1–4 window · drag to window</span>
              </div>
            </fieldset>
            <span className="visually-hidden" aria-live="polite">{announcement}</span>
          </div>
          <figcaption>
            <strong>Axial CT with official organ labels.</strong> Case <code>s0011</code>, TotalSegmentator dataset v2.0.1 (Wasserthal et al.), CC BY 4.0. De-identified public research data, not for diagnosis.
          </figcaption>
          <p className="ct-credit"><span>{viewerData.license} · DOI 10.5281/zenodo.10047263</span><a href="/assets/ct-s0011/PROVENANCE.md">Source, license and preparation</a></p>
        </figure>
      </div>
    </section>
  )
}
