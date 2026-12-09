# Events and state

Since 3.0.0 the `ResilienceEventsService` is the central place to observe requests. It replaces the `onXxx`
callbacks of the config, which are deprecated.

It offers two complementary APIs:

- **State as signals** – what is going on right now. Ideal for templates: spinners, "takes longer" hints, retry
  dialogs.
- **Events as Observable** – things that happened. Ideal for one-off reactions: error snackbars, logging, metrics.

Signals hold the latest value only. If two requests fail within the same change detection cycle, a "last error"
signal would lose one of them. That is why one-off notifications are events and not signals.

```TypeScript
const events = inject(ResilienceEventsService);
```

The service is `providedIn: 'root'` and receives the events of every resilient request: requests of the
`ResilientHttpClientService`, of `resilientResource` and of the [interceptor](./interceptor.md) (incl. `httpResource`).
The service is read-only: events can only be reported by the library itself.

## State signals

| Signal                             | Type                               | Content |
|------------------------------------|------------------------------------|---------|
| `activeRequests`                   | `Signal<readonly ResilientRequestState[]>` | All requests between start and finalize |
| `hasActiveRequests`                | `Signal<boolean>`                  | At least one active request |
| `delayedRequests`                  | `Signal<ResilientRequestState[]>`  | Active requests running longer than `isDelayedAfterMs` |
| `retryingRequests`                 | `Signal<ResilientRequestState[]>`  | Requests in the retry loop |
| `requestsWaitingForUserDecision`   | `Signal<ResilientRequestState[]>`  | Requests waiting for `retry()` or `cancel()` |

`ResilientRequestState`:

| Property             | Description |
|----------------------|-------------|
| `requestId`          | Unique id of the request (one per subscription) |
| `topic`, `method`, `url` | Request context |
| `status`             | `'pending' \| 'retrying' \| 'waitingForUserDecision'` |
| `startedAt`          | Start timestamp (ms) |
| `isDelayed`          | `true` after `isDelayedAfterMs` |
| `retryCount`         | Number of the current/last retry |
| `failedOnStatusCode` | Status code of the last failure or `null` |
| `retryAt`            | Timestamp of the next retry (`retrying`) or of the earliest allowed retry (`waitingForUserDecision`, from Retry-After), otherwise `null` |
| `retry()`, `cancel()` | User decision. Only effective while `status === 'waitingForUserDecision'` |

Example: a global retry dialog with countdown.

```TypeScript
@Component({
    selector: 'app-retry-dialogs',
    template: `
        @for (request of events.requestsWaitingForUserDecision(); track request.requestId) {
            <app-dialog>
                <p>{{ request.topic | translate }} failed ({{ request.failedOnStatusCode }}).</p>
                @if (request.retryAt) {
                    <p>The server asked to wait until {{ request.retryAt | date: 'mediumTime' }}.</p>
                }
                <button (click)="request.retry()">Try again</button>
                <button (click)="request.cancel()">Cancel</button>
            </app-dialog>
        }
    `,
})
export class RetryDialogsComponent {
    protected readonly events = inject(ResilienceEventsService);
}
```

`events.retry(requestId)` and `events.cancel(requestId)` do the same by id.

## Events

`events$` emits every `ResilienceEvent`. `on(type)` filters by type and narrows the TypeScript type.

| Type                       | Emitted when                                   | Additional properties |
|----------------------------|------------------------------------------------|-----------------------|
| `start`                    | the request is subscribed                       | – |
| `delayed`                  | the request runs longer than `isDelayedAfterMs` | – |
| `retry`                    | a retry is scheduled                            | `retryCount`, `nextRetryInMs`, `retryAt`, `failedOnStatusCode`, `retryAfterMs` |
| `waitingForUserDecision`   | the retry loop ended and waits for the user     | `retryCount`, `failedOnStatusCode`, `retryAt`, `retry()`, `cancel()` |
| `fail`                     | the request finally failed                      | `message`, `error`, `failedOnStatusCode`, `retryAt`, `hasFailoverResponse` |
| `finalize`                 | the request ended                               | `outcome` (`success`, `failover`, `error`, `cancelled`), `durationMs` |

All events contain `topic`, `requestId`, `method`, `url` and `timestamp`.

Example: central error snackbar.

```TypeScript
@Injectable({ providedIn: 'root' })
export class ResilienceFeedbackService {
    private readonly snackbar = inject(SnackbarService);

    constructor() {
        inject(ResilienceEventsService)
            .on('fail')
            .pipe(
                filter((event) => !event.hasFailoverResponse),
                takeUntilDestroyed(),
            )
            .subscribe((event) => this.snackbar.showError(event.message || 'error.generic'));
    }
}
```

Example: metrics.

```TypeScript
inject(ResilienceEventsService)
    .on('finalize')
    .subscribe(({ topic, outcome, durationMs }) => metrics.record(topic, outcome, durationMs));
```

## Deprecated callbacks

The config callbacks still work in 3.x, but are optional, deprecated and will be removed in 4.0.0. They are called in
addition to the events, so do not handle the same case in a callback and in an event subscription.

| Deprecated callback        | Replacement |
|----------------------------|-------------|
| `onRequestStart`           | `on('start')`, `activeRequests` |
| `onRequestDelayed`         | `on('delayed')`, `delayedRequests` |
| `onRequestRetry`           | `on('retry')`, `retryingRequests` |
| `onWaitingForUserDecision` | `on('waitingForUserDecision')`, `requestsWaitingForUserDecision` with `retry()`/`cancel()` |
| `onFail`                   | `on('fail')` |
| `onRequestFinalize`        | `on('finalize')` |

Migration example:

```TypeScript
// before
provideResilientHttpClient({
    onFail: (topic, requestId, message) => snackbar.showError(message),
});

// after
inject(ResilienceEventsService)
    .on('fail')
    .subscribe(({ message }) => snackbar.showError(message));
```
