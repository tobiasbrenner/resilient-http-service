import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
    HttpClient,
    HttpEvent,
    HttpInterceptorFn,
    httpResource,
    provideHttpClient,
    withInterceptors,
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createResilienceInterceptor, resilienceContext, resilienceInterceptor } from './resilience.interceptor';
import { provideResilientHttpClient } from '../provider/resilient-http-client.provider';
import { ResilienceEventsService } from '../state/resilience-events.service';
import { ResilienceEvent } from '../model/type/resilience-event.type';
import { ResilientHttpClientService } from '../service/resilient-http-client.service';

describe('Resilience interceptor', () => {
    const URL = '/api/products';
    let httpTesting: HttpTestingController;
    let httpClient: HttpClient;
    let eventList: ResilienceEvent[];

    const setup = (interceptor: HttpInterceptorFn): void => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([interceptor])),
                provideHttpClientTesting(),
                provideResilientHttpClient({ retryJitter: 'none' }),
            ],
        });
        httpTesting = TestBed.inject(HttpTestingController);
        httpClient = TestBed.inject(HttpClient);
        eventList = [];
        TestBed.inject(ResilienceEventsService).events$.subscribe((event) => eventList.push(event));
    };

    afterEach(() => {
        httpTesting.verify();
        vi.useRealTimers();
    });

    describe('resilienceInterceptor', () => {
        beforeEach(() => setup(resilienceInterceptor));

        it('should pass requests without resilience context through', () => {
            const error = vi.fn();

            httpClient.get(URL).subscribe({ error });
            httpTesting.expectOne(URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
            httpTesting.expectNone(URL);
            expect(error).toHaveBeenCalled();
            expect(eventList).toEqual([]);
        });

        it('should retry requests with resilience context', () => {
            vi.useFakeTimers();
            const result = vi.fn();

            httpClient.get(URL, { context: resilienceContext('PRODUCT_LIST') }).subscribe(result);
            httpTesting.expectOne(URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
            vi.advanceTimersByTime(0);
            httpTesting.expectOne(URL).flush(['product']);

            expect(result).toHaveBeenCalledWith(['product']);
            expect(eventList.map((event) => event.type)).toEqual(['start', 'retry', 'finalize']);
            expect(eventList[0]).toEqual(expect.objectContaining({ topic: 'PRODUCT_LIST', method: 'GET', url: URL }));
        });

        it('should emit the failover response', () => {
            const result = vi.fn();

            httpClient
                .get(URL, { context: resilienceContext({ topic: 'PRODUCT_LIST', failoverResponse: [] }) })
                .subscribe(result);
            httpTesting.expectOne(URL).flush(null, { status: 401, statusText: 'Unauthorized' });

            expect(result).toHaveBeenCalledWith([]);
            expect(eventList.at(-1)).toEqual(expect.objectContaining({ type: 'finalize', outcome: 'failover' }));
        });

        it('should work with httpResource', async () => {
            const resource = TestBed.runInInjectionContext(() =>
                httpResource<string[]>(() => ({ url: URL, context: resilienceContext('PRODUCT_LIST') })),
            );

            TestBed.tick();
            httpTesting.expectOne(URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
            await new Promise((resolve) => setTimeout(resolve));
            httpTesting.expectOne(URL).flush(['product']);
            await TestBed.inject(ApplicationRef).whenStable();

            expect(resource.value()).toEqual(['product']);
        });

        it('should not handle requests of the ResilientHttpClientService twice', () => {
            TestBed.inject(ResilientHttpClientService).get(URL, 'PRODUCT_LIST').subscribe();
            httpTesting.expectOne(URL).flush([]);

            expect(eventList.filter((event) => event.type === 'start').length).toBe(1);
        });
    });

    describe('with following interceptors', () => {
        let headerInterceptorCalls: number;

        beforeEach(() => {
            headerInterceptorCalls = 0;
            TestBed.configureTestingModule({
                providers: [
                    provideHttpClient(
                        withInterceptors([
                            resilienceInterceptor,
                            (request, next): Observable<HttpEvent<unknown>> => {
                                headerInterceptorCalls += 1;
                                return next(
                                    request.clone({ setHeaders: { 'X-Attempt': String(headerInterceptorCalls) } }),
                                );
                            },
                        ]),
                    ),
                    provideHttpClientTesting(),
                    provideResilientHttpClient({ retryJitter: 'none' }),
                ],
            });
            httpTesting = TestBed.inject(HttpTestingController);
            httpClient = TestBed.inject(HttpClient);
        });

        it('should run the following interceptors again for every retry', () => {
            vi.useFakeTimers();
            httpClient.get(URL, { context: resilienceContext('PRODUCT_LIST') }).subscribe();

            const firstRequest = httpTesting.expectOne(URL);

            expect(firstRequest.request.headers.get('X-Attempt')).toBe('1');
            firstRequest.flush(null, { status: 503, statusText: 'Service Unavailable' });
            vi.advanceTimersByTime(0);

            const secondRequest = httpTesting.expectOne(URL);

            expect(secondRequest.request.headers.get('X-Attempt')).toBe('2');
            secondRequest.flush([]);
            expect(headerInterceptorCalls).toBe(2);
        });
    });

    describe('createResilienceInterceptor with defaultConfig', () => {
        beforeEach(() => setup(createResilienceInterceptor({ defaultConfig: { topic: 'HTTP', disableRetry: true } })));

        it('should apply the default config to requests without context', () => {
            httpClient.get(URL).subscribe({ error: () => undefined });
            httpTesting.expectOne(URL).flush(null, { status: 503, statusText: 'Service Unavailable' });

            expect(eventList.map((event) => event.type)).toEqual(['start', 'fail', 'finalize']);
            expect(eventList[0].topic).toBe('HTTP');
        });

        it('should let a request opt out via context', () => {
            httpClient.get(URL, { context: resilienceContext(false) }).subscribe();
            httpTesting.expectOne(URL).flush([]);

            expect(eventList).toEqual([]);
        });

        it('should prefer the request context over the default config', () => {
            httpClient.get(URL, { context: resilienceContext('PRODUCT_LIST') }).subscribe();
            httpTesting.expectOne(URL).flush([]);

            expect(eventList[0].topic).toBe('PRODUCT_LIST');
        });
    });
});
