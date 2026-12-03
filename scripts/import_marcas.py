#!/usr/bin/env python3
"""Ronda dic-2026: importa los Excel por marca del cliente (3M, AMANCO, VARIOS_FIJACION) y manda a «Herramientas y varios»
los artículos de Klein, Hawk, Temper, Ferrekuper, pilas, escaleras, timbres y ventiladores (reglas en linea-categoria.json).

  python3 scripts/import_marcas.py --xlsx 3M.xlsx --xlsx AMANCO.xlsx --xlsx FIJ.xlsx [--dry-run]
  python3 scripts/import_marcas.py --reclasifica [--dry-run]     # solo la reclasificación por marca/nombre
  python3 scripts/import_marcas.py --self-test

Necesita DATABASE_URL, psql y openpyxl (para --xlsx). Idempotente. Clave = sku = «sku_interno» del Excel (Artículo del cliente).
Actualiza nombre, descripción, categoría, specs, attrs y variantes de lo que trae el Excel; no toca precio, imágenes, fichas ni estado.
El dry-run corre todo y hace ROLLBACK.
"""
import argparse, csv, io, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_articulos import SOURCE, carga_mapa, limpia, psql, resuelve, sin_acentos, slugify, titulo_marca  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
HV = "herramientas-varios"

# Nombres del Excel -> slugs de src/data/taxonomy.ts
CATS = {"cables-y-conductores-electricos": "cables-conductores", "canalizacion-y-tuberia": "canalizacion-tuberia", "herramientas": HV}
SUBS = {"accesorios-para-cable": "accesorios-cable", "tuberia-conduit": "tuberia-conduit", "soporteria-y-fijacion": "soporteria-fijacion",
        "guantes": "epp-seguridad"}
MM_A_PULG = {13: '1/2"', 19: '3/4"', 25: '1"', 32: '1 1/4"', 38: '1 1/2"', 50: '2"', 51: '2"', 60: '2 1/2"', 75: '3"', 100: '4"'}
PARED = {"Ligero": "Pared delgada", "Pesado": "Pared gruesa"}
# Marca en la BD -> línea del cliente en linea-categoria.json (la BD no guarda la línea)
BRAND_LINEA = {"Klein Tools": "KLEIN", "Hawk": "HAWK", "Temper": "TEMPER", "Ferrekuper": "FERREKUPER", "Duracell": "DURACELL",
               "Energizer": "ENERGIZER", "Varta": "VARTA"}
# attr `tipo` por subcategoría de herramientas-varios: primera regla que coincide (sobre nombre sin acentos en minúsculas)
TIPOS = {
    "herramientas-manuales": [(r"pelacable|ponchadora|engaste", "Pelacables/ponchadora"), (r"portaherr|porta ?(martillo|flexo)|cinturon", "Portaherramientas"),
                              (r"pinza|alicate", "Pinza"), (r"desarmador", "Desarmador"), (r"\bllave\b", "Llave"), (r"martillo", "Martillo"),
                              (r"segueta|segeta|\barco\b", "Segueta/arco"), (r"\bguia\b|pasacable|jalacable", "Guía/pasacable")],
    "herramientas-electricas": [(r"taladro|rotomartillo", "Taladro/rotomartillo"), (r"esmeriladora", "Esmeriladora"),
                                (r"broca|broquero|adaptador", "Brocas y accesorios"), (r"pistola", "Pistola calafateadora")],
    "medicion-prueba": [(r"amperimetr", "Pinza amperimétrica"), (r"multim|osciloscopio|voltimetro", "Multímetro"),
                        (r"detector de (tension|voltaje)", "Detector de tensión"), (r"probador|puntas? de prueba|p prueba", "Probador"),
                        (r"aislami|tierra|secuencia", "Medidor de aislamiento/tierra"), (r"luxometro|sonometro", "Luxómetro/sonómetro")],
    "epp-seguridad": [(r"guante", "Guantes"), (r"arnes", "Arnés"), (r"cinturon|faja|bandola", "Cinturón y faja"),
                      (r"cable|linea|sujetador|tensor", "Cable/línea contra caídas")],
    "pilas-linternas": [(r"cargador", "Cargador"), (r"linterna|lampara", "Linterna"), (r"recargable", "Pila recargable"),
                        (r"bateria", "Batería"), (r"pila", "Pila alcalina")],
    "escaleras-peldanos": [(r"tijera", "Tijera"), (r"convertible", "Convertible"), (r"telesc", "Telescópica"), (r"recta|\brecta\b", "Recta")],
    "ventiladores-extractores": [(r"extractor", "Extractor"), (r"ventilador", "Ventilador")],
    "timbres-alarmas": [(r"inalamb", "Timbre inalámbrico"), (r"humo", "Detector de humo"), (r"campana|zumbador|buzzer|chicharra", "Campana/zumbador"),
                        (r"timbre", "Timbre alámbrico")],
    "ferreteria-varios": [(r"silicon", "Silicón/sellador"), (r"cinta|teflon", "Cinta")],
}
TIPO_DEFAULT = {"epp-seguridad": "Accesorios de seguridad", "pilas-linternas": "Pila alcalina", "ventiladores-extractores": "Ventilador",
                "timbres-alarmas": "Timbre alámbrico", "escaleras-peldanos": None}


