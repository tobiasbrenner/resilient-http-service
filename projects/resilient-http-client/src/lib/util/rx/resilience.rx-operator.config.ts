import { ResilienceConfig } from '../../model/type/resilience-config.type';
import { HttpStatusCode } from '@angular/common/http';

export const DEFAULT_RESILIENCE_CONFIG: Partial<ResilienceConfig> = {
    isDelayedAfterMs: 3000,
    disableRetry: false,
    logResult: false,
    trace: false,
    waitForUserDecision: false,
    retryOnStatusCodeList: [
        HttpStatusCode.RequestTimeout,
        HttpStatusCode.TooManyRequests,
        HttpStatusCode.InternalServerError,
        HttpStatusCode.BadGateway,
        HttpStatusCode.ServiceUnavailable,
        HttpStatusCode.GatewayTimeout,
    ],
    retryOnMethodList: ['GET', 'HEAD', 'OPTIONS'],
    retryIntervalInMillisList: [0, 200, 500, 1000, 1000],
    retryJitter: 'equal',
    respectRetryAfterHeader: true,
    retryAfterStatusCodeList: [HttpStatusCode.TooManyRequests, HttpStatusCode.ServiceUnavailable],
    maxRetryAfterMs: 30000,
    retryAfterJitterRatio: 0.1,
    topicToConfigDict: {},
};
