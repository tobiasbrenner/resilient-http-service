# Contributing

## Prerequisites

- Node.js as defined in [`.nvmrc`](../.nvmrc) (`nvm use`)
- Yarn 1 (`packageManager: yarn@1.22.22`)

```shell
nvm use
yarn install
```

`yarn install` also installs the Git hooks via Husky.

## Scripts

| Command                 | Description |
|-------------------------|-------------|
| `yarn build`            | Builds the library with `@angular/build:library` into `dist/resilient-http-client`, incl. `README.md`, `LICENSE` and `RELEASE_NOTES.md` |
| `yarn test`             | Runs the unit tests once with Vitest (`@angular/build:unit-test`), incl. coverage |
| `yarn test:watch`       | Runs the unit tests in watch mode |
| `yarn lint`             | Runs ESLint with auto fix |
| `yarn prettier:check`   | Checks the formatting |
| `yarn prettier:write`   | Formats the sources |
| `yarn doc`              | Generates the Compodoc API reference into `generated/api-docs` and copies it into the built package |

Run a single test file or test:

```shell
yarn ng test --watch=false --include='**/retry-delay.util.spec.ts'
yarn ng test --watch=false --filter='Retry-After'
```

## Toolchain

| Concern     | Tool |
|-------------|------|
| Build       | `@angular/build:library` (configured in `angular.json`, entry point via `exports` in the library `package.json`) |
| Tests       | Vitest via `@angular/build:unit-test`, zoneless, jsdom, config in `vitest-base.config.mts` |
| Coverage    | `@vitest/coverage-v8`, thresholds 100 %, report in `generated/coverage` |
| Lint        | ESLint flat config (`eslint.config.mjs`) with `typescript-eslint` and `angular-eslint` |
| Formatting  | Prettier (`.prettierrc.json`, `.editorconfig`) |
| Commits     | commitlint with conventional commits, enforced by a Husky `commit-msg` hook and in CI for pull requests |
| API docs    | Compodoc |

## Conventions

- Keep the core retry logic in `applyResilience` free of Angular DI.
- Every public symbol is exported via `public-api.ts`.
- No `I`/`T` prefixes for interfaces and types.
- Test files live next to the code (`*.spec.ts`). Use `HttpClientMock` from `lib/mock` for unit tests,
  `HttpTestingController` for integration tests and `retryJitter: 'none'` for deterministic timings.
- The coverage thresholds are 100 %. Untestable code is usually unnecessary code.
- Generated output (`generated/`, `dist/`) is not committed. Handwritten documentation lives in `docs/`.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(retry): respect the Retry-After header
fix(service): create the request id per subscription
docs: describe the events service
build(deps): update Angular to 22.3
```

The `commit-msg` hook rejects other messages.

## Security

Do not report vulnerabilities in public issues or pull requests. Follow the [security policy](../SECURITY.md) instead.

## Releasing

1. Update the version in `projects/resilient-http-client/package.json` (and the workspace `package.json`).
2. Add a section to [`RELEASE_NOTES.md`](../RELEASE_NOTES.md).
3. Merge to `main`.

The `Publish to NPM` workflow runs for every push to `main` of this repository. It builds, lints, tests and publishes
the package via **npm trusted publishing** (OIDC). No npm token is needed. Provenance attestations are generated
automatically.

Only the publish job gets the `id-token: write` permission, and it is never triggered by pull requests or forks.
Do not change it to `workflow_run` or `pull_request_target`: those run in the privileged context of the repository and
would allow code from forks to publish the package.

npm rejects a publish of an already existing version, so merges without version bump do not publish anything.

Prerelease versions (e.g. `3.1.0-rc.0`) are published with the dist-tag `next`, so they are not installed by
default. Install them via `yarn add resilient-http-client@next`.

### One-time trusted publishing setup

On [npmjs.com](https://www.npmjs.com/package/resilient-http-client) → Settings → Trusted publishing:

- Publisher: GitHub Actions
- Organization or user: `tobiasbrenner`
- Repository: `resilient-http-service`
- Workflow filename: `publish.yml`
- Allowed actions: `npm publish`

A new trusted publisher configuration must be used for a successful publish within 2 days, otherwise it expires.
After the first successful publish, set "Require two-factor authentication and disallow tokens" in the publishing
access settings and remove the `NPM_TOKEN` repository secret.
