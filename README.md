# SBETS

The Smart Budget & Expense Tracking System is a web application designed to help individuals manage their personal finances effectively.

**Deliverable 3 status:** partially developed system. Scope: Authentication and Profile (REQ-AUTH-01 to 13), Transactions (REQ-TRX-01 to 10), Categories (REQ-CAT-01 to 05), Budgets (REQ-BUD-01 to 08). That is 36 of 72 functional requirements (50%, counted per requirement).
Deferred to Part 2: notifications, reports, charts, export, admin panel.

Automated tests: backend 150, frontend 1, end-to-end 2.

## Tech stack

- Frontend: React (Vite)
- Backend: Node.js 26 + Express
- Database: PostgreSQL 18
- Authentication: Firebase Authentication
- Email (development): Nodemailer + Mailpit
- Tests: Vitest, Supertest, React Testing Library, Playwright

## Prerequisites

Git, Node.js 26 LTS, PostgreSQL 18, Mailpit, and a Firebase project with Email/Password sign-in enabled, a service account key (JSON), and a web app (for the `VITE_FIREBASE_*` values).

## Setup

Commands are for Windows PowerShell. On macOS or Linux use `cp` instead of `copy`.

### 1. Clone

```
git clone https://github.com/faazajw/SBETS.git
cd SBETS
```

### 2. Database

Create the role and the databases (owned by `sbets_app`) as the PostgreSQL superuser:

```
psql -U postgres -h localhost
```
```sql
CREATE ROLE sbets_app LOGIN PASSWORD 'choose-a-password';
CREATE DATABASE sbets_app OWNER sbets_app;
CREATE DATABASE sbets_test OWNER sbets_app;
\q
```

Run the migration **as `sbets_app`**, from the repository root:

```
psql -U sbets_app -h localhost -d sbets_app  -f db/migrations/001_init.sql
psql -U sbets_app -h localhost -d sbets_test -f db/migrations/001_init.sql
```

Check that the audit log is protected. This must fail with `permission denied for table audit_logs`:

```
psql -U sbets_app -h localhost -d sbets_test -c "DELETE FROM audit_logs"
```

### 3. Backend

```
cd backend
npm install
copy .env.example .env
```

Fill in `backend/.env`:

```
DATABASE_URL=postgres://sbets_app:<password>@localhost:5432/sbets_app
TEST_DATABASE_URL=postgres://sbets_app:<password>@localhost:5432/sbets_test
GOOGLE_APPLICATION_CREDENTIALS=./secrets/firebase-service-account.json
FIREBASE_WEB_API_KEY=<Web API key from Firebase project settings>
APP_URL=http://localhost:5173
SMTP_HOST=localhost
SMTP_PORT=1025
```

Save the Firebase service account key as `backend/secrets/firebase-service-account.json`. The `secrets/` folder is not in Git and must never be committed.

### 4. Frontend

```
cd ../frontend
npm install
copy .env.example .env
```

Fill in `frontend/.env` with the Firebase web app values (Firebase Console, Project settings, Your apps):

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=
```

### 5. Admin user (development only, needed for the end-to-end test)

```
cd ../backend
npm run seed:admin -- admin@example.test Admin1234
```

### 6. Run (four terminals)

1. Mailpit (web UI at http://localhost:8025)
2. `cd backend` then `npm run dev` (API at http://localhost:3000)
3. `cd backend` then `npm run worker` (sends emails from the outbox)
4. `cd frontend` then `npm run dev` (app at http://localhost:5173)

## Tests

Backend (needs PostgreSQL and the `sbets_test` database):

```
cd backend
npm test
```

Frontend:

```
cd frontend
npm test
```

End-to-end (all four services above must be running and the admin user must exist):

```
cd e2e
npm install
npx playwright install
npx playwright test
```

## Project structure

```
backend/    Express API (routes, services, repositories, worker, tests)
frontend/   React app
e2e/        Playwright end-to-end tests
db/         SQL migrations
docs/       SRS, SDD, project report, decision log, test evidence
```

## Documents

- SRS (Deliverable 1) and SDD (Deliverable 2): `SRS_Faza_Fauziyah.doc` and `SDD_SBETS_Faza_Fauziyah.doc`.
- Project report 50% (Deliverable 3): `docs/SBETS_Project_Report.pdf`.
- Decisions and deviations made during implementation: `docs/decision-log.md`.
- Test evidence: `docs/test-evidence/`.

## Known limitations

- Scope: 36 of 72 functional requirements (counted per requirement). Deferred to Part 2: notifications (REQ-NOT), reports (REQ-RPT), charts (REQ-CHT), export (REQ-EXP), administration (REQ-ADM).
- Budget alerts and stored monthly summaries are not implemented yet. transactionService.js contains comments marking where updateMonthlySummary and evaluateAlerts will be called in Part 2.
- Admin users are redirected to a placeholder page (REQ-AUTH-13). The Admin Panel is part of Part 2.
- Email uses a local SMTP server (Mailpit) for development. The production email provider (TBD-7) is not selected.
- If deleting the Firebase user fails after the account data is deleted, the orphaned Firebase user is only logged.
- Performance is checked only by two automated tests with 5,000 transactions. Lighthouse and k6 have not been run.
- Percentages are rounded to one decimal, so category proportions may add up to 99.9 or 100.1.
- Authentication tests use an in-memory identity provider. Real Firebase is verified by the end-to-end test.
- Design parameters (timeouts, limits, retry intervals) are listed in SDD Appendix C.
