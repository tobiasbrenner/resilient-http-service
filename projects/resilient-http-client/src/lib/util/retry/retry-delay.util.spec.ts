import { applyJitter, applyRetryAfterJitter, createExponentialBackoff } from './retry-delay.util';

describe('Retry delay util', () => {
    describe('applyJitter', () => {
        it.each`
            jitter     | random  | expected
            ${'none'}  | ${0.3}  | ${1000}
            ${'equal'} | ${0}    | ${500}
            ${'equal'} | ${0.5}  | ${750}
            ${'equal'} | ${1}    | ${1000}
            ${'full'}  | ${0}    | ${0}
            ${'full'}  | ${0.25} | ${250}
        `('should apply $jitter jitter with random $random', ({ jitter, random, expected }) => {
            expect(applyJitter(1000, jitter, () => random)).toBe(expected);
        });

        it('should keep the delay within the jitter range with the default random source', () => {
            const delayMs = applyJitter(1000, 'equal');

            expect(delayMs).toBeGreaterThanOrEqual(500);
            expect(delayMs).toBeLessThanOrEqual(1000);
        });
    });

    describe('applyRetryAfterJitter', () => {
        it('should never shorten the Retry-After delay', () => {
            expect(applyRetryAfterJitter(10000, 'full', 0.1, () => 0)).toBe(10000);
            expect(applyRetryAfterJitter(10000, 'equal', 0.1, () => 1)).toBe(11000);
            expect(applyRetryAfterJitter(10000, 'none', 0.1, () => 1)).toBe(10000);
        });

        it('should use the configured jitter ratio', () => {
            expect(applyRetryAfterJitter(10000, 'full', 0.5, () => 1)).toBe(15000);
        });

        it('should stay within the jitter range with the default random source', () => {
            const delayMs = applyRetryAfterJitter(10000, 'full', 0.1);

            expect(delayMs).toBeGreaterThanOrEqual(10000);
            expect(delayMs).toBeLessThanOrEqual(11000);
        });
    });

    describe('createExponentialBackoff', () => {
        it('should create an exponential delay list', () => {
            expect(createExponentialBackoff({ retries: 5, initialDelayMs: 100 })).toEqual([100, 200, 400, 800, 1600]);
        });

        it('should respect factor and maxDelayMs', () => {
            expect(createExponentialBackoff({ retries: 4, initialDelayMs: 100, factor: 3, maxDelayMs: 1000 })).toEqual([
                100, 300, 900, 1000,
            ]);
        });

        it('should start with an immediate retry if configured', () => {
            expect(createExponentialBackoff({ retries: 4, initialDelayMs: 200, immediateFirstRetry: true })).toEqual([
                0, 200, 400, 800,
            ]);
        });

        it('should return an empty list for zero retries', () => {
            expect(createExponentialBackoff({ retries: 0, initialDelayMs: 200, immediateFirstRetry: true })).toEqual(
                [],
            );
        });
    });
});
