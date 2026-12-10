# Align VS Code minimum with type definitions

## Context

The dependency update to `@types/vscode@1.146.0` fails the `Package VSIX`
check. `vsce` rejects a VS Code type-definition version newer than the
extension's `engines.vscode` minimum (`^1.90.0`).

## Decision

Raise the extension minimum to `^1.146.0`, preserving the dependency update
and accepting that VS Code 1.90 through 1.145 are no longer supported. Keep
testing the current stable VS Code release as well as the new minimum.

## Scope

- Update `package.json`'s VS Code engine range to `^1.146.0`.
- Change the minimum-version entry in the CI extension-host matrix to
  `1.146.0`.
- Update the README minimum-engine testing instructions and the existing
  design spec's engine statement.
- Verify packaging, typechecking, lint, and tests for the changed package and
  minimum-engine policy.

No runtime feature behavior changes; the change is an explicit compatibility
policy update needed to align the declared minimum with the selected typings.
