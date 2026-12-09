import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { ResilienceEvent, ResilientRequestState } from '../model/type/resilience-event.type';

const noop = (): void => {};

@Injectable({
    providedIn: 'root',
})
export class ResilienceEventStore {
    private readonly eventSubject = new Subject<ResilienceEvent>();
    private readonly requestStateList = signal<readonly ResilientRequestState[]>([]);

    public readonly events$ = this.eventSubject.asObservable();
    public readonly requests = this.requestStateList.asReadonly();

    public report(event: ResilienceEvent): void {
        this.updateRequestState(event);
        this.eventSubject.next(event);
    }

    public findRequest(requestId: string): ResilientRequestState | undefined {
        return this.requestStateList().find((request) => request.requestId === requestId);
    }

    private updateRequestState(event: ResilienceEvent): void {
        switch (event.type) {
            case 'start':
                this.requestStateList.update((requestList) => [
                    ...requestList,
                    {
                        topic: event.topic,
                        requestId: event.requestId,
                        method: event.method,
                        url: event.url,
                        status: 'pending',
                        startedAt: event.timestamp,
                        isDelayed: false,
                        retryCount: 0,
                        failedOnStatusCode: null,
                        retryAt: null,
                        retry: noop,
                        cancel: noop,
                    },
                ]);
                break;
            case 'delayed':
                this.patchRequest(event.requestId, { isDelayed: true });
                break;
            case 'retry':
                this.patchRequest(event.requestId, {
                    status: 'retrying',
                    retryCount: event.retryCount,
                    failedOnStatusCode: event.failedOnStatusCode,
                    retryAt: event.retryAt,
                    retry: noop,
                    cancel: noop,
                });
                break;
            case 'waitingForUserDecision':
                this.patchRequest(event.requestId, {
                    status: 'waitingForUserDecision',
                    retryCount: event.retryCount,
                    failedOnStatusCode: event.failedOnStatusCode,
                    retryAt: event.retryAt,
                    retry: event.retry,
                    cancel: event.cancel,
                });
                break;
            case 'finalize':
                this.requestStateList.update((requestList) =>
                    requestList.filter((request) => request.requestId !== event.requestId),
                );
                break;
            default:
                break;
        }
    }

    private patchRequest(requestId: string, patch: Partial<ResilientRequestState>): void {
        this.requestStateList.update((requestList) =>
            requestList.map((request) => (request.requestId === requestId ? { ...request, ...patch } : request)),
        );
    }
}
