import { HttpEvent, HttpResponse } from '@angular/common/http';
import { catchError, defer, finalize, Observable, of, tap, throwError, timer } from 'rxjs';
import { ResilienceConfig, ResilientHttpMethod } from '../model/type/resilience-config.type';
import { ResilienceRequestOutcome } from '../model/type/resilience-event.type';
import { ResilienceEventStore } from '../state/resilience-event.store';
import { createRequestId } from '../util/request-id/request-id.util';
import { applyResilience } from '../util/rx/resilience.rx-operator';
import { ResilienceReporter } from './resilience-reporter';

export const FAILOVER_STATUS_TEXT = 'Failover';

export const executeResilientRequest = (
    request$: Observable<HttpEvent<unknown>>,
    config: ResilienceConfig,
    eventStore: ResilienceEventStore,
    method: ResilientHttpMethod,
    url: string,
): Observable<HttpEvent<unknown>> =>
    defer(() => {
        const requestId = createRequestId();
        const reporter = new ResilienceReporter(config, eventStore, { topic: config.topic, requestId, method, url });
        const timeStart = Date.now();
        let outcome: ResilienceRequestOutcome = 'cancelled';

        reporter.start();
        const isDelayedSubscription = timer(config.isDelayedAfterMs).subscribe(() => reporter.delayed());

        return request$.pipe(
            applyResilience(config, requestId, { method, listener: reporter }),
            tap((event) => {
                if (event instanceof HttpResponse) {
                    outcome = 'success';
                    if (config.logResult) {
                        // eslint-disable-next-line no-console
                        console.log(config.topic, event.body);
                    }
                }
            }),
            catchError((error) => {
                if (config.failoverResponse !== undefined) {
                    outcome = 'failover';
                    return of(
                        new HttpResponse({
                            body: config.failoverResponse,
                            status: 200,
                            statusText: FAILOVER_STATUS_TEXT,
                            url,
                        }),
                    );
                }
                outcome = 'error';
                return throwError(() => error);
            }),
            finalize(() => {
                const durationMs = Date.now() - timeStart;

                if (config.trace) {
                    // eslint-disable-next-line no-console
                    console.log(`Fetch time in ms of call-topic ${config.topic}:`, config.topic, requestId, durationMs);
                }
                isDelayedSubscription.unsubscribe();
                reporter.finalize(outcome, durationMs);
            }),
        );
    });
