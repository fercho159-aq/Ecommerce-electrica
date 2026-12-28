-- Ronda 23-dic-2026: Square D y Telemecanique pasan a la marca Schneider (la original queda en attrs.submarca)
-- y los zumbadores de pared pasan de Herramientas y varios a Apagadores, contactos y accesorios.
-- Se puede repetir (por ejemplo tras reimportar con scripts/import_articulos.py).
begin;

update products set brand = 'Schneider', attrs = attrs || jsonb_build_object('submarca', brand), updated_at = now()
where brand in ('Square D', 'Telemecanique');

update products set category = 'control-distribucion', subcategory = 'proteccion-electrica', updated_at = now()
where attrs->>'submarca' = 'Telemecanique' and category <> 'control-distribucion';

-- TA880N5 es una alarma con estrobo, no un zumbador de pared.
update products set category = 'placas-apagadores-contactos', subcategory = 'apagadores-placas-contactos',
  attrs = (attrs - 'tipo') || '{"funcion": "Apagador", "tipo_apagador": "Pulsador/timbre"}'::jsonb, updated_at = now()
where subcategory = 'timbres-alarmas' and name ~* 'zumbador' and model is distinct from 'TA880N5';

commit;
