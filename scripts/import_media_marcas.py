#!/usr/bin/env python3
"""Fotos y fichas de 3M, Amanco y Fijacion (Excel del cliente) -> products.images / products.datasheets.

  python3 import_media_marcas.py prepare --xlsx DIR --out DIR [--only 3m,amanco,fijacion]   (local: baja, convierte a webp, arma plan.json)
  python3 import_media_marcas.py apply --src DIR [--dry-run]                                   (VPS: cwd con .env.local cargado)
  python3 import_media_marcas.py --self-test

Excel: DIR/{3m,amanco,fijacion}.xlsx (sku_interno, modelo, url_imagen, url_ficha_tecnica).
prepare deja out/fotos/<md5>.webp, out/fichas/<marca>/<archivo>.pdf, out/plan.json
({sku: {images:[...], datasheets:[{label,url}], name, brand}}), out/fallas.json y out/contacto.html.
apply: solo llena images donde images='[]' y datasheets donde datasheets='[]' (clave sku); una transaccion;
--dry-run termina en ROLLBACK y no copia archivos. Solo stdlib + curl/cwebp (prepare) o psql (apply).
Nunca evade bloqueos: si un sitio da 403 la foto se omite y se lista en fallas.json.
"""
import argparse, hashlib, html, json, os, re, shutil, subprocess, sys, threading, unicodedata, urllib.parse, zipfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

N = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
DRIVE_LS = "https://drive.google.com/embeddedfolderview?id=%s"
DRIVE_DL = "https://drive.usercontent.google.com/download?id=%s&export=download&confirm=t"
FOLDERS = {"3m": "15VxCH_oVH6pXYYIdcYQYXxyNucyCDRvE", "amanco": "1J0w_CunDEYe6fgvRluNgxch1RaM01Hh3", "anclo": "1R7gBQNH5Ch5kTT6ABIWFGfPKMHL7AuPQ"}
# Nombre del Excel (normalizado) -> clave de PDF cuando los tokens no alcanzan; verificado a mano.
ALIAS = {"brochure conectores": "scotchlok"}
SKIP_IMG = {"27594": "foto de Torec con marca de agua y fondo de tienda"}  # revisada a mano en la hoja de contacto
FICHA_LABEL = "Ficha técnica"
NOISE = {"ft", "pdf", "ficha", "tecnica", "esp", "de", "del", "la", "el", "y", "3m"}
MAGIC = {b"\xff\xd8\xff": "jpg", b"\x89PNG": "png", b"GIF8": "gif"}
SKU_RE = re.compile(r"^[A-Za-z0-9_.\-]+$")
FILE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*\.pdf$")  # igual que src/app/uploads/[...path]/route.ts


# ---------- partes puras ----------
def resolve_url(u):
    """limsa.mx/_next/image?url=<codificada>&w&q -> URL interna (el q incrementado por Excel rompe el enlace)."""
    p = urllib.parse.urlparse(u)
    if p.netloc.endswith("limsa.mx") and p.path == "/_next/image":
        inner = urllib.parse.parse_qs(p.query).get("url")
        if inner:
            return inner[0]
    if "/cdn/shop/" in p.path:  # Shopify: quitar el recorte miniatura (_75x75_crop_center) pide el original
        return urllib.parse.urlunparse(p._replace(path=re.sub(r"_\d+x\d+(_crop_\w+)?(?=\.\w+$)", "", p.path)))
    return u


def detect(b):
    if b[:5] == b"%PDF-":
        return "pdf"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    return next((v for k, v in MAGIC.items() if b.startswith(k)), None)


