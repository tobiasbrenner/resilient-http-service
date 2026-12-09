# Signal API: `resilientResource`

`resilientResource()` exposes a resilient `GET` request as Angular [resource](https://angular.dev/guide/signals/resource).
It is built on `rxResource` and `ResilientHttpClientService.get()`, so all resilience features (retries, Retry-After,
jitter, topics, failover, events and state) apply.

## When to use which API

| Use case                                                         | API |
|------------------------------------------------------------------|-----|
| Component state that depends on signals (route params, inputs)  | `resilientResource` |
| Services, guards, resolvers, effects, combining streams          | `ResilientHttpClientService` (Observable) |
| Write requests (`post`, `put`, `patch`, `delete`)                | `ResilientHttpClientService` (Observable) |

Prefer Angular's `httpResource`? Register the [interceptor](./interceptor.md) and pass `resilienceContext(...)` in the
request of `httpResource`. `resilientResource` does not need the interceptor and accepts the same config input as the
Observable API.

## Usage

```TypeScript
@Component({
    selector: 'app-product',
    template: `
        @if (product.isLoading()) {
            <app-spinner />
        } @else if (product.hasValue()) {
            <app-product-view [product]="product.value()" />
        } @else if (product.error()) {
            <button (click)="product.reload()">Try again</button>
        }
    `,
})
export class ProductComponent {
    public readonly productId = input.required<string>();

    protected readonly product = resilientResource<Product>(
        () => `/api/products/${this.productId()}`,
        API_TOPIC.PRODUCT,
    );
}
```

Whenever a signal read in the request function changes, a new request is started and a pending one is cancelled.

## Signature

```TypeScript
resilientResource<T>(
    request: () => string | ResilientResourceRequest | undefined,
    resilienceConfig: ResilienceConfigInput,
    options?: ResilientResourceOptions<T>,
): ResourceRef<T | undefined>;
```

### `request`

A reactive function returning

- a URL string,
- a `ResilientResourceRequest` `{ url, options }` to pass `HttpClient` options,
- `undefined` to keep the resource `idle` and send no request (e.g. while an id is not known yet).

```TypeScript
protected readonly orders = resilientResource<Order[]>(() => {
    const customerId = this.customerId();

    return customerId
        ? { url: '/api/orders', options: { params: { customerId } } }
        : undefined;
}, API_TOPIC.ORDER_LIST);
```

### `resilienceConfig`

A topic string or a partial config, exactly like the Observable API.

### `options`

| Option         | Description |
|----------------|-------------|
| `defaultValue` | Value while loading, idle or in error state. Narrows the value type to `T`. |
| `injector`     | Injector to use outside of an injection context. |
| `debugName`    | Name shown in Angular DevTools. |

## Injection context

Like every resource, `resilientResource` must be created in an injection context (field initializer, constructor)
or with an explicit `injector`. Otherwise it throws.

## Errors and failover

If the resilience pipeline finally fails, the resource status becomes `'error'` and `error()` holds the
`HttpErrorResponse`. If the topic has a `failoverResponse`, the resource resolves with that value instead.

`reload()` starts a new request with a new request id and a fresh retry loop.
