# 0094 · A release does not repeat what main proved, and npm needs no token

**Status:** accepted (2.0.25). Amends ADR 0029 (the three runs of the suite, one after another) and ADR 0082 (npm publishes with `NPM_TOKEN`).

## Context

From the tag of 2.0.24 to npm took 25 minutes, almost all of it the three passes of the suite on Windows, one after another (6, 12 and 6 minutes). `main` had just run the suite on the commit before; the tagged one only adds `MANIFEST.json.sig`. The push of that signature to `main` started the suite once more. And npm warned at that release that it restricts the tokens that skip the second factor.

## Decision

1. **A tag that only signs runs no suite.** `scripts/release-proof.mjs` asks five things: the tagged commit has one parent, changes only the signature, is on `main`, and the newest run of `main` on that parent ended, in success. Anything else, a doubt or an API that does not answer included, runs the whole suite.
2. **What only a release has is always checked**, in the job `release`: the manifest against the files, its signature, the version of the tag, and the package installed from its own tarball. npm waits for it.
3. **Each pass is a job of its own** (`gate-tests.mjs --pass=default|serial|copy`), so three passes last as long as the slowest. `main` now owes the three on Windows too, because the release relies on it; develop and a pull request keep one there.
4. **The signature alone starts nothing on `main`** (`paths-ignore`; GitHub does not apply path filters to a tag).
5. **npm trusts the workflow** (trusted publishing, OIDC): the run signs in by itself with a short-lived identity and npm adds the provenance. No token is stored in the repository. It needs npm 11.5.1, which is checked before.

## Alternatives considered

- **Keep the suite on the tag, only faster.** It would still test the same files a second time.
- **Trust any green run of the parent.** A run of develop or of a pull request owes fewer passes on Windows.
- **Keep the token and renew it.** A long-lived secret that publishes, for nothing the identity of the run does not give.

## Consequences

- `main` has to be green before the manifest is signed; signed earlier, the tag runs the suite and only takes longer.
- The author registers the workflow once on npmjs.com (package → Settings → Trusted publishing: `LiriRaid`, `waymark`, `verify.yml`, action *npm publish*). npm drops a new registration that publishes nothing in two days, so it is made on the day of the release.
- The time from the tag to npm, and a publish with no token, are only proven by a real release.

Specs: `tests/gate.test.mjs`.
