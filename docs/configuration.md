# Configuration

## Config levels

The effective config of a request is resolved from four levels. Later levels win:

1. `DEFAULT_RESILIENCE_CONFIG` – the library defaults
2. the global config passed to `provideResilientHttpClient(...)` (or provided via the `RESILIENCE_CONFIG` token)
3. the topic config: the entry of `topicToConfigDict` for the request's topic
4. the request config passed to `get`/`post`/…, `resilientResource` or `resilienceContext`

`topicToConfigDict` entries of the global and the request config are combined, so a request config can add topics
without removing the globally configured ones.

Passing a string instead of a config object is a shorthand for `{ topic: '...' }`.

```TypeScript
provideResilientHttpClient({
    retryIntervalInMillisList: [0, 500, 1000],          // level 2: global
    topicToConfigDict: {
        [API_TOPIC.SEARCH]: { retryIntervalInMillisList: [] }, // level 3: topic
    },
});

resilientHttpClient.get('/api/search', {
    topic: API_TOPIC.SEARCH,
    disableRetry: true,                                 // level 4: request
});
```

`resolveResilienceConfig(requestConfig, globalConfig?)` returns the effective config for a request. It is useful
for debugging and required if you use the [`applyResilience` operator](./retry-strategy.md#using-the-operator-directly)
directly.

## Options

| Option                      | Type                    | Default                                     | Description |
|-----------------------------|-------------------------|---------------------------------------------|-------------|
| `topic`                     | `ResilienceTopic`       | –                                           | Intent of the request. Used for topic overrides, events and state. |
| `isDelayedAfterMs`          | `number`                | `3000`                                      | After this time the request is reported as delayed. |
| `disableRetry`              | `boolean`               | `false`                                     | Disables the whole retry behaviour. |
| `retryOnStatusCodeList`     | `number[]`              | `408, 429, 500, 502, 503, 504`              | Status codes which are retried. All other errors fail immediately. |
| `retryOnMethodList`         | `ResilientHttpMethod[]` | `['GET', 'HEAD', 'OPTIONS']`                | HTTP methods which are retried. See [HTTP methods](./http-methods.md). |
| `retryIntervalInMillisList` | `number[]`              | `[0, 200, 500, 1000, 1000]`                 | One entry per retry: the base delay before the retry. See [Retry strategy](./retry-strategy.md). |
| `retryJitter`               | `'none' \| 'equal' \| 'full'` | `'equal'`                             | Randomization of the retry delays. |
| `respectRetryAfterHeader`   | `boolean`               | `true`                                      | Evaluate the `Retry-After` header. |
| `retryAfterStatusCodeList`  | `number[]`              | `429, 503`                                  | Status codes for which `Retry-After` is evaluated. |
| `maxRetryAfterMs`           | `number`                | `30000`                                     | Longest `Retry-After` delay the client waits automatically. |
| `retryAfterJitterRatio`     | `number`                | `0.1`                                       | Maximum jitter added on top of a `Retry-After` delay, relative to the delay. |
| `waitForUserDecision`       | `boolean`               | `false`                                     | After the retry loop failed, wait until the user decides to retry or cancel. |
| `failMessage`               | `string`                | –                                           | Message passed with the `fail` event. Recommendation: a localization key. |
| `failoverResponse`          | `T`                     | –                                           | Value emitted instead of an error once all retries failed. Every value except `undefined` is used, see [Behaviour notes](./behaviour-notes.md#falsy-failover-responses). |
| `logResult`                 | `boolean`               | `false`                                     | `console.log` the response body. Useful for debugging. |
| `trace`                     | `boolean`               | `false`                                     | `console.log` the request duration. Useful for debugging. |
| `topicToConfigDict`         | `TopicConfigDict`       | `{}`                                        | Topic specific overrides, see below. |
| `onFail`, `onRequestStart`, … | functions, optional   | –                                           | **Deprecated** event callbacks, see [Events and state](./events-and-state.md#deprecated-callbacks). |

## Topic config

`topicToConfigDict` maps a topic to a `TopicConfig`. A topic config can override **every** option of the table
above except `topic`, `topicToConfigDict` and the callbacks.

```TypeScript
provideResilientHttpClient({
    topicToConfigDict: {
        [API_TOPIC.PRODUCT_LIST]: {
            failMessage: 'error.productList',
            failoverResponse: [],
        },
        [API_TOPIC.SAVE_ORDER]: {
            waitForUserDecision: true,
            retryOnMethodList: ['POST'],
        },
        [API_TOPIC.SEARCH]: {
            retryIntervalInMillisList: createExponentialBackoff({ retries: 3, initialDelayMs: 300 }),
            isDelayedAfterMs: 1000,
        },
        [API_TOPIC.HEALTH_CHECK]: {
            disableRetry: true,
        },
    },
});
```

Hint: failover responses can also be used to mock endpoints that are not implemented yet.

## Typed topics

By default a topic is a plain `string`. Register your topics to get autocompletion, compile errors for unknown topics
and **type safe failover responses**. Use TypeScript module augmentation, e.g. in `src/app/config/resilience.topics.ts`:

```TypeScript
import { Order, Product } from '../api/models';

declare module 'resilient-http-client' {
    interface ResilienceTopicRegistry {
        PRODUCT_LIST: Product[];
        PRODUCT: Product;
        SAVE_ORDER: Order;
    }
}
```

The file must be an ES module (it needs at least one `import` or `export`), otherwise TypeScript treats the
declaration as a new module instead of an augmentation. Do not use a side effect import like
`import 'resilient-http-client'` for that: the package is marked as side effect free, so bundlers drop the import.

The keys are your topics, the values the response types. Afterwards:

```TypeScript
provideResilientHttpClient({
    topicToConfigDict: {
        PRODUCT_LIST: { failoverResponse: [] },       // OK
        PRODUCT: { failoverResponse: [] },            // compile error: Product expected
        PRODCT_LIST: {},                              // compile error: unknown topic
    },
});

resilientHttpClient.get<Product[]>('/api/products', 'PRODCT_LIST'); // compile error: unknown topic
```

## Type safe failover per request

A request config is typed with the response type of the request, so its `failoverResponse` is checked:

```TypeScript
resilientHttpClient.get<Product[]>('/api/products', {
    topic: 'PRODUCT_LIST',
    failoverResponse: [], // checked against Product[]
});
```

Without a topic registry, `failoverResponse` in `topicToConfigDict` is `unknown`, because different topics have
different response types. Prefer typed topics or request level failover responses.

## Recommended structure

- `src/app/config/resilience.topics.ts` – topic registry
- `src/app/config/resilience.config.ts` – global config incl. `topicToConfigDict`
- `app.config.ts` – `provideResilientHttpClient(RESILIENCE_CONFIG_VALUE)`

Requests then only pass their topic. Request specific objects are only needed for real exceptions.
