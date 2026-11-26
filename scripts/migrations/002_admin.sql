-- Ronda de comentarios 26-nov-2026: SKU propio + modelo, estado, activo, fichas PDF, admin.
begin;

alter table products
  add column if not exists model text,
  add column if not exists long_description text not null default '',
  add column if not exists status text not null default 'linea'
    check (status in ('linea', 'pedido', 'descontinuado')),
  add column if not exists active boolean not null default true,
  add column if not exists datasheets jsonb not null default '[]'::jsonb,
  add column if not exists sort_order integer not null default 0,
  add column if not exists attrs jsonb not null default '{}'::jsonb;

-- Hasta hoy `sku` guardaba el código del fabricante. Pasa a `model`;
-- `sku` queda para el SKU interno de Eléctrica San Miguel (lo llena import_articulos.py).
-- Solo la primera vez (antes de existir settings): repetirlo borraría SKUs capturados después.
do $$ begin
  if to_regclass('public.settings') is null then
    update products set model = sku where model is null;
    alter table products alter column sku drop not null;
    update products set sku = null where sku = model;
    -- Punto 1: productos de muestra (no enviados por el cliente) quedan ocultos, no borrados.
    update products set active = false
      where source = 'seed' and brand not in ('Tecnolite', 'Simon');
  end if;
end $$;

create index if not exists products_model_idx on products (model);
create index if not exists products_active_idx on products (active);


create table if not exists settings (
  key text primary key,
  value jsonb not null
);
insert into settings (key, value) values ('status_labels', '{
  "linea":         {"label": "De línea",                         "color": "#16a34a"},
  "pedido":        {"label": "Sobre pedido",                     "color": "#f97316"},
  "descontinuado": {"label": "Descontinuado (con existencia)",   "color": "#dc2626"}
}'::jsonb) on conflict (key) do nothing;

create table if not exists catalogs (
  id serial primary key,
  brand text not null,
  title text not null,
  description text not null default '',
  file text not null default '',      -- URL del PDF; vacío = "Próximamente"
  sort_order integer not null default 0
);

commit;
