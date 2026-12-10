-- SBETS v1.0 database schema for PostgreSQL 18
-- Conventions: uuid keys, timestamptz for instants, DATE for calendar dates,
-- numeric(14,2) for money (DEC-002), snake_case names.

-- 1. Enumerated types
CREATE TYPE user_role           AS ENUM ('user', 'admin');
CREATE TYPE account_status      AS ENUM ('pending_verification', 'active', 'suspended');
CREATE TYPE flow_type           AS ENUM ('income', 'expense');
CREATE TYPE email_token_purpose AS ENUM ('email_verification', 'password_reset', 'email_change');
CREATE TYPE alert_level         AS ENUM ('warning', 'limit');
CREATE TYPE notification_type   AS ENUM ('budget_warning', 'budget_limit');
CREATE TYPE outbox_channel      AS ENUM ('email', 'push');
CREATE TYPE outbox_status       AS ENUM ('pending', 'sent', 'failed');

-- 2. Accounts and security
CREATE TABLE users (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email              varchar(254) NOT NULL,
  firebase_uid       varchar(128) NOT NULL UNIQUE,    -- uid in Firebase Authentication, which stores the password (DEC-004)
  display_name       varchar(100) NOT NULL,
  role               user_role      NOT NULL DEFAULT 'user',
  status             account_status NOT NULL DEFAULT 'pending_verification',
  currency_code      char(3)      NOT NULL,           -- ISO 4217 alphabetic code, one per account (BR-11)
  time_zone          varchar(64)  NOT NULL DEFAULT 'UTC',   -- IANA name (DEC-008)
  failed_login_count smallint     NOT NULL DEFAULT 0,
  locked_until       timestamptz,                     -- temporary lock after repeated failures (BR-09)
  last_login_at      timestamptz,
  email_verified_at  timestamptz,
  terms_version      varchar(20),                     -- consent record (SRS 6, Legal)
  terms_accepted_at  timestamptz,
  created_at         timestamptz  NOT NULL DEFAULT now(),
  updated_at         timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT users_currency_ck CHECK (currency_code ~ '^[A-Z]{3}$'),
  CONSTRAINT users_failed_ck   CHECK (failed_login_count >= 0),
  CONSTRAINT users_consent_ck  CHECK (role = 'admin'
                                      OR (terms_version IS NOT NULL AND terms_accepted_at IS NOT NULL))
);
CREATE UNIQUE INDEX users_email_uq     ON users (lower(email));
CREATE INDEX        users_status_idx   ON users (status, created_at DESC);

CREATE TABLE notification_preferences (
  user_id                 uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  alert_threshold_percent smallint    NOT NULL DEFAULT 80,   -- REQ-NOT-01
  push_enabled            boolean     NOT NULL DEFAULT false,
  email_enabled           boolean     NOT NULL DEFAULT false,
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_pref_threshold_ck CHECK (alert_threshold_percent BETWEEN 1 AND 99)
);

CREATE TABLE sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  auth_time          bigint   NOT NULL,               -- auth_time claim of the Firebase ID token, in seconds
  created_at         timestamptz NOT NULL DEFAULT now(),
  last_activity_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at         timestamptz,
  CONSTRAINT sessions_user_auth_time_uq UNIQUE (user_id, auth_time)
);
CREATE INDEX sessions_user_active_idx ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE email_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose    email_token_purpose NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,                -- hex SHA-256 of the emailed token
  new_email  varchar(254),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_tokens_new_email_ck CHECK (purpose <> 'email_change' OR new_email IS NOT NULL)
);
CREATE INDEX email_tokens_open_idx ON email_tokens (user_id, purpose) WHERE used_at IS NULL;

-- 3. Categories and transactions
CREATE TABLE categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users (id) ON DELETE CASCADE,   -- NULL = default category (DEC-006)
  name       varchar(50) NOT NULL,
  type       flow_type   NOT NULL,
  icon       varchar(30),
  is_active  boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_id_type_uq        UNIQUE (id, type),   -- target of the composite foreign keys below
  CONSTRAINT categories_name_ck           CHECK (length(btrim(name)) > 0),
  CONSTRAINT categories_custom_active_ck  CHECK (user_id IS NULL OR is_active)
);
CREATE UNIQUE INDEX categories_default_name_uq ON categories (type, lower(name))          WHERE user_id IS NULL;
CREATE UNIQUE INDEX categories_custom_name_uq  ON categories (user_id, type, lower(name)) WHERE user_id IS NOT NULL;

