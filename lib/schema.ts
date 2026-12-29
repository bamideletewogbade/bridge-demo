// Dates for stays are stored as plain YYYY-MM-DD text, so no timezone can shift them.
export const SCHEMA = [
  `create table if not exists sessions (
    id text primary key,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists conversations (
    id text primary key,
    session_id text not null references sessions(id) on delete cascade,
    channel text not null,
    guest_name text not null,
    is_sample boolean not null default false,
    status text not null default 'bot',
    handoff_reason text,
    busy_until timestamptz,
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists conversations_session on conversations(session_id)`,
  `create table if not exists messages (
    id integer generated always as identity primary key,
    conversation_id text not null references conversations(id) on delete cascade,
    role text not null,
    text text not null,
    trace text,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists messages_conversation on messages(conversation_id, id)`,
  `create table if not exists bookings (
    ref text primary key,
    session_id text not null references sessions(id) on delete cascade,
    conversation_id text not null references conversations(id) on delete cascade,
    room_type text not null,
    check_in text not null,
    check_out text not null,
    guests integer not null,
    guest_name text not null,
    total integer not null,
    status text not null default 'held',
    created_at timestamptz not null default now()
  )`,
  `create table if not exists tickets (
    ref text primary key,
    session_id text not null references sessions(id) on delete cascade,
    conversation_id text not null references conversations(id) on delete cascade,
    room text not null,
    category text not null,
    detail text not null,
    status text not null default 'open',
    created_at timestamptz not null default now()
  )`,
  `create table if not exists usage_counts (
    key text primary key,
    count integer not null default 0
  )`,
];
