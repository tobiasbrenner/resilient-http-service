# Getting started

## Requirements

| resilient-http-client | Angular | Node.js                                |
|-----------------------|---------|----------------------------------------|
| 3.x                   | 22.x    | `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0` |
| 2.x                   | 17 - 19 | see Angular requirements               |

Peer dependencies of 3.x: `@angular/common` and `@angular/core` `^22.0.0`, `rxjs` `^7.8.0`.

## Installation

```shell
yarn add resilient-http-client
# or
npm install resilient-http-client
```

## Setup

The library builds on Angular's `HttpClient`, so `provideHttpClient()` is required. Interceptors, `withFetch()`
and every other `HttpClient` feature keep working, because every request is sent through `HttpClient`.

`provideResilientHttpClient()` is optional and registers a global config for all requests:

```TypeScript
import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideResilientHttpClient } from 'resilient-http-client';

export const appConfig: ApplicationConfig = {
    providers: [
        provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
        provideResilientHttpClient({
            isDelayedAfterMs: 5000,
            topicToConfigDict: {
                [API_TOPIC.PRODUCT_LIST]: { failMessage: 'error.productList', failoverResponse: [] },
            },
        }),
    ],
};
```

If the global config needs other services (for example a translation service for messages), pass a factory.
It runs in an injection context, so `inject()` is available:

```TypeScript
provideResilientHttpClient(() => {
    const environment = inject(ENVIRONMENT);

    return { trace: !environment.production, logResult: !environment.production };
});
```

## Topics

Every request has a **topic**: a string that describes the intent of the request, for example `PRODUCT_LIST`.
Topics are used to

- override flags per topic (`topicToConfigDict`),
- define a fail message (recommendation: a localization key) and a failover response per topic,
- identify requests in events and state, e.g. to show topic specific messages.

Recommendation: define all topics of your app in one string enum.

```TypeScript
export enum API_TOPIC {
    PRODUCT_LIST = 'PRODUCT_LIST',
    PRODUCT = 'PRODUCT',
    SAVE_ORDER = 'SAVE_ORDER',
}
```

## First request

```TypeScript
@Injectable({ providedIn: 'root' })
export class ProductApiService {
    private readonly resilientHttpClient = inject(ResilientHttpClientService);

    public getProductList$(): Observable<Product[]> {
        return this.resilientHttpClient.get<Product[]>('/api/products', API_TOPIC.PRODUCT_LIST);
    }
}
```

The second parameter is either a topic string or a partial [configuration](./configuration.md) object:

```TypeScript
this.resilientHttpClient.get<Product>(`/api/products/${id}`, {
    topic: API_TOPIC.PRODUCT,
    waitForUserDecision: true,
});
```

The third parameter takes the usual `HttpClient` options (`headers`, `params`, `context`, `withCredentials`,
`timeout`, `priority`, `observe: 'response'`, ...).

Prefer the plain `HttpClient` or `httpResource`? Use the [interceptor](./interceptor.md) instead of the service.

## Showing feedback to the user

Use the [`ResilienceEventsService`](./events-and-state.md) to show spinners, "this takes longer than usual" hints,
retry dialogs and error messages in one central place:

```TypeScript
@Component({
    selector: 'app-request-status',
    template: `
        @if (events.delayedRequests().length) {
            <app-hint>Loading takes longer than usual…</app-hint>
        }
        @for (request of events.requestsWaitingForUserDecision(); track request.requestId) {
            <app-retry-dialog [request]="request" (retry)="request.retry()" (cancel)="request.cancel()" />
        }
    `,
})
export class RequestStatusComponent {
    protected readonly events = inject(ResilienceEventsService);
}
```

## Next steps

- Learn how retries work in detail: [Retry strategy](./retry-strategy.md)
- Use signals in components: [Signal API](./signal-api.md)
- Send write requests: [HTTP methods](./http-methods.md)
- Get compile time checks for topics and failover responses: [Typed topics](./configuration.md#typed-topics)
- See everything in action: [demo app](https://github.com/tobiasbrenner/resilient-http-client-demo)
