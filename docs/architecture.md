# Architecture

## Module layout

```
projects/resilient-http-client/src
├── public-api.ts                         public API surface (explicit exports only)
└── lib
    ├── model/type                        types only
    │   ├── resilience-config.type.ts     ResilienceConfig, TopicConfig, topic registry, request config
    │   ├── resilience-event.type.ts      ResilienceEvent union, ResilientRequestState
    │   └── resilient-request-options.type.ts
    ├── core                              shared by service and interceptor (internal)
    │   ├── resilient-request.executor.ts executes one resilient request: events, delay timer, retries, failover
    │   └── resilience-reporter.ts        fans out lifecycle events to callbacks and the event store
    ├── service
    │   └── resilient-http-client.service.ts   explicit API, one method per HTTP verb
    ├── interceptor
    │   └── resilience.interceptor.ts          HttpInterceptorFn, HttpContext token and helper
    ├── resource
    │   └── resilient-resource.ts              rxResource based signal API
    ├── state
    │   ├── resilience-event.store.ts          internal: event subject, request state, report()
    │   └── resilience-events.service.ts       public, read-only facade: signals, events$, retry/cancel
    ├── provider                               provideResilientHttpClient, RESILIENCE_CONFIG token
    ├── util
    │   ├── rx/resilience.rx-operator.ts        retry loop as RxJS operator (core logic)
    │   ├── rx/resilience.rx-operator.config.ts DEFAULT_RESILIENCE_CONFIG
    │   ├── config/resilience-config.util.ts    config levels: default → global → topic → request
    │   ├── retry/retry-delay.util.ts           jitter and exponential backoff
    │   ├── http/retry-after.util.ts            Retry-After parsing
    │   └── request-id/request-id.util.ts       request id creation
    ├── integration                             integration tests with HttpTestingController
    └── mock                                    test helpers (not part of the package)
```

## Request flow

```mermaid
sequenceDiagram
    participant C as Consumer
    participant S as Service / Interceptor
    participant X as executeResilientRequest
    participant O as applyResilience
    participant H as HttpClient / next()
    participant E as ResilienceEventStore

    C->>S: get(url, topic) / httpClient.get(url, { context })
    S->>S: resolveResilienceConfig
    S->>X: cold request Observable + config
    C->>X: subscribe
    X->>E: report(start)
    X->>H: subscribe
    H-->>O: error 503 + Retry-After
    O->>E: report(retry) via reporter
    O->>H: resubscribe after delay
    H-->>X: HttpResponse
    X-->>C: body / response
    X->>E: report(finalize)
```

## Layers

1. **Operator (`applyResilience`)** – pure RxJS. Decides whether and when to retry and handles the user decision. It
   knows nothing about Angular DI and reports through the `ResilienceListener` interface. It expects an effective
   config, so it never has to look up topic overrides.
2. **Config resolution (`resolveResilienceConfig`)** – merges default, global, topic and request config into one
   effective config before a request starts.
3. **Executor (`executeResilientRequest`)** – one function used by the service and the interceptor. Creates the
   request id per subscription (`defer`), starts the delayed timer, applies the operator, emits the failover response
   as synthetic `HttpResponse`, tracks the outcome and reports the lifecycle.
4. **Reporter (`ResilienceReporter`)** – one instance per request. Translates the lifecycle into deprecated callbacks
   and `ResilienceEvent`s.
5. **State (`ResilienceEventStore` / `ResilienceEventsService`)** – the internal store receives the events and keeps the
   request state. The public service is a read-only facade with derived signals, so consumers cannot report events.
6. **Entry points** – `ResilientHttpClientService` (explicit API), `resilienceInterceptor` (plain `HttpClient`,
   `httpResource`) and `resilientResource` (adapter to `rxResource`).

## Design decisions

### Service and interceptor share one executor

The service offers an explicit, typed API. The interceptor brings resilience to code that uses `HttpClient` directly,
especially `httpResource`. Both use the same executor, so their behaviour cannot drift apart. The service marks its
requests with `RESILIENCE_CONTEXT = false`, so a globally registered interceptor never handles them a second time.

### Observable core instead of `httpResource`

`httpResource` does not allow a custom loader, so there is no place for retries, Retry-After or user decisions.
Resources also need an injection context and are meant for component state, while services, guards and effects
need Observables. Time based logic (delays, cancellation, waiting for a decision) is a natural fit for RxJS.
The signal API is therefore an adapter on top of the Observable core, and `httpResource` is supported via the
interceptor.

### State as signals, notifications as events

Signals represent the current state and are perfect for templates. They are not suitable for notifications: two
failures in the same change detection cycle would collapse into one value. Therefore one-off notifications are
emitted via an Observable, and the state signals are derived from the same events.

### Config levels: request wins over topic

The most specific config wins. Topics describe the default behaviour of an endpoint, a request config describes an
exception for one call. Topic configs can override every behaviour option, so endpoint specific retry strategies do
not need request configs.

### Typed topics via module augmentation

Topics stay plain strings at runtime. An empty, augmentable `ResilienceTopicRegistry` interface lets apps register
their topics and response types without generics on injectable services. Unregistered apps keep using `string`.

### Retry-After never shortens and long delays end the loop

The client never retries earlier than the server asked for. Clamping long delays would violate this. Waiting for
minutes would block the UI. Ending the loop and exposing `retryAt` lets the app decide how to inform the user, and
a user retry still waits for the remaining time.

### Jitter only adds to Retry-After delays

Jitter on configured intervals can shorten them (`'equal'`, `'full'`). For Retry-After delays it is only added on
top, so the server's request is respected while clients with the same HTTP date are still spread.

### Write requests are opt-in

Retrying non idempotent requests can duplicate side effects. The safe default is to retry only `GET`, `HEAD` and
`OPTIONS`, and to let the app opt in per topic where the backend is idempotent.

### Small public API

Only symbols needed by consumers are exported. Internal helpers can change without a major release.

### Callbacks are deprecated, not removed

The events service covers all callback use cases. Keeping the callbacks in 3.x allows a step by step migration.
They will be removed in 4.0.0.