def attrs_hv(sub, nombre):
    """attrs de una subcategoría de herramientas-varios a partir del nombre (tipo, formato de pila, peldaños, talla)."""
    n = sin_acentos(nombre).lower()
    a = {}
    for rx, t in TIPOS.get(sub, []):
        if re.search(rx, n):
            a["tipo"] = t
            break
    else:
        a["tipo"] = TIPO_DEFAULT.get(sub, "Otro")
    if sub == "pilas-linternas" and a["tipo"].startswith("Pila"):
        m = re.search(r'(?:"|\s)(aaa|aa|c|d|9v)(?:"|$)', n)
        a["formato"] = m.group(1).upper() if m else None
    if sub == "escaleras-peldanos":
        m = re.search(r"(\d+)\s*(?:pelda|escalones|esc\b)", n)
        a["peldanos"] = m.group(1) if m else None
    return {k: v for k, v in a.items() if v}


def tras_mm(v):
    m = re.match(r"\s*(\d+)\s*mm", v or "", re.I)
    return MM_A_PULG.get(int(m.group(1))) if m else None


def lee_xlsx(path):
    from openpyxl import load_workbook
    rows = list(load_workbook(path, read_only=True, data_only=True).active.iter_rows(values_only=True))
    h = [str(c or "").strip() for c in rows[0]]
    return [{k: ("" if v is None else str(v).strip()) for k, v in zip(h, r)} for r in rows[1:] if r[0] not in (None, "")]


