create table if not exists public.rooms (
  code varchar(6) primary key check (code ~ '^[A-Z0-9]{6}$'),
  state jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.presence (
  room_code varchar(6) not null references public.rooms(code) on delete cascade,
  player_id varchar(32) not null,
  last_seen timestamptz not null default now(),
  primary key (room_code, player_id)
);

alter table public.rooms enable row level security;
alter table public.presence enable row level security;

revoke all on public.rooms, public.presence from anon, authenticated;
grant all on public.rooms, public.presence to service_role;

create or replace function public.sweep_expired_rooms(p_ttl_minutes integer)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.rooms r
  where greatest(
    r.updated_at,
    coalesce(
      (select max(p.last_seen) from public.presence p where p.room_code = r.code),
      r.updated_at
    )
  ) < now() - make_interval(mins => greatest(p_ttl_minutes, 1));
$$;

revoke all on function public.sweep_expired_rooms(integer) from public, anon, authenticated;
grant execute on function public.sweep_expired_rooms(integer) to service_role;
