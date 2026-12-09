import { defer, interval, map, Observable, of, Subject, Subscription, takeUntil, tap, throwError } from 'rxjs';
import { HttpErrorResponse, HttpHeaders, HttpStatusCode } from '@angular/common/http';
import { MockInstance } from 'vitest';
import { applyResilience, getNextRetryDelay, ResilienceListener } from './resilience.rx-operator';
import { createRequestId } from '../request-id/request-id.util';
import { ResilienceConfig } from '../../model/type/resilience-config.type';

describe('An applyResilience operator', () => {
    let uuid: string;
    let resilienceConfig: ResilienceConfig;
    let callback: {
        next(success: unknown): void;
        error(err: unknown): void;
    };
    let sourceObservable$: Observable<unknown>;
    let subscription: Subscription;
    let successSpy: MockInstance;
    let errorSpy: MockInstance;
    let onDelayedRequestSpy: MockInstance;
    let onRetryRequestSpy: MockInstance;
    let onWaitingForUserDecisionSpy: MockInstance;
    let onFailSpy: MockInstance;
    let onFinalizeSpy: MockInstance;
    let destroySub: Subject<void>;

    beforeEach(() => {
        uuid = createRequestId();
        resilienceConfig = {
            isDelayedAfterMs: 5000,
            disableRetry: false,
            logResult: false,
            trace: false,
            waitForUserDecision: false,
            topic: 'TEST',
            topicToConfigDict: {},
            retryOnStatusCodeList: [
                HttpStatusCode.RequestTimeout,
                HttpStatusCode.Locked,
                HttpStatusCode.TooManyRequests,
                HttpStatusCode.InternalServerError,
                HttpStatusCode.BadGateway,
                HttpStatusCode.ServiceUnavailable,
                HttpStatusCode.GatewayTimeout,
            ],
            retryOnMethodList: ['GET', 'HEAD', 'OPTIONS'],
            retryIntervalInMillisList: [0, 500, 1000, 10000, 20000],
            retryJitter: 'none',
            respectRetryAfterHeader: true,
            retryAfterStatusCodeList: [HttpStatusCode.TooManyRequests, HttpStatusCode.ServiceUnavailable],
            maxRetryAfterMs: 30000,
            retryAfterJitterRatio: 0.1,
            onRequestDelayed: vi.fn() as (topic: string, uuid: string) => void,
            onRequestRetry: vi.fn() as (
                topic: string,
                uuid: string,
                retryCount: number,
                nextRetry: number,
                failedOnHttpStatusCode: HttpStatusCode,
            ) => void,
            onWaitingForUserDecision: vi.fn() as (
                topic: string,
                uuid: string,
                retryCount: number,
                failedOnStatusCode: HttpStatusCode,
                userRetryOrCancel: Subject<boolean>,
            ) => void,
            onFail: vi.fn() as (topic: string, uuid: string, message: string) => void,
            onRequestStart: vi.fn() as (topic: string, uuid: string) => void,
            onRequestFinalize: vi.fn() as (topic: string, uuid: string) => void,
        };

        vi.useFakeTimers();
        let resultCount = 0;

        callback = {
            next: vi.fn(),
            error: vi.fn(),
        };
        successSpy = vi.spyOn(callback, 'next');
        errorSpy = vi.spyOn(callback, 'error');
        onDelayedRequestSpy = vi.spyOn(resilienceConfig, 'onRequestDelayed');
        onRetryRequestSpy = vi.spyOn(resilienceConfig, 'onRequestRetry');
        onWaitingForUserDecisionSpy = vi.spyOn(resilienceConfig, 'onWaitingForUserDecision');
        onFailSpy = vi.spyOn(resilienceConfig, 'onFail');
        onFinalizeSpy = vi.spyOn(resilienceConfig, 'onRequestFinalize');
        destroySub = new Subject<void>();
        sourceObservable$ = interval(100).pipe(
            takeUntil(destroySub),
            tap(() => {
                resultCount += 1;
                if (resultCount !== 20) {
                    // eslint-disable-next-line no-throw-literal
                    throw {
                        status: HttpStatusCode.GatewayTimeout,
                        errorCount: resultCount,
                    };
                }
            }),
            map(() => ({
                some: 'validData',
            })),
            applyResilience(resilienceConfig, uuid),
        );
    });

    afterEach(() => {
        destroySub.next();
        if (subscription) {
            subscription.unsubscribe();
        }
        vi.useRealTimers();
    });

    describe('events', () => {
        it('should only emit onFail event if disableRetry flag was true and stream caused an error', () => {
            resilienceConfig.disableRetry = true;
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(5000);
            expect(onDelayedRequestSpy).not.toHaveBeenCalled();
            expect(onRetryRequestSpy).not.toHaveBeenCalled();
            expect(onWaitingForUserDecisionSpy).not.toHaveBeenCalled();
            expect(onFailSpy).toHaveBeenCalled();
            expect(onFinalizeSpy).not.toHaveBeenCalled();
        });

        it('should call onRetryRequest after retryIntervalInMillisList passed and the call will be retried', () => {
            subscription = sourceObservable$.subscribe(callback);
            expect(onRetryRequestSpy).not.toHaveBeenCalled();
            vi.advanceTimersByTime(resilienceConfig.retryIntervalInMillisList![0] + 100);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(1);
            expect(onRetryRequestSpy).toHaveBeenCalledWith(
                resilienceConfig.topic,
                uuid,
                1,
                resilienceConfig.retryIntervalInMillisList[0],
                HttpStatusCode.GatewayTimeout,
            );
            vi.advanceTimersByTime(resilienceConfig.retryIntervalInMillisList![1] + 10);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(2);
            expect(onRetryRequestSpy).toHaveBeenCalledWith(
                resilienceConfig.topic,
                uuid,
                2,
                resilienceConfig.retryIntervalInMillisList[1],
                HttpStatusCode.GatewayTimeout,
            );
        });

        it('should wait for user decision event before restarting with new retries', () => {
            resilienceConfig.waitForUserDecision = true;
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(32500); // sum of all retry millis + 1000
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(100000); // check waiting state
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5); // still 5 and waiting?
            onWaitingForUserDecisionSpy.mock.calls[0][4].next(true); // emit retry wish
            vi.advanceTimersByTime(100);
            // 6 calls done, 1 waiting in the delay, but onRequestRetry already called
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(7);
        });

        it('should fail after user decision was to cancel the stream', () => {
            resilienceConfig.waitForUserDecision = true;
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(32500); // sum of all retry millis + 1000
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
            onWaitingForUserDecisionSpy.mock.calls[0][4].next(false); // emit cancel wish
            expect(onFailSpy).toHaveBeenCalledTimes(1);
        });

        it('should fail with custom error message after user decision was to cancel the stream if a topic config was given', () => {
            resilienceConfig.waitForUserDecision = true;
            resilienceConfig.failMessage = 'custom fail message';
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(32500); // sum of all retry millis + 1000
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
            onWaitingForUserDecisionSpy.mock.calls[0][4].next(false); // emit cancel wish
            expect(onFailSpy).toHaveBeenCalledWith(resilienceConfig.topic, uuid, 'custom fail message');
            expect(errorSpy).toHaveBeenCalledWith({
                status: HttpStatusCode.GatewayTimeout,
                errorCount: 6,
            });
        });

        it('should call onFail if it retried as much as specified and failed and waitForUserDecision was false', () => {
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(32500); // sum of all retry millis + 1000
            expect(onFailSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith({
                status: HttpStatusCode.GatewayTimeout,
                errorCount: 6,
            });
        });

        it('should call onFail with custom message if it retried as much as specified and failed and waitForUserDecision was false', () => {
            resilienceConfig.failMessage = 'custom fail message';
            subscription = sourceObservable$.subscribe(callback);
            vi.advanceTimersByTime(32500); // sum of all retry millis + 1000
            expect(onFailSpy).toHaveBeenCalledTimes(1);
            expect(onFailSpy).toHaveBeenCalledWith(resilienceConfig.topic, uuid, 'custom fail message');
            expect(errorSpy).toHaveBeenCalledWith({
                status: HttpStatusCode.GatewayTimeout,
                errorCount: 6,
            });
        });
    });

    it('should throw an error if disableRetry flag was true and the observable had an error', () => {
        resilienceConfig.disableRetry = true;
        subscription = sourceObservable$.subscribe(callback);
        vi.advanceTimersByTime(5000);
        expect(successSpy).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith({
            status: HttpStatusCode.GatewayTimeout,
            errorCount: 1,
        });
    });

    it('should throw error if error status is a not within retry list', () => {
        destroySub.next();
        if (subscription) {
            subscription.unsubscribe();
        }
        onFailSpy.mockClear();
        sourceObservable$ = interval(100).pipe(
            takeUntil(destroySub),
            tap(() => {
                // eslint-disable-next-line no-throw-literal
                throw {
                    status: 42,
                };
            }),
            applyResilience(resilienceConfig, uuid),
        );
        subscription = sourceObservable$.subscribe(callback);
        vi.advanceTimersByTime(100);
        expect(onRetryRequestSpy).not.toHaveBeenCalled();
        expect(onFailSpy).toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalled();
    });

    describe('Retry-After behaviour', () => {
        const createRetryAfterError = (status: number, retryAfter?: string): HttpErrorResponse =>
            new HttpErrorResponse({
                status,
                headers: retryAfter === undefined ? new HttpHeaders() : new HttpHeaders({ 'Retry-After': retryAfter }),
            });

        describe('getNextRetryDelay', () => {
            it('should use the configured interval for status codes without Retry-After handling', () => {
                const error = createRetryAfterError(HttpStatusCode.InternalServerError, '10');

                expect(getNextRetryDelay(resilienceConfig, error, 1)).toEqual({ delayMs: 500, retryAfterMs: null });
            });

            it('should use the configured interval if no Retry-After header was sent', () => {
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests);

                expect(getNextRetryDelay(resilienceConfig, error, 1)).toEqual({ delayMs: 500, retryAfterMs: null });
            });

            it('should use the Retry-After delay-seconds value of a TooManyRequests response', () => {
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '5');

                expect(getNextRetryDelay(resilienceConfig, error, 1)).toEqual({ delayMs: 5000, retryAfterMs: 5000 });
            });

            it('should use the Retry-After value of a ServiceUnavailable response', () => {
                const error = createRetryAfterError(HttpStatusCode.ServiceUnavailable, '2');

                expect(getNextRetryDelay(resilienceConfig, error, 0).delayMs).toBe(2000);
            });

            it('should use the Retry-After http-date value', () => {
                vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, 'Wed, 09 Dec 2026 10:00:07 GMT');

                expect(getNextRetryDelay(resilienceConfig, error, 0).delayMs).toBe(7000);
            });

            it('should never wait less than the configured interval', () => {
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '1');

                expect(getNextRetryDelay(resilienceConfig, error, 3).delayMs).toBe(10000);
            });

            it('should stop retrying but report the Retry-After delay if it exceeds maxRetryAfterMs', () => {
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '31');

                expect(getNextRetryDelay(resilienceConfig, error, 0)).toEqual({ delayMs: null, retryAfterMs: 31000 });
            });

            it('should stop retrying if all configured retries were used', () => {
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '1');

                expect(getNextRetryDelay(resilienceConfig, error, 5)).toEqual({ delayMs: null, retryAfterMs: 1000 });
            });

            it('should ignore the Retry-After header if respectRetryAfterHeader was disabled', () => {
                resilienceConfig.respectRetryAfterHeader = false;
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '5');

                expect(getNextRetryDelay(resilienceConfig, error, 1)).toEqual({ delayMs: 500, retryAfterMs: null });
            });
        });

        describe('jitter', () => {
            const error = new HttpErrorResponse({ status: HttpStatusCode.InternalServerError });

            it.each`
                jitter     | random | expected
                ${'none'}  | ${0}   | ${1000}
                ${'equal'} | ${0}   | ${500}
                ${'equal'} | ${1}   | ${1000}
                ${'full'}  | ${0}   | ${0}
                ${'full'}  | ${0.5} | ${500}
            `('should apply $jitter jitter with random $random', ({ jitter, random, expected }) => {
                resilienceConfig.retryJitter = jitter;

                expect(getNextRetryDelay(resilienceConfig, error, 2, () => random).delayMs).toBe(expected);
            });

            it('should only add jitter on top of a Retry-After delay', () => {
                resilienceConfig.retryJitter = 'full';
                const retryAfterError = createRetryAfterError(HttpStatusCode.TooManyRequests, '10');

                expect(getNextRetryDelay(resilienceConfig, retryAfterError, 0, () => 0).delayMs).toBe(10000);
                expect(getNextRetryDelay(resilienceConfig, retryAfterError, 0, () => 1).delayMs).toBe(11000);
            });

            it('should use the injected random source in the operator', () => {
                resilienceConfig.retryJitter = 'equal';
                const listener: ResilienceListener = { retry: vi.fn(), waitingForUserDecision: vi.fn(), fail: vi.fn() };

                subscription = throwError(() => new HttpErrorResponse({ status: HttpStatusCode.InternalServerError }))
                    .pipe(applyResilience(resilienceConfig, uuid, { listener, random: () => 0 }))
                    .subscribe(callback);
                vi.advanceTimersByTime(1);
                expect(listener.retry).toHaveBeenLastCalledWith(
                    expect.objectContaining({ retryCount: 2, nextRetryInMs: 250 }),
                );
            });
        });

        describe('applyResilience', () => {
            const createFailingSource$ = (errorList: unknown[]): Observable<string> => {
                let callCount = 0;

                return defer(() => {
                    const error = errorList[callCount];

                    callCount += 1;
                    return error ? throwError(() => error) : of('success');
                }).pipe(applyResilience(resilienceConfig, uuid));
            };

            it('should delay the next retry by the Retry-After header value', () => {
                subscription = createFailingSource$([
                    createRetryAfterError(HttpStatusCode.TooManyRequests, '5'),
                ]).subscribe(callback);
                expect(onRetryRequestSpy).toHaveBeenCalledWith(
                    resilienceConfig.topic,
                    uuid,
                    1,
                    5000,
                    HttpStatusCode.TooManyRequests,
                );
                vi.advanceTimersByTime(4900);
                expect(successSpy).not.toHaveBeenCalled();
                vi.advanceTimersByTime(200);
                expect(successSpy).toHaveBeenCalledWith('success');
            });

            it('should fail immediately and report retryAt if the Retry-After value exceeds maxRetryAfterMs', () => {
                vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
                const error = createRetryAfterError(HttpStatusCode.TooManyRequests, '3600');
                const listener: ResilienceListener = { retry: vi.fn(), waitingForUserDecision: vi.fn(), fail: vi.fn() };

                subscription = throwError(() => error)
                    .pipe(applyResilience(resilienceConfig, uuid, { listener }))
                    .subscribe(callback);
                expect(listener.retry).not.toHaveBeenCalled();
                expect(listener.fail).toHaveBeenCalledWith({
                    message: '',
                    error,
                    failedOnStatusCode: HttpStatusCode.TooManyRequests,
                    retryAt: Date.parse('2026-12-09T11:00:00Z'),
                });
                expect(errorSpy).toHaveBeenCalledWith(error);
            });

            it('should wait for the remaining Retry-After time after the user decided to retry', () => {
                resilienceConfig.waitForUserDecision = true;
                subscription = createFailingSource$([
                    createRetryAfterError(HttpStatusCode.TooManyRequests, '60'),
                ]).subscribe(callback);
                expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
                vi.advanceTimersByTime(20000);
                onWaitingForUserDecisionSpy.mock.calls[0][4].next(true);
                expect(onRetryRequestSpy).toHaveBeenCalledWith(
                    resilienceConfig.topic,
                    uuid,
                    1,
                    40000,
                    HttpStatusCode.TooManyRequests,
                );
                vi.advanceTimersByTime(39999);
                expect(successSpy).not.toHaveBeenCalled();
                vi.advanceTimersByTime(1);
                expect(successSpy).toHaveBeenCalledWith('success');
            });

            it('should retry immediately after the user decision if the Retry-After time already passed', () => {
                resilienceConfig.waitForUserDecision = true;
                subscription = createFailingSource$([
                    createRetryAfterError(HttpStatusCode.TooManyRequests, '60'),
                ]).subscribe(callback);
                vi.advanceTimersByTime(61000);
                onWaitingForUserDecisionSpy.mock.calls[0][4].next(true);
                expect(onRetryRequestSpy).toHaveBeenLastCalledWith(
                    resilienceConfig.topic,
                    uuid,
                    1,
                    0,
                    HttpStatusCode.TooManyRequests,
                );
                vi.advanceTimersByTime(0);
                expect(successSpy).toHaveBeenCalledWith('success');
            });
        });
    });

    describe('HTTP method behaviour', () => {
        it('should fail without status code for errors which are no HTTP errors', () => {
            const error = new Error('network down');
            const listener: ResilienceListener = { retry: vi.fn(), waitingForUserDecision: vi.fn(), fail: vi.fn() };

            subscription = throwError(() => error)
                .pipe(applyResilience(resilienceConfig, uuid, { listener }))
                .subscribe(callback);
            expect(listener.fail).toHaveBeenCalledWith(
                expect.objectContaining({ error, failedOnStatusCode: null, retryAt: null }),
            );
        });
        it.each`
            method       | expectedRetries
            ${'GET'}     | ${1}
            ${'HEAD'}    | ${1}
            ${'OPTIONS'} | ${1}
            ${'POST'}    | ${0}
            ${'PUT'}     | ${0}
            ${'PATCH'}   | ${0}
            ${'DELETE'}  | ${0}
        `('should retry $method $expectedRetries time(s) by default', ({ method, expectedRetries }) => {
            subscription = throwError(() => new HttpErrorResponse({ status: HttpStatusCode.ServiceUnavailable }))
                .pipe(applyResilience(resilienceConfig, uuid, { method }))
                .subscribe(callback);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(expectedRetries);
        });

        it('should not retry a non retryable method but fail immediately', () => {
            const error = new HttpErrorResponse({ status: HttpStatusCode.ServiceUnavailable });

            subscription = throwError(() => error)
                .pipe(applyResilience(resilienceConfig, uuid, { method: 'POST' }))
                .subscribe(callback);
            expect(onRetryRequestSpy).not.toHaveBeenCalled();
            expect(onFailSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(error);
        });

        it('should retry a write method after opt-in', () => {
            resilienceConfig.retryOnMethodList = ['POST'];
            subscription = throwError(() => new HttpErrorResponse({ status: HttpStatusCode.ServiceUnavailable }))
                .pipe(applyResilience(resilienceConfig, uuid, { method: 'POST' }))
                .subscribe(callback);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(1);
        });
    });
});