def prepara(rows):
    """Filas de Excel -> (lista de artículos, errores). Cada artículo ya trae cat/sub/specs/attrs/variante."""
    arts, errs = [], []
    for r in rows:
        art = limpia(r["sku_interno"])
        cat, sub = CATS.get(slugify(r["categoria_web"])), SUBS.get(slugify(r["subcategoria_web"]))
        if not art.isdigit() or not cat or not sub:
            errs.append((art, r["categoria_web"], r["subcategoria_web"]))
            continue
        nombre = re.sub(r"\s+", " ", r["nombre_web"] or r["descripcion_sistema"])
        marca = "" if limpia(r["marca"]) in ("", "-") else titulo_marca(r["marca"])
        specs = {k.strip(): v.strip(" .") for k, v in (p.split(":", 1) for p in r["especificaciones_tecnicas"].split(";") if ":" in p) if v.strip(" .")}
        pres = r["presentacion_web"].capitalize()
        if pres and "Presentación" not in specs:
            specs["Presentación"] = pres
        if sub == "epp-seguridad":  # el Excel de 3M deja «Tipo: Accesorio para cable» en los guantes
            specs["Tipo"] = "Guantes"
            m = re.search(r"talla\s+(\w+)", nombre, re.I)
            a = {"tipo": "Guantes", "talla": (m.group(1) if m else r["medida_general"]).upper()}
        elif sub == "accesorios-cable":
            a = {"tipo": r["tipo"], "color": r["color"].capitalize(), "presentacion": pres}
        elif sub == "tuberia-conduit":
            a = {"diametro": tras_mm(r["diametro_nominal"]), "material": r["material"]}
            if r["atributo_variante_2"] == "tipo_pared":
                a["tipo_pared"] = PARED.get(r["valor_variante_2"])
        elif sub == "soporteria-fijacion":
            a = {"tipo": r["tipo"], "diametro": r["diametro_nominal"], "material": r["material"]}
            if r["atributo_variante_1"] == "calibre":
                a["calibre_pija"] = r["valor_variante_1"]
            if r["atributo_variante_2"] == "largo":
                a["largo"] = r["valor_variante_2"].replace("11/", "1 1/").replace("21/", "2 1/")
        else:
            a = {}
        arts.append(dict(art=art, name=nombre, desc=r["descripcion_web"] or nombre, brand=marca, cat=cat, sub=sub,
                         specs=json.dumps(specs, ensure_ascii=False), attrs=json.dumps({k: v for k, v in a.items() if v}, ensure_ascii=False),
                         modelo=r["modelo"], activo="t" if r["estatus_sistema"].lower() == "activo" else "f",
                         fam=r["familia_variantes"] if r["es_variante"].lower().startswith("s") else "",
                         v1=r["valor_variante_1"], v2=r["valor_variante_2"], vgroup="", vlabel=""))
    fams = {}
    for a in arts:
        if a["fam"]:
            fams.setdefault(a["fam"], []).append(a)
    for fam, ms in fams.items():
        if len(ms) < 2:
            continue
        usa2 = len({m["v2"] for m in ms}) > 1  # un atributo constante en toda la familia no distingue variantes
        for m in ms:
            m["vlabel"] = " / ".join(x for x in (m["v1"], m["v2"] if usa2 else "") if x)
            m["vgroup"] = "esm-" + slugify(fam) if m["vlabel"] else ""  # sin etiqueta no hay variante que elegir
    return arts, errs


COLS = ["art", "name", "desc", "brand", "cat", "sub", "specs", "attrs", "modelo", "activo", "vgroup", "vlabel", "slug"]
SQL = r"""
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE stg (art text, name text, descr text, brand text, cat text, sub text, specs jsonb, attrs jsonb, modelo text,
  activo boolean, vgroup text, vlabel text, slug text);
COPY stg FROM STDIN WITH (FORMAT csv, FORCE_NOT_NULL (brand, modelo, vgroup, vlabel));
%(data)s\.
WITH x AS (UPDATE products p SET name=s.name, description=s.descr, category=s.cat, subcategory=s.sub,
    brand=CASE WHEN s.brand='' THEN p.brand ELSE s.brand END, specs=s.specs, attrs=s.attrs,
    model=CASE WHEN coalesce(p.model,'')='' THEN s.modelo ELSE p.model END,
    variant_group=nullif(s.vgroup,''), variant_label=nullif(s.vlabel,''), active=s.activo, updated_at=now()
  FROM stg s WHERE p.sku=s.art RETURNING 1) SELECT 'actualizados', count(*) FROM x;
WITH x AS (INSERT INTO products (id, sku, slug, name, description, category, subcategory, brand, images, specs, attrs, quote_only, status,
    active, source, model, featured, is_new, variant_group, variant_label)
  SELECT 'esm-'||s.art, s.art, s.slug, s.name, s.descr, s.cat, s.sub, s.brand, '[]'::jsonb, s.specs, s.attrs, true, 'linea', s.activo,
    %(src)s, s.modelo, false, false, nullif(s.vgroup,''), nullif(s.vlabel,'')
  FROM stg s WHERE NOT EXISTS (SELECT 1 FROM products q WHERE q.sku=s.art) ON CONFLICT DO NOTHING RETURNING 1) SELECT 'insertados', count(*) FROM x;
%(fin)s;
"""


def importa(arts, dry):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    for a in arts:
        a = dict(a, slug=slugify(a["name"]) + "-" + a["art"])
        w.writerow([a[c] for c in COLS])
    return psql(SQL % dict(data=buf.getvalue(), src="'%s'" % SOURCE, fin="ROLLBACK" if dry else "COMMIT"))


