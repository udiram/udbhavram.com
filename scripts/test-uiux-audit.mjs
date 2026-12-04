import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { createAppServer } from '../server.mjs'

const routes = ['/', '/about', '/research', '/software', '/archive']
const viewports = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]
const themes = ['light', 'dark']
const paper = { light: 'rgb(250, 251, 249)', dark: 'rgb(25, 37, 31)' }
const evidence = process.env.UIUX_EVIDENCE
if (evidence) mkdirSync(evidence, { recursive: true })

const server = createAppServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening')
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const rows = []

async function open(viewport, theme, route) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 })
  await context.addInitScript(value => localStorage.setItem('udbhav-theme', value), theme)
  const page = await context.newPage()
  const errors = []
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${base}${route}`, { waitUntil: 'networkidle' })
  return { context, page, errors }
}

try {
  for (const viewport of viewports) for (const theme of themes) for (const route of routes) {
    const { context, page, errors } = await open(viewport, theme, route)
    const label = `${route} ${viewport.width}x${viewport.height} ${theme}`
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      html: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      meta: document.querySelector('meta[name="theme-color"]').content,
      saveLabels: [...document.querySelectorAll('.save-button')].map(button => button.getAttribute('aria-label')),
      saveBoxes: [...document.querySelectorAll('.save-button')].filter(button => button.getClientRects().length).map(button => ({ compact: button.classList.contains('is-compact'), saved: button.classList.contains('is-saved'), height: button.getBoundingClientRect().height, border: getComputedStyle(button).borderTopColor })),
    }))
    if (viewport.width === 390) {
      assert.ok(state.saveBoxes.every(box => box.height >= 40), `${label}: save buttons are at least 40px tall`)
      if (route === '/archive') assert.ok(state.saveBoxes.some(box => box.compact), `${label}: compact save buttons are covered`)
    }
    if (theme === 'light') assert.ok(state.saveBoxes.filter(box => !box.saved).every(box => box.border === 'rgb(148, 163, 153)'), `${label}: save buttons use --control-line`)
    assert.equal(state.overflow, 0, `${label}: no horizontal overflow`)
    assert.equal(state.html, paper[theme], `${label}: html background`)
    assert.equal(state.body, state.html, `${label}: html matches body`)
    assert.equal(state.meta, theme === 'dark' ? '#19251f' : '#fafbf9', `${label}: theme-color`)
    assert.ok(state.saveLabels.every(value => /^(Save .+|Remove .+ from saved)$/.test(value) && !/this item/.test(value)), `${label}: save labels name the item`)
    if (['/archive', '/research', '/software'].includes(route)) assert.equal(new Set(state.saveLabels).size, state.saveLabels.length, `${label}: save labels are unique`)
    if (evidence) await page.screenshot({ path: path.join(evidence, `${route === '/' ? 'home' : route.slice(1)}-${viewport.width}-${theme}.png`) })
    assert.deepEqual(errors, [], `${label}: console errors`)
    rows.push(label)
    await context.close()
  }

  // Theme toggle keeps html, body, and theme-color in sync.
  {
    const { context, page } = await open(viewports[0], 'light', '/')
    await page.getByRole('button', { name: 'Switch to dark mode' }).click()
    assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, document.querySelector('meta[name="theme-color"]').content]), [paper.dark, '#19251f'])
    await context.close()
  }

  // LCP images load eagerly with high priority.
  for (const [route, file, theme = 'light'] of [['/about', 'hero-portrait.webp'], ['/research', 'radkev-figure-5-comparison.png'], ['/software', 'scout-hero-light-1440.webp'], ['/', 'preview-z221-soft.webp']]) {
    const { context, page } = await open(viewports[0], theme, route)
    const image = page.locator(`img[src*="${file}"]`).first()
    assert.equal(await image.getAttribute('loading'), 'eager', `${route} ${file} eager`)
    assert.equal(await image.getAttribute('fetchpriority'), 'high', `${route} ${file} high priority`)
    await context.close()
  }

  // Mobile light Scout serves the light phone capture.
  for (const route of ['/', '/software']) {
    const { context, page } = await open(viewports[1], 'light', route)
    const image = page.locator('.scout-shot-frame.is-light img').first()
    await image.scrollIntoViewIfNeeded(); await image.evaluate(element => element.decode().catch(() => {}))
    assert.match(await image.evaluate(element => element.currentSrc), /scout-hero-light-390\.webp$/, `${route} mobile light Scout`)
    assert.equal(await page.locator('.scout-shot-frame.is-light').first().isVisible(), true)
    await context.close()
  }

  // Archive: single-box search, chronological years, scrolling drawer, progressive list.
  {
    const { context, page, errors } = await open(viewports[1], 'light', '/archive')
    const search = await page.evaluate(() => {
      const wrap = getComputedStyle(document.querySelector('.archive-search-wrap'))
      const input = getComputedStyle(document.querySelector('#archive-search'))
      const placeholder = getComputedStyle(document.querySelector('#archive-search'), '::placeholder')
      return { wrap: wrap.borderTopWidth, display: wrap.display, gap: wrap.gap, input: input.borderTopWidth, inputBg: input.backgroundColor, placeholder: placeholder.color }
    })
    assert.deepEqual(search, { wrap: '1px', display: 'flex', gap: '8px', input: '0px', inputBg: 'rgba(0, 0, 0, 0)', placeholder: 'rgb(89, 97, 91)' })
    assert.equal(await page.locator('.archive-search-wrap kbd').isVisible(), false, 'slash hint hidden on touch')
    assert.equal(await page.locator('.archive-card').count(), 40)
    await page.locator('.archive-filter-trigger').click()
    const drawer = page.locator('#archive-filters')
    await drawer.waitFor()
    const years = await drawer.locator('fieldset', { hasText: 'Year' }).locator('button span').allTextContents()
    assert.deepEqual(years, [...years].sort((a, b) => Number(b) - Number(a)), 'years descend')
    assert.equal(years[0], '2026'); assert.equal(years.at(-1), '2018')
    const box = await drawer.evaluate(element => { const style = getComputedStyle(element); const rect = element.getBoundingClientRect(); return { height: rect.height, display: style.display, overflow: style.overflow } })
    assert.deepEqual(box, { height: 844, display: 'flex', overflow: 'hidden' })
    const list = drawer.locator('.archive-filter-list')
    assert.ok(await list.evaluate(element => element.scrollHeight > element.clientHeight), 'filter list scrolls')
    const pageScroll = await page.evaluate(() => window.scrollY)
    await list.evaluate(element => element.scrollTo({ top: element.scrollHeight, behavior: 'instant' }))
    assert.ok(await list.evaluate(element => element.scrollTop > 0 && element.scrollTop + element.clientHeight >= element.scrollHeight - 1), 'filter list reaches its end')
    assert.equal(await page.evaluate(() => window.scrollY), pageScroll, 'page behind the drawer does not scroll')
    assert.equal(await drawer.locator('fieldset').last().locator('button').last().isVisible(), true, 'last role filter is reachable')
    for (const name of ['Clear all filters', 'Show 235 results']) {
      const button = drawer.getByRole('button', { name })
      assert.equal(await button.isVisible(), true, `${name} visible`)
      const rect = await button.boundingBox(); assert.ok(rect.y + rect.height <= 844, `${name} on screen`)
    }
    await drawer.getByRole('button', { name: /^2024/ }).click()
    const count = Number((await drawer.locator('.archive-show-results').innerText()).match(/\d+/)[0])
    await drawer.locator('.archive-show-results').click()
    await drawer.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.archive-card').count(), Math.min(count, 40))
    if (evidence) await page.screenshot({ path: path.join(evidence, 'archive-390-filtered.png') })
    assert.deepEqual(errors, [])
    await context.close()
  }
  {
    const { context, page } = await open(viewports[0], 'light', '/archive')
    assert.equal(await page.locator('.archive-search-wrap kbd').evaluate(element => getComputedStyle(element).marginLeft !== '0px' || element.getBoundingClientRect().right > element.parentElement.getBoundingClientRect().right - 20), true, 'slash hint sits at the right edge')
    await page.locator('#archive-search').fill('Juravinski')
    assert.ok(await page.locator('.archive-card').count() > 0, 'search reaches records beyond the first page')
    await context.close()
  }

  // Dark-mode matte frames and monogram contrast.
  {
    const { context, page } = await open(viewports[0], 'dark', '/software')
    const frame = await page.locator('.software-preview img').first().evaluate(element => { const style = getComputedStyle(element); return [style.borderTopColor, style.filter] })
    assert.deepEqual(frame, ['rgba(255, 255, 255, 0.12)', 'brightness(0.92) contrast(1.03)'])
    const conference = await page.locator('.conference-product-grid .software-preview img').evaluateAll(images => images.map(image => [Math.round(image.getBoundingClientRect().top), image.getBoundingClientRect().height]))
    assert.equal(new Set(conference.map(([top]) => top)).size, 1, 'three conference tools share one row')
    assert.ok(conference.every(([, height]) => height <= 320))
    const strip = await page.locator('#software-radkev').evaluate(element => element.getBoundingClientRect().width / element.parentElement.getBoundingClientRect().width)
    assert.ok(strip > 0.99, 'RadKev spans the full row')
    await page.goto(`${base}/archive`)
    const ratio = await page.locator('.archive-icon').first().evaluate(element => {
      const rgb = value => value.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
      const lum = value => { const [r, g, b] = rgb(value); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const a = lum(getComputedStyle(element).color), b = lum(getComputedStyle(element).backgroundColor)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    })
    assert.ok(ratio >= 3.5, `dark monogram contrast ${ratio.toFixed(2)}`)
    await context.close()
  }

  // Cmd/Ctrl+K: combobox with arrow-key active option and Enter navigation.
  {
    const { context, page, errors } = await open(viewports[0], 'light', '/')
    await page.keyboard.press('ControlOrMeta+K')
    const input = page.getByRole('combobox', { name: 'Search the portfolio' })
    await input.waitFor()
    await input.fill('ProtocolIQ')
    await page.getByRole('listbox').getByRole('option').first().waitFor()
    assert.equal(await input.getAttribute('aria-activedescendant'), null)
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp')
    const active = await input.getAttribute('aria-activedescendant')
    assert.equal(active, 'global-search-option-0')
    assert.equal(await page.locator(`#${active}`).getAttribute('aria-selected'), 'true')
    const href = await page.locator(`#${active}`).getAttribute('href')
    await page.keyboard.press('Enter')
    await page.waitForURL(url => `${url.pathname}${url.hash}` === href)
    assert.equal(await page.locator('.search-trigger kbd').innerText(), 'Ctrl K', 'non-Apple platforms show Ctrl K')
    assert.deepEqual(errors, [])
    await context.close()
  }
  console.log(`PASS uiux audit: ${rows.length} route/viewport/theme combinations with 0 console errors and 0 overflow; LCP priority, mobile light Scout, archive drawer/search/pagination, dark frames, and combobox navigation.`)
} finally { await browser.close(); server.close(); await once(server, 'close') }
