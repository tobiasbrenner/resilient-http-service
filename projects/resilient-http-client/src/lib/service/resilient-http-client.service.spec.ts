import { ResilientHttpClientService } from './resilient-http-client.service';
import { HttpClientMock } from '../mock/httpclient.mock';
import {
    HttpClient,
    HttpContext,
    HttpContextToken,
    HttpHeaders,
    HttpResponse,
    HttpStatusCode,
} from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subscription } from 'rxjs';
import { MockInstance } from 'vitest';
import { ResilienceConfig } from '../model/type/resilience-config.type';
import { ResilienceEvent } from '../model/type/resilience-event.type';
import { ResilienceEventsService } from '../state/resilience-events.service';
import { FAILOVER_STATUS_TEXT } from '../core/resilient-request.executor';
import { RESILIENCE_CONTEXT } from '../interceptor/resilience.interceptor';
import { DEFAULT_RESILIENCE_CONFIG } from '../util/rx/resilience.rx-operator.config';
import { provideResilientHttpClient } from '../provider/resilient-http-client.provider';

const FAIL_HANDLER = new InjectionToken<() => void>('FAIL_HANDLER');
const CUSTOM_TOKEN = new HttpContextToken<string>(() => '');

describe('A ResilientHttpClientService', () => {
    const DELAYED_AFTER_MS = 5000;
    const TEST_URL = '/some/path';
    let instance: ResilientHttpClientService;
    let httpClientMock: HttpClientMock;
    let baseConfig: Partial<ResilienceConfig>;
    let subscription: Subscription;
    let successSpy: MockInstance;
    let errorSpy: MockInstance;
    let onDelayedRequestSpy: MockInstance;
    let onRetryRequestSpy: MockInstance;
    let onWaitingForUserDecisionSpy: MockInstance;
    let onFailSpy: MockInstance;
    let onRequestStartSpy: MockInstance;
    let onFinalizeSpy: MockInstance;
    let callback: {
        next(success: unknown): void;
        error(err: unknown): void;
    };
    let debugSpy: MockInstance;

    const createInstance = (globalConfig?: Partial<ResilienceConfig>): ResilientHttpClientService => {
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [
                { provide: HttpClient, useValue: httpClientMock },
                ...(globalConfig ? [provideResilientHttpClient(globalConfig)] : []),
            ],
        });
        return TestBed.inject(ResilientHttpClientService);
    };

    beforeEach(() => {
        httpClientMock = new HttpClientMock();
        instance = createInstance();
        baseConfig = {
            topic: 'JEST_JUNIT_TEST',
            onRequestDelayed: vi.fn(),
            onRequestRetry: vi.fn(),
            onRequestStart: vi.fn(),
            onRequestFinalize: vi.fn(),
            onFail: vi.fn(),
            onWaitingForUserDecision: vi.fn(),
            trace: true,
            logResult: true,
            isDelayedAfterMs: DELAYED_AFTER_MS,
            retryJitter: 'none',
        };
        callback = {
            next: vi.fn(),
            error: vi.fn(),
        };
        successSpy = vi.spyOn(callback, 'next');
        errorSpy = vi.spyOn(callback, 'error');
        onDelayedRequestSpy = vi.spyOn(baseConfig, 'onRequestDelayed');
        onRetryRequestSpy = vi.spyOn(baseConfig, 'onRequestRetry');
        onWaitingForUserDecisionSpy = vi.spyOn(baseConfig, 'onWaitingForUserDecision');
        onFailSpy = vi.spyOn(baseConfig, 'onFail');
        onRequestStartSpy = vi.spyOn(baseConfig, 'onRequestStart');
        onFinalizeSpy = vi.spyOn(baseConfig, 'onRequestFinalize');
        debugSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.useFakeTimers();
    });

    afterEach(() => {
        subscription?.unsubscribe();
        vi.runOnlyPendingTimers();
        vi.clearAllTimers();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe('delayed request behaviour', () => {
        beforeEach(() => {
            httpClientMock.setNextDelay(DELAYED_AFTER_MS + 1000);
            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: {
                    some: 'delayed content',
                },
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(DELAYED_AFTER_MS + 10);
        });

        it('should emit a delayed request event if request duration exceeds specified amount of ms', () => {
            expect(onDelayedRequestSpy).toHaveBeenCalledTimes(1);
            expect(successSpy).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('should emit the topic and uuid of the delayed request', () => {
            expect(onDelayedRequestSpy.mock.calls[0][0]).toEqual(baseConfig.topic);
            expect(onDelayedRequestSpy.mock.calls[0][1]).not.toEqual('');
        });
    });

    describe('trace behaviour', () => {
        it('should log the total fetch time', () => {
            baseConfig.logResult = false;
            httpClientMock.setNextDelay(5000);
            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: {
                    some: 'delayed content',
                },
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(6000);
            expect(debugSpy).toHaveBeenCalled();
            expect(debugSpy.mock.calls[0][1]).toEqual(baseConfig.topic);
            expect(debugSpy.mock.calls[0][3] >= 5000).toBeTruthy();
        });

        it('should not log the total fetch time if the trace was disabled', () => {
            baseConfig.logResult = false;
            baseConfig.trace = false;
            httpClientMock.setNextDelay(5000);
            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: {
                    some: 'delayed content',
                },
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(6000);
            expect(debugSpy).not.toHaveBeenCalled();
        });
    });

    describe('map to request body behaviour', () => {
        it('should return the unwrapped message body', () => {
            const CONTENT = {
                some: 'content',
            };

            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: CONTENT,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith(CONTENT);
        });
    });

    describe('logResult behaviour', () => {
        it('should log the received content', () => {
            const CONTENT = {
                some: 'content',
            };

            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: CONTENT,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(debugSpy).toHaveBeenCalledWith(baseConfig.topic, CONTENT);
        });

        it('should not log the received content if it was disabled', () => {
            const CONTENT = {
                some: 'content',
            };

            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: CONTENT,
            });
            baseConfig.trace = false;
            baseConfig.logResult = false;
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(debugSpy).not.toHaveBeenCalled();
        });
    });

    describe('onRequestStart behaviour', () => {
        it('should emit a request start event', () => {
            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: { some: 'value' },
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onRequestStartSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('onRequestFinalize behaviour', () => {
        it('should emit an onRequestFinalize event after success', () => {
            httpClientMock.setNextResult({
                status: HttpStatusCode.Ok,
                body: { some: 'value' },
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onFinalizeSpy).toHaveBeenCalledTimes(1);
        });

        it('should emit an onRequestFinalize event after error', () => {
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onFinalizeSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('failover behaviour', () => {
        it('should return replacement result on error', () => {
            const FAIL_OVER_RESULT = { some: 'replacement' };

            baseConfig.topicToConfigDict = {
                JEST_JUNIT_TEST: {
                    failoverResponse: FAIL_OVER_RESULT,
                },
            };
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith(FAIL_OVER_RESULT);
            expect(errorSpy).not.toHaveBeenCalled();
        });

        it('should rethrow the error if no failover result was configured', () => {
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should emit onFail event with customized message', () => {
            const CUSTOM_ON_FAIL_MSG = 'Custom message';

            baseConfig.topicToConfigDict = {
                JEST_JUNIT_TEST: {
                    failMessage: CUSTOM_ON_FAIL_MSG,
                },
            };
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onFailSpy.mock.calls[0][0]).toEqual(baseConfig.topic);
            expect(onFailSpy.mock.calls[0][2]).toEqual(CUSTOM_ON_FAIL_MSG);
        });

        it('should default the custom onFail message to empty string', () => {
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onFailSpy.mock.calls[0][0]).toEqual(baseConfig.topic);
            expect(onFailSpy.mock.calls[0][2]).toEqual('');
        });
    });

    describe('resilience retry behaviour', () => {
        it('should not retry a request which is not specified as retryable', () => {
            httpClientMock.setFailOnNextRequest({
                status: HttpStatusCode.Unauthorized,
            });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(5000);
            expect(onRetryRequestSpy).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should retry a failed request according to config', () => {
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(DEFAULT_RESILIENCE_CONFIG.retryIntervalInMillisList![0] + 10);
            // changed behaviour of onRequestRetry logic. Event will be triggered before retry call and will inform about when the next call will be done
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(2);
            vi.advanceTimersByTime(DEFAULT_RESILIENCE_CONFIG.retryIntervalInMillisList![1] + 10);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(3);
            vi.advanceTimersByTime(DEFAULT_RESILIENCE_CONFIG.retryIntervalInMillisList![2] + 10);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(4);
            vi.advanceTimersByTime(DEFAULT_RESILIENCE_CONFIG.retryIntervalInMillisList![3] + 10);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            vi.advanceTimersByTime(DEFAULT_RESILIENCE_CONFIG.retryIntervalInMillisList![4] + 10);
            // no next retry call, so counter stays at 5
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should fail after retry phase if waitForUserDecision was false', () => {
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(40000);
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should emit a WaitingForUserDecision event if the retry failed', () => {
            baseConfig.waitForUserDecision = true;
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(40000);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
        });

        it('should not emit WaitingForUserDecision event if the retry failed and the config disabled the waiting', () => {
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(40000);
            expect(onWaitingForUserDecisionSpy).not.toHaveBeenCalled();
        });

        it('should restart the retry loop on user trigger', () => {
            baseConfig.waitForUserDecision = true;
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(40000);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalled();

            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            onWaitingForUserDecisionSpy.mock.calls[0][4].next(true); // call the retry callback with shouldRetry = true
            vi.advanceTimersByTime(40000);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(11);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(2);
        });

        it('should fail on user retry decision', () => {
            baseConfig.waitForUserDecision = true;
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
                { status: HttpStatusCode.RequestTimeout },
            ]);
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(40000);
            onWaitingForUserDecisionSpy.mock.calls[0][4].next(false); // call the retry callback with shouldRetry = false
            vi.advanceTimersByTime(40000);
            expect(onRetryRequestSpy).toHaveBeenCalledTimes(5);
            expect(onWaitingForUserDecisionSpy).toHaveBeenCalledTimes(1);
            expect(onFailSpy).toHaveBeenCalled();
        });

        it('should delay the retry of a TooManyRequests response by the Retry-After header value', () => {
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.TooManyRequests, headers: new HttpHeaders({ 'Retry-After': '10' }) },
            ]);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: { some: 'content' } });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            expect(onRetryRequestSpy).toHaveBeenCalledWith(
                baseConfig.topic,
                expect.any(String),
                1,
                10000,
                HttpStatusCode.TooManyRequests,
            );
            vi.advanceTimersByTime(9990);
            expect(httpClientMock.requestCount).toBe(1);
            expect(successSpy).not.toHaveBeenCalled();
            vi.advanceTimersByTime(20);
            expect(httpClientMock.requestCount).toBe(2);
            expect(successSpy).toHaveBeenCalledWith({ some: 'content' });
        });
    });

    describe('lazy execution behaviour', () => {
        it('should not start the request or emit events before subscription', () => {
            instance.get(TEST_URL, baseConfig);
            vi.advanceTimersByTime(DELAYED_AFTER_MS + 10);
            expect(httpClientMock.requestCount).toBe(0);
            expect(onRequestStartSpy).not.toHaveBeenCalled();
            expect(onDelayedRequestSpy).not.toHaveBeenCalled();
            subscription = new Subscription();
        });

        it('should use a new request id per subscription', () => {
            httpClientMock.setNextResultList([
                { status: HttpStatusCode.Ok, body: 1 },
                { status: HttpStatusCode.Ok, body: 2 },
            ]);
            const request$ = instance.get(TEST_URL, baseConfig);

            subscription = request$.subscribe(callback);
            subscription.add(request$.subscribe(callback));
            vi.runOnlyPendingTimers();
            expect(onRequestStartSpy).toHaveBeenCalledTimes(2);
            expect(onRequestStartSpy.mock.calls[0][1]).not.toEqual(onRequestStartSpy.mock.calls[1][1]);
        });
    });

    describe('topic shorthand behaviour', () => {
        it('should accept a topic string instead of a config object', () => {
            const onStart = vi.fn();

            instance = createInstance({ onRequestStart: onStart });
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: { some: 'value' } });
            subscription = instance.get(TEST_URL, 'SHORTHAND_TOPIC').subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onStart).toHaveBeenCalledWith('SHORTHAND_TOPIC', expect.any(String));
            expect(successSpy).toHaveBeenCalledWith({ some: 'value' });
        });
    });

    describe('global config behaviour', () => {
        it('should merge default, global and request specific config', () => {
            const globalOnFail = vi.fn();

            instance = createInstance({
                onFail: globalOnFail,
                topicToConfigDict: {
                    GLOBAL_TOPIC: { failMessage: 'global message' },
                },
            });
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance
                .get(TEST_URL, {
                    topic: 'GLOBAL_TOPIC',
                    topicToConfigDict: { OTHER_TOPIC: { failMessage: 'other' } },
                })
                .subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(globalOnFail).toHaveBeenCalledWith('GLOBAL_TOPIC', expect.any(String), 'global message');
        });

        it('should let the request specific config override the global config', () => {
            instance = createInstance({ onFail: vi.fn() });
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(onFailSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('falsy failover behaviour', () => {
        it('should return a falsy failover response', () => {
            baseConfig.topicToConfigDict = {
                JEST_JUNIT_TEST: {
                    failoverResponse: 0,
                },
            };
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith(0);
            expect(errorSpy).not.toHaveBeenCalled();
        });
    });

    it('should use the default config if nothing else was configured', () => {
        expect(DEFAULT_RESILIENCE_CONFIG.respectRetryAfterHeader).toBe(true);
        expect(DEFAULT_RESILIENCE_CONFIG.retryJitter).toBe('equal');
        expect(DEFAULT_RESILIENCE_CONFIG.retryOnMethodList).toEqual(['GET', 'HEAD', 'OPTIONS']);
    });

    describe('HTTP method behaviour', () => {
        const BODY = { some: 'body' };

        beforeEach(() => {
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: { some: 'result' } });
        });

        it.each`
            method       | call
            ${'GET'}     | ${(): unknown => instance.get(TEST_URL, baseConfig)}
            ${'OPTIONS'} | ${(): unknown => instance.options(TEST_URL, baseConfig)}
            ${'DELETE'}  | ${(): unknown => instance.delete(TEST_URL, baseConfig, { body: BODY })}
            ${'POST'}    | ${(): unknown => instance.post(TEST_URL, BODY, baseConfig)}
            ${'PUT'}     | ${(): unknown => instance.put(TEST_URL, BODY, baseConfig)}
            ${'PATCH'}   | ${(): unknown => instance.patch(TEST_URL, BODY, baseConfig)}
        `('should send a $method request and return the body', ({ method, call }) => {
            subscription = (call() as Observable<unknown>).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(httpClientMock.requestSpy).toHaveBeenCalledWith(
                method,
                TEST_URL,
                expect.objectContaining({ observe: 'response' }),
            );
            expect(successSpy).toHaveBeenCalledWith({ some: 'result' });
        });

        it('should send the body of write requests', () => {
            subscription = instance.post(TEST_URL, BODY, baseConfig).subscribe(callback);
            expect(httpClientMock.requestSpy).toHaveBeenCalledWith(
                'POST',
                TEST_URL,
                expect.objectContaining({ body: BODY }),
            );
        });

        it('should return the body of a HEAD request', () => {
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: null });
            subscription = instance.head(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith(null);
        });

        it.each`
            method       | call
            ${'GET'}     | ${(): unknown => instance.get(TEST_URL, baseConfig, { observe: 'response' })}
            ${'HEAD'}    | ${(): unknown => instance.head(TEST_URL, baseConfig, { observe: 'response' })}
            ${'OPTIONS'} | ${(): unknown => instance.options(TEST_URL, baseConfig, { observe: 'response' })}
            ${'DELETE'}  | ${(): unknown => instance.delete(TEST_URL, baseConfig, { observe: 'response' })}
            ${'POST'}    | ${(): unknown => instance.post(TEST_URL, BODY, baseConfig, { observe: 'response' })}
            ${'PUT'}     | ${(): unknown => instance.put(TEST_URL, BODY, baseConfig, { observe: 'response' })}
            ${'PATCH'}   | ${(): unknown => instance.patch(TEST_URL, BODY, baseConfig, { observe: 'response' })}
        `('should return the full response of a $method request if observe is response', ({ call }) => {
            httpClientMock.setNextResult({
                status: HttpStatusCode.Created,
                body: 'body',
                headers: new HttpHeaders({ ETag: '1' }),
            });
            subscription = (call() as Observable<unknown>).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith(
                expect.objectContaining({ status: HttpStatusCode.Created, body: 'body' }),
            );
            expect((successSpy.mock.calls[0][0] as HttpResponse<unknown>).headers.get('ETag')).toBe('1');
        });

        it('should return a synthetic response for a failover if observe is response', () => {
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance
                .get(TEST_URL, { ...baseConfig, failoverResponse: ['fallback'] }, { observe: 'response' })
                .subscribe(callback);
            expect(successSpy).toHaveBeenCalledWith(
                expect.objectContaining({ body: ['fallback'], statusText: FAILOVER_STATUS_TEXT }),
            );
        });

        it('should not pass the request to the resilience interceptor', () => {
            const context = new HttpContext().set(CUSTOM_TOKEN, 'custom');

            subscription = instance.get(TEST_URL, baseConfig, { context }).subscribe(callback);
            const requestContext = (httpClientMock.requestSpy.mock.calls[0][2] as { context: HttpContext }).context;

            expect(requestContext.get(RESILIENCE_CONTEXT)).toBe(false);
            expect(requestContext.get(CUSTOM_TOKEN)).toBe('custom');
            expect(context.get(RESILIENCE_CONTEXT)).toBeNull();
        });

        it('should not retry write requests by default', () => {
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.ServiceUnavailable });
            subscription = instance.post(TEST_URL, BODY, baseConfig).subscribe(callback);
            vi.advanceTimersByTime(10000);
            expect(httpClientMock.requestCount).toBe(1);
            expect(onRetryRequestSpy).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should retry write requests after opt-in', () => {
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.ServiceUnavailable });
            subscription = instance
                .post(TEST_URL, BODY, { ...baseConfig, retryOnMethodList: ['POST'] })
                .subscribe(callback);
            vi.advanceTimersByTime(10);
            expect(httpClientMock.requestCount).toBe(2);
            expect(successSpy).toHaveBeenCalledWith({ some: 'result' });
        });
    });

    describe('events and state behaviour', () => {
        let eventsService: ResilienceEventsService;
        let eventList: ResilienceEvent[];

        beforeEach(() => {
            eventsService = TestBed.inject(ResilienceEventsService);
            eventList = [];
            eventsService.events$.subscribe((event) => eventList.push(event));
        });

        it('should report the lifecycle of a successful request', () => {
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            vi.runOnlyPendingTimers();
            expect(eventList.map((event) => event.type)).toEqual(['start', 'finalize']);
            expect(eventList[1]).toEqual(
                expect.objectContaining({ outcome: 'success', topic: baseConfig.topic, method: 'GET', url: TEST_URL }),
            );
            expect(eventsService.activeRequests()).toEqual([]);
        });

        it('should track an active and delayed request', () => {
            httpClientMock.setNextDelay(DELAYED_AFTER_MS + 1000);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            expect(eventsService.hasActiveRequests()).toBe(true);
            expect(eventsService.activeRequests()[0]).toEqual(
                expect.objectContaining({ status: 'pending', isDelayed: false, topic: baseConfig.topic }),
            );
            vi.advanceTimersByTime(DELAYED_AFTER_MS + 10);
            expect(eventsService.delayedRequests().length).toBe(1);
            vi.advanceTimersByTime(1000);
            expect(eventsService.hasActiveRequests()).toBe(false);
        });

        it('should report retries with retryAt', () => {
            vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
            httpClientMock.setFailOnNextRequestList([
                { status: HttpStatusCode.TooManyRequests, headers: new HttpHeaders({ 'Retry-After': '10' }) },
            ]);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            expect(eventsService.retryingRequests()[0]).toEqual(
                expect.objectContaining({
                    retryCount: 1,
                    failedOnStatusCode: HttpStatusCode.TooManyRequests,
                    retryAt: Date.parse('2026-12-09T10:00:10Z'),
                }),
            );
            expect(eventList[1]).toEqual(
                expect.objectContaining({ type: 'retry', nextRetryInMs: 10000, retryAfterMs: 10000 }),
            );
        });

        it('should allow the user decision via state and service', () => {
            const retryAfterFailure = {
                status: HttpStatusCode.TooManyRequests,
                headers: new HttpHeaders({ 'Retry-After': '120' }),
            };

            httpClientMock.setFailOnNextRequestList([retryAfterFailure, retryAfterFailure]);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            subscription = instance.get(TEST_URL, { ...baseConfig, waitForUserDecision: true }).subscribe(callback);

            const [waitingRequest] = eventsService.requestsWaitingForUserDecision();

            expect(waitingRequest.retryAt).toBe(Date.now() + 120000);
            waitingRequest.retry();
            vi.advanceTimersByTime(120000);
            expect(httpClientMock.requestCount).toBe(2);

            eventsService.retry(eventsService.requestsWaitingForUserDecision()[0].requestId);
            vi.advanceTimersByTime(120000);
            vi.runOnlyPendingTimers();
            expect(successSpy).toHaveBeenCalledWith('value');
        });

        it('should cancel a request waiting for user decision via the service', () => {
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.ServiceUnavailable });
            subscription = instance
                .get(TEST_URL, { ...baseConfig, waitForUserDecision: true, retryIntervalInMillisList: [] })
                .subscribe(callback);
            eventsService.cancel(eventsService.requestsWaitingForUserDecision()[0].requestId);
            expect(eventList.map((event) => event.type)).toEqual([
                'start',
                'waitingForUserDecision',
                'fail',
                'finalize',
            ]);
            expect(eventList[3]).toEqual(expect.objectContaining({ outcome: 'error' }));
            expect(errorSpy).toHaveBeenCalled();
        });

        it('should ignore retry and cancel calls for unknown or not waiting requests', () => {
            httpClientMock.setNextDelay(1000);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            eventsService.retry('unknown');
            eventsService.cancel(eventsService.activeRequests()[0].requestId);
            eventsService.activeRequests()[0].retry();
            vi.advanceTimersByTime(1000);
            expect(successSpy).toHaveBeenCalledWith('value');
        });

        it('should report a failover outcome', () => {
            baseConfig.topicToConfigDict = { JEST_JUNIT_TEST: { failoverResponse: [] } };
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            expect(eventList.find((event) => event.type === 'fail')).toEqual(
                expect.objectContaining({ hasFailoverResponse: true, failedOnStatusCode: HttpStatusCode.Unauthorized }),
            );
            expect(eventList.at(-1)).toEqual(expect.objectContaining({ outcome: 'failover' }));
        });

        it('should report a cancelled outcome on unsubscribe', () => {
            httpClientMock.setNextDelay(1000);
            httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'value' });
            instance.get(TEST_URL, baseConfig).subscribe(callback).unsubscribe();
            expect(eventList.at(-1)).toEqual(expect.objectContaining({ type: 'finalize', outcome: 'cancelled' }));
            subscription = new Subscription();
        });

        it('should filter events by type', () => {
            const failEventList: unknown[] = [];

            eventsService.on('fail').subscribe((event) => failEventList.push(event));
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance.get(TEST_URL, baseConfig).subscribe(callback);
            expect(failEventList).toEqual([expect.objectContaining({ type: 'fail', topic: baseConfig.topic })]);
        });
    });

    describe('global config factory behaviour', () => {
        it('should support a config factory running in an injection context', () => {
            const onFail = vi.fn();

            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    { provide: HttpClient, useValue: httpClientMock },
                    { provide: FAIL_HANDLER, useValue: onFail },
                    provideResilientHttpClient(() => ({ onFail: inject(FAIL_HANDLER) })),
                ],
            });
            instance = TestBed.inject(ResilientHttpClientService);
            httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
            subscription = instance.get(TEST_URL, 'FACTORY_TOPIC').subscribe(callback);
            expect(onFail).toHaveBeenCalledWith('FACTORY_TOPIC', expect.any(String), '');
        });
    });
});