def reclasifica(dry, omitir=()):
    """Aplica linea-categoria.json (por marca + nombre) a los artículos ya cargados; solo mueve a herramientas-varios."""
    url = os.environ.get("DATABASE_URL") or sys.exit("Falta DATABASE_URL")
    q = f"select coalesce(json_agg(json_build_object('id',id,'name',name,'brand',brand,'cat',category,'sub',subcategory,'sku',sku)),'[]') " \
        f"from products where active and source='{SOURCE}'"
    r = subprocess.run(["psql", url, "-X", "-At", "-c", q], capture_output=True, text=True)
    if r.returncode:
        sys.exit("psql falló:\n" + r.stderr)
    mapa, mov, cuenta = carga_mapa(), [], {}
    for p in json.loads(r.stdout):
        if p["sku"] in omitir:
            continue
        res = resuelve(BRAND_LINEA.get(p["brand"], ""), p["name"], mapa)
        if res and res[0] == HV and (res[0], res[1]) != (p["cat"], p["sub"]):
            mov.append(dict(id=p["id"], cat=res[0], sub=res[1], attrs=attrs_hv(res[1], p["name"])))
            cuenta[(p["cat"] + "/" + p["sub"], res[1])] = cuenta.get((p["cat"] + "/" + p["sub"], res[1]), 0) + 1
    if mov:
        data = json.dumps(mov, ensure_ascii=False).replace("$rc$", "")
        out = psql(f"""\\set ON_ERROR_STOP on
BEGIN;
WITH x AS (UPDATE products p SET category=m.cat, subcategory=m.sub, attrs=m.attrs, updated_at=now()
  FROM jsonb_to_recordset($rc${data}$rc$::jsonb) AS m(id text, cat text, sub text, attrs jsonb) WHERE p.id=m.id RETURNING 1)
SELECT 'movidos', count(*) FROM x;
{'ROLLBACK' if dry else 'COMMIT'};""")
    else:
        out = {"movidos": 0}
    return out, cuenta


