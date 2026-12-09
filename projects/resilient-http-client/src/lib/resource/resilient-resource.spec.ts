import { ApplicationRef, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpStatusCode } from '@angular/common/http';
import { HttpClientMock } from '../mock/httpclient.mock';
import { resilientResource } from './resilient-resource';

describe('resilientResource', () => {
    let httpClientMock: HttpClientMock;
    let injector: Injector;

    const flush = async (): Promise<void> => {
        TestBed.inject(ApplicationRef).tick();
        await vi.runOnlyPendingTimersAsync();
        TestBed.inject(ApplicationRef).tick();
    };

    beforeEach(() => {
        vi.useFakeTimers();
        httpClientMock = new HttpClientMock();
        TestBed.configureTestingModule({
            providers: [{ provide: HttpClient, useValue: httpClientMock }],
        });
        injector = TestBed.inject(Injector);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should load the value of a resilient request', async () => {
        httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: { some: 'value' } });
        const resource = TestBed.runInInjectionContext(() =>
            resilientResource<{ some: string }>(() => '/some/url', 'TOPIC'),
        );

        await flush();
        expect(resource.value()).toEqual({ some: 'value' });
        expect(httpClientMock.requestSpy).toHaveBeenCalledWith(
            'GET',
            '/some/url',
            expect.objectContaining({ observe: 'response' }),
        );
    });

    it('should stay idle while the request function returns undefined', async () => {
        const url = signal<string | undefined>(undefined);
        const resource = resilientResource<string>(() => url(), 'TOPIC', { injector, defaultValue: 'default' });

        await flush();
        expect(resource.status()).toBe('idle');
        expect(resource.value()).toBe('default');
        expect(httpClientMock.requestSpy).not.toHaveBeenCalled();

        httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'loaded' });
        url.set('/some/url');
        await flush();
        expect(resource.value()).toBe('loaded');
    });

    it('should pass request options to the resilient http client', async () => {
        httpClientMock.setNextResult({ status: HttpStatusCode.Ok, body: 'loaded' });
        resilientResource<string>(() => ({ url: '/some/url', options: { withCredentials: true } }), 'TOPIC', {
            injector,
        });

        await flush();
        expect(httpClientMock.requestSpy).toHaveBeenCalledWith(
            'GET',
            '/some/url',
            expect.objectContaining({ withCredentials: true, observe: 'response' }),
        );
    });

    it('should expose the error after the resilience pipeline failed', async () => {
        httpClientMock.setFailOnNextRequest({ status: HttpStatusCode.Unauthorized });
        const resource = resilientResource<string>(() => '/some/url', 'TOPIC', { injector });

        await flush();
        expect(resource.status()).toBe('error');
        expect(resource.error()).toBeTruthy();
    });

    it('should throw if it was created outside of an injection context without injector', () => {
        expect(() => resilientResource<string>(() => '/some/url', 'TOPIC')).toThrow();
    });
});
