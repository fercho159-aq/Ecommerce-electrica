-- Banners del carrusel de la portada.
begin;

create table if not exists banners (
  id serial primary key,
  title text not null,
  image text not null,
  image_mobile text not null default '',
  href text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0
);

commit;
