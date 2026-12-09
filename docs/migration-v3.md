# Migration from 2.x to 3.x

3.0.0 is a major release for Angular 22. This guide lists every step. The full list of changes is in the
[release notes](../RELEASE_NOTES.md).

## 1. Update Angular and Node.js

Update your app to Angular 22 (`ng update @angular/core@22 @angular/cli@22`) and Node.js to
`^22.22.3 || ^24.15.0 || >=26.0.0`.

## 2. Update the library

```shell
yarn add resilient-http-client@^3
```

`uuid` is no longer a peer dependency. Remove it if you only installed it for this library.

## 3. Rename types

The `I`/`T` prefixes were removed:

| 2.x                  | 3.x                       |
|----------------------|---------------------------|
| `IResilienceConfig`  | `ResilienceConfig`        |
| `ITopicConfig`       | `TopicConfig`             |
| `TTopicPropName`     | `TopicPropName`           |
| `THttpGetOption`     | `ResilientRequestOptions` |

The callback parameter `uuid` is now called `requestId` (only the name changed). The second parameter of
`applyResilience` is the request id, the third an optional options object. The callbacks are optional now.

The helpers `getTopicSpecificBooleanOrDefault`, `shouldLogResult` and `shouldTrace` were removed. Topic overrides are
resolved before a request starts: use `resolveResilienceConfig(requestConfig, globalConfig)` to get the effective
config and read its properties directly.

## 4. Move the global config to the provider

Before:

```TypeScript
export const buildResilienceConfigForTopic = (topic: API_TOPIC): IResilienceConfig =>
    ({ ...DEFAULT_RESILIENCE_CONFIG, ...RESILIENCE_CONFIG, topic }) as IResilienceConfig;

this.resilientHttpClient.get<Product[]>('/api/products', buildResilienceConfigForTopic(API_TOPIC.PRODUCT_LIST));
```

After:

```TypeScript
// app.config.ts
provideResilientHttpClient(RESILIENCE_CONFIG);

// service
this.resilientHttpClient.get<Product[]>('/api/products', API_TOPIC.PRODUCT_LIST);
```

The old way still works, because a full config object passed to `get` simply overrides everything.

## 5. Replace callbacks with the events service (recommended)

The `onXxx` callbacks are deprecated and will be removed in 4.0.0. See the mapping table in
[Events and state](./events-and-state.md#deprecated-callbacks).

## 6. Check behaviour changes

| Change | What to check |
|--------|---------------|
| Retry-After is respected for `429`/`503` | Requests can wait longer than before. Set `respectRetryAfterHeader: false` for the old behaviour. Expose the header via CORS if needed. |
| Long Retry-After delays end the retry loop | Delays above `maxRetryAfterMs` (30 s) fail or wait for the user decision immediately. |
| Jitter is enabled (`'equal'`) | Retry delays are randomized. Set `retryJitter: 'none'` for the old behaviour and in tests. |
| Lazy execution | Events start on subscription. See [Behaviour notes](./behaviour-notes.md#lazy-execution). |
| Falsy failover responses | `null`, `0`, `''`, `false` are now emitted. See [Behaviour notes](./behaviour-notes.md#falsy-failover-responses). |
| `nextRetry` after user decision | Reports the real delay (`0` or the remaining Retry-After time) instead of `undefined`. |
| Config precedence | Request configs now win over topic configs. See [Behaviour notes](./behaviour-notes.md#config-precedence). |

## 7. Tests

If your tests construct `ResilientHttpClientService` via `new`, switch to `TestBed.inject`, because the service uses
`inject()` now. Use `retryJitter: 'none'` for deterministic timings. See [Testing your app](./testing.md).
