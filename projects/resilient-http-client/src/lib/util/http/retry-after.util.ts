import { HttpErrorResponse } from '@angular/common/http';

export const RETRY_AFTER_HEADER = 'Retry-After';

const DELAY_SECONDS_PATTERN = /^\d+$/;
const HTTP_DATE_PATTERN = /[a-z]/i;

export const parseRetryAfterHeader = (value: string | null | undefined, now: number = Date.now()): number | null => {
    const trimmedValue = value?.trim();

    if (!trimmedValue) {
        return null;
    }
    if (DELAY_SECONDS_PATTERN.test(trimmedValue)) {
        return Number(trimmedValue) * 1000;
    }
    if (!HTTP_DATE_PATTERN.test(trimmedValue)) {
        return null;
    }
    const retryAt = Date.parse(trimmedValue);

    return Number.isNaN(retryAt) ? null : Math.max(0, retryAt - now);
};

export const getRetryAfterMs = (error: unknown, now: number = Date.now()): number | null =>
    error instanceof HttpErrorResponse ? parseRetryAfterHeader(error.headers?.get(RETRY_AFTER_HEADER), now) : null;
