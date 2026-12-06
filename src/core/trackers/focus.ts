export type FocusEvent = 'devevents.editor.focus.gained' | 'devevents.editor.focus.lost'

// Window focus transitions; the state at activation is a baseline.
export class FocusTracker {
  #focused: boolean

  constructor(initial: boolean) {
    this.#focused = initial
  }

  update(focused: boolean): FocusEvent | undefined {
    if (focused === this.#focused) {
      return undefined
    }
    this.#focused = focused
    return focused ? 'devevents.editor.focus.gained' : 'devevents.editor.focus.lost'
  }
}
