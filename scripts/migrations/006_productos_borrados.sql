-- Copia de seguridad de productos borrados desde el admin (no se muestra en el panel).
begin;

create table if not exists productos_borrados (
  id text not null,
  data jsonb not null,
  borrado_at timestamptz not null default now()
);

commit;
