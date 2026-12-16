# RELEASE NOTES
## 2.0.0 Release
### Breaking changes
#### Renaming ITopicConfig config properties to comply with naming scheme
The interface [ITopicConfig][topicConfig] property <code>onFailMessage</code> is renamed to <code>failMessage</code>. 

Reason: <code>on</code> prefixes are only used to identify event fns. In addition, the readme had to be changed,
because it was an outdated version of a previous implementation where there was indeed a topic specific event hook which
was removed before GitHub publication.

Same thing for the property <code>onFailResponse</code> of [ITopicConfig][topicConfig] interface.
It is renamed with the same reason to <code>failoverResponse</code> and
its readme is updated as well.

Sorry for the inconvenience.

## 2.0.1 Release
Update dependencies to fix high vulnerabilities caused by webpack-dev-middleware sub dependency.

New Angular version: 17.3.1

## 2.0.2 Release
- Update dependencies to fix high vulnerabilities 
- Remove HttpStatusCode.Locked from default retryOnStatusCodeList

## 2.0.3 Release
Just update package.json keywords for better search results

## 2.0.4 Release
Update missing keywords to artefact package.json (doh!)

## 2.0.5 Release
Update dependencies. Change to Angular 19.1.2

## 3.0.0 Release
Major release for Angular 22: Retry-After support, jitter and exponential backoff, all HTTP methods, an interceptor for
plain `HttpClient` requests and `httpResource`, typed topics, signals and an event stream for the request state, a
signal based `resilientResource()` API and a modernized toolchain.

