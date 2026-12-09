# resilient-http-client – Developer Documentation

This documentation covers everything you need to use, configure, test and contribute to `resilient-http-client`.
For a quick overview see the [README](../README.md).

## Using the library

| Guide                                         | Content                                                                    |
|-----------------------------------------------|----------------------------------------------------------------------------|
| [Getting started](./getting-started.md)       | Installation, setup, first request                                         |
| [Configuration](./configuration.md)           | All options, config levels and merging, topics                             |
| [HTTP methods](./http-methods.md)             | `get`, `head`, `options` and the opt-in for `post`, `put`, `patch`, `delete` |
| [Retry strategy](./retry-strategy.md)         | Retry loop, intervals, jitter, exponential backoff, Retry-After, user decision |
| [Events and state](./events-and-state.md)     | `ResilienceEventsService`: signals, event stream, deprecated callbacks      |
| [Signal API](./signal-api.md)                 | `resilientResource()` based on Angular's `rxResource`                      |
| [Interceptor](./interceptor.md)               | Resilience for plain `HttpClient` requests and `httpResource`              |
| [Behaviour notes](./behaviour-notes.md)       | Lazy execution, falsy failover responses, CORS and other details           |
| [Testing your app](./testing.md)              | How to test code that uses the library                                     |
| [Migration to 3.x](./migration-v3.md)         | Step by step upgrade guide from 2.x                                        |

## Working on the library

| Guide                                   | Content                                                      |
|-----------------------------------------|--------------------------------------------------------------|
| [Architecture](./architecture.md)       | Module layout, request flow, design decisions                |
| [Contributing](./contributing.md)       | Local setup, scripts, conventions, commit messages, releases |

## Demo

The [demo app](https://github.com/tobiasbrenner/resilient-http-client-demo) ([live](https://tobiasbrenner.github.io/resilient-http-client-demo/)) shows all features in action: a simulated
backend with slow, flaky, rate limited and failing endpoints, a central request monitor, delayed hints, retry dialogs
with Retry-After countdown, toast notifications, `@boundary` and router error boundaries on top of resilient resources, and
localized messages via translation keys.

## API reference

The generated API reference (Compodoc) is created via `yarn doc` and written to `generated/api-docs`. It is also
shipped inside the npm package (`api-docs/`).
