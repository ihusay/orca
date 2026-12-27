/** Commands that place tabs, groups or panes: they answer the layout on screen, so a later one must not get them. */
const LAYOUT_PLACEMENT_COMMANDS: ReadonlySet<string> = new Set([
  'moveTab',
  'moveTabs',
  'moveTabToWorkspace',
  'splitGroup',
  'createEmptyGroup',
  'closeEmptyGroup',
  'movePane',
  'movePaneToTab',
  'movePaneToNewTab'
])

export function isLayoutPlacementCommand(type: unknown): boolean {
  return typeof type === 'string' && LAYOUT_PLACEMENT_COMMANDS.has(type)
}

/** Whether these `layout.apply` params carry a placement. */
export function placesLayout(params: unknown): boolean {
  if (typeof params !== 'object' || params === null || !('command' in params)) {
    return false
  }
  const { command } = params
  return (
    typeof command === 'object' &&
    command !== null &&
    'type' in command &&
    isLayoutPlacementCommand(command.type)
  )
}
