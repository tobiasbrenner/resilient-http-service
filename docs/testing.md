# Testing your app

This guide shows how to test code that uses `resilient-http-client` with Angular's `HttpTestingController`.
The examples use Vitest (the Angular default since v21), but work the same way with Jasmine.

## Setup

```TypeScript
beforeEach(() => {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideResilientHttpClient({ retryJitter: 'none' }),
        ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ProductApiService);
});

afterEach(() => httpTesting.verify());
```

Use `retryJitter: 'none'` in tests. With jitter, retry delays are random and timings are hard to assert.

## Testing retries with fake timers

```TypeScript
it('should retry a failed request', () => {
    vi.useFakeTimers();
    const result = vi.fn();

    service.getProductList$().subscribe(result);

    httpTesting.expectOne('/api/products').flush(null, { status: 503, statusText: 'Service Unavailable' });
    vi.advanceTimersByTime(0); // first retry is immediate by default
    httpTesting.expectOne('/api/products').flush([{ id: '1' }]);

    expect(result).toHaveBeenCalledWith([{ id: '1' }]);
    vi.useRealTimers();
});
```

## Testing Retry-After handling

```TypeScript
httpTesting.expectOne('/api/products').flush(null, {
    status: 429,
    statusText: 'Too Many Requests',
    headers: { 'Retry-After': '10' },
});
vi.advanceTimersByTime(9999);
httpTesting.expectNone('/api/products');
vi.advanceTimersByTime(1);
httpTesting.expectOne('/api/products').flush([]);
```

## Disabling retries

To test error handling without retries, disable them for the test:

```TypeScript
provideResilientHttpClient({ disableRetry: true });
```

## Asserting events and state

```TypeScript
const events = TestBed.inject(ResilienceEventsService);
const failEvents: ResilienceFailEvent[] = [];

events.on('fail').subscribe((event) => failEvents.push(event));
service.getProductList$().subscribe({ error: () => {} });
httpTesting.expectOne('/api/products').flush(null, { status: 401, statusText: 'Unauthorized' });

expect(failEvents).toEqual([expect.objectContaining({ topic: API_TOPIC.PRODUCT_LIST, failedOnStatusCode: 401 })]);
expect(events.hasActiveRequests()).toBe(false);
```

## Testing `resilientResource`

Resources load asynchronously. Flush the request and let Angular process the result:

```TypeScript
const resource = TestBed.runInInjectionContext(() => resilientResource<Product>(() => '/api/products/1', 'PRODUCT'));

TestBed.tick();
httpTesting.expectOne('/api/products/1').flush({ id: '1' });
await TestBed.inject(ApplicationRef).whenStable();

expect(resource.value()).toEqual({ id: '1' });
```

## Testing requests through the interceptor

Register the interceptor in the test exactly like in the app:

```TypeScript
TestBed.configureTestingModule({
    providers: [
        provideHttpClient(withInterceptors([resilienceInterceptor])),
        provideHttpClientTesting(),
        provideResilientHttpClient({ retryJitter: 'none' }),
    ],
});
```

Requests with `resilienceContext(...)` are then retried in the test as well.
