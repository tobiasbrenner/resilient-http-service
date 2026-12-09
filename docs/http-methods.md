# HTTP methods

`ResilientHttpClientService` offers one method per HTTP verb. All methods

- send the request through Angular's `HttpClient` (interceptors apply),
- report events and state via the [`ResilienceEventsService`](./events-and-state.md),
- support topics, fail messages and failover responses,
- are lazy: nothing happens until you subscribe.

| Method                                    | Retried by default |
|-------------------------------------------|--------------------|
| `get<T>(url, config, options?)`           | yes                |
| `head<T = null>(url, config, options?)`   | yes                |
| `options<T>(url, config, options?)`       | yes                |
| `post<T>(url, body, config, options?)`    | no, opt-in         |
| `put<T>(url, body, config, options?)`     | no, opt-in         |
| `patch<T>(url, body, config, options?)`   | no, opt-in         |
| `delete<T>(url, config, options?)`        | no, opt-in         |

All methods return the response body (`Observable<T>`) by default. Pass `observe: 'response'` to get the full
`HttpResponse<T>` with status and headers, e.g. for `HEAD` requests or to read an `ETag`:

```TypeScript
this.resilientHttpClient
    .head('/api/products/1', API_TOPIC.PRODUCT, { observe: 'response' })
    .subscribe((response) => console.log(response.status, response.headers.get('ETag')));
```

If a failover response is used, the response is synthetic: status `200`, `statusText` `'Failover'`
(`FAILOVER_STATUS_TEXT`) and the failover response as body.

`delete` accepts an optional `body` in its options.

The [interceptor](./interceptor.md) applies the same rules based on the method of the intercepted request.

## Why write requests are not retried by default

A retry sends the same request again. For `GET`, `HEAD` and `OPTIONS` this is safe: they do not change server state.

For write requests the client cannot know whether the first request was already processed when an error like a
`502` or `504` occurs. Retrying a `POST` might create an order twice. `PUT` and `DELETE` are idempotent by
definition of HTTP, but many real world APIs do not implement them that way.

Without opt-in, write requests still get all other resilience features (events, delayed notification, fail
message, failover response), but fail immediately on the first error.

## Opt-in

Allow retries for write methods via `retryOnMethodList` – globally, per topic or per request.

Per topic (recommended, because the decision depends on the endpoint):

```TypeScript
provideResilientHttpClient({
    topicToConfigDict: {
        [API_TOPIC.SAVE_ORDER]: { retryOnMethodList: ['POST'] },
    },
});
```

Per request:

```TypeScript
this.resilientHttpClient.put<Order>(`/api/orders/${id}`, order, {
    topic: API_TOPIC.UPDATE_ORDER,
    retryOnMethodList: ['PUT'],
});
```

Globally (only if all your write endpoints are idempotent):

```TypeScript
provideResilientHttpClient({
    retryOnMethodList: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'],
});
```

Note that a list replaces the default list. A topic list `['POST']` allows **only** `POST` retries for this topic.

## Making write requests safe to retry

If you opt in for `POST` or `PATCH`, make the endpoint idempotent, for example with an idempotency key that the
server uses to detect duplicates:

```TypeScript
const idempotencyKey = crypto.randomUUID();

this.resilientHttpClient.post<Order>('/api/orders', order, API_TOPIC.SAVE_ORDER, {
    headers: { 'Idempotency-Key': idempotencyKey },
});
```

The key is created once per user action, so all retries of this request use the same key.
