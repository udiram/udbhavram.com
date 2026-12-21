import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { createAppServer } from '../server.mjs'

const server = createAppServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const evidence = process.env.EVIDENCE_DIR
if (evidence) await fs.mkdir(evidence, { recursive: true })
const publicFile = file => new URL(`../public${file}`, import.meta.url)
const ctManifest = JSON.parse(await fs.readFile(publicFile('/assets/ct-s0011/manifest.json'), 'utf8'))
const ctDisplay = ctManifest.display
const frameLabels = async index => JSON.parse(await fs.readFile(publicFile(ctManifest.frames[index].labels), 'utf8')).contours
const frameHu = async index => {
  const bytes = await fs.readFile(publicFile(ctManifest.frames[index].hu))
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
}
// Grey level the page must paint for a stored HU value under window W/L (canvas bytes round like Uint8ClampedArray).
const windowed = (hu, width, level) => new Uint8ClampedArray([((hu - (level - width / 2)) / width) * 255])[0]
const defaultGroups = ctManifest.groups.filter(group => group.defaultOn)
const visibleStructures = groups => ctManifest.groups.filter(group => groups.includes(group.id)).flatMap(group => group.structures)

try {
  for (const width of [1440, 1024, 768, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: width === 320 ? 'reduce' : 'no-preference' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base)

    assert.match(await page.locator('.hero h1').innerText(), /I’m Udi\.\s*I build research tools\./)
    assert.match(await page.locator('.hero-copy p').innerText(), /Medical Physics PhD student at UW-Madison/)
    assert.equal(await page.locator('.hero a[href="#featured-work"]').count(), 1)
    assert.equal(await page.locator('#featured-work .home-software-project').count(), 3)
    assert.deepEqual(await page.locator('.home-software-project h3').allTextContents(), ['CT Forge', 'VoxelWeave Designer', 'RSNA Explorer'])
    assert.match(await page.locator('.desk-strip').innerText(), /Public project snapshot, October 24, 2026/i)
    assert.match(await page.locator('.curated-motorsport').innerText(), /Arrow McLaren IndyCar/)
    for (const selector of ['.ct-demo', '.home-software', '.desk-strip']) {
      assert.doesNotMatch(await page.locator(selector).innerText(), /Motorsport|racing/i, `${selector} does not add a new racing promotion`)
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `home has no overflow at ${width}px`)

    const firstReveal = page.locator('#featured-work .home-reveal').first()
    assert.equal(await firstReveal.evaluate(element => getComputedStyle(element).opacity), '1', 'below-fold work stays visible without an observer')
    const headerHeight = await page.locator('.site-header').evaluate(element => element.getBoundingClientRect().height)
    assert.ok(headerHeight <= 80, 'header remains compact')
    if (width >= 1024) {
      const headingLines = await page.locator('.hero h1').evaluate(element => element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight))
      assert.ok(headingLines <= 2.1, 'desktop heading fits two lines')
    }
    const heroAction = await page.locator('.hero a.button').boundingBox()
    assert.ok(heroAction.y + heroAction.height < 900, 'primary action is visible in the initial viewport')

    const primaryCta = page.locator('.hero a[href="#featured-work"]')
    await primaryCta.focus()
    await primaryCta.press('Enter')
    await page.waitForFunction(() => document.activeElement?.id === 'featured-work')
    assert.equal(await page.evaluate(() => location.hash), '#featured-work')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('home-software-image')), true, 'next Tab proceeds into featured work')

    const slider = page.getByRole('slider', { name: 'Slice' })
    await slider.focus()
    const initialSlice = Number(await slider.inputValue())
    await slider.press('ArrowRight')
    assert.equal(Number(await slider.inputValue()), initialSlice + 1, 'keyboard changes the real CT slice')
    assert.equal(await page.locator('.ct-canvas').getAttribute('data-slice'), String(initialSlice + 1), 'slice state reaches the rendered CT')
    assert.equal(await slider.getAttribute('max'), String(ctManifest.frames.length - 1))
    assert.equal(await page.locator('.ct-figure figcaption').innerText(), 'Axial CT with official organ labels. Case s0011, TotalSegmentator dataset v2.0.1 (Wasserthal et al.), CC BY 4.0. De-identified public research data, not for diagnosis.')
    assert.match(await page.locator('.ct-demo-copy p').first().innerText(), /^Most of my research starts with images like this one\. /, 'the locked first CT sentence is unchanged')
    assert.equal(await page.locator('.ct-credit a').getAttribute('href'), '/assets/ct-s0011/PROVENANCE.md')
    assert.match(await slider.getAttribute('aria-valuetext'), new RegExp(`^Slice ${initialSlice + 2} of ${ctManifest.frames.length}, source z ${ctManifest.frames[initialSlice + 1].sourceSlice}, ${ctManifest.frames[initialSlice + 1].zMm.toFixed(1)} mm$`))
    {
      // Shepp–Logan sits between the real CT and Scout, and says plainly what it is.
      const order = await page.evaluate(() => [...document.querySelectorAll('main section')].map(section => section.className.split(' ')[0] || section.id))
      assert.deepEqual(order.slice(order.indexOf('ct-demo'), order.indexOf('ct-demo') + 3), ['ct-demo', 'phantom', 'home-scout'], 'phantom follows the CT viewer and precedes Scout')
      assert.match(await page.locator('.phantom-note').innerText(), /Mathematical phantom\. Not patient data and not a clinical image\./)
      assert.deepEqual(await page.getByRole('radiogroup', { name: 'Reconstruction filter' }).getByRole('radio').evaluateAll(inputs => inputs.map(input => input.value)), ['ramp', 'hann', 'shepp-logan'])
    }
    assert.match(await page.locator('#home-scout').innerText(), /thousands of CT orders/)
    assert.equal(await page.locator('#home-scout a[href="/software#software-scout"] span').first().innerText(), 'More about Scout')
    assert.equal(await page.locator('#home-scout figure').count(), 3)
    assert.equal(await page.locator('#home-scout img:not([loading="lazy"])').count(), 0, 'Scout screenshots are lazy')
    {
      // Scout shots open in the same lightbox as the published figures, at the crop's own pixel size.
      const shot = page.locator('#home-scout .scout-shot[data-scene="reader-paper"]')
      const opener = shot.getByRole('button', { name: 'Open the Scout paper reader screenshot full size' })
      assert.equal(await shot.getByRole('button').count(), 1, 'only the capture for the current theme is reachable')
      await opener.scrollIntoViewIfNeeded()
      await opener.locator('img').evaluate(image => image.decode())
      const natural = await opener.locator('img').evaluate(image => [image.naturalWidth, image.naturalHeight, Number(image.getAttribute('width'))])
      assert.deepEqual(natural.slice(0, 2), width <= 600 ? [780, 1188] : [1152, 1066], 'the reader crop has its documented size')
      assert.equal(natural[2], 1152)
      await opener.focus()
      await page.keyboard.press('Enter')
      const lightbox = page.getByRole('dialog', { name: 'Scout · Paper reader' })
      await lightbox.waitFor()
      assert.equal(await lightbox.evaluate(element => element.matches(':modal')), true, 'the Scout lightbox is modal')
      assert.equal(Number(await lightbox.locator('.figure-lightbox-stage img').getAttribute('width')), natural[0])
      assert.equal(await lightbox.locator('.figure-lightbox-foot span').first().innerText(), await shot.locator('figcaption').innerText(), 'the lightbox credit is the caption, with nothing added')
      await page.keyboard.press('Escape')
      await lightbox.waitFor({ state: 'detached' })
      assert.equal(await opener.evaluate(element => element === document.activeElement), true, 'focus returns to the screenshot')
      const columns = await page.locator('.home-scout-supporting').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)
      assert.equal(columns, width <= 768 ? 1 : 2, 'supporting shots stack to one column on narrow screens')
    }
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('main > section, main section')].findIndex(section => section.id === 'home-scout') < [...document.querySelectorAll('main > section, main section')].findIndex(section => section.id === 'featured-work')), true, 'Scout sits before Selected software')
    assert.match(await page.locator('.ct-demo-copy').innerText(), /not a model prediction/)

    if (width === 1440) {
      const viewer = page.locator('.ct-viewer')
      const canvas = page.locator('.ct-canvas')
      const ready = () => page.locator('.ct-canvas[data-loading="false"]').waitFor()
      const failedSrc = ctManifest.frames[0].hu
      await page.route(`**${failedSrc}`, route => route.abort())
      await slider.fill('0')
      await page.getByRole('alert').waitFor()
      assert.match(await page.getByRole('alert').innerText(), /could not load/)
      await page.unroute(`**${failedSrc}`)
      await page.getByRole('button', { name: 'Try again' }).click()
      await ready()

      // Every visible official mask on the plane is drawn exactly as published, and nothing else.
      for (const value of [0, ctDisplay.defaultIndex, ctManifest.frames.length - 1]) {
        await slider.fill(String(value))
        await ready()
        const labels = await frameLabels(value)
        const expected = visibleStructures(defaultGroups.map(group => group.id)).filter(id => labels[id]).map(id => [id, labels[id]])
        const rendered = await page.locator('.ct-image-stage > svg:not(.ct-crosshair) path').evaluateAll(paths => paths.map(path => [path.dataset.structure, path.getAttribute('d')]))
        assert.deepEqual(rendered, expected, `official mask paths match the published frame at viewer slice ${value}`)
        assert.equal(await canvas.getAttribute('data-source-slice'), String(ctManifest.frames[value].sourceSlice))
      }
      await slider.fill(String(ctDisplay.defaultIndex))
      await ready()

      // Live windowing: canvas pixels are the stored HU through each preset's W/L.
      const hu = await frameHu(ctDisplay.defaultIndex)
      const probeVoxel = [75, 110]
      const storedHu = hu[probeVoxel[1] * ctDisplay.crop.w + probeVoxel[0]]
      const pixelAt = ([x, y]) => page.locator('.ct-image-stage canvas').evaluate((element, [px, py]) => element.getContext('2d').getImageData(px, py, 1, 1).data[0], [x, y])
      const presets = page.getByRole('radiogroup', { name: 'Window preset' })
      assert.deepEqual(await presets.getByRole('radio').evaluateAll(inputs => inputs.map(input => input.value)), ['soft', 'lung', 'bone', 'liver'])
      await viewer.focus()
      for (const [key, preset] of ctDisplay.presets.entries()) {
        await page.keyboard.press(String(key + 1))
        await page.locator(`.ct-canvas[data-preset="${preset.id}"][data-window="${preset.windowWidthHu}/${preset.windowLevelHu}"]`).waitFor()
        assert.equal(await page.locator('.ct-mark-window').innerText(), `W ${preset.windowWidthHu} · L ${preset.windowLevelHu}`)
        for (const voxel of [probeVoxel, [10, 100], [155, 180]]) {
          assert.equal(await pixelAt(voxel), windowed(hu[voxel[1] * ctDisplay.crop.w + voxel[0]], preset.windowWidthHu, preset.windowLevelHu), `${preset.id} pixel at ${voxel} is the windowed stored HU`)
        }
      }
      await page.getByRole('slider', { name: 'Width' }).fill('600')
      await page.getByRole('slider', { name: 'Level' }).fill('100')
      await page.locator('.ct-canvas[data-preset="custom"][data-window="600/100"]').waitFor()
      assert.equal(await presets.getByRole('radio', { checked: true }).count(), 0, 'custom W/L leaves no preset selected')
      assert.equal(await pixelAt(probeVoxel), windowed(storedHu, 600, 100))
      await viewer.focus()
      await page.keyboard.press('1')
      await page.locator('.ct-canvas[data-preset="soft"]').waitFor()

      // Classic drag-to-window on the image.
      await page.evaluate(async () => { let last = -1; while (last !== scrollY) { last = scrollY; await new Promise(resolve => setTimeout(resolve, 120)) } })
      let stage = await page.locator('.ct-image-stage').boundingBox()
      await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2)
      await page.mouse.down()
      await page.mouse.move(stage.x + stage.width / 2 + 50, stage.y + stage.height / 2 + 20, { steps: 5 })
      await page.mouse.up()
      assert.equal(await canvas.getAttribute('data-window'), '600/80', 'dragging right widens, dragging down raises the level')
      assert.equal(await viewer.evaluate(element => element === document.activeElement), true, 'pressing on the image focuses the viewer region')
      assert.notEqual(await viewer.evaluate(element => getComputedStyle(element).outlineStyle), 'none', 'the focused viewer shows a focus ring')
      await page.keyboard.press('4')
      await page.locator('.ct-canvas[data-preset="liver"]').waitFor()

      // Keys 1 to 4 never act while focus is outside the viewer.
      await page.locator('.ct-demo-copy .ct-eyebrow').click()
      await page.keyboard.press('2')
      await page.locator('.hero a.button').first().focus()
      await page.keyboard.press('3')
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await canvas.getAttribute('data-preset'), 'liver', 'keys outside the viewer do not change the preset')
      await viewer.focus()
      await page.keyboard.press('Tab')
      assert.equal(await page.getByRole('radio', { name: 'Liver' }).evaluate(element => element === document.activeElement), true, 'Tab moves from the viewer region to the checked preset')
      await page.keyboard.press('Shift+Tab')
      assert.equal(await viewer.evaluate(element => element === document.activeElement), true, 'the viewer region is reachable by Tab')
      await page.keyboard.press('1')

      // Slice keys on the viewer region and on the native range.
      await page.keyboard.press('ArrowRight')
      assert.equal(Number(await slider.inputValue()), ctDisplay.defaultIndex + 1, 'arrow keys on the viewer move one slice')
      await page.keyboard.press('PageDown')
      assert.equal(Number(await slider.inputValue()), ctDisplay.defaultIndex - 4, 'PageDown on the viewer jumps five slices')
      await page.keyboard.press('Home')
      assert.equal(Number(await slider.inputValue()), 0)
      await page.keyboard.press('End')
      assert.equal(Number(await slider.inputValue()), ctManifest.frames.length - 1)
      await slider.fill(String(ctDisplay.defaultIndex))
      await slider.focus()
      await slider.press('PageDown')
      assert.equal(Number(await slider.inputValue()), ctDisplay.defaultIndex - 5, 'PageDown on the slider steps five slices')
      await slider.press('PageUp')
      await ready()
      assert.equal(await page.locator('.ct-readout').innerText(), `Slice ${ctDisplay.defaultIndex + 1} / ${ctManifest.frames.length} · source z ${ctManifest.frames[ctDisplay.defaultIndex].sourceSlice} · ${ctManifest.frames[ctDisplay.defaultIndex].zMm.toFixed(1)} mm`)

      // Scale bar: 50 mm at 1.5 mm per voxel across the 311-voxel crop.
      await page.evaluate(async () => { let last = -1; while (last !== scrollY) { last = scrollY; await new Promise(resolve => setTimeout(resolve, 120)) } })
      stage = await page.locator('.ct-image-stage').boundingBox()
      const scale = await page.locator('.ct-scale').boundingBox()
      assert.ok(Math.abs(scale.width - (50 / ctDisplay.pixelSpacingMm / ctDisplay.crop.w) * stage.width) < 1.5, 'scale bar is 5 cm')
      assert.deepEqual(await page.locator('.ct-orientation').allInnerTexts(), ['R', 'L'])

      // HU readout names the official mask under the cursor, only while that mask is shown.
      const hoverVoxel = async ([x, y]) => page.mouse.move(stage.x + ((x + 0.5) / ctDisplay.crop.w) * stage.width, stage.y + ((y + 0.5) / ctDisplay.crop.h) * stage.height)
      await hoverVoxel(probeVoxel)
      await page.locator('.ct-hu').waitFor()
      assert.equal(await page.locator('.ct-hu').innerText(), `${storedHu} HU · Liver`, 'readout is the stored voxel and its official label')
      const liver = page.getByRole('checkbox', { name: 'Liver' })
      assert.equal(await liver.isChecked(), true)
      assert.deepEqual(await page.locator('.ct-organs > .ct-organ-list input:checked').evaluateAll(inputs => inputs.length), defaultGroups.length, 'default organ groups are on')
      await liver.uncheck()
      assert.equal(await page.locator('path[data-structure="liver"]').count(), 0, 'turning Liver off removes its outline')
      await hoverVoxel([probeVoxel[0] + 1, probeVoxel[1]])
      await hoverVoxel(probeVoxel)
      await page.waitForFunction(text => document.querySelector('.ct-hu')?.textContent === text, `${storedHu} HU`)
      await liver.check()
      assert.equal(await page.locator('path[data-structure="liver"]').count(), 1)
      await page.getByRole('slider', { name: 'Outline opacity' }).fill('40')
      assert.equal(await page.locator('.ct-image-stage > svg:not(.ct-crosshair)').evaluate(element => element.style.opacity), '0.4')
      await hoverVoxel([2, 100])
      await page.waitForFunction(() => /^-\d+ HU$/.test(document.querySelector('.ct-hu')?.textContent ?? ''))
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('.ct-hu').count(), 0, 'Escape hides the readout')
      await page.mouse.move(0, 0)

      // Remaining nonempty structures sit behind "More structures"; empty masks are never offered.
      const more = page.locator('.ct-more')
      assert.equal(await more.locator('summary').innerText(), `More structures (${ctManifest.groups.length - defaultGroups.length})`)
      assert.equal(await page.getByRole('checkbox', { name: 'Ribs' }).isVisible(), false)
      await more.locator('summary').click()
      await page.getByRole('checkbox', { name: 'Ribs' }).check()
      const labels = await frameLabels(ctDisplay.defaultIndex)
      const ribs = ctManifest.groups.find(group => group.id === 'ribs').structures.filter(id => labels[id])
      assert.ok(ribs.length > 0)
      assert.equal(await page.locator('path[data-structure^="rib_"]').count(), ribs.length, 'ribs outlines appear')
      assert.equal(await page.getByRole('checkbox', { name: /brain/i }).count(), 0, 'empty masks are hidden')
      assert.deepEqual(ctManifest.groups.flatMap(group => group.structures).length, 108, 'every nonempty official mask is offered')
      await page.getByRole('checkbox', { name: 'Ribs' }).uncheck()
      await page.getByRole('slider', { name: 'Outline opacity' }).fill('85')

      // Shepp–Logan: a real reconstruction, recomputed for every control.
      const phantom = page.locator('section.phantom')
      await phantom.scrollIntoViewIfNeeded()
      await page.locator('section.phantom[data-ready="true"]').waitFor()
      const rmse = async () => Number(await phantom.locator('.phantom-rmse').innerText())
      const rampError = await rmse()
      assert.ok(rampError > 0.02 && rampError < 0.1, `ramp FBP at 180 views is close to the phantom (RMSE ${rampError})`)
      for (const name of ['Hann', 'Shepp–Logan']) {
        await phantom.getByRole('radio', { name }).check()
        await page.locator(`section.phantom[data-filter="${name === 'Hann' ? 'hann' : 'shepp-logan'}"]`).waitFor()
        assert.notEqual(await rmse(), rampError, `${name} filter changes the reconstruction`)
      }
      await phantom.getByRole('radio', { name: 'Ramp' }).check()
      await phantom.getByRole('slider', { name: 'Projections' }).fill('12')
      await page.locator('section.phantom[data-projections="12"]').waitFor()
      assert.ok(await rmse() > rampError * 1.5, 'few projections streak')
      assert.equal(await phantom.locator('.phantom-well-sinogram canvas').getAttribute('height'), '12', 'one sinogram row per projection')
      await phantom.getByRole('slider', { name: 'Projections' }).fill('180')
      await phantom.getByRole('slider', { name: 'Angle range' }).fill('90')
      await page.locator('section.phantom[data-angle-range="90"]').waitFor()
      assert.ok(await rmse() > rampError * 1.5, 'limited angle range degrades the reconstruction')
      await phantom.getByRole('slider', { name: 'Angle range' }).fill('180')
      await phantom.getByRole('radio', { name: 'Original 1974' }).check()
      await page.locator('section.phantom[data-amplitudes="original"]').waitFor()
      assert.match(await phantom.locator('figcaption').first().innerText(), /display 1\.00–1\.04/)
      await phantom.getByRole('radio', { name: 'Modified' }).check()
    }

    const box = await slider.boundingBox()
    assert.ok(box && box.width > 90, 'range control has a usable pointer target')
    assert.equal(await slider.isEnabled(), true, 'native range remains available to pointer and touch input')

    assert.deepEqual(errors, [])
    if (evidence) await page.screenshot({ path: path.join(evidence, `homepage-${width}-light.png`), fullPage: true })
    await context.close()
  }

  const noJsContext = await browser.newContext({ viewport: { width: 390, height: 900 }, javaScriptEnabled: false })
  const noJsPage = await noJsContext.newPage()
  await noJsPage.goto(base)
  assert.match(await noJsPage.locator('.hero h1').innerText(), /I’m Udi\.\s*I build research tools\./)
  assert.equal(await noJsPage.locator('#featured-work .home-reveal').first().evaluate(element => getComputedStyle(element).opacity), '1', 'no-JS homepage content remains visible')
  assert.equal(await noJsPage.locator('.ct-viewer img.ct-preview').getAttribute('src'), ctDisplay.preview, 'no-JS output includes the default real CT plane')
  assert.ok(await noJsPage.locator('.ct-image-stage path[data-structure="liver"]').count(), 'no-JS output includes the official liver outline')
  assert.equal(await noJsPage.locator('.ct-hu').innerText(), '71 HU · Liver', 'the default readout marks a liver voxel before any hover')
  assert.equal(await noJsPage.locator('.ct-viewer').getAttribute('tabindex'), '0')
  await noJsContext.close()

  console.log('PASS homepage: hero focus flow, real HU windowing and official TotalSegmentator masks, Shepp–Logan FBP controls, loading failure/retry, keyboard/pointer controls, no-JS/reduced-motion behavior, source-backed projects, preserved motorsport, dated desk strip, and 1440/1024/768/390/320 responsive layouts.')
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
}
