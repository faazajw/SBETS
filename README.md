# SBETS

The Smart Budget & Expense Tracking System is a web application designed to help individuals manage their personal finances effectively.

**Deliverable 3 target:** partially developed system (36 of 72 functional requirements, counted per requirement): Authentication and Profile (REQ-AUTH-01 to 13), Transactions (REQ-TRX-01 to 10), Categories (REQ-CAT-01 to 05), Budgets (REQ-BUD-01 to 08). That is 36 of 72 functional requirements (50%, counted per requirement).
Deferred to Part 2: notifications, reports, charts, export, admin panel.

## Tech stack

- Frontend: React (Vite)
- Backend: Node.js 26 + Express
- Database: PostgreSQL 18
- Authentication: Firebase Authentication
- Email (development): Nodemailer + Mailpit

## Prerequisites

Git, Node.js 26 LTS, PostgreSQL 18, Mailpit, and a Firebase project with Email/Password sign-in enabled.

## Setup

### 1. Clone

```
git clone https://github.com/faazajw/SBETS.git
cd SBETS
```

### 2. Database

```
psql -U postgres -h localhost
```
```sql
CREATE ROLE sbets_app LOGIN PASSWORD 'choose-a-password';
CREATE DATABASE sbets_app;
CREATE DATABASE sbets_test;
\q
```
```
psql -U postgres -h localhost -d sbets_app  -f db/migrations/001_init.sql
psql -U postgres -h localhost -d sbets_test -f db/migrations/001_init.sql
```

### 3. Backend

```
cd backend
npm install
copy .env.example .env
```
(macOS/Linux: `cp .env.example .env`.) Fill in `.env`, then save your Firebase service account key as `backend/secrets/firebase-service-account.json`.

### 4. Frontend

```
cd ../frontend
npm install
copy .env.example .env
```
Fill in the Firebase web app values (`VITE_FIREBASE_*`).

### 5. Run (four terminals)

1. Mailpit (web UI at http://localhost:8025)
2. `cd backend` then `npm run dev` (API at http://localhost:3000)
3. `cd backend` then `npm run worker` (sends emails from the outbox)
4. `cd frontend` then `npm run dev` (app at http://localhost:5173)

## Tests

```
cd backend
npm test
```

End-to-end tests (all four services above must be running):

```
cd e2e
npx playwright test
```

## Project structure

```
backend/    Express API (routes, services, repositories, worker, tests)
frontend/   React app
e2e/        Playwright end-to-end tests
db/         SQL migrations
```

## Documents

- SRS (Deliverable 1) and SDD (Deliverable 2): SRS Faza Fauziyah.doc and SDD SBETS Faza Fauziyah.doc
- Traceability matrix and test report: <link or file name>

## Known limitations

- Scope: 36 of 72 functional requirements (counted per requirement). Deferred to Part 2: notifications (REQ-NOT), reports (REQ-RPT), charts (REQ-CHT), export (REQ-EXP), administration (REQ-ADM).
- Budget alerts and stored monthly summaries are not implemented yet. `updateMonthlySummary` and `evaluateAlerts` are placeholders in the transaction service.
- Admin users are redirected to a placeholder page (REQ-AUTH-13). The Admin Panel is part of Part 2.
- Email uses a local SMTP server (Mailpit) for development. The production email provider (TBD-7) is not selected.
- If deleting the Firebase user fails after the account data is deleted, the orphaned Firebase user is only logged.
- Performance is checked only by two automated tests with 5,000 transactions. Lighthouse and k6 have not been run.
- Percentages are rounded to one decimal, so category proportions may add up to 99.9 or 100.1.
- Authentication tests use an in-memory identity provider. Real Firebase is verified by the spike script and the E2E test.
- Design decisions made during implementation are recorded in SDD Appendix B.
- Design parameters (timeouts, limits, retry intervals): see SDD Appendix C.