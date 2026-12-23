module.exports = {
    moduleNameMapper: {
        '@/(.*)$': '<rootDir>/src/$1',
    },
    setupFilesAfterEnv: ['<rootDir>/.jest/register-context.js', '<rootDir>/src/setupTests.js'],
    testEnvironment: 'jsdom',
    testPathIgnorePatterns: ['<rootDir>/.next/', '<rootDir>/frontend/.next/'],
    modulePathIgnorePatterns: ['<rootDir>/.next/', '<rootDir>/frontend/.next/'],
    transform: {
        '^.+\\.(ts|tsx|js|jsx)$': ['babel-jest', {presets: ['next/babel']}],
    },
    moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
    collectCoverageFrom: [
        'src/**/*.{js,jsx,ts,tsx}',
        '!src/**/*.d.ts',
        '!src/**/__tests__/**',
        '!src/**/*.{test,spec}.{js,jsx,ts,tsx}',
        '!src/testUtils/**',
        '!src/setupTests.js',
        '!src/scripts/**',
    ],
    coverageReporters: ['text-summary', 'json-summary', 'lcov', 'html'],
    reporters: [['summary', {summaryThreshold: 1}]],
};
