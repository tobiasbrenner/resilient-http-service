import { TestBed } from '@angular/core/testing';
import { ResilienceEventsService } from './resilience-events.service';
import { ResilienceEventStore } from './resilience-event.store';
import { ResilienceEventContext } from '../model/type/resilience-event.type';

describe('ResilienceEventsService and ResilienceEventStore', () => {
    const CONTEXT: ResilienceEventContext = { topic: 'TOPIC', requestId: 'id-1', method: 'GET', url: '/url' };
    let service: ResilienceEventsService;
    let store: ResilienceEventStore;

    beforeEach(() => {
        service = TestBed.inject(ResilienceEventsService);
        store = TestBed.inject(ResilienceEventStore);
    });

    it('should add a request on start and remove it on finalize', () => {
        store.report({ ...CONTEXT, type: 'start', timestamp: 1 });
        expect(service.activeRequests()).toEqual([
            expect.objectContaining({ ...CONTEXT, status: 'pending', startedAt: 1, retryCount: 0 }),
        ]);
        expect(service.hasActiveRequests()).toBe(true);

        store.report({ ...CONTEXT, type: 'finalize', timestamp: 2, outcome: 'success', durationMs: 1 });
        expect(service.activeRequests()).toEqual([]);
        expect(service.hasActiveRequests()).toBe(false);
    });

    it('should only patch the regarding request', () => {
        store.report({ ...CONTEXT, type: 'start', timestamp: 1 });
        store.report({ ...CONTEXT, requestId: 'id-2', type: 'start', timestamp: 1 });
        store.report({ ...CONTEXT, type: 'delayed', timestamp: 2 });
        expect(service.delayedRequests().map((request) => request.requestId)).toEqual(['id-1']);
    });

    it('should switch between retrying and waiting for user decision', () => {
        const retry = vi.fn();
        const cancel = vi.fn();

        store.report({ ...CONTEXT, type: 'start', timestamp: 1 });
        store.report({
            ...CONTEXT,
            type: 'waitingForUserDecision',
            timestamp: 2,
            retryCount: 5,
            failedOnStatusCode: 503,
            retryAt: 1000,
            retry,
            cancel,
        });
        expect(service.requestsWaitingForUserDecision()).toEqual([
            expect.objectContaining({ retryCount: 5, failedOnStatusCode: 503, retryAt: 1000 }),
        ]);
        service.retry('id-1');
        service.cancel('id-1');
        expect(retry).toHaveBeenCalledTimes(1);
        expect(cancel).toHaveBeenCalledTimes(1);

        store.report({
            ...CONTEXT,
            type: 'retry',
            timestamp: 3,
            retryCount: 5,
            nextRetryInMs: 0,
            retryAt: 3,
            failedOnStatusCode: 503,
            retryAfterMs: null,
        });
        expect(service.requestsWaitingForUserDecision()).toEqual([]);
        expect(service.retryingRequests().length).toBe(1);
        service.retry('id-1');
        expect(retry).toHaveBeenCalledTimes(1);
    });

    it('should emit events and keep the state on fail events', () => {
        const eventTypeList: string[] = [];

        service.events$.subscribe((event) => eventTypeList.push(event.type));
        store.report({ ...CONTEXT, type: 'start', timestamp: 1 });
        store.report({
            ...CONTEXT,
            type: 'fail',
            timestamp: 2,
            message: '',
            error: new Error('fail'),
            failedOnStatusCode: null,
            retryAt: null,
            hasFailoverResponse: false,
        });
        expect(eventTypeList).toEqual(['start', 'fail']);
        expect(service.activeRequests().length).toBe(1);
    });
});
