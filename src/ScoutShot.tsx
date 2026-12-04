import { lazy, Suspense, useRef, useState } from 'react'
import type { LightboxFigure } from './FigureLightbox'
import { scoutCaption, scoutPaperCredit } from './softwareContent'

const FigureLightbox = lazy(() => import('./FigureLightbox'))

export type ScoutScene = 'hero' | 'reader-paper' | 'evidence'

const base = '/assets/software/scout'
// Pixel sizes of the cropped captures. Light and dark twins share a size.
const scenes: Record<ScoutScene, { name: string; alt: string; wide: [number, number]; phone: Record<'light' | 'dark', [number, number]> }> = {
  hero: {
    name: 'Chat answer',
    alt: 'Scout chat answering which providers ordered a thoracic outlet protocol, with a simulated table and bar chart.',
    wide: [1608, 1900],
    // The light phone image is the light desktop capture downscaled; there is no light phone capture.
    phone: { light: [780, 922], dark: [780, 1336] },
  },
  'reader-paper': {
    name: 'Paper reader',
    alt: 'Scout paper reader open beside the chat, showing a highlighted passage from a published article. The chat data is simulated.',
    wide: [1152, 1066],
    phone: { light: [780, 1188], dark: [780, 1188] },
  },
  evidence: {
    name: 'Evidence table',
    alt: 'Scout evidence table comparing studies, with every value linked to its source sentence. The data is simulated.',
    wide: [1608, 996],
    phone: { light: [780, 1194], dark: [780, 1194] },
  },
}

/** A Scout demo screenshot that follows the site theme, swaps to the phone capture on small screens, and opens in the figure lightbox. */
export default function ScoutShot({ scene, className = '', priority = false }: { scene: ScoutScene; className?: string; priority?: boolean }) {
  const { name, alt, wide, phone } = scenes[scene]
  const caption = scene === 'hero' ? scoutCaption : `${scoutCaption} ${scoutPaperCredit}`
  const [figure, setFigure] = useState<LightboxFigure | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)

  // Enlarge the capture that is on screen: the one for this theme and screen width.
  function open(button: HTMLButtonElement) {
    const image = button.querySelector('img')
    if (!image) return
    const isPhone = /-390\.webp$/.test(image.currentSrc)
    const theme = button.classList.contains('is-dark') ? 'dark' : 'light'
    const [width, height] = image.naturalWidth ? [image.naturalWidth, image.naturalHeight] : isPhone ? phone[theme] : wide
    opener.current = button
    setFigure({ src: image.currentSrc || image.src, alt, width, height, heading: `Scout · ${name}`, credit: caption, note: '' })
  }

  return (
    <figure className={`scout-shot ${className}`.trim()} data-scene={scene}>
      {(['light', 'dark'] as const).map(theme => (
        <button key={theme} type="button" className={`scout-shot-frame is-${theme}`} aria-label={`Open the Scout ${name.toLowerCase()} screenshot full size`} onClick={event => open(event.currentTarget)}>
          <picture>
            <source media="(max-width: 600px)" srcSet={`${base}/scout-${scene}-${theme}-390.webp`} width={phone[theme][0]} height={phone[theme][1]} />
            <img src={`${base}/scout-${scene}-${theme}-1440.webp`} alt={alt} width={wide[0]} height={wide[1]} {...(priority && theme === 'light' ? { loading: 'eager', fetchPriority: 'high' } as const : { loading: 'lazy' } as const)} decoding="async" />
          </picture>
        </button>
      ))}
      <figcaption>{caption}</figcaption>
      {figure && (
        <Suspense fallback={null}>
          <FigureLightbox figure={figure} onClose={() => { setFigure(null); opener.current?.focus() }} />
        </Suspense>
      )}
    </figure>
  )
}
