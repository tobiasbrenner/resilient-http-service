# Retry strategy

## Overview

```mermaid
flowchart TD
    A[Request fails] --> B{Retry disabled, method not retryable<br/>or status not in retryOnStatusCodeList?}
    B -- yes --> F[fail]
    B -- no --> C{Retry left in<br/>retryIntervalInMillisList?}
    C -- no --> W
    C -- yes --> D{Retry-After applicable<br/>and present?}
    D -- no --> E[wait jittered interval] --> R[retry request]
    D -- yes --> G{Retry-After &gt; maxRetryAfterMs?}
    G -- no --> H[wait max of interval and Retry-After<br/>plus jitter on top] --> R
    G -- yes --> W{waitForUserDecision?}
    W -- no --> F
    W -- yes --> U[waitingForUserDecision]
    U -- retry --> V[wait remaining Retry-After time] --> R2[retry request<br/>with a fresh retry loop]
    U -- cancel --> F
    F --> X{failoverResponse<br/>defined?}
    X -- yes --> Y[emit failover response]
    X -- no --> Z[error]
```

## Which errors are retried

An error is retried if all of the following is true:

- `disableRetry` is `false` (see [config levels](./configuration.md#config-levels)),
- the HTTP method is contained in `retryOnMethodList` (see [HTTP methods](./http-methods.md)),
- the error has an HTTP status contained in `retryOnStatusCodeList`.

Errors without status (e.g. errors thrown inside your own operators) and all other status codes fail immediately.

## Retry intervals

`retryIntervalInMillisList` defines how many retries are done and how long the client waits before each of them.
The default `[0, 200, 500, 1000, 1000]` means: retry immediately, then after 200 ms, 500 ms, 1 s and 1 s.
After the fifth failed retry the retry loop ends.

The `retry` event reports the effective delay (`nextRetryInMs`) and the point in time of the next attempt
(`retryAt`).

### Exponential backoff

`createExponentialBackoff` creates such a list:

```TypeScript
createExponentialBackoff({ retries: 5, initialDelayMs: 200 });
// [200, 400, 800, 1600, 3200]

createExponentialBackoff({ retries: 6, initialDelayMs: 250, factor: 2, maxDelayMs: 4000, immediateFirstRetry: true });
// [0, 250, 500, 1000, 2000, 4000]
```

| Option                | Default    | Description                                       |
|-----------------------|------------|---------------------------------------------------|
| `retries`             | –          | Number of retries                                 |
| `initialDelayMs`      | –          | Delay of the first retry                          |
| `factor`              | `2`        | Multiplier between two retries                    |
| `maxDelayMs`          | `Infinity` | Upper limit of a single delay                     |
| `immediateFirstRetry` | `false`    | Prepend an immediate retry (keeps the list length) |

## Jitter

If many clients fail at the same time (e.g. during a short server outage), identical retry delays let all of them
retry at the same moment again ("thundering herd"). Jitter spreads the retries randomly.

`retryJitter` controls the randomization of a delay `d` from `retryIntervalInMillisList`:

| Value     | Effective delay           | Characteristics |
|-----------|---------------------------|-----------------|
| `'none'`  | `d`                       | Deterministic, previous behaviour. |
| `'equal'` | random between `d/2` and `d` | **Default.** Spreads the load and keeps a minimum delay. |
| `'full'`  | random between `0` and `d`   | Spreads the most, but can retry very early. |

A delay of `0` stays `0` with every jitter mode.

## Retry-After

Servers can tell clients when to try again via the [`Retry-After`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After)
header, typically together with `429 Too Many Requests` or `503 Service Unavailable`. Retrying earlier floods an
already busy server, so the client respects the header.

Both formats are supported:

```
Retry-After: 120                            # delay in seconds
Retry-After: Wed, 21 Oct 2026 07:28:00 GMT  # HTTP date
```

Rules:

- The header is only evaluated for status codes in `retryAfterStatusCodeList` (default `429`, `503`) and if
  `respectRetryAfterHeader` is `true`.
- The delay is `max(Retry-After, configured interval)`. The client never retries earlier than the server asked for
  and never earlier than configured.
- Jitter is only **added** on top of a Retry-After delay (up to `retryAfterJitterRatio`, default 10 % of the delay,
  for `'equal'` and `'full'`), so clients that received the same HTTP date do not all retry at the same moment, but
  never earlier than allowed.
- Each Retry-After based retry counts as one entry of `retryIntervalInMillisList`.
- A missing or invalid header falls back to the configured interval.

### Long Retry-After delays

If the server asks for a delay longer than `maxRetryAfterMs` (default `30000`), the retry loop ends immediately
instead of letting the user wait in front of a spinner:

- with `waitForUserDecision: false` the request fails,
- with `waitForUserDecision: true` the request waits for the user decision.

In both cases the earliest allowed retry time is reported as `retryAt` (in the `fail` and `waitingForUserDecision`
events and in the request state), so the UI can show a countdown like "Server busy, you can try again in 2:00".

If the user decides to retry before `retryAt`, the client waits for the remaining time before it sends the request.
The server is never asked earlier than allowed.

Set `maxRetryAfterMs: Number.POSITIVE_INFINITY` to always wait for the full Retry-After delay.

### CORS

`Retry-After` is not a CORS safelisted response header. For cross-origin requests the server has to send
`Access-Control-Expose-Headers: Retry-After`. Otherwise the browser hides the header and the configured intervals are
used.

### Helpers

`parseRetryAfterHeader(value, now?)` parses a header value to milliseconds or `null`. `RETRY_AFTER_HEADER` contains
the header name.

## Waiting for a user decision

With `waitForUserDecision: true` the request does not fail after the retry loop ended. Instead it reports a
`waitingForUserDecision` event and appears in `requestsWaitingForUserDecision()` of the
[`ResilienceEventsService`](./events-and-state.md). The request stays pending until

- `retry()` is called: the client waits for the remaining Retry-After time (if any) and starts a fresh retry loop,
- `cancel()` is called: the request fails (and emits the failover response if configured).

## Using the operator directly

The retry logic is available as RxJS operator for your own Observables:

```TypeScript
source$.pipe(
    applyResilience(resolveResilienceConfig('PRODUCT_LIST'), requestId, {
        method: 'GET',
        listener: { retry: (info) => {}, waitingForUserDecision: (info) => {}, fail: (info) => {} },
        random: Math.random,
    }),
);
```

`config` has to be an effective config. Create it with `resolveResilienceConfig(requestConfig, globalConfig?)`, which
applies the defaults and the topic overrides. Without `listener` the deprecated config callbacks are called. The
operator does not report to the `ResilienceEventsService` – only the service and the interceptor do.
