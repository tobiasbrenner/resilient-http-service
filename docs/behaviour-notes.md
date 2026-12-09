# Behaviour notes

Details that are easy to overlook. Some of them changed with 3.0.0.

## Lazy execution

*Changed in 3.0.0.*

All methods of `ResilientHttpClientService` return **cold** Observables, exactly like `HttpClient`:

- Calling `get()` alone does nothing. No request is sent, no `start` event is emitted and the "delayed" timer is not
  started.
- Everything starts on subscription.
- Every subscription is an independent request with its own request id, retry counter and events.

```TypeScript
const products$ = resilientHttpClient.get<Product[]>('/api/products', API_TOPIC.PRODUCT_LIST);
// nothing happened yet

products$.subscribe(); // request 1, requestId A
products$.subscribe(); // request 2, requestId B
```

Up to 2.x the request id was created and `onRequestStart` was called when `get()` was called. Unsubscribed
Observables reported a start (and a delay) without ever sending a request, and multiple subscriptions shared one
request id and one retry counter.

If you want to share one request between multiple consumers, use `shareReplay`:

```TypeScript
const products$ = resilientHttpClient
    .get<Product[]>('/api/products', API_TOPIC.PRODUCT_LIST)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));
```

Unsubscribing an active request cancels it. The `finalize` event reports `outcome: 'cancelled'`.

## Falsy failover responses

*Changed in 3.0.0.*

A topic's `failoverResponse` is emitted for **every value except `undefined`**:

| `failoverResponse` | 2.x                 | 3.x                 |
|--------------------|---------------------|---------------------|
| `undefined` / not set | error is rethrown | error is rethrown   |
| `null`             | error is rethrown   | emits `null`        |
| `0`, `''`, `false` | error is rethrown   | emits the value     |
| `[]`, `{}`, …      | emits the value     | emits the value     |

To disable a failover response explicitly, remove the property or set it to `undefined`.

## Config precedence

*Changed in 3.0.0.* The config levels are applied in the order default → global → topic → request. Up to 2.x a topic
override won over a request config. Topic configs can now override every option, not only the boolean flags. See
[Configuration](./configuration.md#config-levels).

## Failover responses with `observe: 'response'` and the interceptor

*New in 3.0.0.* With `observe: 'response'` and in the interceptor, a failover response is emitted as synthetic
`HttpResponse` with status `200` and `statusText` `'Failover'` (`FAILOVER_STATUS_TEXT`). Check the status text if you
need to distinguish it from a real response.

## User decision retries wait for Retry-After

*New in 3.0.0.* If the user decides to retry before the time requested by the server via `Retry-After`, the request
is delayed until then. See [Retry strategy](./retry-strategy.md#long-retry-after-delays).

## Write requests are not retried by default

*New in 3.0.0.* `post`, `put`, `patch` and `delete` fail on the first error unless you opt in. See
[HTTP methods](./http-methods.md).

## Jitter is enabled by default

*New in 3.0.0.* Retry delays are randomized between 50 % and 100 % of the configured interval (`retryJitter: 'equal'`).
Set `retryJitter: 'none'` for deterministic delays, e.g. in tests. See [Retry strategy](./retry-strategy.md#jitter).

## Retry-After needs CORS exposure

For cross-origin requests the server must send `Access-Control-Expose-Headers: Retry-After`, otherwise the header is
not readable in the browser and the configured intervals are used.

## Request ids

Request ids are UUID v4 strings created via `crypto.randomUUID()`. In insecure contexts (plain `http://` except
`localhost`), where `randomUUID` is not available, they are created via `crypto.getRandomValues()`.

## Logging

`logResult` and `trace` write to `console.log`. Disable them in production.
