import { ResilienceConfig } from '../model/type/resilience-config.type';
import { ResilienceEventContext, ResilienceRequestOutcome } from '../model/type/resilience-event.type';
import { ResilienceEventStore } from '../state/resilience-event.store';
import {
    createCallbackListener,
    ResilienceFailInfo,
    ResilienceListener,
    ResilienceRetryInfo,
    ResilienceWaitingForUserDecisionInfo,
} from '../util/rx/resilience.rx-operator';

export class ResilienceReporter implements ResilienceListener {
    private readonly callbackListener: ResilienceListener;

    constructor(
        private readonly config: ResilienceConfig,
        private readonly eventStore: ResilienceEventStore,
        private readonly context: ResilienceEventContext,
    ) {
        this.callbackListener = createCallbackListener(config, context.requestId);
    }

    public start(): void {
        this.config.onRequestStart?.(this.context.topic, this.context.requestId);
        this.eventStore.report({ ...this.context, type: 'start', timestamp: Date.now() });
    }

    public delayed(): void {
        this.config.onRequestDelayed?.(this.context.topic, this.context.requestId);
        this.eventStore.report({ ...this.context, type: 'delayed', timestamp: Date.now() });
    }

    public retry(info: ResilienceRetryInfo): void {
        const timestamp = Date.now();

        this.callbackListener.retry(info);
        this.eventStore.report({
            ...this.context,
            type: 'retry',
            timestamp,
            retryCount: info.retryCount,
            nextRetryInMs: info.nextRetryInMs,
            retryAt: timestamp + info.nextRetryInMs,
            failedOnStatusCode: info.failedOnStatusCode,
            retryAfterMs: info.retryAfterMs,
        });
    }

    public waitingForUserDecision(info: ResilienceWaitingForUserDecisionInfo): void {
        this.callbackListener.waitingForUserDecision(info);
        this.eventStore.report({
            ...this.context,
            type: 'waitingForUserDecision',
            timestamp: Date.now(),
            retryCount: info.retryCount,
            failedOnStatusCode: info.failedOnStatusCode,
            retryAt: info.retryAt,
            retry: (): void => info.decision.next(true),
            cancel: (): void => info.decision.next(false),
        });
    }

    public fail(info: ResilienceFailInfo): void {
        this.callbackListener.fail(info);
        this.eventStore.report({
            ...this.context,
            type: 'fail',
            timestamp: Date.now(),
            message: info.message,
            error: info.error,
            failedOnStatusCode: info.failedOnStatusCode,
            retryAt: info.retryAt,
            hasFailoverResponse: this.config.failoverResponse !== undefined,
        });
    }

    public finalize(outcome: ResilienceRequestOutcome, durationMs: number): void {
        this.config.onRequestFinalize?.(this.context.topic, this.context.requestId);
        this.eventStore.report({ ...this.context, type: 'finalize', timestamp: Date.now(), outcome, durationMs });
    }
}
