import manifest from './responsiveImages.json'

type Entry = { width: number; height: number; widths: number[] }
const entries = manifest as Record<string, Entry>

const variantPath = (src: string, width: number, ext: 'webp' | 'avif') => `/assets/responsive/${src.split('/').pop()!.replace(/\.[^.]+$/, '')}-${width}.${ext}`

/** Intrinsic pixel size of a generated image, when the manifest knows it. */
export function intrinsicSize(src: string) {
  const entry = entries[src]
  return entry ? { width: entry.width, height: entry.height } : undefined
}

/** AVIF and WebP srcset strings for an image's generated widths, limited to `widths` when given. */
export function responsiveSources(src: string, widths?: readonly number[]) {
  const entry = entries[src]
  const chosen = entry?.widths.filter(width => !widths || widths.includes(width)) ?? []
  if (!chosen.length) return undefined
  const set = (ext: 'webp' | 'avif') => chosen.map(width => `${variantPath(src, width, ext)} ${width}w`).join(', ')
  return { avif: set('avif'), webp: set('webp') }
}
