import { computed, inject, Injectable, Signal } from '@angular/core';
import { filter, Observable } from 'rxjs';
import { ResilienceEvent, ResilienceEventType, ResilientRequestState } from '../model/type/resilience-event.type';
import { ResilienceEventStore } from './resilience-event.store';

@Injectable({
    providedIn: 'root',
})
export class ResilienceEventsService {
    private readonly store = inject(ResilienceEventStore);

    public readonly events$: Observable<ResilienceEvent> = this.store.events$;
    public readonly activeRequests: Signal<readonly ResilientRequestState[]> = this.store.requests;
    public readonly hasActiveRequests = computed(() => this.activeRequests().length > 0);
    public readonly delayedRequests = computed(() => this.activeRequests().filter((request) => request.isDelayed));
    public readonly retryingRequests = computed(() =>
        this.activeRequests().filter((request) => request.status === 'retrying'),
    );
    public readonly requestsWaitingForUserDecision = computed(() =>
        this.activeRequests().filter((request) => request.status === 'waitingForUserDecision'),
    );

    public on<K extends ResilienceEventType>(type: K): Observable<Extract<ResilienceEvent, { type: K }>> {
        return this.events$.pipe(
            filter((event): event is Extract<ResilienceEvent, { type: K }> => event.type === type),
        );
    }

    public retry(requestId: string): void {
        this.store.findRequest(requestId)?.retry();
    }

    public cancel(requestId: string): void {
        this.store.findRequest(requestId)?.cancel();
    }
}
