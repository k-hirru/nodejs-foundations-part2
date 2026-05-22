import type { Config } from 'jest';
import * as dotenv from 'dotenv';

// Load .env.test into the main Jest process. All child processes (globalSetup,
// test workers) inherit these, ensuring DATABASE_URL points to the test database.
dotenv.config({ path: '.env.test', override: true });

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/tests/integration/**/*.test.ts'],
  maxWorkers: 1,
  forceExit: true,
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  // Only remap relative .js imports (./ or ../) → drop extension so Jest finds the .ts source
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  setupFiles: ['<rootDir>/tests/integration/helpers/loadEnv.ts'],
  globalSetup: '<rootDir>/tests/integration/helpers/globalSetup.ts',
  globalTeardown: '<rootDir>/tests/integration/helpers/globalTeardown.ts',
  collectCoverage: false,
  coverageDirectory: '/tmp/coverage',
  collectCoverageFrom: [
    'src/controllers/**/*.ts',
    'src/middleware/**/*.ts',
    'src/routes/**/*.ts',
  ],
  coverageThreshold: {
    global: { lines: 80, functions: 80, branches: 80, statements: 80 },
  },
};

export default config;
