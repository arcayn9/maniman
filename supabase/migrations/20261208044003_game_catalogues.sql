create table public.game_catalogues (
  version integer primary key check (version > 0),
  payload jsonb not null,
  published_at timestamptz,
  constraint game_catalogue_payload_shape check ((
    jsonb_typeof(payload) = 'object'
    and payload->>'version' = version::text
    and jsonb_typeof(payload->'badges') = 'array'
    and jsonb_typeof(payload->'art') = 'object'
  ) is true)
);

alter table public.game_catalogues enable row level security;
revoke all on public.game_catalogues from public, anon, authenticated, service_role;
grant select on public.game_catalogues to anon, authenticated;
grant select, insert on public.game_catalogues to service_role;

create policy "Read published game catalogues"
  on public.game_catalogues
  for select
  to anon, authenticated
  using (published_at is not null and published_at <= now());
