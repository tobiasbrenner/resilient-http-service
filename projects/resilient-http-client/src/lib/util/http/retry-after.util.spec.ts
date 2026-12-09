import { HttpErrorResponse, HttpHeaders, HttpStatusCode } from '@angular/common/http';
import { getRetryAfterMs, parseRetryAfterHeader } from './retry-after.util';

describe('Retry-After util', () => {
    const NOW = Date.parse('2026-12-09T10:00:00Z');

    describe('parseRetryAfterHeader', () => {
        it.each`
            value                              | expected
            ${'120'}                           | ${120000}
            ${' 3 '}                           | ${3000}
            ${'0'}                             | ${0}
            ${'Wed, 09 Dec 2026 10:00:30 GMT'} | ${30000}
            ${'Wed, 09 Dec 2026 09:59:00 GMT'} | ${0}
            ${'-1'}                            | ${null}
            ${'1.5'}                           | ${null}
            ${'not a date'}                    | ${null}
            ${''}                              | ${null}
            ${null}                            | ${null}
            ${undefined}                       | ${null}
        `('should parse "$value" to $expected', ({ value, expected }) => {
            expect(parseRetryAfterHeader(value, NOW)).toBe(expected);
        });
    });

    describe('getRetryAfterMs', () => {
        it('should read the header of a HttpErrorResponse', () => {
            const error = new HttpErrorResponse({
                status: HttpStatusCode.TooManyRequests,
                headers: new HttpHeaders({ 'retry-after': '4' }),
            });

            expect(getRetryAfterMs(error, NOW)).toBe(4000);
        });

        it('should return null if the error is no HttpErrorResponse', () => {
            expect(getRetryAfterMs({ status: HttpStatusCode.TooManyRequests }, NOW)).toBeNull();
        });

        it('should return null if the header is missing', () => {
            expect(getRetryAfterMs(new HttpErrorResponse({ status: HttpStatusCode.TooManyRequests }), NOW)).toBeNull();
        });
    });
});
