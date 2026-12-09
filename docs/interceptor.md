# Interceptor

Besides the `ResilientHttpClientService`, the library offers an `HttpInterceptorFn`. It adds the same resilience
behaviour (retries, Retry-After, jitter, user decision, failover, events and state) to requests sent via the plain
`HttpClient` – including requests of Angular's **`httpResource`** and of third party code.

## Service or interceptor?

| Aspect                                   | `ResilientHttpClientService` | `resilienceInterceptor` |
|------------------------------------------|------------------------------|-------------------------|
| Explicit, discoverable API               | yes                          | no, via `HttpContext`   |
| Works with `httpResource`                | no (use `resilientResource`) | yes                     |
| Works for third party / existing code    | no                           | yes (with `defaultConfig`) |
| Typed request config and failover        | yes                          | yes (via `resilienceContext<T>`) |
| Retries re-run the interceptors after it | n/a                          | yes                     |

Both can be combined. Requests of the service are never handled by the interceptor a second time.

## Setup

Register the interceptor **first**, so that retries re-run all following interceptors (auth token refresh, logging,
…) for every attempt:

```TypeScript
provideHttpClient(withFetch(), withInterceptors([resilienceInterceptor, authInterceptor, loggingInterceptor])),
provideResilientHttpClient(RESILIENCE_CONFIG_VALUE),
```

Every attempt calls `next(request)` again. Angular executes the code of a functional interceptor when `next` is
called, not when the returned Observable is subscribed. Calling `next` per attempt therefore makes sure that
following interceptors work with fresh state, e.g. an auth interceptor adds the current token instead of the expired
one of the first attempt.

## Opt-in per request

By default the interceptor only handles requests that carry a resilience config in their `HttpContext`.
`resilienceContext(config, context?)` creates or extends a context:

```TypeScript
this.httpClient.get<Product[]>('/api/products', {
    context: resilienceContext('PRODUCT_LIST'),
});

this.httpClient.post<Order>('/api/orders', order, {
    context: resilienceContext({ topic: 'SAVE_ORDER', retryOnMethodList: ['POST'] }),
});
```

With `httpResource`:

```TypeScript
protected readonly product = httpResource<Product>(() => ({
    url: `/api/products/${this.productId()}`,
    context: resilienceContext('PRODUCT'),
}));
```

To add the token to an existing context: `resilienceContext('PRODUCT', existingContext)`.

## Apply to all requests

`createResilienceInterceptor({ defaultConfig })` creates an interceptor that handles **every** request without own
resilience context with the given config:

```TypeScript
provideHttpClient(withInterceptors([createResilienceInterceptor({ defaultConfig: 'HTTP' })])),
```

Single requests can still use their own config via `resilienceContext(...)` or opt out via `resilienceContext(false)`.

Be careful with write requests and endpoints you do not control: the default `retryOnMethodList` only retries
`GET`, `HEAD` and `OPTIONS`.

## Failover responses

If a request finally fails and a failover response is configured, the interceptor emits a synthetic `HttpResponse`
with status `200`, `statusText` `'Failover'` (`FAILOVER_STATUS_TEXT`) and the failover response as body. For the
caller this looks like a successful response.

## Events and state

Requests handled by the interceptor report to the [`ResilienceEventsService`](./events-and-state.md) exactly like
requests of the service. The `url` of the events contains the query parameters.