def self_test():
    tax = open(os.path.join(HERE, "..", "src", "data", "taxonomy.ts"), encoding="utf-8").read()
    slugs = set(re.findall(r'slug: "([a-z0-9-]+)"', tax))
    for s in list(CATS.values()) + list(SUBS.values()):
        assert s in slugs, s
    for sub in TIPOS:
        assert sub in slugs, sub
    m = carga_mapa()
    for ln, e in m["lineas"].items():  # todo destino herramientas-varios del JSON existe en la taxonomía
        if not e.get("ignorar") and e["default"][0] == HV:
            assert e["default"][1] in slugs, ln
    for rs in list(m["conjuntos"].values()) + [m["global"]]:
        for _, c, s in rs:
            assert s in slugs, (c, s)
    R = lambda linea, n: (resuelve(linea, n, m) or ("", "", ""))[:2]  # noqa: E731
    assert R("HAWK", "ARNES CONTRA CAIDAS CON HEBILLA") == (HV, "epp-seguridad")
    assert R("TEMPER", "MULTIMETRO DIGITAL") == (HV, "medicion-prueba")
    assert R("TEMPER", "PUNTERA PREAISLADA AZUL")[0] == "cables-conductores"
    assert R("KLEIN", "PINZA DE ELECTRICISTA") == (HV, "herramientas-manuales")
    assert R("VARIOS", "PILA ALCALINA AA")[1] == "pilas-linternas"
    assert R("VARIOS", "ESCALERA TIJERA ALUMINIO 6 PELDAÑOS")[1] == "escaleras-peldanos"
    assert R("ESTEVEZ VARIOS", "APAGADOR ESCALERA")[0] != HV and R("ESTEVEZ VARIOS", "BOTON TIMBRE CAMPANA")[0] != HV
    assert R("ESTEVEZ VARIOS", "TIMBRE LUMEN") == (HV, "timbres-alarmas")
    assert R("ESTEVEZ VARIOS", "EXTRACTOR REDONDO 6-PG")[1] == "ventiladores-extractores"
    assert R("BTICINO", "INTERRUPTOR HORARIO ANALOGICO PILA DE RESPALDO")[0] != HV
    assert attrs_hv("pilas-linternas", 'Pila Duracell "aaa" Delgada Blister C/5') == {"tipo": "Pila alcalina", "formato": "AAA"}
    assert attrs_hv("pilas-linternas", 'Pila Energizer Recargable "aa" Blister C/2') == {"tipo": "Pila recargable", "formato": "AA"}
    assert attrs_hv("escaleras-peldanos", "Escalera Recta Aluminio 8 Peldaños") == {"tipo": "Recta", "peldanos": "8"}
    assert attrs_hv("medicion-prueba", "Pinza Amperimetrica")["tipo"] == "Pinza amperimétrica"
    assert tras_mm("13 mm") == '1/2"' and tras_mm("") is None
    base = {k: "" for k in ("sku_interno modelo descripcion_sistema marca nombre_web descripcion_web familia_variantes es_variante atributo_variante_1 "
            "valor_variante_1 atributo_variante_2 valor_variante_2 tipo color diametro_nominal medida_general material presentacion_web "
            "especificaciones_tecnicas").split()}
    a = lambda **k: dict(base, estatus_sistema="Activo", categoria_web="Canalización y tubería", subcategoria_web="Tubería conduit", **k)  # noqa: E731
    arts, errs = prepara([a(sku_interno="1", nombre_web="T1", marca="AMANCO", familia_variantes="F", es_variante="Sí", diametro_nominal="13 mm",
                            valor_variante_1="13 mm", atributo_variante_2="tipo_pared", valor_variante_2="Ligero", material="PVC"),
                          a(sku_interno="2", nombre_web="T2", marca="AMANCO", familia_variantes="F", es_variante="Sí", diametro_nominal="19 mm",
                            valor_variante_1="19 mm", atributo_variante_2="tipo_pared", valor_variante_2="Ligero", material="PVC"),
                          dict(a(sku_interno="3", nombre_web="G", marca="3M", especificaciones_tecnicas="Tipo: Accesorio para cable", medida_general="M"),
                               categoria_web="Herramientas", subcategoria_web="Guantes"),
                          dict(a(sku_interno="4"), categoria_web="Rara")])
    assert len(arts) == 3 and len(errs) == 1
    assert arts[0]["vgroup"] == "esm-f" and arts[0]["vlabel"] == "13 mm" and json.loads(arts[0]["attrs"]) == {"diametro": '1/2"', "material": "PVC", "tipo_pared": "Pared delgada"}
    assert (arts[2]["cat"], arts[2]["sub"]) == (HV, "epp-seguridad") and json.loads(arts[2]["attrs"]) == {"tipo": "Guantes", "talla": "M"}
    print("self-test OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--xlsx", action="append", default=[])
    ap.add_argument("--reclasifica", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args()
    if a.self_test:
        return self_test()
    if not (a.xlsx or a.reclasifica):
        ap.error("indica --xlsx (varios) y/o --reclasifica")
    tag = "DRY-RUN (rollback)" if a.dry_run else "APLICADO"
    skus = set()
    if a.xlsx:
        arts, errs = prepara([r for f in a.xlsx for r in lee_xlsx(f)])
        skus = {x["art"] for x in arts}
        res = importa(arts, a.dry_run)
        print(f"{tag}: {len(arts)} artículos de Excel ({sum(x['activo'] == 't' for x in arts)} activos), con variante: {sum(bool(x['vgroup']) for x in arts)}")
        print(f"  actualizados: {res.get('actualizados', 0)}  insertados: {res.get('insertados', 0)}  sin categoría reconocida: {len(errs)}")
        for e in errs[:10]:
            print("    ", e)
    # nota: en dry-run el Excel hizo ROLLBACK, así que la reclasificación ve el estado previo
    out, cuenta = reclasifica(a.dry_run, skus)
    print(f"{tag}: reclasificación a Herramientas y varios: {out.get('movidos', 0)} movidos")
    for (de, a_), n in sorted(cuenta.items(), key=lambda kv: -kv[1]):
        print(f"    {n:4d}  {de} -> {a_}")


if __name__ == "__main__":
    main()
