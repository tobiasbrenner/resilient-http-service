import { assertInInjectionContext, inject, Injector, ResourceRef } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ResilientRequestOptions } from '../model/type/resilient-request-options.type';
import { ResilienceConfigInput } from '../model/type/resilience-config.type';
import { ResilientHttpClientService } from '../service/resilient-http-client.service';

export interface ResilientResourceRequest {
    url: string;
    options?: ResilientRequestOptions;
}

export interface ResilientResourceOptions<T> {
    defaultValue?: T;
    injector?: Injector;
    debugName?: string;
}

const toResourceRequest = (
    request: string | ResilientResourceRequest | undefined,
): ResilientResourceRequest | undefined => (typeof request === 'string' ? { url: request } : request);

export function resilientResource<T>(
    request: () => string | ResilientResourceRequest | undefined,
    resilienceConfig: ResilienceConfigInput<T>,
    options: ResilientResourceOptions<T> & { defaultValue: NoInfer<T> },
): ResourceRef<T>;
export function resilientResource<T>(
    request: () => string | ResilientResourceRequest | undefined,
    resilienceConfig: ResilienceConfigInput<T>,
    options?: ResilientResourceOptions<T>,
): ResourceRef<T | undefined>;
export function resilientResource<T>(
    request: () => string | ResilientResourceRequest | undefined,
    resilienceConfig: ResilienceConfigInput<T>,
    options: ResilientResourceOptions<T> = {},
): ResourceRef<T | undefined> {
    if (!options.injector) {
        assertInInjectionContext(resilientResource);
    }
    const injector = options.injector ?? inject(Injector);
    const resilientHttpClient = injector.get(ResilientHttpClientService);

    return rxResource<T | undefined, ResilientResourceRequest | undefined>({
        params: () => toResourceRequest(request()),
        stream: ({ params }) => resilientHttpClient.get<T>(params.url, resilienceConfig, params.options),
        defaultValue: options.defaultValue,
        injector,
        debugName: options.debugName,
    });
}
