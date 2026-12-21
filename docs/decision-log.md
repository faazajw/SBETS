# Decision Log

This log records implementation decisions and deviations from the SDD (Deliverable 2). The SRS and SDD remain unchanged after submission.

Entries are dated by the commit that introduced the behavior, except the initial batch compiled on 2026-12-21 from the repository. Later entries are added when decisions are made.

Each entry has four fields: Decision (what the code does), Reason (technical rationale), Supersedes (what SRS/SDD section is replaced or amended, or None), and Impact (tests, UI, or future work affected).

## 2026-12-05: Progress is counted per requirement

- **Decision:** D3 progress is counted per functional requirement: 36 of 72 (50%) — 13 AUTH, 10 TRX, 5 CAT, and 8 BUD.
- **Reason:** The brief specifies "approximately 50%" without defining the unit. The supervisor was emailed for clarification with no reply, so requirement count is assumed.
- **Supersedes:** None.
- **Impact:** Traceability matrix contains 36 rows; report Section 1.6 states this method. Under a use-case metric, the same scope covers 12 of 18 use cases.

## 2026-12-12: Backend tests use a fake identity provider

- **Decision:** `createApp(deps)` receives the identity provider via dependency injection. Tests inject `fakeIdentity` from `tests/helpers.js` instead of Firebase. Backend test files run sequentially against `sbets_test`.
- **Reason:** Avoids network dependency and Firebase quotas; guarantees a clean state per run.
- **Supersedes:** None. SDD specifies no test tools; Vitest, Supertest, React Testing Library, and Playwright are selected here.
- **Impact:** Real Firebase is verified only via E2E (A-36) and manual checks. Time-dependent tests mutate DB columns (`locked_until`, `expires_at`, `last_activity_at`).

## 2026-12-12: Development email uses Mailpit

- **Decision:** Nodemailer targets local Mailpit (SMTP port 1025, UI port 8025). E2E tests fetch links via Mailpit API.
- **Reason:** Tests verification, reset, and confirmation links without external email credentials.
- **Supersedes:** Resolves TBD-7 for development; production provider remains open.
- **Impact:** README setup requires Mailpit. Production provider is deferred to Part 2.

## 2026-12-12: Outbox worker retry settings are hardcoded

- **Decision:** `worker/outbox.js` hardcodes `MAX_RETRIES = 3` and retry delays of 1, 5, and 15 minutes.
- **Reason:** Matches SDD defaults; avoids DB lookups for constants in initial implementation.
- **Supersedes:** `outbox.max_retries` and `outbox.retry_delays_minutes` in SDD Appendix C.
- **Impact:** Changing retry behavior requires code edits. Part 2 moves these values to `system_settings`.

## 2026-12-12: Outbox worker sends email inside a database transaction

- **Decision:** `processOnce` selects up to 10 due rows with `FOR UPDATE SKIP LOCKED`, sends each email, updates the row, and commits once at the end. No lease mechanism.
- **Reason:** `SKIP LOCKED` prevents duplicate processing across workers; single transaction kept initial code short.
- **Supersedes:** SDD VW-011 (5-minute lease via `next_attempt_at` update before sending outside transaction).
- **Impact:** Slow SMTP holds row locks and transaction open. Process crash after send but before commit leaves row pending and resends (at-least-once delivery). Part 2 introduces lease before push messages.

## 2026-12-12: Default categories answer 403 when modified

- **Decision:** Renaming or deleting a default category (`user_id IS NULL`) returns `403 FORBIDDEN`. Another user's category or non-UUID ID returns `404`.
- **Reason:** Default categories are globally visible, so 404 is inappropriate. BR-04 forbids modification.
- **Supersedes:** None.
- **Impact:** Tests C-07 and C-08.

## 2026-12-12: Registration has no pre-check and skips notification_preferences

- **Decision:** `register()` creates Firebase user first. Existing email in Firebase or unique index conflict on `lower(email)` returns `409 EMAIL_TAKEN`. No upfront `SELECT` on `lower(email)`, and no row inserted into `notification_preferences`.
- **Reason:** Unique index enforces uniqueness regardless; notification preferences are unused in D3.
- **Supersedes:** SDD VW-008 (pre-check `SELECT` before Firebase creation and `notification_preferences` insert inside registration transaction).
- **Impact:** Tests A-03a and A-03b. DB failure triggers Firebase user deletion. Part 2 must decide when to create the preferences row.

## 2026-12-13: Invalid verification token answers 400

- **Decision:** Wrong, expired, or used verification tokens return `400 VALIDATION_ERROR` with message in `fields.token`. UI offers resend option.
- **Reason:** All three cases are indistinguishable to user; single response leaks no token state.
- **Supersedes:** None.
- **Impact:** Tests A-10 and A-11.

## 2026-12-13: Sessions omit auth_time age check; activity updates on every request

- **Decision:** `POST /auth/session` accepts any valid Firebase ID token for an active account and upserts `(user_id, auth_time)` without 5-minute `auth_time` validation. `requireAuth` checks 30-minute idle timeout and updates `last_activity_at` in one `UPDATE` per authenticated request.
- **Reason:** Single statement avoids race conditions; ID tokens already expire in 1 hour.
- **Supersedes:** SDD VW-009 (5-minute `auth_time` limit and once-per-minute activity updates).
- **Impact:** One `UPDATE` per authenticated request. Older ID token can create session until expiry. Tests A-18 to A-20.