CREATE TABLE transactions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id      uuid          NOT NULL,
  type             flow_type     NOT NULL,
  amount           numeric(14,2) NOT NULL,
  transaction_date date          NOT NULL,
  payment_method   varchar(20),
  source           varchar(100),
  notes            varchar(500),
  created_at       timestamptz   NOT NULL DEFAULT now(),
  updated_at       timestamptz   NOT NULL DEFAULT now(),
  -- category type must equal transaction type; deferred so that deleting a user can cascade in any order
  CONSTRAINT transactions_category_fk FOREIGN KEY (category_id, type)
    REFERENCES categories (id, type) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT transactions_amount_ck  CHECK (amount > 0),                       -- BR-07
  CONSTRAINT transactions_payment_ck CHECK (payment_method IN
    ('cash', 'bank_transfer', 'debit_card', 'credit_card', 'e_wallet', 'other'))
);
CREATE INDEX transactions_user_date_idx ON transactions (user_id, transaction_date DESC, created_at DESC, id DESC);
CREATE INDEX transactions_user_cat_idx  ON transactions (user_id, category_id, transaction_date);
CREATE INDEX transactions_expense_idx   ON transactions (user_id, transaction_date)
  INCLUDE (category_id, amount) WHERE type = 'expense';                          -- budget aggregates (DEC-003)
CREATE INDEX transactions_category_idx  ON transactions (category_id);

-- 4. Budgets and alerts
CREATE TABLE budgets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  budget_month date          NOT NULL,                 -- first day of the month
  total_amount numeric(14,2) NOT NULL,
  created_at   timestamptz   NOT NULL DEFAULT now(),
  updated_at   timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT budgets_user_month_uq UNIQUE (user_id, budget_month),                 -- BR-06
  CONSTRAINT budgets_month_ck      CHECK (EXTRACT(DAY FROM budget_month) = 1),
  CONSTRAINT budgets_total_ck      CHECK (total_amount > 0)
);

CREATE TABLE budget_category_limits (
  budget_id     uuid          NOT NULL REFERENCES budgets (id) ON DELETE CASCADE,
  category_id   uuid          NOT NULL,
  category_type flow_type     NOT NULL DEFAULT 'expense',
  limit_amount  numeric(14,2) NOT NULL,
  PRIMARY KEY (budget_id, category_id),
  CONSTRAINT bcl_category_fk FOREIGN KEY (category_id, category_type)
    REFERENCES categories (id, type) ON DELETE CASCADE,
  CONSTRAINT bcl_expense_ck  CHECK (category_type = 'expense'),                   -- REQ-BUD-02
  CONSTRAINT bcl_limit_ck    CHECK (limit_amount > 0)
);
CREATE INDEX bcl_category_idx ON budget_category_limits (category_id);

CREATE TABLE budget_alert_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id   uuid        NOT NULL REFERENCES budgets (id) ON DELETE CASCADE,
  category_id uuid        REFERENCES categories (id) ON DELETE CASCADE,   -- NULL = overall budget
  level       alert_level NOT NULL,
  notified    boolean     NOT NULL DEFAULT true,       -- false when a higher level fired at the same time
  fired_at    timestamptz NOT NULL DEFAULT now()
);
-- at most one event per budget, scope and level (BR-08, REQ-NOT-05, DEC-007)
CREATE UNIQUE INDEX bae_overall_uq  ON budget_alert_events (budget_id, level)              WHERE category_id IS NULL;
CREATE UNIQUE INDEX bae_category_uq ON budget_alert_events (budget_id, category_id, level) WHERE category_id IS NOT NULL;

-- 5. Notifications and delivery
CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid              NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  budget_id    uuid              REFERENCES budgets (id) ON DELETE SET NULL,
  type         notification_type NOT NULL,
  budget_month date              NOT NULL,
  scope_label  varchar(100)      NOT NULL,             -- "Overall budget" or the category name
  spent_amount numeric(14,2)     NOT NULL,
  limit_amount numeric(14,2)     NOT NULL,
  message      text              NOT NULL,
  is_read      boolean           NOT NULL DEFAULT false,
  read_at      timestamptz,
  created_at   timestamptz       NOT NULL DEFAULT now(),
  CONSTRAINT notifications_amounts_ck CHECK (spent_amount >= 0 AND limit_amount > 0)
);
CREATE INDEX notifications_user_idx   ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE NOT is_read;

CREATE TABLE notification_templates (
  template_key     varchar(50) PRIMARY KEY,
  subject_template varchar(200),
  body_template    text        NOT NULL,
  updated_by       uuid        REFERENCES users (id) ON DELETE SET NULL,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outbox_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel         outbox_channel NOT NULL,
  user_id         uuid           REFERENCES users (id) ON DELETE CASCADE,
  notification_id uuid           REFERENCES notifications (id) ON DELETE CASCADE,
  recipient_email varchar(254),                        -- cleared after sending (data minimisation)
  template_key    varchar(50)    NOT NULL REFERENCES notification_templates (template_key),
  payload         jsonb          NOT NULL DEFAULT '{}',
  status          outbox_status  NOT NULL DEFAULT 'pending',
  attempt_count   smallint       NOT NULL DEFAULT 0,
  next_attempt_at timestamptz    NOT NULL DEFAULT now(),
  last_error      varchar(500),
  created_at      timestamptz    NOT NULL DEFAULT now(),
  sent_at         timestamptz,
  CONSTRAINT outbox_email_recipient_ck CHECK (status <> 'pending' OR channel <> 'email' OR recipient_email IS NOT NULL),
  CONSTRAINT outbox_push_user_ck       CHECK (status <> 'pending' OR channel <> 'push'  OR user_id IS NOT NULL)
);
CREATE INDEX outbox_due_idx ON outbox_messages (next_attempt_at) WHERE status = 'pending';

