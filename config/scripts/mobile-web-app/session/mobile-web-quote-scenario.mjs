/** Quoting a reply, whole or in part, must never lose what is already typed. */
export async function quoteIntoDraft({ page, post, settle }, reply) {
  const visible = (locator) => locator.locator('visible=true').first()
  const button = (name) => visible(page.getByRole('button', { name, exact: true }))
  const field = visible(page.locator('.ProseMirror'))
  const draftHolds = async (text) => {
    await settle()
    // The field draws each line of the draft as one paragraph, blank lines included.
    const held = (await field.locator(':scope > p').allTextContents()).join('\n')
    if (held !== text) {
      throw new Error(`Draft holds ${JSON.stringify(held)}, not ${JSON.stringify(text)}`)
    }
  }
  const select = (drawn, words) =>
    drawn.evaluate((node, wanted) => {
      const text = node.firstChild
      const start = text.data.indexOf(wanted)
      getSelection().setBaseAndExtent(text, start, text, start + wanted.length)
    }, words)
  const bar = visible(page.getByTestId('selection-quote-tab'))
  const openReplySheet = async () => {
    await select(visible(page.getByText(reply)), 'OOMKilled')
    await bar.getByRole('button', { name: 'More actions' }).click()
    await button('Select text').waitFor()
    await settle()
  }
  const selectWords = async (words) => {
    await openReplySheet()
    await button('Select text').click()
    // Waits out the slide in: the screen takes the focus as it lands, which drops a selection made before.
    await button('Close').click({ trial: true })
    await settle()
    await selectInScreen(words)
  }
  const selectInScreen = async (words) => {
    // The Select text screen is the last drawn copy of the reply.
    await select(page.getByText(reply).last(), words)
    await visible(page.getByRole('button', { name: 'Quote', disabled: false })).waitFor()
    // The app can ignore a tap for a moment after the page slides in; 600 ms is still too soon.
    await page.waitForTimeout(1500)
  }

  const inChat = 'typed first\n\n> OOMKilled\n\n'
  const saveQuote = async (comment) => {
    await button('Quote').click()
    await visible(page.getByLabel('Add a comment (optional)')).fill(comment)
    await button('Save').click()
    await button('Save').waitFor({ state: 'detached' })
    await settle()
  }

  await field.click()
  await field.pressSequentially('typed first')
  // A held reply leaves its words to the selection, and the bar it raises must not move them.
  const drawn = visible(page.getByText(reply))
  await drawn.click({ delay: 800 })
  await settle()
  if (await button('Select text').count()) {
    throw new Error('Holding a reply opened its sheet instead of selecting its words')
  }
  // A mouse hold selects nothing, so check that a finger's could.
  const selectable = await drawn.evaluate((node) => getComputedStyle(node).webkitUserSelect)
  if (selectable !== 'text') {
    throw new Error(`A finger cannot select the reply's words: user-select is ${selectable}`)
  }
  const before = await drawn.boundingBox()
  await select(drawn, 'OOMKilled')
  await bar.waitFor()
  await settle()
  const after = await drawn.boundingBox()
  if (!before || !after || Math.abs(before.y - after.y) > 1) {
    throw new Error(`The selection bar moved the reply from ${before?.y} to ${after?.y}`)
  }
  await bar.getByRole('button', { name: 'Reply' }).click()
  await bar.waitFor({ state: 'detached' })
  await draftHolds(inChat)

  await openReplySheet()
  await button('Quote').click()
  await button('Select text').waitFor({ state: 'detached' })
  const typed = `${inChat}> ${reply}\n\n`
  await draftHolds(typed)

  // Passages wait beside the draft, and the screen stays open for the next one.
  await selectWords('请调高内存上限')
  await saveQuote('how high?')
  await selectInScreen('OOMKilled')
  await saveQuote('')
  // A tap on a quoted passage opens it again.
  const quoted = await page
    .getByText(reply)
    .last()
    .evaluate((node) => {
      getSelection().removeAllRanges()
      const text = node.firstChild
      const range = document.createRange()
      range.setStart(text, text.data.indexOf('OOMKilled'))
      range.setEnd(text, range.startOffset + 'OOMKilled'.length)
      const { x, y, width, height } = range.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })
  await page.mouse.click(quoted.x, quoted.y)
  await visible(page.getByText('Edit quote')).waitFor()
  await visible(page.getByLabel('Add a comment (optional)')).fill('which pod?')
  await button('Save').click()
  await button('Save').waitFor({ state: 'detached' })
  await settle()
  await post({ type: 'back' })
  await button('Close').waitFor({ state: 'detached' })
  await button('2 quotes').waitFor()
  await draftHolds(typed)

  // A tap as the composer comes back is ignored, in case it was meant for the screen before.
  await page.waitForTimeout(1500)
  await button('Send message').click()
  await button('2 quotes').waitFor({ state: 'detached' })
  await draftHolds('')
  await visible(page.getByText('how high?')).waitFor()
  await visible(page.getByText('which pod?')).waitFor()

  await visible(page.getByText('why is my deploy failing?')).click({ delay: 800 })
  await button('Select text').waitFor()
  await settle()
  if (await button('Quote').count()) {
    throw new Error('Your own message offers Quote')
  }
  await post({ type: 'back' })
  await button('Select text').waitFor({ state: 'detached' })
}
