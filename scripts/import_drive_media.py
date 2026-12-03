#!/usr/bin/env python3
"""Fichas tecnicas (products.datasheets) y catalogos por marca (catalogs) desde el Drive del cliente.

  python3 import_drive_media.py --tree tree.json [--dry-run] [--only fichas|catalogos]
  python3 import_drive_media.py --self-test

Correr en el VPS (cwd /opt/electrica-tienda con .env.local cargado: DATABASE_URL, UPLOAD_DIR). Solo stdlib + psql.
Idempotente: reusa archivos ya bajados y no duplica datasheets ni filas de catalogs.
--dry-run: no descarga (mide tamanos con HEAD), todo el SQL corre en ROLLBACK.
"""
import argparse, collections, json, os, re, subprocess, sys, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor

DL = "https://drive.usercontent.google.com/download?id=%s&export=download&confirm=t"
FICHAS, CATS = "/FICHAS TECNICAS /", "/CATALOGOS PROVEEDORES/CATALOGOS PROVEEDOR POR MARCA/"
MAX_CAT_BYTES = 4 * 1024 ** 3
BRAND_CAT = {"3 M": "3M", "KARP&MERCURY  : EATON": "Eaton", "RACO :HUBELL": "Hubbell", "HUBELL": "Hubbell", "SQUARED": "Square D",
             "EATON CROUSE HINDS": "Crouse Hinds", "AMANCO TUBO CONDUIT": "Amanco", "CINTA NITTO": "Nitto", "THORSMAN": "Thorsman",
             "JACHT": "Jacht", "VINY": "Viny", "TMF": "TMF", "IUSA": "IUSA", "ANCLO": "Anclo"}
BRAND_FICHA = {"3 M": "3M", "THORSMANN": "Thorsmann", "EATON": "Eaton"}


def norm_modelo(m):  # igual que import_articulos.py
    return re.sub(r"[\s\-_./]+", "", (m or "").upper())


def slug(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:70] or "x"


def candidatos(filename):
    """Claves normalizadas del modelo que puede nombrar este PDF."""
    s = re.sub(r"\.pdf$", "", filename, flags=re.I)
    s = re.sub(r"^fichas?\s+t[eé]cnicas?\s+(del?\s+)?", "", s, flags=re.I)
    s = re.sub(r"^product spec or info sheet\s*-\s*", "", s, flags=re.I)
    s = re.sub(r"[-_ ]*(latam[-_ ]*)?(data[-_ ]?sheet|esp)\b", "", s, flags=re.I)
    s = re.sub(r"\s*\(\d+\)\s*$", "", s).strip()
    out = [norm_modelo(s)] + [norm_modelo(t) for t in re.split(r"\s+", s) if len(norm_modelo(t)) >= 4]
    return list(dict.fromkeys(c for c in out if c))


def psql(sql, read=False):
    cmd = ["psql", os.environ["DATABASE_URL"], "-X", "-q", "-v", "ON_ERROR_STOP=1"] + (["-At", "-F", "\t"] if read else [])
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit("psql: " + r.stderr)
    return r.stdout


def q(s):
    return "'" + s.replace("'", "''") + "'"


def size(fid):
    try:
        req = urllib.request.Request(DL % fid, method="HEAD")
        return int(urllib.request.urlopen(req, timeout=60).headers.get("content-length") or 0)
    except Exception:
        return 0


