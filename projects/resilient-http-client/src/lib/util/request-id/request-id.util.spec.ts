import { createRequestId } from './request-id.util';

describe('createRequestId', () => {
    const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    it('should use crypto.randomUUID if available', () => {
        expect(createRequestId({ randomUUID: () => '00000000-0000-4000-8000-000000000000' })).toBe(
            '00000000-0000-4000-8000-000000000000',
        );
    });

    it('should create a v4 uuid via crypto.getRandomValues if randomUUID is not available', () => {
        const getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
            (array as unknown as Uint8Array).fill(255);
            return array;
        };

        expect(createRequestId({ getRandomValues })).toMatch(UUID_V4_PATTERN);
    });

    it('should create a fallback id if no crypto api is available', () => {
        const firstId = createRequestId({});
        const secondId = createRequestId({});

        expect(firstId).not.toEqual('');
        expect(firstId).not.toEqual(secondId);
    });

    it('should create unique ids with the platform crypto api', () => {
        expect(createRequestId()).not.toEqual(createRequestId());
    });
});
