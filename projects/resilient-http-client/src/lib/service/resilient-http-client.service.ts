import { HttpClient, HttpContext, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { filter, map, Observable } from 'rxjs';
import { executeResilientRequest } from '../core/resilient-request.executor';
import { RESILIENCE_CONTEXT } from '../interceptor/resilience.interceptor';
import { ResilienceConfigInput, ResilientHttpMethod } from '../model/type/resilience-config.type';
import {
    ObserveBody,
    ObserveResponse,
    ResilientRequestOptions,
    ResilientRequestOptionsWithBody,
} from '../model/type/resilient-request-options.type';
import { RESILIENCE_CONFIG } from '../provider/resilient-http-client.provider';
import { ResilienceEventStore } from '../state/resilience-event.store';
import { resolveResilienceConfig } from '../util/config/resilience-config.util';

type RequestOptions = ResilientRequestOptionsWithBody & { observe?: 'body' | 'response' };

const createContextWithoutInterceptor = (context?: HttpContext): HttpContext => {
    const resultContext = new HttpContext();

    for (const token of context?.keys() ?? []) {
        resultContext.set(token, context?.get(token));
    }
    return resultContext.set(RESILIENCE_CONTEXT, false);
};

@Injectable({
    providedIn: 'root',
})
export class ResilientHttpClientService {
    private readonly httpClient = inject(HttpClient);
    private readonly globalConfig = inject(RESILIENCE_CONFIG);
    private readonly eventStore = inject(ResilienceEventStore);

    public get<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public get<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public get<T>(url: string, config: ResilienceConfigInput<T>, options?: RequestOptions): Observable<unknown> {
        return this.request<T>('GET', url, config, options);
    }

    public head<T = null>(
        url: string,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public head<T = null>(
        url: string,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public head<T>(url: string, config: ResilienceConfigInput<T>, options?: RequestOptions): Observable<unknown> {
        return this.request<T>('HEAD', url, config, options);
    }

    public options<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public options<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public options<T>(url: string, config: ResilienceConfigInput<T>, options?: RequestOptions): Observable<unknown> {
        return this.request<T>('OPTIONS', url, config, options);
    }

    public post<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public post<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public post<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: RequestOptions,
    ): Observable<unknown> {
        return this.request<T>('POST', url, config, { ...options, body });
    }

    public put<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public put<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public put<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: RequestOptions,
    ): Observable<unknown> {
        return this.request<T>('PUT', url, config, { ...options, body });
    }

    public patch<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptions & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public patch<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptions & ObserveBody,
    ): Observable<T>;
    public patch<T>(
        url: string,
        body: unknown,
        config: ResilienceConfigInput<T>,
        options?: RequestOptions,
    ): Observable<unknown> {
        return this.request<T>('PATCH', url, config, { ...options, body });
    }

    public delete<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options: ResilientRequestOptionsWithBody & ObserveResponse,
    ): Observable<HttpResponse<T>>;
    public delete<T>(
        url: string,
        config: ResilienceConfigInput<T>,
        options?: ResilientRequestOptionsWithBody & ObserveBody,
    ): Observable<T>;
    public delete<T>(url: string, config: ResilienceConfigInput<T>, options?: RequestOptions): Observable<unknown> {
        return this.request<T>('DELETE', url, config, options);
    }

    private request<T>(
        method: ResilientHttpMethod,
        url: string,
        config: ResilienceConfigInput<T>,
        options: RequestOptions = {},
    ): Observable<T | HttpResponse<T>> {
        const { observe = 'body', context, ...httpOptions } = options;
        const request$ = this.httpClient.request<unknown>(method, url, {
            ...httpOptions,
            context: createContextWithoutInterceptor(context),
            observe: 'response',
        });

        return executeResilientRequest(
            request$,
            resolveResilienceConfig(config, this.globalConfig),
            this.eventStore,
            method,
            url,
        ).pipe(
            filter((event): event is HttpResponse<unknown> => event instanceof HttpResponse),
            map((response) => (observe === 'response' ? (response as HttpResponse<T>) : (response.body as T))),
        );
    }
}
