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
  for (const id of ids) {
    await state(id, 'ready')
    await ui('next').click()
    if (id === 'brief') assert.equal(await ui('copy').inputValue(), goal)
    else await ui('copy').fill(`${marker}-${id}`)
    await ui('approve').click()
    await state(id, 'approved')
  }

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
  // Project review starts from a redacted summary and shows the impact before an edit.
  await ui('lead').click()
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
  assert.deepEqual(requests, [], 'Unexpected network activity')
  assert.deepEqual(errors, [], 'Browser errors')
  console.log(
    'Offline canvas passed creation, approval, reload, export, template privacy, capability and revision checks.',
  )
} finally {
  await browser.close()
}
