create table users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    plan text not null default 'free',
    stripe_customer_id text unique,
    stripe_subscription_id text,
    subscription_status text,
    period_start timestamptz,
    period_end timestamptz,
    created_at timestamptz not null default now()
);

create table login_tokens (
    token_hash text primary key,
    email text not null,
    next_path text,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null default now()
);
create index login_tokens_email on login_tokens (email, created_at);

create table sessions (
    token_hash text primary key,
    user_id uuid not null references users (id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);
create index sessions_user on sessions (user_id);

create table api_keys (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users (id) on delete cascade,
    name text not null,
    prefix text not null,
    key_hash text not null unique,
    created_at timestamptz not null default now(),
    last_used_at timestamptz,
    revoked_at timestamptz
);
create index api_keys_user on api_keys (user_id);

create table uploads (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references users (id) on delete cascade,
    object_key text not null,
    filename text not null,
    size_bytes bigint not null,
    content_type text not null,
    status text not null default 'pending',
    duration_seconds double precision,
    width integer,
    height integer,
    fps double precision,
    created_at timestamptz not null default now(),
    completed_at timestamptz
);
create index uploads_created on uploads (created_at);

create table jobs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references users (id) on delete cascade,
    upload_id uuid references uploads (id) on delete set null,
    source text not null,
    stream_url text,
    stream_minutes integer,
    name text not null,
    settings jsonb not null,
    regions jsonb not null default '[]'::jsonb,
    status text not null,
    step text,
    progress real not null default 0,
    message text,
    attempts integer not null default 0,
    heartbeat_at timestamptz,
    duration_seconds double precision,
    multiplier real not null,
    billable_tenths integer not null default 0,
    billing text not null,
    email text,
    stripe_checkout_id text unique,
    stripe_payment_intent text,
    amount_cents integer,
    refunded_at timestamptz,
    video_key text,
    tracks_key text,
    poster_key text,
    summary jsonb,
    width integer,
    height integer,
    fps double precision,
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz
);
create index jobs_user on jobs (user_id, created_at desc);
create index jobs_status on jobs (status);

create table usage (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users (id) on delete cascade,
    job_id uuid unique references jobs (id) on delete set null,
    period_start timestamptz not null,
    plan_tenths integer not null,
    pack_tenths integer not null,
    status text not null,
    created_at timestamptz not null default now()
);
create index usage_user_period on usage (user_id, period_start);

create table minute_packs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users (id) on delete cascade,
    tenths integer not null,
    stripe_checkout_id text unique,
    created_at timestamptz not null default now()
);

create table stripe_events (
    id text primary key,
    created_at timestamptz not null default now()
);

create table rate_limits (
    bucket text primary key,
    window_start timestamptz not null,
    hits integer not null
);
