# Daily Planner

An offline daily planner for iPhone, installed from Safari with Share > Add to Home Screen.
Tasks with a start time also appear on the schedule (see `src/link.ts`).
Everything you write stays on the phone, in IndexedDB. There is no account, server or tracking.

- `npm install`, then `npm run dev` to work on it
- `npm test` for the unit tests
- `npm run build`, then `npm run preview` to try the built app in a subfolder, as on GitHub Pages
- `npx playwright install webkit`, then `npm run test:e2e` for the Safari-engine tests (build first)

**Changing stored data:** add a step at the end of `MIGRATIONS` in `src/db.ts`. Never edit one that has shipped.

**Private files:** `reference/`, signatures and backups are in `.gitignore` and must not be committed.
