-- Ronda 2-dic-2026: clics por artículo (orden/destacados automáticos) y limpieza de los artículos de muestra.
begin;

alter table products add column if not exists clicks integer not null default 0;
-- Orden de /productos y destacados: sort_order manual, luego clics. Parcial: solo los artículos activos.
create index if not exists products_active_order_idx on products (sort_order desc, clicks desc) where active;

-- Artículos de muestra inactivos que el cliente aprobó borrar (35 sin sku; el 36.º de la consulta,
-- tl-wsus2umvbtcw, es un luminario Tecnolite real con sku 24473 y se conserva). Ninguna tabla los referencia.
delete from products where source = 'seed' and not active and brand not in ('Tecnolite', 'Simon') and sku is null;

commit;
