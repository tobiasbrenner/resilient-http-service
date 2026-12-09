const UUID_V4_VERSION_MASK = 0x0f;
const UUID_V4_VERSION = 0x40;
const UUID_VARIANT_MASK = 0x3f;
const UUID_VARIANT = 0x80;

const formatUuid = (bytes: Uint8Array): string => {
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export const createRequestId = (cryptoApi: Partial<Crypto> | undefined = globalThis.crypto): string => {
    if (typeof cryptoApi?.randomUUID === 'function') {
        return cryptoApi.randomUUID();
    }
    if (typeof cryptoApi?.getRandomValues === 'function') {
        const bytes = cryptoApi.getRandomValues(new Uint8Array(16));

        bytes[6] = (bytes[6] & UUID_V4_VERSION_MASK) | UUID_V4_VERSION;
        bytes[8] = (bytes[8] & UUID_VARIANT_MASK) | UUID_VARIANT;
        return formatUuid(bytes);
    }
    return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
};
