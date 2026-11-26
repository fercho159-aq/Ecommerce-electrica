#!/usr/bin/env python3
"""Importa la tabla de articulos del cliente (Articulos (100).xlsx) a products.

  python3 scripts/import_articulos.py --xlsx "Artículos (100).xlsx" [--dry-run]
  python3 scripts/import_articulos.py --json articulos.json [--dry-run]
  python3 scripts/import_articulos.py --self-test

Usa DATABASE_URL y el binario psql (sin dependencias de Python; openpyxl solo para --xlsx).
Idempotente: la clave es sku = Articulo. El dry-run corre todo y hace ROLLBACK.
"""
import argparse, csv, io, json, os, re, subprocess, sys, unicodedata

SOURCE = "articulos-2026-11"
HERE = os.path.dirname(os.path.abspath(__file__))
SIGLAS = {"THW", "THHW", "AWG", "PVC", "LED", "UTP", "STP", "CAT", "RJ45", "PIR", "CCTV", "IR", "NPT", "TF", "LS", "AC",
          "DC", "IP", "NEMA", "UL", "CA", "CD", "HDMI", "USB", "TV", "RU", "UR", "ABS", "EMT", "IMC", "GFCI", "IG", "PP",
          "HID", "T5", "T8", "T12", "II", "III", "IV", "AISI", "INOX", "NOM", "CFE", "SA", "CV", "EZ", "GC", "CSNC"}
MENORES = {"DE", "DEL", "LA", "EL", "LOS", "LAS", "Y", "A", "EN", "CON", "SIN", "PARA", "POR", "O", "AL", "X"}
MARCAS = {"3M": "3M", "AMP": "AMP"}


def limpia(s):
    """Quita escapes markdown (\\_ \\~ ...) y espacios sobrantes."""
    return re.sub(r"\\(.)", r"\1", s or "").strip()


def norm_modelo(m):
    return re.sub(r"[\s\-_]+", "", limpia(m).upper())


