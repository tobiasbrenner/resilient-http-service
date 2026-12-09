import { HttpStatusCode } from '@angular/common/http';
import { Subject } from 'rxjs';

export type RetryJitter = 'none' | 'equal' | 'full';

export type ResilientHttpMethod = 'GET' | 'HEAD' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ResilienceTopicRegistry {}

type RegisteredTopic = Extract<keyof ResilienceTopicRegistry, string>;

export type ResilienceTopic = [RegisteredTopic] extends [never] ? string : RegisteredTopic;

export type ResilienceTopicResponse<K extends string> = K extends keyof ResilienceTopicRegistry
    ? ResilienceTopicRegistry[K]
    : unknown;

export interface ResilienceBehaviourConfig {
    disableRetry: boolean;
    waitForUserDecision: boolean;
    retryOnStatusCodeList: number[];
    retryOnMethodList: ResilientHttpMethod[];
    isDelayedAfterMs: number;
    retryIntervalInMillisList: number[];
    retryJitter: RetryJitter;
    respectRetryAfterHeader: boolean;
    retryAfterStatusCodeList: number[];
    maxRetryAfterMs: number;
    retryAfterJitterRatio: number;
    logResult: boolean;
    trace: boolean;
}

export interface TopicConfig<T = unknown> extends Partial<ResilienceBehaviourConfig> {
    failMessage?: string;
    failoverResponse?: T;
}

export type TopicConfigDict = {
    [K in ResilienceTopic]?: TopicConfig<ResilienceTopicResponse<K>>;
};

export interface ResilienceCallbacks {
    /** @deprecated Use `ResilienceEventsService.on('fail')` instead. Will be removed in 4.0.0. */
    onFail?(topic: string, requestId: string, message: string): void;
    /** @deprecated Use `ResilienceEventsService.on('waitingForUserDecision')` or `requestsWaitingForUserDecision` instead. Will be removed in 4.0.0. */
    onWaitingForUserDecision?(
        topic: string,
        requestId: string,
        retryCount: number,
        failedOnStatusCode: HttpStatusCode,
        userRetryOrCancel: Subject<boolean>,
    ): void;
    /** @deprecated Use `ResilienceEventsService.on('delayed')` or `delayedRequests` instead. Will be removed in 4.0.0. */
    onRequestDelayed?(topic: string, requestId: string): void;
    /** @deprecated Use `ResilienceEventsService.on('retry')` or `retryingRequests` instead. Will be removed in 4.0.0. */
    onRequestRetry?(
        topic: string,
        requestId: string,
        retryCount: number,
        nextRetry: number,
        failedOnHttpStatusCode: HttpStatusCode,
    ): void;
    /** @deprecated Use `ResilienceEventsService.on('start')` or `activeRequests` instead. Will be removed in 4.0.0. */
    onRequestStart?(topic: string, requestId: string): void;
    /** @deprecated Use `ResilienceEventsService.on('finalize')` instead. Will be removed in 4.0.0. */
    onRequestFinalize?(topic: string, requestId: string): void;
}

export interface ResilienceConfig extends ResilienceBehaviourConfig, ResilienceCallbacks {
    topic: ResilienceTopic;
    topicToConfigDict: TopicConfigDict;
    failMessage?: string;
    failoverResponse?: unknown;
}

export type ResilienceRequestConfig<T = unknown> = Partial<Omit<ResilienceConfig, 'failoverResponse'>> & {
    failoverResponse?: T;
};

export type ResilienceConfigInput<T = unknown> = ResilienceTopic | ResilienceRequestConfig<T>;
