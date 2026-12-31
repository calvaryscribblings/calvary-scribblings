import { defineConfig, devices } from '@playwright/test';

// QUIZ-1 — the quiz card on a story page, moved onto /api/quiz. Chromium, against the EMULATORS
// (auth, database) and `next dev`. `next dev` serves no Pages Function, so the spec answers
// /api/quiz in the test process with the REAL handler (functions/api/quiz.js), pointed at the same
// emulators, with the marker stood in for. Every browser request off localhost is refused.
//
//   npm run test:quiz:card
const PORT = process.env.QUIZ_CARD_PORT || 4391;

export default defineConfig({
  testDir: '.',
  testMatch: /(card|win3-quizzes|no-quiz|stacking|edition-card|edition-board|edition-preview|win4|win41|win42|win43)\.spec\.mjs$/,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 300000,
  expect: { timeout: 60000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    cwd: new URL('../../', import.meta.url).pathname,
    url: `http://localhost:${PORT}/about`,
    reuseExistingServer: false,
    timeout: 240000,
    env: {
      NEXT_PUBLIC_FB_EMULATOR: '1',
      FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      GOOGLE_APPLICATION_CREDENTIALS: '',
    },
  },
});
