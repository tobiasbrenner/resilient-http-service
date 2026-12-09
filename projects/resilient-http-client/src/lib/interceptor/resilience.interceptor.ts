import { HttpContext, HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer } from 'rxjs';
import { executeResilientRequest } from '../core/resilient-request.executor';
import { ResilienceConfigInput, ResilientHttpMethod } from '../model/type/resilience-config.type';
import { RESILIENCE_CONFIG } from '../provider/resilient-http-client.provider';
import { ResilienceEventStore } from '../state/resilience-event.store';
import { resolveResilienceConfig } from '../util/config/resilience-config.util';

export const RESILIENCE_CONTEXT = new HttpContextToken<ResilienceConfigInput | false | null>(() => null);

export interface ResilienceInterceptorOptions {
    defaultConfig?: ResilienceConfigInput;
}

export const resilienceContext = <T = unknown>(
    config: ResilienceConfigInput<T> | false,
    context: HttpContext = new HttpContext(),
): HttpContext => context.set(RESILIENCE_CONTEXT, config as ResilienceConfigInput | false);

export const createResilienceInterceptor =
    (options: ResilienceInterceptorOptions = {}): HttpInterceptorFn =>
    (request, next) => {
        const contextConfig = request.context.get(RESILIENCE_CONTEXT);
        const requestConfig = contextConfig === null ? options.defaultConfig : contextConfig;

        if (requestConfig === undefined || requestConfig === false) {
            return next(request);
        }
        return executeResilientRequest(
            defer(() => next(request)),
            resolveResilienceConfig(requestConfig, inject(RESILIENCE_CONFIG)),
            inject(ResilienceEventStore),
            request.method as ResilientHttpMethod,
            request.urlWithParams,
        );
    };

export const resilienceInterceptor: HttpInterceptorFn = createResilienceInterceptor();
