import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        coverage: {
            provider: 'v8',
            reportsDirectory: 'generated/coverage',
            reporter: ['text', 'html', 'json', 'json-summary', 'lcov'],
            exclude: ['**/*.spec.ts', '**/*.mock.ts', '**/*.type.ts', '**/public-api.ts'],
            thresholds: {
                branches: 100,
                functions: 100,
                lines: 100,
                statements: 100,
            },
        },
    },
});
