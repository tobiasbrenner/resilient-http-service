import { HttpHeaders, HttpParams, HttpRequestOptions } from '@angular/common/http';

export type ResilientRequestOptions = Omit<HttpRequestOptions, 'headers' | 'params' | 'responseType'> & {
    headers?:
        | HttpHeaders
        | {
              [header: string]: string | string[];
          };
    params?:
        | HttpParams
        | {
              [param: string]: string | number | boolean | ReadonlyArray<string | number | boolean>;
          };
    responseType?: 'json';
};

export type ResilientRequestOptionsWithBody = ResilientRequestOptions & {
    body?: unknown;
};

export interface ObserveBody {
    observe?: 'body';
}

export interface ObserveResponse {
    observe: 'response';
}
