/** A tap on a workspace's row shows its sessions; its long-press menu opens the workspace. */
export async function openFromRowMenu(page, name) {
  const shown = (text) => page.getByText(text, { exact: true }).locator('visible=true').first()
  await shown(name).click({ delay: 800 })
  await shown('Open workspace').click()
}

/** A workspace starts folded to one row; a tap anywhere on it opens it to a row per session. */
export const WORKSPACE_FOLD_SCENARIO = {
  id: 'host-workspace-sessions-fold',
  routes: ['/h/[hostId]'],
  initialRoute: { pathname: '/h/mock-host' },
  mockOptions: { forkedChats: true },
  async run({ page, settle }) {
    const visible = (locator) => locator.locator('visible=true').first()
    const toggle = visible(page.getByRole('button', { name: /^forks, .*4 sessions/ }))
    const session = visible(page.getByRole('button', { name: /^Claude Chat, / }))
    await toggle.waitFor()
    await settle()
    if (await session.count()) {
      throw new Error('A workspace shows its sessions before it is opened')
    }
    // On its name, which opened the workspace's page before.
    await visible(page.getByText('forks', { exact: true })).click()
    await session.waitFor()
    await settle()
    // Each session holds its own Close behind it, drawn only once the row is swiped aside.
    const close = page.getByRole('button', { name: /^Close / })
    const closeUncovered = (wanted) =>
      page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('[role="button"][aria-label^="Close "]')].some(
            (node) => getComputedStyle(node.parentElement).opacity !== '0'
          ) === expected,
        wanted
      )
    await closeUncovered(false)
    const shown = await close.count()
    if (shown !== 4) {
      throw new Error(`An open workspace shows ${shown} of its 4 sessions`)
    }
    const { x, y, width, height } = await session.boundingBox()
    await page.mouse.move(x + width * 0.8, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width * 0.3, y + height / 2, { steps: 10 })
    await page.mouse.up()
    await closeUncovered(true)
    // A tap on the swiped row puts it back.
    await settle()
    await page.waitForTimeout(500)
    await page.mouse.click(x + width * 0.3, y + height / 2)
    await closeUncovered(false)
    await toggle.click()
    await session.waitFor({ state: 'detached' })
  }
}
