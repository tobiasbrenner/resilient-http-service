import {
    ResilienceConfig,
    ResilienceConfigInput,
    ResilienceRequestConfig,
    TopicConfig,
} from '../../model/type/resilience-config.type';
import { DEFAULT_RESILIENCE_CONFIG } from '../rx/resilience.rx-operator.config';

export const toResilienceRequestConfig = <T>(input: ResilienceConfigInput<T>): ResilienceRequestConfig<T> =>
    typeof input === 'string' ? { topic: input } : input;

export const mergeResilienceConfigs = (...configList: Array<Partial<ResilienceConfig>>): ResilienceConfig =>
    configList.reduce<Partial<ResilienceConfig>>(
        (mergedConfig, config) => ({
            ...mergedConfig,
            ...config,
            topicToConfigDict: {
                ...mergedConfig.topicToConfigDict,
                ...config.topicToConfigDict,
            },
        }),
        {},
    ) as ResilienceConfig;

export const resolveResilienceConfig = <T>(
    requestConfig: ResilienceConfigInput<T>,
    globalConfig: Partial<ResilienceConfig> = {},
): ResilienceConfig => {
    const request = toResilienceRequestConfig(requestConfig) as Partial<ResilienceConfig>;
    const mergedConfig = mergeResilienceConfigs(DEFAULT_RESILIENCE_CONFIG, globalConfig, request);
    const topicConfig: TopicConfig = mergedConfig.topicToConfigDict[mergedConfig.topic] ?? {};

    return {
        ...mergedConfig,
        ...topicConfig,
        ...request,
        topic: mergedConfig.topic,
        topicToConfigDict: mergedConfig.topicToConfigDict,
    };
};
