import { defer, MonoTypeOperatorFunction, Observable, retry, Subject, switchMap, take, throwError, timer } from 'rxjs';
import { ResilienceConfig, ResilientHttpMethod } from '../../model/type/resilience-config.type';
import { getRetryAfterMs } from '../http/retry-after.util';
import { applyJitter, applyRetryAfterJitter } from '../retry/retry-delay.util';

export interface RetryDelay {
    delayMs: number | null;
    retryAfterMs: number | null;
}

export interface ResilienceRetryInfo {
    retryCount: number;
    nextRetryInMs: number;
    failedOnStatusCode: number;
    retryAfterMs: number | null;
}

export interface ResilienceWaitingForUserDecisionInfo {
    retryCount: number;
    failedOnStatusCode: number;
    retryAt: number | null;
    decision: Subject<boolean>;
}

export interface ResilienceFailInfo {
    message: string;
    error: unknown;
    failedOnStatusCode: number | null;
    retryAt: number | null;
}

export interface ResilienceListener {
    retry(info: ResilienceRetryInfo): void;
    waitingForUserDecision(info: ResilienceWaitingForUserDecisionInfo): void;
    fail(info: ResilienceFailInfo): void;
}

export interface ApplyResilienceOptions {
    method?: ResilientHttpMethod;
    listener?: ResilienceListener;
    random?(): number;
}

const getErrorStatus = (error: unknown): number | undefined => (error as { status?: number } | null)?.status;

export const getApplicableRetryAfterMs = (config: ResilienceConfig, error: unknown): number | null => {
    const status = getErrorStatus(error);

    if (!config.respectRetryAfterHeader || status === undefined || !config.retryAfterStatusCodeList.includes(status)) {
        return null;
    }
    return getRetryAfterMs(error);
};

export const getNextRetryDelay = (
    config: ResilienceConfig,
    error: unknown,
    retryIndex: number,
    random: () => number = Math.random,
): RetryDelay => {
    const retryAfterMs = getApplicableRetryAfterMs(config, error);

    if (retryIndex >= config.retryIntervalInMillisList.length) {
        return { delayMs: null, retryAfterMs };
    }
    const configuredDelayMs = config.retryIntervalInMillisList[retryIndex];

    if (retryAfterMs === null) {
        return { delayMs: applyJitter(configuredDelayMs, config.retryJitter, random), retryAfterMs };
    }
    if (retryAfterMs > config.maxRetryAfterMs) {
        return { delayMs: null, retryAfterMs };
    }
    return {
        delayMs: applyRetryAfterJitter(
            Math.max(configuredDelayMs, retryAfterMs),
            config.retryJitter,
            config.retryAfterJitterRatio,
            random,
        ),
        retryAfterMs,
    };
};

export const createCallbackListener = (config: ResilienceConfig, requestId: string): ResilienceListener => ({
    retry: (info): void =>
        config.onRequestRetry?.(config.topic, requestId, info.retryCount, info.nextRetryInMs, info.failedOnStatusCode),
    waitingForUserDecision: (info): void =>
        config.onWaitingForUserDecision?.(
            config.topic,
            requestId,
            info.retryCount,
            info.failedOnStatusCode,
            info.decision,
        ),
    fail: (info): void => config.onFail?.(config.topic, requestId, info.message),
});

const isRetryable = (config: ResilienceConfig, method: ResilientHttpMethod, status: number): boolean =>
    !config.disableRetry && config.retryOnMethodList.includes(method) && config.retryOnStatusCodeList.includes(status);

export const applyResilience =
    <T>(
        config: ResilienceConfig,
        requestId: string,
        options: ApplyResilienceOptions = {},
    ): MonoTypeOperatorFunction<T> =>
    (source: Observable<T>): Observable<T> =>
        defer(() => {
            const {
                method = 'GET',
                listener = createCallbackListener(config, requestId),
                random = Math.random,
            } = options;
            const userRetryOrCancelSubject = new Subject<boolean>();
            let retryCount = 0;

            const fail = (error: unknown, retryAt: number | null): Observable<never> => {
                listener.fail({
                    message: config.failMessage ?? '',
                    error,
                    failedOnStatusCode: getErrorStatus(error) ?? null,
                    retryAt,
                });
                return throwError(() => error);
            };

            return source.pipe(
                retry<T>({
                    delay: (error) => {
                        const status = getErrorStatus(error);

                        if (status === undefined || !isRetryable(config, method, status)) {
                            return fail(error, null);
                        }
                        retryCount = retryCount + 1;
                        const retries = retryCount;
                        const { delayMs, retryAfterMs } = getNextRetryDelay(config, error, retries - 1, random);
                        const retryAt = retryAfterMs === null ? null : Date.now() + retryAfterMs;

                        if (delayMs !== null) {
                            listener.retry({
                                retryCount: retries,
                                nextRetryInMs: delayMs,
                                failedOnStatusCode: status,
                                retryAfterMs,
                            });
                            return timer(delayMs);
                        }
                        retryCount = 0;

                        if (!config.waitForUserDecision) {
                            return fail(error, retryAt);
                        }
                        listener.waitingForUserDecision({
                            retryCount: retries,
                            failedOnStatusCode: status,
                            retryAt,
                            decision: userRetryOrCancelSubject,
                        });

                        return userRetryOrCancelSubject.pipe(
                            take(1),
                            switchMap((shouldRetry) => {
                                if (!shouldRetry) {
                                    return fail(error, retryAt);
                                }
                                const remainingMs = retryAt === null ? 0 : Math.max(0, retryAt - Date.now());

                                listener.retry({
                                    retryCount: retries,
                                    nextRetryInMs: remainingMs,
                                    failedOnStatusCode: status,
                                    retryAfterMs,
                                });
                                return timer(remainingMs);
                            }),
                        );
                    },
                }),
            );
        });
