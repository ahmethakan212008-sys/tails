create table if not exists public.support_tickets (
    id uuid primary key default gen_random_uuid(),
    access_code_hash text not null unique check (access_code_hash ~ '^[a-f0-9]{64}$'),
    category text not null check (category in ('gameplay', 'technical')),
    subject text not null check (char_length(trim(subject)) between 1 and 120),
    initial_message text not null check (char_length(trim(initial_message)) between 1 and 3000),
    status text not null default 'open' check (status in ('open', 'waiting_user', 'closed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.support_ticket_messages (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.support_tickets(id) on delete cascade,
    sender_role text not null check (sender_role in ('user', 'moderator')),
    body text not null check (char_length(trim(body)) between 1 and 3000),
    created_at timestamptz not null default now()
);

create index if not exists support_tickets_updated_at_idx
    on public.support_tickets (updated_at desc);
create index if not exists support_ticket_messages_ticket_created_at_idx
    on public.support_ticket_messages (ticket_id, created_at);

create or replace function public.update_support_ticket_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists support_tickets_update_timestamp on public.support_tickets;
create trigger support_tickets_update_timestamp
before update on public.support_tickets
for each row execute function public.update_support_ticket_timestamp();

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;

revoke all on public.support_tickets from public, anon, authenticated;
revoke all on public.support_ticket_messages from public, anon, authenticated;
grant all on public.support_tickets to service_role;
grant all on public.support_ticket_messages to service_role;
