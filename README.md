# SCOUT synthetic review subset

Existing deterministic source and synthetic controls only. No production data, original Git history, server adapter, deployment configuration, credentials or live evidence. This is a partial review pack, not the whole SCOUT application. The canonical application remains in its existing private release repository.

Run `npm test` with Node 22 or newer. No npm install, external dependency, model call, provider or database required. Tests use fabricated people, domains and verification fields. They must never be treated as authenticated observations. No test performs live profile verification.

SOURCE-MANIFEST.json binds the copied files to their working-tree bytes. Historical base commit alone does not identify the uncommitted implementation. Recheck digests and screen new changes before export. Source/privacy checks are bounded, not a guarantee against every possible sensitive value.

Review only a named unresolved correctness issue. Return file/line, impact and a minimal synthetic failing test. No architecture restart, access request or deployment recommendation. Apply any accepted fix to the canonical checkout through its release gates, not directly from this subset.