def sin_acentos(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def titulo(s):
    """Title-case legible para nombres en MAYUSCULAS; si ya trae minusculas se respeta."""
    s = limpia(s)
    if s != s.upper():
        return s
    out = []
    for i, w in enumerate(s.split()):
        core = w.strip(".,;:()\"")
        if core in SIGLAS or re.fullmatch(r"[\d.,/\"'x-]+", core.lower()):
            out.append(w)
        elif re.search(r"\d", core):  # medidas: 13MM, 10A, 127V
            out.append(re.sub(r"(?<=\d)(MM|CM|MTS|KG|M)\b", lambda m: m.group(1).lower(), w))
        elif i and core in MENORES:
            out.append(w.lower())
        else:
            out.append(w.capitalize())
    return " ".join(out)


def titulo_marca(b):
    b = limpia(b)
    return MARCAS.get(b.upper()) or b.title()


def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", sin_acentos(s).lower())
    return s.strip("-")[:80]


def parse_json(path):
    c = json.load(open(path))["fileContent"]
    recs = re.split(r" (?=\d{3},\d+,)", c)[1:]
    return [next(csv.reader([r])) for r in recs]


def parse_xlsx(path):
    from openpyxl import load_workbook  # solo se necesita para --xlsx
    ws = load_workbook(path, read_only=True, data_only=True).active
    return [[("" if v is None else str(v)) for v in r] for r in list(ws.iter_rows(values_only=True))[1:]]


def carga_mapa():
    return json.load(open(os.path.join(HERE, "linea-categoria.json")))


def categoriza(linea, nombre, mapa):
    """-> (categoria, subcategoria) o None si la linea no esta en el mapa."""
    n = sin_acentos(limpia(nombre)).upper()
    for rx, c, s in mapa["global"]:
        if re.search(rx, n):
            return c, s
    ent = mapa["lineas"].get(limpia(linea).upper())
    if not ent:
        return None
    for rx, c, s in ent.get("reglas", []):
        if re.search(rx, n):
            return c, s
    return tuple(ent["default"])


def prepara(rows, mapa):
    """Devuelve (lista de articulos, stats). Cada fila: [cat, art, nombre, linea, modelo, marca, present, clase, prov, estatus]."""
    st = {"malformados": 0, "sin_nombre": 0, "sin_categoria": [], "duplicados": 0}
    por_art = {}
    for r in rows:
        if len(r) < 10 or not limpia(r[1]).isdigit():
            st["malformados"] += 1
            continue
        art, nombre = limpia(r[1]), limpia(r[2])
        if len(nombre) < 3:  # nombres basura como "1"
            st["sin_nombre"] += 1
            continue
        activo = limpia(r[9]).lower() == "activo"
        cat = categoriza(r[3], nombre, mapa)
        if activo and not cat:
            st["sin_categoria"].append((limpia(r[3]), nombre))
            continue
        marca = titulo_marca(r[5])
        pres = limpia(r[6])
        nom = titulo(nombre)
        if art in por_art:
            st["duplicados"] += 1
        por_art[art] = dict(
            art=art, modelo=limpia(r[4]), modelo_norm=norm_modelo(r[4]), name=nom,
            desc=f"{nom}. Marca {marca}." if marca else f"{nom}.", brand=marca,
            cat=cat[0] if cat else "", sub=cat[1] if cat else "",
            specs=json.dumps({"Presentación": pres} if pres and pres.lower() not in ("genérica", "generica") else {}, ensure_ascii=False),
            activo="t" if activo else "f")
    return list(por_art.values()), st


COLS = ["art", "modelo", "modelo_norm", "name", "desc", "brand", "cat", "sub", "specs", "activo"]

SQL = r"""
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE stg (art text, modelo text, modelo_norm text, name text, descr text, brand text, cat text, sub text, specs jsonb, activo boolean);
COPY stg FROM STDIN WITH (FORMAT csv);
%(data)s\.
-- 1. inactivos: solo desactiva si ya existe
WITH x AS (UPDATE products p SET active=false, updated_at=now() FROM stg s
  WHERE p.sku=s.art AND NOT s.activo AND p.active RETURNING 1) SELECT 'desactivados', count(*) FROM x;
-- 2. ya existentes por sku: refresca (completo si lo creo esta importacion; si no, solo marca vacia)
WITH x AS (UPDATE products p SET
    name=CASE WHEN p.source=%(src)s THEN s.name ELSE p.name END,
    model=CASE WHEN p.source=%(src)s THEN s.modelo ELSE p.model END,
    description=CASE WHEN p.source=%(src)s THEN s.descr ELSE p.description END,
    category=CASE WHEN p.source=%(src)s THEN s.cat ELSE p.category END,
    subcategory=CASE WHEN p.source=%(src)s THEN s.sub ELSE p.subcategory END,
    brand=CASE WHEN p.source=%(src)s OR p.brand='' THEN s.brand ELSE p.brand END,
    updated_at=now()
  FROM stg s WHERE p.sku=s.art AND s.activo AND (p.source=%(src)s OR p.brand='') AND
    (p.name,p.model,p.description,p.category,p.subcategory,p.brand) IS DISTINCT FROM
    (CASE WHEN p.source=%(src)s THEN s.name ELSE p.name END, CASE WHEN p.source=%(src)s THEN s.modelo ELSE p.model END,
     CASE WHEN p.source=%(src)s THEN s.descr ELSE p.description END, CASE WHEN p.source=%(src)s THEN s.cat ELSE p.category END,
     CASE WHEN p.source=%(src)s THEN s.sub ELSE p.subcategory END, CASE WHEN p.source=%(src)s OR p.brand='' THEN s.brand ELSE p.brand END)
  RETURNING 1) SELECT 'actualizados', count(*) FROM x;
-- 3. cruce por modelo normalizado con productos sin sku (uno a uno)
WITH c AS (
  SELECT DISTINCT ON (p.id) p.id, s.art, s.brand FROM stg s JOIN products p
    ON p.sku IS NULL AND length(s.modelo_norm)>=3 AND regexp_replace(upper(p.model),'[\s\-_]+','','g')=s.modelo_norm
  WHERE s.activo AND NOT EXISTS (SELECT 1 FROM products q WHERE q.sku=s.art) ORDER BY p.id, s.art),
 c2 AS (SELECT DISTINCT ON (art) * FROM c ORDER BY art, id),
 x AS (UPDATE products p SET sku=c2.art, brand=CASE WHEN p.brand='' THEN c2.brand ELSE p.brand END, updated_at=now()
  FROM c2 WHERE p.id=c2.id RETURNING 1) SELECT 'cruzados', count(*) FROM x;
-- 4. nuevos
WITH x AS (INSERT INTO products (id, sku, slug, name, description, category, subcategory, brand, images, specs,
    quote_only, status, active, source, model, featured, is_new)
  SELECT 'esm-'||s.art, s.art, %(slug)s, s.name, s.descr, s.cat, s.sub, s.brand, '[]'::jsonb, s.specs,
    true, 'linea', true, %(src)s, s.modelo, false, false
  FROM stg s WHERE s.activo AND NOT EXISTS (SELECT 1 FROM products q WHERE q.sku=s.art)
  ON CONFLICT DO NOTHING RETURNING 1) SELECT 'insertados', count(*) FROM x;
%(fin)s;
"""


def psql(sql):
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("Falta DATABASE_URL")
    r = subprocess.run(["psql", url, "-X", "-q", "-At", "-F", "|"], input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit("psql falló:\n" + r.stderr)
    return dict((a, int(b)) for a, b in (l.split("|") for l in r.stdout.splitlines() if "|" in l))


def importa(arts, dry):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    for a in arts:  # slug = slugify(nombre)-sku, calculado aquí
        w.writerow([a[c] for c in COLS] + [slugify(a["name"]) + "-" + a["art"]])
    sql = SQL.replace("specs jsonb, activo boolean)", "specs jsonb, activo boolean, slug text)")
    sql = sql % dict(data=buf.getvalue(), src="'%s'" % SOURCE, slug="s.slug", fin="ROLLBACK" if dry else "COMMIT")
    return psql(sql)


def self_test():
    # parseo con comillas y coma
    r = next(csv.reader(['038,1234,"CONDULET 1/2"", CON TAPA",CH MEC,CL-1,CROUSE HINDS,Genérica,Estándar,,Activo']))
    assert len(r) == 10 and r[2] == 'CONDULET 1/2", CON TAPA'
    assert limpia(r"SCOTCH\_33 \~x") == "SCOTCH_33 ~x"
    assert norm_modelo(r"scotch - 33\_a b") == "SCOTCH33A" + "B"
    assert titulo("CABLE THW 12 AWG 600V 13MM PVC") == "Cable THW 12 AWG 600V 13mm PVC"
    assert titulo("TUBO DE 1/2\" PARA LED") == "Tubo de 1/2\" para LED"
    assert titulo("Charola aluminio") == "Charola aluminio"
    assert titulo_marca("CROUSE HINDS") == "Crouse Hinds" and titulo_marca("3M") == "3M" and titulo_marca("BTICINO") == "Bticino"
    m = carga_mapa()
    assert categoriza("CH MEC", "CONDULET TIPO C 13MM", m) == ("canalizacion-tuberia", "cajas-condulets")
    assert categoriza("CH MEC", "COPLE FLEXIBLE", m) == ("canalizacion-tuberia", "poliductos-flexible")
    assert categoriza("CABLOFIL", "ZF 30/50 CHAROLA", m)[1] == "charolas-portacables"
    assert categoriza("BUSSMAN", "FUSIBLE 13/32", m)[1] == "proteccion-electrica"
    assert categoriza("CONDUMEX", "ROLLO CABLE TF-LS-20", m)[1] == "cable-thw-thhw"
    assert categoriza("LIVING LIGHT", "Placa", m)[0] == "placas-apagadores-contactos"
    assert categoriza("NOEXISTE", "x", m) is None
    for ln, e in m["lineas"].items():  # todo slug debe ser de la taxonomía fija
        assert e["default"][0] in TAX and e["default"][1] in TAX[e["default"][0]], ln
        for _, c, s in e.get("reglas", []):
            assert s in TAX[c], (ln, s)
    arts, st = prepara([r, ["1", "9", "X", "MACSE", "M", "MACSE", "Genérica", "", "", "Activo"]], m)
    assert len(arts) == 1 and st["sin_nombre"] == 1 and arts[0]["specs"] == "{}"
    print("self-test OK")


TAX = {
    "iluminacion": {"focos", "tubos-balastros-drivers", "iluminacion-interior", "iluminacion-exterior", "industrial-comercial", "emergencia-senalizacion"},
    "placas-apagadores-contactos": {"apagadores-placas-contactos", "contactos-clavijas-industriales"},
    "cables-conductores": {"cable-thw-thhw", "cable-uso-rudo", "cable-duplex", "cable-desnudo", "cable-multiplex", "datos-telecom", "accesorios-cable"},
    "canalizacion-tuberia": {"tuberia-conduit", "poliductos-flexible", "canaletas-ductos", "charolas-portacables", "cajas-condulets", "conectores-accesorios"},
    "control-distribucion": {"interruptores-centros-carga", "tableros-gabinetes", "bases-medidores", "transformadores", "proteccion-electrica"},
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--xlsx"); ap.add_argument("--json")
    ap.add_argument("--dry-run", action="store_true"); ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args()
    if a.self_test:
        return self_test()
    if not (a.xlsx or a.json):
        ap.error("indica --xlsx o --json")
    rows = parse_xlsx(a.xlsx) if a.xlsx else parse_json(a.json)
    arts, st = prepara(rows, carga_mapa())
    res = importa(arts, a.dry_run)
    print(("DRY-RUN (rollback)" if a.dry_run else "APLICADO") + f": {len(arts)} artículos leídos ({sum(x['activo'] == 't' for x in arts)} activos)")
    for k in ("cruzados", "insertados", "actualizados", "desactivados"):
        print(f"  {k}: {res.get(k, 0)}")
    print(f"  omitidos: malformados={st['malformados']} sin_nombre={st['sin_nombre']} duplicados={st['duplicados']}")
    print(f"  sin categoría (no importados): {len(st['sin_categoria'])}")
    for l, n in st["sin_categoria"][:10]:
        print(f"    [{l}] {n}")


if __name__ == "__main__":
    main()
