export const KEEPS_SELECTION_SELECTOR = '[data-keeps-selection]'

/** For controls that act on the selected text. A mouse press would clear the selection, and with it
 *  the control, before the click lands; a tap on them is no tap away from it either. */
export const KEEP_SELECTION_PROPS = {
  dataSet: { keepsSelection: '' },
  onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault()
}
