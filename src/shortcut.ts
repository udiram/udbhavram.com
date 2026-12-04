/** Modifier and key for the site search shortcut: ⌘ K on Apple devices, Ctrl K elsewhere. */
export function shortcutKeys(): [string, string] {
  if (typeof navigator === 'undefined') return ['Ctrl', 'K']
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent
  return /mac|iphone|ipad|ipod/i.test(platform) ? ['⌘', 'K'] : ['Ctrl', 'K']
}
