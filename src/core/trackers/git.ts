// Detects branch changes from the git extension's repository state, which
// reports "something changed" without saying what.

export type HeadState =
  // HEAD not loaded yet (the repository is still being scanned).
  | { loaded: false }
  // `branch` is undefined for a detached HEAD.
  | { loaded: true; branch: string | undefined }

export class BranchTracker<K> {
  readonly #branches = new Map<K, string | undefined>()

  // Returns the new branch state when it changed; the first loaded state of a
  // repository is a baseline, not a change.
  observe(repository: K, head: HeadState): { branch: string | undefined } | undefined {
    if (!head.loaded) {
      return undefined
    }
    const known = this.#branches.has(repository)
    const previous = this.#branches.get(repository)
    this.#branches.set(repository, head.branch)
    if (!known || previous === head.branch) {
      return undefined
    }
    return { branch: head.branch }
  }

  forget(repository: K): void {
    this.#branches.delete(repository)
  }
}