CREATE TABLE push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  fcm_token    text NOT NULL UNIQUE,                 -- registration identifier uploaded by the browser app
  last_seen_at timestamptz NOT NULL DEFAULT now(),   -- renewed each time the app uploads the token again
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

-- 6. Reports
CREATE TABLE monthly_summaries (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  summary_month      date          NOT NULL,           -- first day of the month
  total_income       numeric(16,2) NOT NULL DEFAULT 0,
  total_expense      numeric(16,2) NOT NULL DEFAULT 0,
  net_savings        numeric(16,2) NOT NULL,           -- income minus expenses; may be negative
  transaction_count  integer       NOT NULL DEFAULT 0,
  budget_total       numeric(14,2),
  category_breakdown jsonb         NOT NULL DEFAULT '[]',   -- [{categoryName, type, amount, percent}]
  generated_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT monthly_summaries_user_month_uq UNIQUE (user_id, summary_month),
  CONSTRAINT monthly_summaries_month_ck      CHECK (EXTRACT(DAY FROM summary_month) = 1)
);

-- 7. Administration
CREATE TABLE system_settings (
  key        varchar(50) PRIMARY KEY,
  value      jsonb       NOT NULL,
  updated_by uuid        REFERENCES users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  action      varchar(50) NOT NULL,
  target_type varchar(30) NOT NULL,
  target_id   varchar(64),                             -- no foreign key: the target may be deleted later
  details     jsonb       NOT NULL DEFAULT '{}',       -- non-personal details only
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_admin_idx   ON audit_logs (admin_id, created_at DESC);

-- 8. Privileges for the application role (the role itself is created by the deployment script)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sbets_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO sbets_app;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM sbets_app;                       -- append-only (DEC-011)

-- 9. Seed data
INSERT INTO categories (user_id, name, type) VALUES
  (NULL, 'Consumption',          'expense'), (NULL, 'Transportation', 'expense'),
  (NULL, 'Housing & Utilities',  'expense'), (NULL, 'Health',         'expense'),
  (NULL, 'Education',            'expense'), (NULL, 'Shopping',       'expense'),
  (NULL, 'Bills',                'expense'), (NULL, 'Savings',        'expense'),
  (NULL, 'Other',                'expense'),
  (NULL, 'Salary',               'income'),  (NULL, 'Business',       'income'),
  (NULL, 'Gifts',                'income'),  (NULL, 'Investments',    'income'),
  (NULL, 'Other',                'income');

INSERT INTO notification_templates (template_key, subject_template, body_template) VALUES
  ('email_verification', 'Verify your SBETS email',            'Hello {{name}}, confirm your email address: {{link}} (valid for 24 hours).'),
  ('password_reset',     'Reset your SBETS password',          'Hello {{name}}, set a new password: {{link}} (valid for 30 minutes, one use).'),
  ('password_changed',   'Your SBETS password was changed',    'Hello {{name}}, your password was changed. If this was not you, reset it now.'),
  ('email_change',       'Confirm your new email address',     'Hello {{name}}, confirm this address: {{link}}.'),
  ('account_deleted',    'Your SBETS account was deleted',     'Your account and all associated data have been deleted.'),
  ('account_suspended',  'Your SBETS account was suspended',   'Hello {{name}}, an administrator has suspended your account.'),
  ('account_reactivated','Your SBETS account was reactivated', 'Hello {{name}}, your account is active again.'),
  ('budget_warning',     'Budget alert: {{scope}}',            'You have used {{percent}}% of {{scope}} for {{month}}: {{spent}} of {{limit}}.'),
  ('budget_limit',       'Budget limit reached: {{scope}}',    'You have used {{percent}}% of {{scope}} for {{month}}: {{spent}} of {{limit}}.');

INSERT INTO system_settings (key, value) VALUES
  ('session.idle_timeout_minutes',         '30'),        -- REQ-AUTH-07
  ('push.stale_token_days',                '30'),        -- design parameter
  ('auth.max_failed_logins',               '5'),         -- REQ-AUTH-08
  ('auth.lockout_minutes',                 '15'),        -- design parameter
  ('notification.default_threshold_percent','80'),       -- REQ-NOT-01
  ('outbox.max_retries',                   '3'),         -- REQ-NOT-08
  ('outbox.retry_delays_minutes',          '[1,5,15]'),  -- design parameter
  ('export.max_rows',                      '10000'),     -- REQ-EXP-05, TBD-5 provisional
  ('retention.purge_days',                 '7');         -- design parameter