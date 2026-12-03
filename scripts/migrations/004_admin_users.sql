-- Ronda 2-dic-2026: usuarios del panel (perfil auxiliar). El admin de env (ADMIN_EMAIL) sigue aparte.
begin;

create table if not exists admin_users (
  id serial primary key,
  email text not null unique check (email = lower(email)),
  name text not null default '',
  role text not null check (role in ('admin', 'auxiliar')),
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

commit;
