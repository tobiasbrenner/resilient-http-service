import { ResilientHttpMethod } from './resilience-config.type';

export interface ResilienceEventContext {
    topic: string;
    requestId: string;
    method: ResilientHttpMethod;
    url: string;
}

interface ResilienceEventBase extends ResilienceEventContext {
    timestamp: number;
}

export interface ResilienceStartEvent extends ResilienceEventBase {
    type: 'start';
}

export interface ResilienceDelayedEvent extends ResilienceEventBase {
    type: 'delayed';
}

export interface ResilienceRetryEvent extends ResilienceEventBase {
    type: 'retry';
    retryCount: number;
    nextRetryInMs: number;
    retryAt: number;
    failedOnStatusCode: number;
    retryAfterMs: number | null;
}

export interface ResilienceWaitingForUserDecisionEvent extends ResilienceEventBase {
    type: 'waitingForUserDecision';
    retryCount: number;
    failedOnStatusCode: number;
    retryAt: number | null;
    retry(): void;
    cancel(): void;
}

export interface ResilienceFailEvent extends ResilienceEventBase {
    type: 'fail';
    message: string;
    error: unknown;
    failedOnStatusCode: number | null;
    retryAt: number | null;
    hasFailoverResponse: boolean;
}

export type ResilienceRequestOutcome = 'success' | 'failover' | 'error' | 'cancelled';

export interface ResilienceFinalizeEvent extends ResilienceEventBase {
    type: 'finalize';
    outcome: ResilienceRequestOutcome;
    durationMs: number;
}

export type ResilienceEvent =
    | ResilienceStartEvent
    | ResilienceDelayedEvent
    | ResilienceRetryEvent
    | ResilienceWaitingForUserDecisionEvent
    | ResilienceFailEvent
    | ResilienceFinalizeEvent;

export type ResilienceEventType = ResilienceEvent['type'];

export type ResilientRequestStatus = 'pending' | 'retrying' | 'waitingForUserDecision';

export interface ResilientRequestState extends ResilienceEventContext {
    status: ResilientRequestStatus;
    startedAt: number;
    isDelayed: boolean;
    retryCount: number;
    failedOnStatusCode: number | null;
    retryAt: number | null;
    retry(): void;
    cancel(): void;
}
