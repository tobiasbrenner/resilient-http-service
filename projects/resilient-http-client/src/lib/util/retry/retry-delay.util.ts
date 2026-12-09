import { RetryJitter } from '../../model/type/resilience-config.type';

export interface ExponentialBackoffOptions {
    retries: number;
    initialDelayMs: number;
    factor?: number;
    maxDelayMs?: number;
    immediateFirstRetry?: boolean;
}

export const applyJitter = (delayMs: number, jitter: RetryJitter, random: () => number = Math.random): number => {
    switch (jitter) {
        case 'full':
            return Math.round(random() * delayMs);
        case 'equal':
            return Math.round(delayMs / 2 + (random() * delayMs) / 2);
        default:
            return delayMs;
    }
};

export const applyRetryAfterJitter = (
    retryAfterDelayMs: number,
    jitter: RetryJitter,
    jitterRatio: number,
    random: () => number = Math.random,
): number =>
    jitter === 'none' ? retryAfterDelayMs : retryAfterDelayMs + Math.round(random() * retryAfterDelayMs * jitterRatio);

export const createExponentialBackoff = ({
    retries,
    initialDelayMs,
    factor = 2,
    maxDelayMs = Number.POSITIVE_INFINITY,
    immediateFirstRetry = false,
}: ExponentialBackoffOptions): number[] => {
    const delayList = Array.from({ length: Math.max(0, retries) }, (_, index) =>
        Math.min(maxDelayMs, Math.round(initialDelayMs * factor ** index)),
    );

    return immediateFirstRetry && delayList.length ? [0, ...delayList.slice(0, -1)] : delayList;
};
