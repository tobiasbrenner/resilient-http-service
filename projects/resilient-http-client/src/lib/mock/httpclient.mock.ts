import { defer, delay, Observable, of, throwError } from 'rxjs';
import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Mock } from 'vitest';

export interface HttpClientMockFailure {
    error?: unknown;
    headers?: HttpHeaders;
    status?: number;
    statusText?: string;
    url?: string;
}

const toHttpResponse = (result: unknown): HttpResponse<unknown> =>
    result instanceof HttpResponse
        ? result
        : new HttpResponse(result as { status?: number; body?: unknown; headers?: HttpHeaders });

export class HttpClientMock {
    private nextResultList: unknown[] = [];
    private nextDelayList: number[] = [];
    private failOnNextRequestList: HttpClientMockFailure[] = [];

    public requestCount = 0;

    public readonly requestSpy: Mock<(method: string, url: string, options?: unknown) => Observable<unknown>> = vi.fn(
        (method: string, url: string, options?: unknown): Observable<unknown> => defer(() => this.handleRequest()),
    );

    public request<T>(method: string, url: string, options?: unknown): Observable<T> {
        return this.requestSpy(method, url, options) as Observable<T>;
    }

    public setNextResult(result: unknown): void {
        this.nextResultList = [result];
    }

    public setNextResultList(resultList: unknown[]): void {
        this.nextResultList = resultList;
    }

    public setNextDelay(delayInMs: number, append: boolean = false): void {
        this.nextDelayList = append ? [...this.nextDelayList, delayInMs] : [delayInMs];
    }

    public setFailOnNextRequest(config: HttpClientMockFailure, append: boolean = false): void {
        this.failOnNextRequestList = append ? [...this.failOnNextRequestList, config] : [config];
    }

    public setFailOnNextRequestList(configList: HttpClientMockFailure[]): void {
        this.failOnNextRequestList = configList;
    }

    private handleRequest(): Observable<unknown> {
        const failWithResult = this.failOnNextRequestList.shift();

        this.requestCount += 1;
        if (failWithResult) {
            return throwError(() => new HttpErrorResponse(failWithResult));
        }
        if (!this.nextResultList.length) {
            throw new Error('HttpClientMock has no specified result set. Check your test setup!');
        }
        const delayMs = this.nextDelayList.shift() || 0;

        return of(toHttpResponse(this.nextResultList.shift())).pipe(delay(delayMs));
    }
}