## 2026-12-14: Some SQL outside repositories

- **Decision:** Only transactions and categories have repository modules. Auth, profile, password reset, budget, account, and outbox services contain inline SQL. `routes/me.js`, `routes/session.js`, and `middleware/auth.js` also query the database.
- **Reason:** Started with highest-query aggregates; remaining queries are short and colocated with business rules.
- **Supersedes:** SDD VW-002 (routes contain no SQL; only repositories write SQL).
- **Impact:** Tests verify behavior, but layering rule is not fully enforced. Queries can move to repositories without API changes.

## 2026-12-14: Balance covers all user transactions

- **Decision:** `balance` (`income`, `expense`, `net`) sums all user transactions across all dates, not monthly. Used by dashboard and transaction create/update/delete responses.
- **Reason:** SRS and SDD refer to "current balance" without specifying a period.
- **Supersedes:** None.
- **Impact:** Tests T-11 and D-01. Budget status stays monthly.

## 2026-12-14: DELETE /transactions/{id} answers 200 with updated balance and budget

- **Decision:** Successful delete returns `200` with recalculated balance and budget status for the transaction's month.
- **Reason:** Allows UI to update totals and budget bar without a second request; matches create and update responses.
- **Supersedes:** None. SDD only specifies client confirmation (REQ-TRX-09).
- **Impact:** Tests T-19 and T-23.

## 2026-12-14: GET /budgets/{month} answers 404 when month has no budget

- **Decision:** Missing budget for a month returns `404 NOT_FOUND`. Budget page displays empty state and form.
- **Reason:** Missing budget differs from zero spending; client must distinguish them.
- **Supersedes:** None.
- **Impact:** Budget page for past month (Figure B.20b).

## 2026-12-14: Copy previous month replaces target month

- **Decision:** `POST /budgets/{month}/copy-previous` copies total and category limits from previous month, overwriting any existing target budget. Returns `404` if previous month has no budget and `422` for past target month.
- **Reason:** Explicit overwrite is predictable; merging requires rules not defined in SRS.
- **Supersedes:** None.
- **Impact:** Test B-07 (three cases).

## 2026-12-14: Saving budget returns warnings list

- **Decision:** `PUT /budgets/{month}` returns budget status and `warnings` array when category limits exceed total. Budget saves regardless.
- **Reason:** REQ-BUD-02 requires a warning, not rejection. Field name `warnings` chosen here.
- **Supersedes:** None.
- **Impact:** Test B-04 and Figure B.20c.

## 2026-12-14: REQ-CAT-05 met by first part of /reports/summary

- **Decision:** Category expense totals and shares come from `GET /reports/summary` (VW-007 path). Part 2 extends same endpoint for REQ-RPT.
- **Reason:** Avoids temporary endpoint that Part 2 would replace.
- **Supersedes:** None.
- **Impact:** Tests S-01 to S-03. Percentages use 1 decimal place, so shares may sum to 99.9 or 100.1.

## 2026-12-14: Alerts and monthly summaries deferred to Part 2

- **Decision:** Transaction creation does not evaluate budget alerts or update monthly summaries. Comments in `services/transactionService.js` mark where `updateMonthlySummary` and `evaluateAlerts` belong. Tables `notification_preferences`, `notifications`, `budget_alert_events`, `push_subscriptions`, `monthly_summaries`, and `audit_logs` exist in schema but are unused.
- **Reason:** REQ-NOT, REQ-RPT, and admin are outside D3 scope.
- **Supersedes:** SDD VW-010 and VW-017 (included these steps in expense transaction).
- **Impact:** UC-07 runs without alert step. Part 2 restores these calls in the same transaction.

## 2026-12-15: Administrators redirected to placeholder page

- **Decision:** Admin login redirects to a placeholder page noting Admin Panel availability in Part 2. Admins created via `npm run seed:admin`.
- **Reason:** REQ-AUTH-13 requires redirect; Admin Panel (REQ-ADM) is deferred.
- **Supersedes:** None. UC-17 and UC-18 planned for Part 2.
- **Impact:** E2E test A-36 verifies redirect.

## 2026-12-17: Orphan Firebase users cleaned via manual script

- **Decision:** `scripts/find-orphans.js` lists Firebase users without matching `users` rows; `--delete` removes them.
- **Reason:** Firebase and PostgreSQL lack distributed transactions (SDD Appendix B). Failed deletion or manual SQL cleanup leaves orphaned Firebase accounts that block re-registration.
- **Supersedes:** SDD describes cleanup process without specifying trigger; implemented as manual script.
- **Impact:** Listed in README known limitations. Failed Firebase deletion during account delete only logs error in D3.

## 2026-12-21: Android client added in Part 2 (Android only)

- **Decision:** Part 2 adds Flutter Android client alongside React web client. Both use same Express API and Firebase project. Admin Panel remains web-only. No iOS client.
- **Reason:** SRS specifies web or mobile and leaves TBD-1 (frontend tech) and TBD-8 (min Android/iOS versions) open.
- **Supersedes:** SDD scope (web only), SDD exclusion of native Android app, and SDD Appendix B item 15. SDD document itself unchanged.
- **Impact:** PERF-02 (mobile launch < 4 seconds) applies to Android client. Push notifications use native FCM tokens in `push_subscriptions`. Project Report adds Android composition and deployment diagrams.