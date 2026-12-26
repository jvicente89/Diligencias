create table if not exists public.diligencias_borradores (
  user_id uuid not null references auth.users(id) on delete cascade,
  sala text not null default 'diligencias_prevencion',
  num_sire text,
  borrador jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, sala)
);

alter table public.diligencias_borradores enable row level security;

create policy "diligencias_owner_all"
on public.diligencias_borradores
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
