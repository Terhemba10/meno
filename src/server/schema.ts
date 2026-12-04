/** Ordered migrations. Never edit a shipped one: append a new entry. */
export const SCHEMA: string[] = [
  // v1
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    google_sub TEXT UNIQUE,
    created_at TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
    display_currency TEXT NOT NULL DEFAULT 'USD',
    paused INTEGER NOT NULL DEFAULT 0,
    check_interval_h INTEGER NOT NULL DEFAULT 3 CHECK (check_interval_h IN (1,3,6)),
    x402_daily_cap REAL NOT NULL DEFAULT 0.25,
    approval_timer_min INTEGER NOT NULL DEFAULT 30,
    summary_time TEXT NOT NULL DEFAULT '21:00',
    send_everything INTEGER NOT NULL DEFAULT 0,
    llm_provider TEXT NOT NULL DEFAULT 'gemini',
    only_book_verified INTEGER NOT NULL DEFAULT 0,
    self_verified INTEGER NOT NULL DEFAULT 0,
    self_agent_id TEXT,
    self_verified_name TEXT,
    self_document TEXT,
    self_verified_at TEXT,
    telegram_chat_id TEXT,
    wallet_address TEXT,
    av_connected INTEGER NOT NULL DEFAULT 0,
    av_card_label TEXT,
    av_login_label TEXT,
    av_limits_confirmed INTEGER NOT NULL DEFAULT 0,
    av_limit_per_tx REAL,
    av_limit_confirm_above REAL,
    av_limit_daily REAL,
    av_limit_weekly REAL,
    av_limit_monthly REAL,
    onboarding_skipped TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE email_codes (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TEXT
  );
  CREATE INDEX email_codes_email ON email_codes(email, created_at);

  CREATE TABLE trips (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    from_code TEXT NOT NULL, from_city TEXT NOT NULL, from_tz TEXT NOT NULL, from_airports TEXT NOT NULL,
    to_code TEXT NOT NULL, to_city TEXT NOT NULL, to_airports TEXT NOT NULL,
    trip_type TEXT NOT NULL CHECK (trip_type IN ('one-way','round')),
    date_from TEXT NOT NULL, date_to TEXT NOT NULL,
    return_from TEXT, return_to TEXT,
    adults INTEGER NOT NULL DEFAULT 1,
    cabin TEXT NOT NULL DEFAULT 'Economy',
    max_stops INTEGER NOT NULL DEFAULT 1,
    max_layover_h INTEGER NOT NULL DEFAULT 8,
    allow_overnight_change INTEGER NOT NULL DEFAULT 0,
    night_from TEXT, night_to TEXT,
    min_price REAL NOT NULL, max_price REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    passenger_name TEXT,
    status TEXT NOT NULL DEFAULT 'watching' CHECK (status IN ('watching','approval','booked','blocked','paused')),
    sample INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    CHECK (min_price < max_price)
  );
  CREATE INDEX trips_user ON trips(user_id);

  CREATE TABLE fare_checks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ok','no-fares','over-budget','error','cap-reached')),
    x402_amount REAL NOT NULL DEFAULT 0,
    x402_token TEXT,
    tx_hash TEXT,
    cheapest_total_usd REAL,
    fares_count INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    sample INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX fare_checks_user_at ON fare_checks(user_id, at);
  CREATE INDEX fare_checks_trip ON fare_checks(trip_id, at);

  CREATE TABLE fares (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    check_id TEXT NOT NULL REFERENCES fare_checks(id) ON DELETE CASCADE,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    airline TEXT, flight TEXT,
    depart TEXT NOT NULL, arrive TEXT,
    stops INTEGER NOT NULL DEFAULT 0,
    layover_mins INTEGER NOT NULL DEFAULT 0,
    base REAL NOT NULL, bags REAL NOT NULL DEFAULT 0, fees REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL,
    total_usd REAL NOT NULL,
    valid INTEGER NOT NULL,
    reason TEXT,
    raw TEXT
  );
  CREATE INDEX fares_check ON fares(check_id);

  CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    fare_id TEXT REFERENCES fares(id) ON DELETE SET NULL,
    route TEXT NOT NULL, airline TEXT, flight TEXT, depart TEXT, tz TEXT,
    total_usd REAL NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('prepared','approval','approved','booked','blocked','denied')),
    site TEXT, card_label TEXT,
    reference TEXT, reason TEXT,
    prepared_at TEXT NOT NULL, approval_deadline TEXT, updated_at TEXT NOT NULL,
    sample INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX bookings_user ON bookings(user_id, status);

  CREATE TABLE activity (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    tone TEXT NOT NULL DEFAULT 'idle',
    tx_hash TEXT, amount_usdt REAL, reference TEXT,
    trip_id TEXT, booking_id TEXT,
    sample INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX activity_user_at ON activity(user_id, at);

  CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_id TEXT REFERENCES activity(id) ON DELETE SET NULL,
    channel TEXT NOT NULL CHECK (channel IN ('telegram','email')),
    priority TEXT NOT NULL CHECK (priority IN ('important','routine')),
    title TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','sent','failed-retrying','failed','in-summary','undeliverable')),
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT,
    sample INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX notifications_user ON notifications(user_id, created_at);

  CREATE TABLE notification_prefs (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    telegram INTEGER NOT NULL DEFAULT 1,
    email INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, kind)
  );
  `,
  // v2: limits of the wallet-only agent card used for x402 (as the user set them in Agent Vault)
  `
  ALTER TABLE users ADD COLUMN av_x402_card_label TEXT;
  ALTER TABLE users ADD COLUMN av_x402_per_payment REAL;
  ALTER TABLE users ADD COLUMN av_x402_daily REAL;
  ALTER TABLE users ADD COLUMN av_x402_weekly REAL;
  ALTER TABLE users ADD COLUMN av_x402_monthly REAL;
  `,
  // v3: agent loop (Phase 4): MOCK labelling, Agent Vault connection (tokens encrypted), runs, app settings
  `
  ALTER TABLE activity ADD COLUMN mock INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE fare_checks ADD COLUMN mock INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE bookings ADD COLUMN mock INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE notifications ADD COLUMN mock INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE notifications ADD COLUMN payload TEXT;
  ALTER TABLE notifications ADD COLUMN next_attempt_at TEXT;
  ALTER TABLE bookings ADD COLUMN rechecked_at TEXT;
  ALTER TABLE bookings ADD COLUMN av_session TEXT;
  ALTER TABLE bookings ADD COLUMN av_wait TEXT;
  ALTER TABLE fare_checks ADD COLUMN search_date TEXT;
  ALTER TABLE fare_checks ADD COLUMN run_id TEXT;
  ALTER TABLE trips ADD COLUMN last_checked_at TEXT;
  ALTER TABLE users ADD COLUMN av_access_token_enc TEXT;
  ALTER TABLE users ADD COLUMN av_refresh_token_enc TEXT;
  ALTER TABLE users ADD COLUMN av_token_expires_at TEXT;
  ALTER TABLE users ADD COLUMN av_wallet_handle TEXT;
  ALTER TABLE users ADD COLUMN av_oauth_state TEXT;
  CREATE TABLE agent_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trigger TEXT NOT NULL,
    mode TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL DEFAULT running,
    summary TEXT,
    steps TEXT NOT NULL DEFAULT []
  );
  CREATE INDEX agent_runs_user ON agent_runs(user_id, started_at);
  CREATE TABLE app_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)
  `,
  // v4: Telegram one-time link tokens (Phase 5), daily summary bookkeeping
  `
  CREATE TABLE telegram_links (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  );
  ALTER TABLE users ADD COLUMN last_summary_date TEXT
  `,
  // v5: Self Agent ID (Phase 6). Only what Self proves: agent id/address, verified name, proof expiry.
  // The agent signing key is stored encrypted. Never document numbers, photos or raw passport data.
  `
  CREATE TABLE self_sessions (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_enc TEXT NOT NULL,
    agent_address TEXT,
    stage TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  ALTER TABLE users ADD COLUMN self_agent_key_enc TEXT;
  ALTER TABLE users ADD COLUMN self_agent_address TEXT;
  ALTER TABLE users ADD COLUMN self_proof_expires_at TEXT
  `,
  // v6: two-factor sign-in (keys encrypted, codes hashed) and one-action approvals from Telegram/email
  `
  ALTER TABLE users ADD COLUMN totp_secret_enc TEXT;
  ALTER TABLE users ADD COLUMN totp_pending_enc TEXT;
  ALTER TABLE users ADD COLUMN totp_on INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN email2fa_on INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN twofa_fails INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN twofa_locked_until TEXT;
  ALTER TABLE users ADD COLUMN ask_before_check INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE backup_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at TEXT
  );
  CREATE INDEX backup_codes_user ON backup_codes(user_id);
  CREATE TABLE login_challenges (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    next TEXT NOT NULL,
    how TEXT NOT NULL,
    is_new INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    email_hash TEXT,
    email_expires_at TEXT,
    email_sent_at TEXT,
    email_sends INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE action_approvals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    trip_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    payload TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    decided_at TEXT,
    via TEXT
  );
  CREATE INDEX action_approvals_user ON action_approvals(user_id, status)
  `,
  // v7: every user's own limits (no shared paid-check number)
  `
  ALTER TABLE users ADD COLUMN auto_checks_per_day INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN max_booking_usd REAL;
  CREATE TABLE auto_checks (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
  )
  `,
  // v8: selling fare checks to agents (x402 + Self Agent ID) and the "Book this" checkout
  `
  CREATE TABLE seller_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE seller_payments (nonce TEXT PRIMARY KEY, payer TEXT NOT NULL, status TEXT NOT NULL, tx TEXT, at TEXT NOT NULL);
  CREATE INDEX seller_payments_payer ON seller_payments(payer, status, at);
  CREATE TABLE seller_quota (k TEXT NOT NULL, slot TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, slot));
  CREATE TABLE seller_rate (k TEXT NOT NULL, slot TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, slot));
  CREATE TABLE seller_upstream (k TEXT NOT NULL, slot TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, slot));
  CREATE TABLE seller_replays (sig TEXT PRIMARY KEY, expires TEXT NOT NULL);
  CREATE TABLE checkouts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    expected_usd REAL NOT NULL,
    stage TEXT NOT NULL,
    session TEXT, wait TEXT,
    detail TEXT NOT NULL DEFAULT '',
    reference TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX checkouts_user ON checkouts(user_id, stage)
  `,
  // v9: "Pay in Nigeria" (USD₮ to cNGN on Textile FX). Amounts are whole numbers with 6 decimals, kept as text.
  `
  CREATE TABLE payout_recipients (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE INDEX payout_recipients_user ON payout_recipients(user_id);
  CREATE TABLE payouts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL, max_sell TEXT NOT NULL, min_buy TEXT NOT NULL, sell TEXT, buy TEXT,
    stage TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', token TEXT NOT NULL UNIQUE,
    raw TEXT, approve_tx TEXT, swap_tx TEXT, send_tx TEXT,
    v INTEGER NOT NULL DEFAULT 0,
    approved_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX payouts_user ON payouts(user_id, stage, approved_at)
  `,
  // v10: where a fare check came from (empty = Buy, paid with x402)
  `
  ALTER TABLE fare_checks ADD COLUMN source TEXT
  `,
  // v11: automatic fare checks, every user's own interval in minutes (0 = off)
  `
  ALTER TABLE users ADD COLUMN check_every_min INTEGER NOT NULL DEFAULT 60;
  ALTER TABLE trips ADD COLUMN auto_claimed_at TEXT
  `,
  // v12: the seller is gone. Free checks keep their own counter.
  `
  CREATE TABLE free_checks (k TEXT NOT NULL, slot TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (k, slot));
  INSERT INTO free_checks (k, slot, used) SELECT k, slot, used FROM seller_rate WHERE k LIKE 'kiwi:%';
  DROP TABLE seller_cache;
  DROP TABLE seller_payments;
  DROP TABLE seller_quota;
  DROP TABLE seller_rate;
  DROP TABLE seller_upstream;
  DROP TABLE seller_replays;
  DELETE FROM app_kv WHERE key LIKE 'seller:%'
  `,
  // v13: the daily summary switch (empty = the default: on for the owner, off for everyone else), Telegram's own sent day
  `
  ALTER TABLE users ADD COLUMN daily_summary INTEGER;
  ALTER TABLE users ADD COLUMN last_summary_tg_date TEXT;
  UPDATE users SET last_summary_tg_date = date('now')
  `,
];
