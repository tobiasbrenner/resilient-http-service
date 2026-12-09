/*
 * Public API Surface of resilient-http-client
 */

export * from './lib/model/type/resilience-config.type';
export * from './lib/model/type/resilience-event.type';
export * from './lib/model/type/resilient-request-options.type';
export { DEFAULT_RESILIENCE_CONFIG } from './lib/util/rx/resilience.rx-operator.config';
export { resolveResilienceConfig } from './lib/util/config/resilience-config.util';
export {
    applyResilience,
    type ApplyResilienceOptions,
    type ResilienceFailInfo,
    type ResilienceListener,
    type ResilienceRetryInfo,
    type ResilienceWaitingForUserDecisionInfo,
} from './lib/util/rx/resilience.rx-operator';
export { createExponentialBackoff, type ExponentialBackoffOptions } from './lib/util/retry/retry-delay.util';
export { parseRetryAfterHeader, RETRY_AFTER_HEADER } from './lib/util/http/retry-after.util';
export { FAILOVER_STATUS_TEXT } from './lib/core/resilient-request.executor';
export { provideResilientHttpClient, RESILIENCE_CONFIG } from './lib/provider/resilient-http-client.provider';
export { ResilienceEventsService } from './lib/state/resilience-events.service';
export { ResilientHttpClientService } from './lib/service/resilient-http-client.service';
export {
    createResilienceInterceptor,
    RESILIENCE_CONTEXT,
    resilienceContext,
    resilienceInterceptor,
    type ResilienceInterceptorOptions,
} from './lib/interceptor/resilience.interceptor';
export {
    resilientResource,
    type ResilientResourceOptions,
    type ResilientResourceRequest,
} from './lib/resource/resilient-resource';