The [developer documentation](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/README.md) describes everything in detail. Follow the
[migration guide](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/migration-v3.md) to upgrade from 2.x. The
[demo app](https://github.com/tobiasbrenner/resilient-http-client-demo) shows all features in action.

### Breaking changes
- **Angular 22 required.** Peer dependencies are now `@angular/common` and `@angular/core` `^22.0.0` and `rxjs`
  `^7.8.0`. Angular 22 requires Node.js `^22.22.3 || ^24.15.0 || >=26.0.0`.
- **Renamed types.** The `I`/`T` prefixes were removed: `IResilienceConfig` → `ResilienceConfig`, `ITopicConfig` →
  `TopicConfig`, `TTopicPropName` → removed, `THttpGetOption` → `ResilientRequestOptions`. The callback parameter
  `uuid` is now called `requestId`.
- **Smaller public API.** `getTopicSpecificBooleanOrDefault`, `shouldLogResult` and `shouldTrace` were removed. Use
  `resolveResilienceConfig(...)` to get the effective config of a request.
- **`applyResilience(config, requestId, options?)`** expects an effective config (see `resolveResilienceConfig`) and
  takes an optional options object (`method`, `listener`, `random`).
- **Config precedence.** Configs are applied in the order default → global → topic → request. Up to 2.x topic overrides
  won over request configs.
- **`uuid` is no longer a peer dependency.** Request ids are created via `crypto.randomUUID()` with a fallback for
  insecure contexts.
- **Retry-After header is respected by default** for `429` and `503`, see below. Set `respectRetryAfterHeader: false`
  to restore the previous behaviour.
- **Jitter is enabled by default** (`retryJitter: 'equal'`): retry delays are randomized between 50 % and 100 % of the
  configured interval. Set `retryJitter: 'none'` to restore the previous behaviour.
- **`ResilienceConfig` has new required properties** `retryOnMethodList`, `retryJitter`, `respectRetryAfterHeader`,
  `retryAfterStatusCodeList`, `maxRetryAfterMs` and `retryAfterJitterRatio`. This only affects code that builds a
  complete config object. Code that passes a partial config (the recommended way) is not affected.
- **Lazy execution** and **falsy failover responses**, see the dedicated sections below.
- **`onRequestRetry` after a user decision** reports the real delay (`0` or the remaining Retry-After time) as
  `nextRetry` instead of `undefined`.
- **`ResilientHttpClientService` uses `inject()`.** Tests that create it via `new` have to use `TestBed.inject`.

### Lazy execution
All methods return cold Observables, exactly like `HttpClient`. The request id, the `start` event / `onRequestStart`
and the "delayed" timer are created on **subscription** instead of when calling `get()`:

- Calling `get()` without subscribing no longer emits events or starts timers.
- Every subscription is an independent request with its own request id and retry state. Up to 2.x multiple
  subscriptions shared one request id and one retry counter.

See [Behaviour notes: lazy execution](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/behaviour-notes.md#lazy-execution).

### Falsy failover responses
A `failoverResponse` is now emitted for every value except `undefined`. Up to 2.x falsy values like `null`, `0`, `''`
and `false` were ignored and the error was rethrown.

See [Behaviour notes: falsy failover responses](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/behaviour-notes.md#falsy-failover-responses).

### Deprecations
- The config callbacks `onRequestStart`, `onRequestDelayed`, `onRequestRetry`, `onWaitingForUserDecision`, `onFail`
  and `onRequestFinalize` are optional and deprecated in favour of the `ResilienceEventsService`. They will be removed
  in 4.0.0 and keep working in 3.x. See [Events and state](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/events-and-state.md#deprecated-callbacks).

### Features
- **Retry-After support** (delay-seconds and HTTP-date) for the status codes in `retryAfterStatusCodeList`
  (default `429`, `503`). The client never retries earlier than requested by the server. Delays longer than
  `maxRetryAfterMs` (default `30000`) end the retry loop immediately and report the earliest allowed retry time as
  `retryAt`. A user decided retry waits for the remaining time.
- **Jitter** via `retryJitter` (`'none'`, `'equal'`, `'full'`) and `retryAfterJitterRatio`, **exponential backoff**
  via `createExponentialBackoff(...)`.
- **All HTTP methods**: `get`, `head`, `options`, `post`, `put`, `patch`, `delete`, each with `observe: 'response'`
  support. Write requests are only retried after opt-in via `retryOnMethodList`.
- **Interceptor**: `resilienceInterceptor`, `createResilienceInterceptor({ defaultConfig })` and
  `resilienceContext(...)` add resilience to plain `HttpClient` requests and `httpResource`.
- **Full topic overrides**: a topic config can override every behaviour option, e.g. retry intervals or status codes.
- **Typed topics**: register topics and response types via the `ResilienceTopicRegistry` interface to get compile
  errors for unknown topics and wrong failover responses.
- **Type safe request configs**: `failoverResponse` of a request config is checked against the response type.
- **`ResilienceEventsService`** with state signals (`activeRequests`, `hasActiveRequests`, `delayedRequests`,
  `retryingRequests`, `requestsWaitingForUserDecision` incl. `retry()`/`cancel()`) and a typed event stream
  (`events$`, `on(type)`) with `start`, `delayed`, `retry`, `waitingForUserDecision`, `fail` and `finalize` events.
- **`resilientResource()`**: a signal based API built on Angular's `rxResource`.
- **`provideResilientHttpClient(config | factory)`** and the `RESILIENCE_CONFIG` token for a global config. The factory
  runs in an injection context.
- A **topic string** can be passed instead of a config object.
- `ResilientRequestOptions` is derived from Angular's `HttpRequestOptions` and supports all new options (`timeout`,
  `priority`, `cache`, `credentials`, ...).
- New public helpers: `resolveResilienceConfig`, `createExponentialBackoff`, `parseRetryAfterHeader`.

### Internal
- Build via the new `@angular/build:library` builder (ng-packagr removed). `README.md`, `LICENSE` and the API docs
  (`api-docs/`) are part of the package.
- Tests migrated from Jest to Vitest via `@angular/build:unit-test` (zoneless), integration tests with
  `HttpTestingController`, 100 % coverage enforced.
- ESLint 10 flat config with `angular-eslint` and `typescript-eslint`, TypeScript 6.0.
- Removed unused dependencies (router, forms, animations, zone.js, jasmine, uuid, ...).
- Conventional commits enforced via commitlint and Husky.
- CI: Node.js version from `.nvmrc`, prettier and commit message checks, publish only after a successful build on
  `main` via npm trusted publishing (OIDC) with provenance. Prereleases are published with the dist-tag `next`.
- Developer documentation in [`docs/`](https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/README.md), generated output in `generated/`.

## 3.0.1 Release
Security update of the build tooling. The library code is unchanged.

3.0.0 was never published to npm, so 3.0.1 is the first 3.x release on npm. All 3.0.0 notes above apply.

- Fix two moderate vulnerabilities in development dependencies: `i18next` (via `@compodoc/compodoc`) is resolved
  to a patched version, and the unmaintained `copyfiles` (with a vulnerable `glob`) was removed.
- `README.md`, `LICENSE` and `RELEASE_NOTES.md` are copied into the package by the library builder.
- Security: the publish workflow runs on pushes to `main` only. Before, it was triggered via `workflow_run`, which
  could have run code from fork pull requests with the permission to publish via npm trusted publishing.

## 3.0.2 Release
Security update of the build tooling. The library code is unchanged.

- Fix three moderate vulnerabilities in development dependencies: `css-what` (via `@compodoc/compodoc`) is resolved
  to the patched 8.1.0 ([GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4),
  [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942),
  [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)).

## 3.0.3 Release
Metadata update of the npm package. The library code is unchanged.

- Add a `description`, `author` and `homepage` to the package and extend the keywords, so the package is easier to
  find on npm.
- Add badges and a plain text introduction to the README.
- Add a security policy.

[topicConfig]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/projects/resilient-http-client/src/lib/model/type/resilience-config.type.ts
