# Resilient HTTP Client

[![npm version][badge-npm-version]][npm]
[![npm downloads][badge-npm-downloads]][npm]
[![build][badge-build]][build]
[![license][badge-license]][license]

Resilient HTTP client for Angular: retry with exponential backoff and jitter, Retry-After support, user decisions,
signals and an HttpClient interceptor.

Built on top of Angular's [`HttpClient`][angular-http-client], it offers:

- configurable retries with **jitter** and **exponential backoff**
- respects the [`Retry-After`][retry-after] header of `429` and `503` responses
- safe defaults: `GET`, `HEAD`, `OPTIONS` are retried, write requests only after opt-in
- "request is delayed" detection and an optional **user decision** (retry or cancel) after the retry loop failed
- topic based overrides, fail messages and **type safe** failover responses
- **signals** for the request state and an **event stream** for notifications
- an Observable API, a signal based API built on Angular's `rxResource` and an **interceptor** for plain `HttpClient`
  requests and `httpResource`

See it in action in the [live demo][live-demo] ([source][demo]).

## Compatibility

| resilient-http-client | Angular | Node.js                                |
|-----------------------|---------|----------------------------------------|
| 3.x                   | 22.x    | `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` |
| 2.x                   | 17 - 19 | see Angular requirements               |

Upgrading from 2.x? Read the [migration guide][docs-migration].

## Installation

```shell
yarn add resilient-http-client
# or
npm install resilient-http-client
```

## Quick start

```TypeScript
// app.config.ts
export const appConfig: ApplicationConfig = {
    providers: [
        provideHttpClient(withFetch()),
        provideResilientHttpClient({
            topicToConfigDict: {
                [API_TOPIC.PRODUCT_LIST]: { failMessage: 'error.productList', failoverResponse: [] },
                [API_TOPIC.SAVE_ORDER]: { retryOnMethodList: ['POST'], waitForUserDecision: true },
            },
        }),
    ],
};
```

### Observable API

```TypeScript
@Injectable({ providedIn: 'root' })
export class ProductApiService {
    private readonly resilientHttpClient = inject(ResilientHttpClientService);

    public getProductList$(): Observable<Product[]> {
        return this.resilientHttpClient.get<Product[]>('/api/products', API_TOPIC.PRODUCT_LIST);
    }

    public saveOrder$(order: Order): Observable<Order> {
        return this.resilientHttpClient.post<Order>('/api/orders', order, API_TOPIC.SAVE_ORDER);
    }
}
```

### Signal API

```TypeScript
export class ProductComponent {
    public readonly productId = input.required<string>();

    protected readonly product = resilientResource<Product>(
        () => `/api/products/${this.productId()}`,
        API_TOPIC.PRODUCT,
    );
}
```

### Interceptor (plain `HttpClient` and `httpResource`)

```TypeScript
provideHttpClient(withInterceptors([resilienceInterceptor]));

protected readonly product = httpResource<Product>(() => ({
    url: `/api/products/${this.productId()}`,
    context: resilienceContext(API_TOPIC.PRODUCT),
}));
```

### Typed topics

```TypeScript
declare module 'resilient-http-client' {
    interface ResilienceTopicRegistry {
        PRODUCT_LIST: Product[];
        PRODUCT: Product;
    }
}
// unknown topics and wrong failover responses are compile errors now
```

### Events and state

```TypeScript
const events = inject(ResilienceEventsService);

events.delayedRequests();                  // signal: requests taking longer than usual
events.requestsWaitingForUserDecision();   // signal: requests waiting for retry() / cancel()
events.on('fail').subscribe(({ message }) => snackbar.showError(message));
```

## Default configuration

```TypeScript
export const DEFAULT_RESILIENCE_CONFIG: Partial<ResilienceConfig> = {
    isDelayedAfterMs: 3000,
    disableRetry: false,
    logResult: false,
    trace: false,
    waitForUserDecision: false,
    retryOnStatusCodeList: [408, 429, 500, 502, 503, 504],
    retryOnMethodList: ['GET', 'HEAD', 'OPTIONS'],
    retryIntervalInMillisList: [0, 200, 500, 1000, 1000],
    retryJitter: 'equal',
    respectRetryAfterHeader: true,
    retryAfterStatusCodeList: [429, 503],
    maxRetryAfterMs: 30000,
    retryAfterJitterRatio: 0.1,
    topicToConfigDict: {},
};
```

All options are explained in the [configuration guide][docs-configuration].

## Documentation

| Guide                                    | Content |
|------------------------------------------|---------|
| [Getting started][docs-getting-started]  | Installation, setup, topics, first request |
| [Configuration][docs-configuration]      | All options, config levels, topic overrides, typed topics |
| [HTTP methods][docs-http-methods]        | All verbs, why write requests are opt-in, idempotency |
| [Retry strategy][docs-retry-strategy]    | Retry loop, jitter, exponential backoff, Retry-After, user decision |
| [Events and state][docs-events]          | Signals, event stream, deprecated callbacks |
| [Signal API][docs-signal-api]            | `resilientResource()` |
| [Interceptor][docs-interceptor]          | Resilience for plain `HttpClient` requests and `httpResource` |
| [Behaviour notes][docs-behaviour]        | Lazy execution, falsy failover responses, CORS |
| [Testing your app][docs-testing]         | Testing with `HttpTestingController` and fake timers |
| [Migration to 3.x][docs-migration]       | Upgrade guide from 2.x |
| [Architecture][docs-architecture]        | Module layout, request flow, design decisions |
| [Contributing][docs-contributing]        | Development setup, scripts, commits, releases |

The [release notes][release-notes] list all changes per version. The [demo app][demo] shows all features in action.
Please report vulnerabilities as described in the [security policy][security].

**Love the Resilient HTTP Client? Give our repo a star :star: :arrow_up:.**

[angular-http-client]: https://angular.dev/api/common/http/HttpClient
[retry-after]: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After
[release-notes]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/RELEASE_NOTES.md
[security]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/SECURITY.md
[docs-getting-started]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/getting-started.md
[docs-configuration]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/configuration.md
[docs-http-methods]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/http-methods.md
[docs-retry-strategy]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/retry-strategy.md
[docs-events]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/events-and-state.md
[docs-signal-api]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/signal-api.md
[docs-interceptor]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/interceptor.md
[demo]: https://github.com/tobiasbrenner/resilient-http-client-demo
[live-demo]: https://tobiasbrenner.github.io/resilient-http-client-demo/
[docs-behaviour]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/behaviour-notes.md
[docs-testing]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/testing.md
[docs-migration]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/migration-v3.md
[docs-architecture]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/architecture.md
[docs-contributing]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/docs/contributing.md
[npm]: https://www.npmjs.com/package/resilient-http-client
[build]: https://github.com/tobiasbrenner/resilient-http-service/actions/workflows/build-lint-test.yml
[license]: https://github.com/tobiasbrenner/resilient-http-service/blob/main/LICENSE
[badge-npm-version]: https://img.shields.io/npm/v/resilient-http-client
[badge-npm-downloads]: https://img.shields.io/npm/dm/resilient-http-client
[badge-build]: https://github.com/tobiasbrenner/resilient-http-service/actions/workflows/build-lint-test.yml/badge.svg
[badge-license]: https://img.shields.io/npm/l/resilient-http-client
