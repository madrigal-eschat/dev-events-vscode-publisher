export type TabChanges = { opened: string[]; closed: string[] }

// Turns snapshots of the resources shown in editor tabs (one entry per tab,
// across all groups) into file opened/closed transitions: the first tab for a
// resource opens it and closing its last tab closes it. The first snapshot is
// a baseline and reports nothing.
export class TabTracker {
  #open: Set<string> | undefined

  sync(resources: readonly string[]): TabChanges {
    const next = new Set(resources)
    const previous = this.#open
    this.#open = next
    if (previous === undefined) {
      return { opened: [], closed: [] }
    }
    return {
      opened: [...next].filter((resource) => !previous.has(resource)),
      closed: [...previous].filter((resource) => !next.has(resource))
    }
  }
}
