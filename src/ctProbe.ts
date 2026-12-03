// Frame loading and label lookup for the homepage CT viewer.
type Point = [number, number]
export type CtLabels = { sourceSlice: number; contours: Record<string, string> }

const huFrames = new Map<string, Promise<Int16Array>>()
const labelFrames = new Map<string, Promise<CtLabels>>()
const polygons = new WeakMap<CtLabels | Record<string, string>, Map<string, Point[][]>>()

function cached<T>(store: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  let request = store.get(key)
  if (!request) {
    request = load()
    request.catch(() => store.delete(key))
    store.set(key, request)
  }
  return request
}

/** Unwindowed Hounsfield units for one cropped axial plane, little-endian int16. */
export function loadHu(src: string, expected: number) {
  return cached(huFrames, src, async () => {
    const response = await fetch(src)
    if (!response.ok) throw new Error(`HU frame request failed: ${response.status}`)
    const values = new Int16Array(await response.arrayBuffer())
    if (values.length !== expected) throw new Error('HU frame has an unexpected size')
    return values
  })
}

export function loadLabels(src: string) {
  return cached(labelFrames, src, async () => {
    const response = await fetch(src)
    if (!response.ok) throw new Error(`Label frame request failed: ${response.status}`)
    return response.json() as Promise<CtLabels>
  })
}

function rings(contours: Record<string, string>, id: string) {
  let parsed = polygons.get(contours)
  if (!parsed) polygons.set(contours, (parsed = new Map()))
  let result = parsed.get(id)
  if (!result) {
    result = (contours[id] ?? '').split('Z').filter(Boolean).map(ring => {
      const numbers = ring.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
      const points: Point[] = []
      for (let index = 0; index + 1 < numbers.length; index += 2) points.push([numbers[index], numbers[index + 1]])
      return points
    })
    parsed.set(id, result)
  }
  return result
}

function inside(polygonRings: Point[][], x: number, y: number) {
  let hit = false
  for (const ring of polygonRings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}

/** First visible structure whose 0.5 mask boundary contains the voxel centre (column, row). */
export function structureAt(contours: Record<string, string>, visible: string[], column: number, row: number) {
  return visible.find(id => contours[id] && inside(rings(contours, id), column, row)) ?? null
}