def strip_acc(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def tokens(name):
    """Nombre de ficha/PDF -> conjunto de palabras comparables (sin extension, acentos ni ruido)."""
    s = re.sub(r"(\.pdf)+", " ", strip_acc(name).lower())
    s = re.sub(r"\(\d+\)", " ", s)
    return {t for t in re.split(r"[^a-z0-9]+", s) if t and t not in NOISE}


def slugfile(name):
    s = re.sub(r"\(\d+\)|(\.pdf)+", " ", strip_acc(name.rsplit("/", 1)[-1]), flags=re.I)
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "ficha"
    return s + ".pdf"


def match_ficha(excel_name, drive):
    """drive: [(id, ruta)]. Devuelve el unico PDF cuyos tokens (ruta incluida) contienen todos los del Excel; si hay 0 o varios, None."""
    key = " ".join(sorted(tokens(excel_name)))
    want = tokens(ALIAS.get(key, excel_name)) if key in ALIAS else tokens(excel_name)
    if not want:
        return None
    hits = [d for d in drive if want <= tokens(d[1])]
    groups = {re.sub(r"\s|\(\d+\)|(\.pdf)+", "", d[1].rsplit("/", 1)[-1].lower()) for d in hits}  # copias del mismo archivo no son ambiguas
    return hits[0] if hits and len(groups) == 1 else None


# ---------- lectura de Excel ----------
def read_xlsx(path):
    z = zipfile.ZipFile(path)
    ss = [''.join(t.text or '' for t in s.iter(N + 't')) for s in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    rows = []
    for r in ET.fromstring(z.read('xl/worksheets/sheet1.xml')).iter(N + 'row'):
        d = {}
        for c in r.iter(N + 'c'):
            v = c.find(N + 'v')
            s = ''.join(t.text or '' for t in c.iter(N + 't')) if v is None else (ss[int(v.text)] if c.get('t') == 's' else v.text)
            if s:
                d[re.sub(r'\d', '', c.get('r'))] = s.strip()
        if d:
            rows.append(d)
    h = rows[0]
    return [{h[k]: v for k, v in r.items() if k in h} for r in rows[1:] if r.get("A")]


# ---------- red ----------
_sem = {}
_lock = threading.Lock()


def host_sem(url):
    h = urllib.parse.urlparse(url).netloc
    with _lock:
        return _sem.setdefault(h, threading.Semaphore(2))  # max 2 por sitio


def curl(url, dest):
    """-> codigo HTTP (0 si falla la red)."""
    with host_sem(url):
        r = subprocess.run(["curl", "-sL", "--max-time", "90", "-o", dest, "-w", "%{http_code}", url], capture_output=True, text=True)
    return int(r.stdout.strip() or 0) if r.stdout.strip().isdigit() else 0


def drive_list(fid, path=""):
    h = subprocess.run(["curl", "-sL", DRIVE_LS % fid], capture_output=True, text=True).stdout
    for m in re.finditer(r'<div class="flip-entry" id="entry-([^"]+)".*?<div class="flip-entry-title">(.*?)</div>', h, re.S):
        i, n = m.group(1), html.unescape(m.group(2))
        if re.search(r"\.pdf$", n, re.I):
            yield i, path + n
        elif "/folders/" in m.group(0):
            yield from drive_list(i, path + n + "/")


def fetch_image(url, raw_dir):
    """-> (ruta raw, error). Valida por bytes que sea imagen."""
    u = resolve_url(url)
    raw = os.path.join(raw_dir, hashlib.md5(u.encode()).hexdigest() + ".bin")
    if not (os.path.exists(raw) and os.path.getsize(raw) > 0):
        code = curl(u, raw)
        if code != 200:
            return None, "HTTP %s" % code
    kind = detect(open(raw, "rb").read(16))
    if kind not in ("jpg", "png", "webp", "gif"):
        return None, "no es imagen (%s)" % (kind or "bytes desconocidos")
    return raw, None


def to_webp(raw, fotos):
    tmp = raw + ".webp"
    r = subprocess.run(["cwebp", "-quiet", "-q", "85", raw, "-o", tmp], capture_output=True, text=True)
    if r.returncode or not os.path.exists(tmp):
        return None
    data = open(tmp, "rb").read()
    name = hashlib.md5(data).hexdigest() + ".webp"
    open(os.path.join(fotos, name), "wb").write(data)
    return name


def prepare(a):
    out = os.path.abspath(a.out)
    raw_dir, fotos = os.path.join(out, "raw"), os.path.join(out, "fotos")
    for d in (raw_dir, fotos):
        os.makedirs(d, exist_ok=True)
    marcas = a.only.split(",")
    rows = []
    for m in marcas:
        for r in read_xlsx(os.path.join(a.xlsx, m + ".xlsx")):
            rows.append(dict(r, _m=m))
    drive = {k: list(drive_list(v)) for k, v in FOLDERS.items()}
    fallas = {"fotos": [], "fichas": []}

    # fotos: una descarga por URL interna distinta
    urls = list(dict.fromkeys(resolve_url(r["url_imagen"]) for r in rows if r.get("url_imagen")))
    res = {}
    def work(u):
        raw, err = fetch_image(u, raw_dir)
        res[u] = (to_webp(raw, fotos) if raw else None, err or ("cwebp fallo" if raw else None))
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(work, urls))

    # fichas
    fichas_dest = {}  # (marca, archivo) -> id de Drive
    plan = {}
    for r in rows:
        sku = r["sku_interno"]
        e = {"name": r.get("nombre_web") or r.get("modelo"), "modelo": r.get("modelo"), "brand": r["_m"], "images": [], "datasheets": [], "src_image": r.get("url_imagen")}
        u = resolve_url(r["url_imagen"]) if r.get("url_imagen") else None
        if sku in SKIP_IMG:
            fallas["fotos"].append({"sku": sku, "modelo": r.get("modelo"), "url": u, "error": "omitida: " + SKIP_IMG[sku]})
        elif u:
            name, err = res[u]
            if name:
                e["images"] = ["/uploads/" + name]
            else:
                fallas["fotos"].append({"sku": sku, "modelo": r.get("modelo"), "url": u, "error": err})
        else:
            fallas["fotos"].append({"sku": sku, "modelo": r.get("modelo"), "url": None, "error": "sin url_imagen"})
        fname = r.get("url_ficha_tecnica")
        if fname and not fname.lower().startswith("http"):
            d = match_ficha(fname, drive["3m"] + drive["amanco"] + drive["anclo"])
            if d:
                marca = "3m" if d in drive["3m"] else "amanco" if d in drive["amanco"] else "anclo"
                fichas_dest[(marca, slugfile(d[1]))] = d[0]
                e["datasheets"] = [{"label": FICHA_LABEL, "url": "/uploads/fichas/%s/%s" % (marca, slugfile(d[1]))}]
            else:
                fallas["fichas"].append({"sku": sku, "modelo": r.get("modelo"), "ficha_excel": fname})
        plan[sku] = e

    for (marca, f), fid in fichas_dest.items():
        dest = os.path.join(out, "fichas", marca, f)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if not os.path.exists(dest):
            curl(DRIVE_DL % fid, dest)
        if detect(open(dest, "rb").read(8)) != "pdf":
            os.remove(dest)
            for e in plan.values():
                e["datasheets"] = [d for d in e["datasheets"] if not d["url"].endswith("/%s/%s" % (marca, f))]
            fallas["fichas"].append({"sku": None, "ficha_excel": "descarga fallida %s/%s" % (marca, f)})
    json.dump(plan, open(os.path.join(out, "plan.json"), "w"), ensure_ascii=False, indent=1)
    json.dump(fallas, open(os.path.join(out, "fallas.json"), "w"), ensure_ascii=False, indent=1)
    contacto(plan, out)
    for m in marcas:
        p = [e for e in plan.values() if e["brand"] == m]
        print("%-9s productos %2d  con foto %2d  con ficha %2d" % (m, len(p), sum(bool(e["images"]) for e in p), sum(bool(e["datasheets"]) for e in p)))
    print("fallas: %d fotos, %d fichas (ver %s/fallas.json)" % (len(fallas["fotos"]), len(fallas["fichas"]), out))


def contacto(plan, out):
    tiles = {}
    for sku, e in plan.items():
        for img in e["images"]:
            tiles.setdefault(img, []).append((sku, e))
    cards = "".join(
        '<div class="c"><img src="fotos/%s"><b>%s</b><small>%s</small></div>' % (
            html.escape(img.rsplit("/", 1)[-1]), html.escape("%s (%d)" % (v[0][1]["name"] or "", len(v))),
            html.escape(", ".join("%s:%s" % (s, e["modelo"]) for s, e in v[:6]) + (" ..." if len(v) > 6 else "")))
        for img, v in tiles.items())
    open(os.path.join(out, "contacto.html"), "w").write(
        "<meta charset=utf-8><style>body{font:12px sans-serif;display:flex;flex-wrap:wrap;gap:8px;width:1500px}"
        ".c{width:230px;border:1px solid #ccc;padding:4px}.c img{width:222px;height:160px;object-fit:contain;background:#fff}"
        "b{display:block}small{color:#555}</style>" + cards)


# ---------- apply (VPS) ----------
def psql(sql, read=False):
    cmd = ["psql", os.environ["DATABASE_URL"], "-X", "-q", "-v", "ON_ERROR_STOP=1"] + (["-At", "-F", "\t"] if read else [])
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit("psql: " + r.stderr)
    return r.stdout


def q(s):
    return "'" + s.replace("'", "''") + "'"


def apply(a):
    src = os.path.abspath(a.src)
    plan = json.load(open(os.path.join(src, "plan.json")))
    upload = os.environ.get("UPLOAD_DIR", "/opt/electrica-tienda/uploads")
    bad = [s for s in plan if not SKU_RE.match(s)]
    if bad:
        sys.exit("sku invalido: %s" % bad)
    skus = ",".join(q(s) for s in plan)
    cur = {}
    for line in psql("SELECT sku, images='[]'::jsonb, datasheets='[]'::jsonb FROM products WHERE sku IN (%s)" % skus, read=True).splitlines():
        s, i, d = line.split("\t")
        cur[s] = (i == "t", d == "t")
    missing = [s for s in plan if s not in cur]
    sql, files, n_img, n_ds = ["BEGIN;"], [], 0, 0
    for sku, e in plan.items():
        if sku not in cur:
            continue
        no_img, no_ds = cur[sku]
        if e["images"] and no_img:
            sql.append("UPDATE products SET images=%s::jsonb, updated_at=now() WHERE sku=%s AND images='[]'::jsonb;" % (q(json.dumps(e["images"])), q(sku)))
            files += [(os.path.join(src, "fotos", u.rsplit("/", 1)[-1]), os.path.join(upload, u.rsplit("/", 1)[-1])) for u in e["images"]]
            n_img += 1
        if e["datasheets"] and no_ds:
            sql.append("UPDATE products SET datasheets=%s::jsonb, updated_at=now() WHERE sku=%s AND datasheets='[]'::jsonb;" % (q(json.dumps(e["datasheets"], ensure_ascii=False)), q(sku)))
            for d in e["datasheets"]:
                parts = d["url"].split("/")  # /uploads/fichas/<marca>/<archivo>
                if parts[2] == "fichas":
                    files.append((os.path.join(src, "fichas", parts[3], parts[4]), os.path.join(upload, "fichas", parts[3], parts[4])))
                elif not os.path.isfile(os.path.join(upload, *parts[2:])):  # catalogos/...: ya debe estar en el VPS
                    sys.exit("falta en UPLOAD_DIR: %s" % d["url"])
            n_ds += 1
    for s, _ in dict.fromkeys(files):
        if not os.path.isfile(s):
            sys.exit("falta en --src: %s" % s)
    sql.append("ROLLBACK;" if a.dry_run else "COMMIT;")
    if not a.dry_run:
        for s, d in dict.fromkeys(files):
            os.makedirs(os.path.dirname(d), exist_ok=True)
            if not os.path.exists(d):
                shutil.copyfile(s, d)
    psql("\n".join(sql))  # una transaccion; si algo falla, ON_ERROR_STOP deja la BD intacta
    print("%s: fotos %d productos, fichas %d productos, archivos %d, skus sin producto %d %s" % (
        "DRY-RUN (ROLLBACK)" if a.dry_run else "APLICADO", n_img, n_ds, len(set(files)), len(missing), missing[:10]))
    print("ya tenian foto/ficha (no se tocan): %d / %d" % (sum(1 for s in plan if s in cur and plan[s]["images"] and not cur[s][0]),
                                                           sum(1 for s in plan if s in cur and plan[s]["datasheets"] and not cur[s][1])))


def self_test():
    assert resolve_url("https://www.limsa.mx/_next/image?url=https%3A%2F%2Fapi.limsa.mx%2Fx%2Fp.jpg&w=1920&q=77") == "https://api.limsa.mx/x/p.jpg"
    assert resolve_url("https://www.pefsa.com.mx/a.jpg?v=1&width=648") == "https://www.pefsa.com.mx/a.jpg?v=1&width=648"
    assert resolve_url("https://www.torec.mx/cdn/shop/products/V_c71b_75x75_crop_center.jpg?v=1") == "https://www.torec.mx/cdn/shop/products/V_c71b.jpg?v=1"
    assert tokens("Scotch-Super-33-FT.pdf.pdf") == {"scotch", "super", "33"}
    assert tokens("3M FTiconectores de reosrte Scotchlok.pdf (3)") == {"fticonectores", "reosrte", "scotchlok"}
    drive = [("a", "CINTA SUPER 33/Scotch-Super-33-FT.pdf.pdf"), ("b", "CINTA TEMFLEX 165/temflex  165 FT.pdf.pdf"),
             ("c", "CONECTORES DE RESORTE /3M FTiconectores de reosrte Scotchlok.pdf"), ("d", "CONECTORES DE RESORTE /3M FTiconectores de reosrte Scotchlok.pdf.pdf"),
             ("e", "CINTA 23/Scotch-23-FT.pdf (3).pdf")]
    assert match_ficha("Scotch-Super-33-FT", drive)[0] == "a"
    assert match_ficha("cinta-temflex-165", drive)[0] == "b"
    assert match_ficha("SCOTCHLOK", drive)[0] in "cd"  # duplicado del mismo archivo: no es ambiguo
    assert match_ficha("Scotch-23-FT", drive)[0] == "e"
    assert match_ficha("Brochure-conectores.pdf", drive)[0] in "cd"  # por ALIAS
    assert match_ficha("Guantes nitrilo", drive) is None and match_ficha("SCOTCH-70", drive) is None
    for n in ("Scotch-23-FT.pdf (3).pdf", "FT Conduit pesado y ligero.pdf.pdf", "Ficha Técnica ñ.pdf"):
        assert FILE_RE.match(slugfile(n)), slugfile(n)
    assert slugfile("CINTA 23/Scotch-23-FT.pdf (3).pdf") == "scotch-23-ft.pdf"
    assert not FILE_RE.match("../x.pdf") and not FILE_RE.match("a b.pdf")
    assert detect(b"%PDF-1.4") == "pdf" and detect(b"\xff\xd8\xff\xe0") == "jpg" and detect(b"RIFFxxxxWEBP") == "webp" and detect(b"<html>403") is None
    assert q("o'k") == "'o''k'"
    print("self-test OK")


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
        sys.exit()
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("prepare")
    p.add_argument("--xlsx", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--only", default="3m,amanco,fijacion")
    p = sub.add_parser("apply")
    p.add_argument("--src", required=True)
    p.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    prepare(a) if a.cmd == "prepare" else apply(a)