def fetch(job):
    fid, dest = job
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return True
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    for _ in range(3):
        try:
            with urllib.request.urlopen(DL % fid, timeout=300) as r, open(dest + ".part", "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            if open(dest + ".part", "rb").read(5) == b"%PDF-":
                os.replace(dest + ".part", dest)
                return True
        except Exception:
            pass
    return False


def run_jobs(jobs, dry):
    """Devuelve (set de destinos disponibles, bytes). Dry-run: solo suma tamanos."""
    with ThreadPoolExecutor(6) as ex:
        if dry:
            return {d for _, d in jobs}, sum(ex.map(size, [f for f, _ in jobs]))
        ok = list(ex.map(fetch, jobs))
    return {d for (_, d), o in zip(jobs, ok) if o}, sum(os.path.getsize(d) for (_, d), o in zip(jobs, ok) if o)


def fichas(tree, upload, dry):
    models = collections.defaultdict(list)
    for line in psql("select id, model from products where model <> ''", read=True).splitlines():
        i, m = line.split("\t", 1)
        models[norm_modelo(m)].append(i)
    stat = collections.defaultdict(lambda: [0, 0])  # marca -> [emparejados, no]
    jobs, links = [], []  # links: (ids, url)
    for x in tree:
        p = x["path"]
        if not p.startswith(FICHAS) or not p.lower().endswith(".pdf"):
            continue
        parts = p[len(FICHAS):].split("/")
        raw = parts[0].strip()
        marca = BRAND_FICHA.get(raw, raw.title())
        ids = sorted({i for c in candidatos(parts[-1]) for i in models.get(c, [])})
        stat[marca][0 if ids else 1] += 1
        if ids:
            rel = f"fichas/{slug(marca)}/{slug(re.sub(r'.pdf$', '', parts[-1], flags=re.I))}-{x['id'][:6]}.pdf"
            jobs.append((x["id"], os.path.join(upload, rel)))
            links.append((ids, "/uploads/" + rel))
    print("FICHAS por marca (emparejados / sin emparejar):")
    for m, (a, b) in sorted(stat.items()):
        print(f"  {m:16} {a:5} / {b}")
    got, nbytes = run_jobs(jobs, dry)
    sql = ["begin;"]
    for (ids, url), (_, dest) in zip(links, jobs):
        if dest in got:
            u = q(url)
            sql.append(f"update products set datasheets = coalesce(datasheets,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('label','Ficha técnica','url',{u})) "
                       f"where id in ({','.join(map(q, ids))}) and not coalesce(datasheets,'[]'::jsonb) @> jsonb_build_array(jsonb_build_object('url',{u}));")
    sql.append("select count(*) from products where jsonb_array_length(coalesce(datasheets,'[]'::jsonb)) > 0;")
    sql.append("rollback;" if dry else "commit;")
    n = psql("\n".join(sql), read=True).strip().splitlines()[-1]
    print(f"FICHAS: {len(jobs)} PDFs emparejados -> {sum(len(i) for i, _ in links)} vinculos producto-ficha; "
          f"productos con ficha tras la corrida: {n}; {nbytes / 1e6:.0f} MB; {'DRY-RUN (rollback)' if dry else 'aplicado'}")


def catalogos(tree, upload, dry):
    jobs, rows = [], []
    for x in tree:
        p = x["path"]
        if not p.startswith(CATS) or not p.lower().endswith(".pdf"):
            continue
        parts = p[len(CATS):].split("/")
        raw = parts[0].strip()
        marca = BRAND_CAT.get(raw, raw.title())
        name = re.sub(r"\.pdf$", "", parts[-1], flags=re.I)
        title = re.sub(r"\s+", " ", re.sub(r"[_]+", " ", name)).strip()
        if title.upper() == title:
            title = title.title()
        rel = f"catalogos/{slug(marca)}/{slug(name)}-{x['id'][:6]}.pdf"
        jobs.append((x["id"], os.path.join(upload, rel)))
        rows.append((marca, title, "/uploads/" + rel))
    # tamano total primero (HEAD) y tope antes de bajar nada
    with ThreadPoolExecutor(6) as ex:
        total = sum(ex.map(size, [f for f, _ in jobs]))
    print(f"CATALOGOS: {len(jobs)} PDFs en {len({r[0] for r in rows})} marcas, {total / 1e9:.2f} GB")
    if total > MAX_CAT_BYTES:
        sys.exit("Catalogos superan 4 GB: abortado")
    got, _ = run_jobs(jobs, dry)
    sql = ["begin;"]
    for (marca, title, url), (_, dest) in zip(rows, jobs):
        if dest in got:
            sql.append(f"insert into catalogs(brand,title,file) select {q(marca)},{q(title)},{q(url)} "
                       f"where not exists (select 1 from catalogs where file={q(url)});")
    sql.append("select count(*) from catalogs;")
    sql.append("rollback;" if dry else "commit;")
    n = psql("\n".join(sql), read=True).strip().splitlines()[-1]
    print(f"CATALOGOS: filas en catalogs tras la corrida: {n}; {'DRY-RUN (rollback)' if dry else 'aplicado'}")


def self_test():
    assert candidatos("Fichas tecnica del 460P12WLEV.pdf")[0] == "460P12WLEV"
    assert candidatos("2500313-031-latam-datasheet.pdf")[0] == "2500313031"
    assert candidatos("Product Spec or Info Sheet - X3120-YC_Esp.pdf")[0] == "X3120YC"
    assert candidatos("PK-A3252-10-02-0A-W (3).pdf")[0] == "PKA32521002 0AW".replace(" ", "")
    print("ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--tree", help="JSON [{id,path}] del Drive")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", choices=["fichas", "catalogos"])
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args()
    if a.self_test:
        self_test()
        sys.exit()
    tree = json.load(open(a.tree))
    upload = os.environ.get("UPLOAD_DIR", "/opt/electrica-tienda/uploads")
    if a.only != "catalogos":
        fichas(tree, upload, a.dry_run)
    if a.only != "fichas":
        catalogos(tree, upload, a.dry_run)
