import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';
import { provideResilientHttpClient } from '../provider/resilient-http-client.provider';
import { ResilientHttpClientService } from '../service/resilient-http-client.service';
import { ResilienceEventsService } from '../state/resilience-events.service';
import { ResilienceFailEvent } from '../model/type/resilience-event.type';
import { resilientResource } from '../resource/resilient-resource';

describe('Integration with Angular HttpClient', () => {
    const URL = '/api/products';
    let httpTesting: HttpTestingController;
    let resilientHttpClient: ResilientHttpClientService;

    const getProductList$ = (): Observable<unknown> => resilientHttpClient.get(URL, 'PRODUCT_LIST');

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideResilientHttpClient({ retryJitter: 'none' }),
            ],
        });
        httpTesting = TestBed.inject(HttpTestingController);
        resilientHttpClient = TestBed.inject(ResilientHttpClientService);
    });

    afterEach(() => {
        httpTesting.verify();
        vi.useRealTimers();
    });

    it('should retry a failed request', () => {
        vi.useFakeTimers();
        const result = vi.fn();

        getProductList$().subscribe(result);
        httpTesting.expectOne(URL).flush(null, { status: 503, statusText: 'Service Unavailable' });
        vi.advanceTimersByTime(0);
        httpTesting.expectOne(URL).flush([{ id: '1' }]);

        expect(result).toHaveBeenCalledWith([{ id: '1' }]);
    });

    it('should respect the Retry-After header', () => {
        vi.useFakeTimers();
        const result = vi.fn();

        getProductList$().subscribe(result);
        httpTesting.expectOne(URL).flush(null, {
            status: 429,
            statusText: 'Too Many Requests',
            headers: { 'Retry-After': '10' },
        });
        vi.advanceTimersByTime(9999);
        httpTesting.expectNone(URL);
        vi.advanceTimersByTime(1);
        httpTesting.expectOne(URL).flush([]);

        expect(result).toHaveBeenCalledWith([]);
    });

    it('should send write requests with body and without retry', () => {
        const error = vi.fn();

        resilientHttpClient.post('/api/orders', { id: '1' }, 'SAVE_ORDER').subscribe({ error });
        const request = httpTesting.expectOne('/api/orders');

        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ id: '1' });
        request.flush(null, { status: 503, statusText: 'Service Unavailable' });
        httpTesting.expectNone('/api/orders');
        expect(error).toHaveBeenCalled();
    });

    it('should report events and state', () => {
        const events = TestBed.inject(ResilienceEventsService);
        const failEvents: ResilienceFailEvent[] = [];

        events.on('fail').subscribe((event) => failEvents.push(event));
        getProductList$().subscribe({ error: () => undefined });
        expect(events.hasActiveRequests()).toBe(true);
        httpTesting.expectOne(URL).flush(null, { status: 401, statusText: 'Unauthorized' });

        expect(failEvents).toEqual([expect.objectContaining({ topic: 'PRODUCT_LIST', failedOnStatusCode: 401 })]);
        expect(events.hasActiveRequests()).toBe(false);
    });

    it('should load a resilientResource', async () => {
        const resource = TestBed.runInInjectionContext(() =>
            resilientResource<{ id: string }>(() => `${URL}/1`, 'PRODUCT'),
        );

        TestBed.tick();
        httpTesting.expectOne(`${URL}/1`).flush({ id: '1' });
        await TestBed.inject(ApplicationRef).whenStable();

        expect(resource.value()).toEqual({ id: '1' });
    });
});
