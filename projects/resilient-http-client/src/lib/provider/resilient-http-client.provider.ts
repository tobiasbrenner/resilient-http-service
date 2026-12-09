import { EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';
import { ResilienceConfig } from '../model/type/resilience-config.type';

export const RESILIENCE_CONFIG = new InjectionToken<Partial<ResilienceConfig>>('RESILIENCE_CONFIG', {
    providedIn: 'root',
    factory: (): Partial<ResilienceConfig> => ({}),
});

export const provideResilientHttpClient = (
    config: Partial<ResilienceConfig> | (() => Partial<ResilienceConfig>) = {},
): EnvironmentProviders =>
    makeEnvironmentProviders([
        typeof config === 'function'
            ? { provide: RESILIENCE_CONFIG, useFactory: config }
            : { provide: RESILIENCE_CONFIG, useValue: config },
    ]);
