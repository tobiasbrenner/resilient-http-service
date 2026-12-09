import { mergeResilienceConfigs, resolveResilienceConfig, toResilienceRequestConfig } from './resilience-config.util';
import { DEFAULT_RESILIENCE_CONFIG } from '../rx/resilience.rx-operator.config';

describe('Resilience config util', () => {
    it('should convert a topic string to a config object', () => {
        expect(toResilienceRequestConfig('TOPIC')).toEqual({ topic: 'TOPIC' });
    });

    it('should keep a config object as it is', () => {
        const config = { topic: 'TOPIC', trace: true };

        expect(toResilienceRequestConfig(config)).toBe(config);
    });

    it('should merge configs from left to right and merge the topicToConfigDict', () => {
        const merged = mergeResilienceConfigs(
            { trace: false, logResult: false, topicToConfigDict: { A: { failMessage: 'a' } } },
            { trace: true, topicToConfigDict: { B: { failMessage: 'b' } } },
            { topic: 'A', topicToConfigDict: { A: { failMessage: 'a2' } } },
        );

        expect(merged.topic).toBe('A');
        expect(merged.trace).toBe(true);
        expect(merged.logResult).toBe(false);
        expect(merged.topicToConfigDict).toEqual({
            A: { failMessage: 'a2' },
            B: { failMessage: 'b' },
        });
    });

    describe('resolveResilienceConfig', () => {
        it('should use the defaults for a topic string', () => {
            const config = resolveResilienceConfig('TOPIC');

            expect(config).toEqual({ ...DEFAULT_RESILIENCE_CONFIG, topic: 'TOPIC', topicToConfigDict: {} });
        });

        it('should apply the global config over the defaults', () => {
            expect(resolveResilienceConfig('TOPIC', { trace: true }).trace).toBe(true);
        });

        it('should apply every topic override over the global config', () => {
            const config = resolveResilienceConfig('TOPIC', {
                maxRetryAfterMs: 1000,
                topicToConfigDict: {
                    TOPIC: {
                        retryIntervalInMillisList: [1, 2],
                        retryOnStatusCodeList: [500],
                        retryOnMethodList: ['POST'],
                        respectRetryAfterHeader: false,
                        maxRetryAfterMs: 5000,
                        failMessage: 'topic message',
                        failoverResponse: [],
                    },
                    OTHER: { trace: true },
                },
            });

            expect(config).toEqual(
                expect.objectContaining({
                    retryIntervalInMillisList: [1, 2],
                    retryOnStatusCodeList: [500],
                    retryOnMethodList: ['POST'],
                    respectRetryAfterHeader: false,
                    maxRetryAfterMs: 5000,
                    failMessage: 'topic message',
                    failoverResponse: [],
                    trace: false,
                }),
            );
        });

        it('should apply the request config over the topic override', () => {
            const config = resolveResilienceConfig(
                { topic: 'TOPIC', disableRetry: false, failoverResponse: 'request failover' },
                { topicToConfigDict: { TOPIC: { disableRetry: true, failoverResponse: 'topic failover' } } },
            );

            expect(config.disableRetry).toBe(false);
            expect(config.failoverResponse).toBe('request failover');
        });

        it('should keep the merged topicToConfigDict', () => {
            const config = resolveResilienceConfig(
                { topic: 'A', topicToConfigDict: { A: { trace: true } } },
                { topicToConfigDict: { B: { trace: true } } },
            );

            expect(config.trace).toBe(true);
            expect(Object.keys(config.topicToConfigDict)).toEqual(['B', 'A']);
        });

        it('should resolve a config without topic', () => {
            expect(resolveResilienceConfig({ trace: true }).trace).toBe(true);
        });
    });
});
