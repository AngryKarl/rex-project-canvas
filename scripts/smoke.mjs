import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    colorScheme: 'light',
    offline: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  const requests = []
  const errors = []
  context.on('request', (req) => {
    if (!/^(file|blob|data):/.test(req.url())) requests.push(req.url())
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('websocket', (socket) => requests.push(socket.url()))
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  const ui = (name) => page.locator(`[data-ui="${name}"]`)
  const card = (id) => page.locator(`[data-card-id="${id}"]`)
  const state = (id, status) => page.locator(`[data-card-id="${id}"][data-status="${status}"]`).waitFor()
  const edge = (source, target) => page.locator(`button[data-handoff="${source}:${target}"]`)
  const branch = edge('work-1', 'review')
  const goal = '比较三家物流商的时效、价格和服务，输出选型建议'
  async function download(button, name) {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
    assert.equal(file.suggestedFilename(), name)
    return text(await file.createReadStream())
  }
  async function screenshot(name) {
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await page.screenshot({
      path: fileURLToPath(new URL(`../docs/${name}.png`, import.meta.url)),
      animations: 'disabled',
      caret: 'hide',
    })
  }

  await page.goto(new URL('../out/try.html', import.meta.url).href)
  await state('brief', 'ready')
  const capture = process.argv.includes('--screenshots')
  if (capture) {
    await mkdir(new URL('../docs/', import.meta.url), { recursive: true })
    await ui('next').click()
    assert.match(await ui('copy').inputValue(), /独立书店/)
    await ui('approve').click()
    await state('brief', 'approved')
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge-path').length === 7)
    await screenshot('board')
  }
  await ui('new').click()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')), true)
  await ui('goal').fill(goal)
  assert.equal(await ui('plan').evaluate((button) => getComputedStyle(button).color), 'rgb(255, 255, 255)')
  if (capture) await screenshot('goal')
  await ui('generate').click()

  const marker = '测试记录-' + randomUUID()
  const ids = ['brief', 'work-1', 'work-2', 'work-3', 'review', 'result']
  await state('result', 'blocked')
  assert.equal(await page.locator('[data-card-id]').count(), ids.length)
  await page.waitForFunction(() => document.querySelectorAll('button[data-handoff]').length === 7)
  // Browsing a flow must not move its cards or change the project.
  const saved = () => page.evaluate(() => localStorage.getItem('rex-project-canvas-v2'))
  const before = await saved()
  assert(before)
  await card('brief').locator('.rex-card-title').click()
  for (const [key, id] of [
    ['ArrowRight', 'work-2'],
    ['ArrowUp', 'work-1'],
    ['ArrowDown', 'work-2'],
    ['ArrowRight', 'review'],
    ['ArrowLeft', 'work-2'],
  ]) {
    await page.keyboard.press(key)
    assert.equal(await page.locator('.react-flow__node.selected:focus').getAttribute('data-id'), id)
  }
  await page.keyboard.press('Enter')
  assert.equal(
    await page.locator('.rc-node h2').innerText(),
    await card('work-2').locator('.rex-card-title').innerText(),
  )
  await ui('copy').press('ArrowLeft')
  assert(await ui('copy').evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.rc-node').count(), 0)
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-id') === 'work-2')
  // Selecting a card surfaces one contextual action pill without mutating the board or viewport.
  await card('brief').locator('.rex-card-title').click()
  await ui('node-action').waitFor()
  assert.equal(await ui('node-action').count(), 1)
  assert.equal(await ui('node-action').getAttribute('data-kind'), 'prepare')
  await page.keyboard.press('Escape')
  assert.equal(await ui('node-action').count(), 0)

  const pane = page.locator('.react-flow__pane')
  const viewport = page.locator('.react-flow__viewport')
  const camera = () => viewport.evaluate((el) => {
    const { e, f, a } = new DOMMatrix(getComputedStyle(el).transform)
    return { x: e, y: f, zoom: a }
  })
  const initial = await camera()
  await pane.dispatchEvent('wheel', { deltaX: 40, deltaY: -30, cancelable: true })
  const moved = await camera()
  assert.equal(moved.zoom, initial.zoom)
  assert(moved.x < initial.x && moved.y > initial.y)
  await pane.dispatchEvent('wheel', { ctrlKey: true, deltaY: -10, cancelable: true })
  assert((await camera()).zoom > moved.zoom)
  await page.locator('[data-action=fit]').click()
  assert.equal(await saved(), before)
  await card('brief').locator('.rex-card-title').click()
  const position = await card('brief').boundingBox()
  await page.keyboard.press('Shift+ArrowRight')
  assert((await card('brief').boundingBox()).x > position.x)
  await ui('undo').click()
  assert.deepEqual(await card('brief').boundingBox(), position)
  await branch.press('Enter')
  assert.equal(await ui('handoff').getAttribute('data-kind'), 'waiting')
  assert.equal(await ui('handoff-current').count(), 0)
  await page.keyboard.press('Escape')
  assert.ok(await branch.evaluate((node) => node === document.activeElement))
  for (const id of ids) {
    await state(id, 'ready')
    if (id === 'work-1') {
      await ui('parallel').click()
      assert.equal(await ui('parallel-option').count(), 3)
      await ui('parallel-option').nth(1).click()
      assert.equal(
        await page.locator('.rc-node h2').innerText(),
        await card('work-2').locator('.rex-card-title').innerText(),
      )
      await ui('close').click()
    }
    if (id === 'work-3') assert.match(await card('review').innerText(), /2\/3/)
    if (id === 'review') {
      assert.equal(await page.locator('.react-flow__node.selected').getAttribute('data-id'), 'review')
      assert.equal(await ui('node-action').getAttribute('data-kind'), 'prepare')
      await branch.click()
      assert.equal(await ui('handoff').getAttribute('data-kind'), 'ready')
      assert.equal(await ui('handoff-current').innerText(), marker + '-work-1')
      await ui('handoff-close').click()
    }
    await ui('next').click()
    if (id === 'brief') assert.equal(await ui('copy').inputValue(), goal)
    else await ui('copy').fill(`${marker}-${id}`)
    await ui('approve').click()
    await state(id, 'approved')
  }

  await branch.click()
  assert.equal(await ui('handoff').getAttribute('data-kind'), 'used')
  await ui('handoff-close').click()

  // A second page should migrate a 0.5 shelf without changing the old record.
  const old = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem('rex-project-canvas-v2') || localStorage.getItem('rex-project-canvas-v1'),
    ),
  )
  for (const b of old.boards) {
    delete b.origins
    delete b.records
    delete b.contexts
    for (const copies of Object.values(b.log))
      for (const entry of copies) {
        delete entry.at
        delete entry.refs
        delete entry.origins
      }
  }
  await page.evaluate((old) => {
    localStorage.setItem('rex-project-canvas-v1', JSON.stringify(old))
    localStorage.removeItem('rex-project-canvas-v2')
  }, old)
  await page.reload()
  await state('result', 'approved')
  await page.waitForFunction(() => !!localStorage.getItem('rex-project-canvas-v2'))
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('rex-project-canvas-v1'))), old)
  await page.evaluate(() => localStorage.removeItem('rex-project-canvas-v1'))
  assert.match(await ui('next').textContent(), /导出 Markdown/)
  const markdown = await download(ui('next'), 'delivery.md')
  assert.ok(markdown.includes(goal))
  for (const id of ids.slice(1)) assert.ok(markdown.includes(`${marker}-${id}`))

  await ui('records').click()
  await ui('capture').click()
  await ui('clip-message').fill('omitted line\nselected line')
  await ui('clip-preview').waitFor()
  await ui('clip-start').fill('2')
  await ui('clip-target').selectOption('work-1')
  assert.equal(await ui('clip-preview').textContent(), 'selected line')
  await ui('clip-cancel').click()
  assert.equal(await ui('source-item').count(), 0)
  await ui('records-results').click()
  await ui('result-result').click()
  assert.equal(await ui('approve').count(), 0)
  await ui('receipt-from').click()
  assert.equal(await page.locator('.rc-highlight pre').innerText(), marker + '-review')
  await ui('record-back').click()
  await ui('record-back').click()
  assert.equal(await ui('records-results').getAttribute('aria-pressed'), 'true')
  await ui('records-notes').click()
  await ui('new-decision').click()
  const privateNote = 'Decision-' + randomUUID()
  await ui('note-text').fill(privateNote)
  await ui('note-why').fill('A test constraint')
  await ui('target-work-1').check()
  await ui('save-note').click()
  await ui('close-records').click()
  await page.reload()
  await state('work-1', 'stale')
  await state('review', 'stale')
  await state('work-2', 'approved')
  await ui('impact').click()
  for (const [id, expected] of [
    ['work-1', 'root'],
    ['review', 'direct'],
    ['result', 'indirect'],
    ['work-3', 'unrelated'],
  ]) {
    assert.equal(await card(id).getAttribute('data-impact'), expected)
  }
  await ui('exit-impact').click()
  await card('work-2').locator('button').click()
  assert.ok(!(await page.locator('.rc-panel').textContent()).includes(privateNote))
  await ui('close').click()
  await ui('next').click()
  assert.ok((await page.locator('.rc-panel').textContent()).includes(privateNote))
  await ui('approve').click()
  await ui('next').click()
  await ui('approve').click()
  await ui('next').click()
  await ui('approve').click()
  await state('result', 'approved')
  await card('work-1').locator('button').click()
  await ui('preview-impact').click()
  assert.equal(await card('result').getAttribute('data-impact'), 'indirect')
  await ui('exit-impact').click()
  // A changed input affects the review and delivery, leaving its siblings intact.
  await card('work-1').getByRole('button').click()
  const revision = marker + '-修订稿'
  await ui('copy').fill(revision)
  await ui('close').click()
  await state('work-1', 'draft')
  await branch.click()
  assert.equal(await ui('handoff-current').count(), 0)
  assert.ok(!(await ui('handoff').innerText()).includes(revision))
  await ui('handoff-close').click()
  await page.reload()
  await state('work-1', 'draft')
  for (const id of ['review', 'result']) await state(id, 'stale')
  for (const id of ['work-2', 'work-3']) await state(id, 'approved')
  assert.doesNotMatch(await ui('next').textContent(), /导出 Markdown/)
  await ui('more').click()
  const exportButton = page.locator('nav').getByRole('button', { name: '导出 Markdown' })
  assert.ok(await exportButton.isDisabled())

  // A reusable template contains the plan, without drafts or approved text.
  const template = await download(ui('template'), 'canvas.json')
  assert.ok(!template.includes(marker) && !template.includes(privateNote))
  const plan = JSON.parse(template)
  assert.deepEqual(Object.keys(plan).sort(), ['cards', 'goal', 'title'])
  assert.equal(plan.goal, goal)
  assert.deepEqual(
    plan.cards.map((c) => c.id),
    ids,
  )

  await ui('next').click()
  assert.equal(await ui('copy').inputValue(), revision)
  await ui('approve').click()
  await state('work-1', 'approved')
  for (const id of ['review', 'result']) await state(id, 'stale')
  await ui('impact').click()
  assert.equal(await card('work-1').getAttribute('data-impact'), 'root')
  assert.equal(await card('review').getAttribute('data-impact'), 'direct')
  await branch.click()
  assert.equal(await ui('handoff').getAttribute('data-kind'), 'changed')
  assert.equal(await ui('handoff-previous').innerText(), marker + '-work-1')
  assert.equal(await ui('handoff-current').innerText(), revision)
  assert.equal(await ui('handoff-origin').count(), 0)
  assert.ok(!(await ui('handoff').innerText()).includes(privateNote))
  await ui('handoff-lead').click()
  assert.ok(!(await ui('change-preview').innerText()).includes(revision))
  await ui('change-evidence').check()
  assert.ok((await ui('change-preview').innerText()).includes(revision))
  assert.ok(!(await ui('change-preview').innerText()).includes(privateNote))
  await page.keyboard.press('Escape')
  assert.equal(await ui('change-brief').count(), 0)
  assert.ok(await ui('handoff-lead').evaluate((el) => document.activeElement === el))
  await ui('handoff-results').click()
  await ui('handoff-version').first().click()
  assert.equal(await page.locator('.rc-highlight pre').innerText(), marker + '-review')
  await ui('record-back').click()
  assert.equal(await ui('handoff-results').getAttribute('aria-pressed'), 'true')
  await ui('handoff-notes').click()
  assert.ok(!(await ui('handoff').innerText()).includes(privateNote))
  await page.keyboard.press('Escape')
  assert.equal(await card('review').getAttribute('data-impact'), 'direct')
  await ui('exit-impact').click()
  await ui('more').click()
  assert.ok(await exportButton.isDisabled())
  await page.keyboard.press('Escape')
  await ui('next').click()
  await ui('copy').fill(marker + '-review-v2')
  await ui('approve').click()
  await ui('next').click()
  await ui('copy').fill(marker + '-final-v2')
  await ui('approve').click()
  const revised = await download(ui('next'), 'delivery.md')
  assert.ok(!revised.includes(privateNote))
  assert.ok(revised.includes(revision) && revised.includes(marker + '-final-v2'))
  // Approved cards surface their actual approved conclusion preview directly on the canvas.
  assert.equal(await card('result').locator('.rex-card-task').getAttribute('data-preview'), 'approved')
  assert.match(await card('result').locator('.rex-card-task').innerText(), new RegExp(marker + '-final-v2'))
  // Deliverable-only export omits internal upstream results.
  await ui('more').click()
  const deliverable = await download(ui('export-deliverable'), 'deliverable.md')
  assert.ok(deliverable.includes(marker + '-final-v2'))
  assert.ok(!deliverable.includes(revision))
  // Add a card on the canvas and undo it cleanly.
  await ui('add-card').click()
  assert.equal(await page.locator('[data-card-id]').count(), ids.length + 1)
  await ui('close').click()
  await ui('undo').click()
  assert.equal(await page.locator('[data-card-id]').count(), ids.length)
  // Project review starts from a redacted summary and shows the impact before an edit.
  await ui('lead').click()
  await ui('lead-review').click()
  await ui('lead-preview').click()
  const review = await ui('lead-prompt').textContent()
  assert(!review.includes(marker) && !review.includes(privateNote))
  await ui('lead-details').check()
  assert((await ui('lead-prompt').textContent()).includes(privateNote))
  await ui('lead-manual').click()
  const edit = JSON.stringify({
    card: 'work-2',
    field: 'check',
    value: 'Compare totals',
    reason: 'Check rates',
  })
  await ui('lead-json').fill(edit)
  await ui('lead-parse').click()
  await ui('lead-diff').waitFor()
  await state('work-2', 'approved')
  assert.equal(await card('review').getAttribute('data-impact'), 'direct')
  assert.equal(await card('result').getAttribute('data-impact'), 'indirect')
  const right = await card('result').boundingBox()
  const panel = await page.locator('.rc-lead').boundingBox()
  assert(right.x + right.width < panel.x, 'The panel must leave room for all affected cards')
  await ui('lead-dismiss').click()
  await ui('lead-manual').click()
  await ui('lead-json').fill(edit)
  await ui('lead-parse').click()
  await ui('lead-apply').click()
  await state('work-2', 'stale')
  await state('work-1', 'approved')
  await state('result', 'stale')
  await ui('lead-close').click()
  await ui('undo').click()
  await state('result', 'approved')
  await ui('more').click()
  await ui('forget').click()
  await ui('delete').click()
  await page.reload()
  await page.locator('.rex-card').first().waitFor()
  assert.ok(!(await page.evaluate((marker) => JSON.stringify(localStorage).includes(marker), marker)))
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'canvas.json', mimeType: 'application/json', buffer: Buffer.from(template) })
  await state('brief', 'ready')
  await ui('next').click()
  assert.equal(await ui('copy').inputValue(), goal)
  await ui('close').click()
  await ui('more').click()
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Open ' + plan.cards[0].title }).waitFor()
  // The goal stays local until someone explicitly requests a native draft.
  const beforePlanning = await page.evaluate(() => JSON.stringify(localStorage))
  await ui('new').click()
  await ui('goal').fill('Plan a summer event. Limit 30 seats. Deliver a staffing plan.')
  await ui('plan').click()
  await ui('plan-preview').click()
  const prompt = await ui('plan-prompt').textContent()
  assert(prompt.includes('REX_PROJECT_PLAN') && !prompt.includes(marker) && !prompt.includes(goal))
  await ui('plan-local').click()
  await ui('plan-proposal').waitFor()
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), beforePlanning)
  await ui('plan-apply').click()
  await state('brief', 'ready')
  await ui('next').click()
  assert.match(await ui('copy').inputValue(), /Limit 30 seats/)
  // Exercise the settings through the public offline build. These are local
  // prompt and approval checks. Actual tool execution requires a DSH host.
  await ui('approve').click()
  await ui('next').click()
  await ui('settings').click()
  await ui('capabilities').locator('summary').click()
  assert.equal(await ui('calc').isChecked(), false)
  await ui('calc').check()
  await ui('skill-cost').check()
  await ui('scope-goal').uncheck()
  await ui('scope-notes').selectOption('none')
  await ui('rule-limit').fill('40')
  await ui('rule-section').fill('Estimate')
  await ui('rule-required').fill('CNY')
  await ui('rule-forbidden').fill('paid')
  await ui('save-settings').click()
  await ui('active-capabilities').waitFor()
  const brief = await page
    .locator('.rc-panel details')
    .filter({ hasText: 'Preview brief' })
    .locator('pre')
    .textContent()
  assert(brief.includes('rex_calculate') && brief.includes('Cost review'))
  assert(!brief.includes('Limit 30 seats'))
  await ui('copy').fill('paid')
  assert.match(await ui('checks').textContent(), /Failed checks · 3/)
  assert(await ui('approve').isDisabled())
  await ui('copy').fill('Estimate\n70 CNY')
  assert.match(await ui('checks').textContent(), /Format checks passed/)
  await ui('approve').click()
  await state('work-1', 'approved')
  await page.reload()
  await state('work-1', 'approved')
  await card('work-1').locator('button').first().click()
  await ui('versions').click()
  assert.match(await ui('version-capabilities').textContent(), /Calculator/)
  await ui('close').click()
  await ui('more').click()
  const cleanPlan = JSON.parse(await download(ui('template'), 'canvas.json'))
  assert(!Object.hasOwn(cleanPlan, 'capabilities'))
  assert(!JSON.stringify(cleanPlan).includes('rex_calculate'))
  await ui('records').click()
  await ui('capture').click()
  await ui('clip-file').setInputFiles({
    name: 'totals.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('unselected row\nItem,40 CNY\nexcluded row'),
  })
  await ui('clip-preview').waitFor()
  await page.locator('[data-ui="clip-line"][data-line-number="2"]').click()
  await ui('clip-target').selectOption('work-1')
  await ui('clip-save').click()
  assert.match(await ui('copy').inputValue(), /Item,40 CNY/)
  await ui('close').click()
  await page.reload()
  await ui('records').click()
  await ui('records-info').click()
  assert.equal(await ui('source-item').count(), 1)
  assert.match(await ui('clip-source').textContent(), /totals\.csv · L2/)
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /unselected row|excluded row/)
  await ui('source-result').click()
  assert.match(await ui('copy').inputValue(), /Item,40 CNY/)
  assert.deepEqual(requests, [], 'Unexpected network activity')
  assert.deepEqual(errors, [], 'Browser errors')
  console.log(
    'Offline canvas passed keyboard, pan, zoom, undo, records, source selection, handoffs, lead preview, approval, reload, export, template privacy, capability and revision checks.',
  )
} finally {
  await browser.close()
}
