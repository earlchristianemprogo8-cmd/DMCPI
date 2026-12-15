-- Diamond Memorial Care Plans, Inc.
-- Base PostgreSQL Schema (Existing System Entities)
-- Target: PostgreSQL 14+ (tested for PostgreSQL 18)

CREATE TYPE plan_status_enum AS ENUM ('Active', 'Inactive');
CREATE TYPE holder_plan_status_enum AS ENUM ('Active', 'Lapsed');
CREATE TYPE payment_status_enum AS ENUM ('Paid', 'Missed');

CREATE TABLE admin (
    admin_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username        VARCHAR(80) NOT NULL UNIQUE,
    full_name       VARCHAR(120) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    password_hash   VARCHAR(32) NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE agent (
    agent_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    agent_code      VARCHAR(16) NOT NULL UNIQUE,
    name            VARCHAR(120) NOT NULL,
    age             SMALLINT NOT NULL CHECK (age >= 18),
    contact         VARCHAR(30) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    address         TEXT NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE plan_category (
    plan_id             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_code           VARCHAR(16) NOT NULL UNIQUE,
    plan_name           VARCHAR(80) NOT NULL UNIQUE,
    monthly_premium     NUMERIC(12, 2) NOT NULL CHECK (monthly_premium > 0),
    quarterly_premium   NUMERIC(12, 2) NOT NULL CHECK (quarterly_premium > 0),
    semi_annual_premium NUMERIC(12, 2) NOT NULL CHECK (semi_annual_premium > 0),
    annual_premium      NUMERIC(12, 2) NOT NULL CHECK (annual_premium > 0),
    memorial_worth      NUMERIC(12, 2) NOT NULL CHECK (memorial_worth > 0),
    grocery_worth       NUMERIC(12, 2) NOT NULL CHECK (grocery_worth > 0),
    term_years          SMALLINT NOT NULL CHECK (term_years > 0),
    effective_date      DATE NOT NULL,
    expiration_date     DATE NOT NULL,
    status              plan_status_enum NOT NULL DEFAULT 'Active',
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE plan_holder (
    planholder_id               INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_holder_no              VARCHAR(24) NOT NULL UNIQUE,
    surname                     VARCHAR(80) NOT NULL,
    first_name                  VARCHAR(80) NOT NULL,
    middle_name                 VARCHAR(80) NOT NULL DEFAULT '',
    sex                         VARCHAR(20) NOT NULL,
    civil_status                VARCHAR(30) NOT NULL,
    income_bracket              VARCHAR(60) NOT NULL,
    birth_date                  DATE NOT NULL,
    birthplace                  VARCHAR(150) NOT NULL,
    occupation                  VARCHAR(100) NOT NULL,
    religion                    VARCHAR(80) NOT NULL DEFAULT '',
    street                      VARCHAR(150) NOT NULL,
    barangay                    VARCHAR(100) NOT NULL,
    city                        VARCHAR(100) NOT NULL,
    province                    VARCHAR(100) NOT NULL,
    registration_date           DATE NOT NULL,
    agent_id                    INT NOT NULL REFERENCES agent(agent_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    plan_id                     INT NOT NULL REFERENCES plan_category(plan_id) ON UPDATE CASCADE ON DELETE RESTRICT,

    -- Plan terms snapshot at registration (never mutated by later plan edits)
    plan_name_snapshot          VARCHAR(80) NOT NULL,
    monthly_premium_snapshot    NUMERIC(12, 2) NOT NULL,
    quarterly_premium_snapshot  NUMERIC(12, 2) NOT NULL,
    semi_annual_snapshot        NUMERIC(12, 2) NOT NULL,
    annual_premium_snapshot     NUMERIC(12, 2) NOT NULL,
    memorial_worth_snapshot     NUMERIC(12, 2) NOT NULL,
    grocery_worth_snapshot      NUMERIC(12, 2) NOT NULL,
    term_years_snapshot         SMALLINT NOT NULL,

    -- Contestability & ledger summary fields (maintained server-side)
    current_streak              INT NOT NULL DEFAULT 0,
    required_contest_months     SMALLINT NOT NULL DEFAULT 12,
    is_contestable              BOOLEAN NOT NULL DEFAULT FALSE,
    contestable_date            DATE NULL,
    last_payment_date           DATE NULL,
    plan_status                 holder_plan_status_enum NOT NULL DEFAULT 'Active',
    created_at                  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_plan_holder_agent ON plan_holder (agent_id);
CREATE INDEX idx_plan_holder_name ON plan_holder (LOWER(surname), LOWER(first_name));

CREATE TABLE beneficiary (
    beneficiary_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    planholder_id   INT NOT NULL REFERENCES plan_holder(planholder_id) ON DELETE CASCADE,
    full_name       VARCHAR(150) NOT NULL,
    birth_date      DATE NOT NULL,
    relationship    VARCHAR(50) NOT NULL,
    civil_status    VARCHAR(30) NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_beneficiary_holder ON beneficiary (planholder_id);

CREATE TABLE plan_holder_document (
    document_id             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    planholder_id           INT NOT NULL REFERENCES plan_holder(planholder_id) ON DELETE CASCADE,
    doc_title               VARCHAR(150) NOT NULL,
    doc_type                VARCHAR(60) NOT NULL DEFAULT 'Supporting Document',
    file_name               VARCHAR(255) NOT NULL,
    stored_path             VARCHAR(255) NOT NULL,
    mime_type               VARCHAR(120) NOT NULL,
    file_size               INT NOT NULL DEFAULT 0,
    uploaded_by_admin_id    INT NULL REFERENCES admin(admin_id) ON DELETE SET NULL,
    uploaded_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE remittance (
    remittance_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference_no    VARCHAR(40) NOT NULL UNIQUE,
    agent_id        INT NOT NULL REFERENCES agent(agent_id) ON DELETE RESTRICT,
    admin_id        INT NOT NULL REFERENCES admin(admin_id) ON DELETE RESTRICT,
    remittance_date DATE NOT NULL,
    total_amount    NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
    remarks         TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE payment (
    payment_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_code    VARCHAR(24) NOT NULL UNIQUE,
    planholder_id   INT NOT NULL REFERENCES plan_holder(planholder_id) ON DELETE CASCADE,
    month_covered   CHAR(7) NOT NULL CHECK (month_covered ~ '^\d{4}-\d{2}$'),
    payment_date    DATE NOT NULL,
    amount          NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    receipt_no      VARCHAR(60) NULL,
    status          payment_status_enum NOT NULL DEFAULT 'Paid',
    admin_id        INT NOT NULL REFERENCES admin(admin_id) ON DELETE RESTRICT,
    remittance_id   INT NULL REFERENCES remittance(remittance_id) ON DELETE SET NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_payment_holder_month ON payment (planholder_id, month_covered);
CREATE INDEX idx_payment_date ON payment (payment_date DESC);

CREATE TABLE contestability_log (
    log_id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    planholder_id       INT NOT NULL REFERENCES plan_holder(planholder_id) ON DELETE CASCADE,
    event_type          VARCHAR(40) NOT NULL,
    streak_count        INT NOT NULL,
    required_months     SMALLINT NOT NULL,
    is_contestable      BOOLEAN NOT NULL DEFAULT FALSE,
    contestable_date    DATE NULL,
    remarks             TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE report_log (
    report_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id        INT NOT NULL REFERENCES admin(admin_id) ON DELETE RESTRICT,
    report_kind     VARCHAR(30) NOT NULL,
    period_label    VARCHAR(80) NOT NULL,
    start_date      DATE NOT NULL,
    end_date        DATE NOT NULL,
    filters_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    row_count       INT NOT NULL DEFAULT 0,
    total_revenue   NUMERIC(14, 2) NOT NULL DEFAULT 0,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
