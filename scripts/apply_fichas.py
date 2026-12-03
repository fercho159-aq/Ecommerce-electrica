#!/usr/bin/env python3
"""Aplica el plan de scripts/match_fichas.py en el VPS: baja PDFs/fotos del Drive y reescribe datasheets.

  python3 apply_fichas.py --plan plan.json [--cache /tmp/fichas-ocr/pdf] [--dry-run]

cwd /opt/electrica-tienda con .env.local cargado (DATABASE_URL, UPLOAD_DIR). Solo stdlib + psql.
- Las fichas del Drive (/uploads/fichas/...) de TODOS los productos se reemplazan por las del plan;
  las fichas subidas a mano desde el admin se conservan.
- Fotos del Drive solo para productos que siguen sin imagen.
--dry-run: no baja nada y el SQL corre en ROLLBACK.
"""
import argparse, hashlib, json, os, shutil, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_drive_media import DL, psql, q  # noqa: E402
import urllib.request  # noqa: E402

MAGIC = {".pdf": [b"%PDF-"], ".jpg": [b"\xff\xd8\xff"], ".png": [b"\x89PNG"], ".webp": [b"RIFF"]}


def get(fid, ext, dest, cache):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return True
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    src = os.path.join(cache, fid + ext) if cache else ""
    for _ in range(3):
        try:
            if src and os.path.exists(src):
                shutil.copyfile(src, dest + ".part")
            else:
                with urllib.request.urlopen(DL % fid, timeout=300) as r, open(dest + ".part", "wb") as f:
                    shutil.copyfileobj(r, f, 1 << 20)
            if any(open(dest + ".part", "rb").read(5).startswith(m) for m in MAGIC[ext]):
                os.replace(dest + ".part", dest)
                return True
            src = ""  # cache malo: reintenta del Drive
        except Exception:
            pass
    return False


def photo_name(fid, ext):
    return hashlib.md5(fid.encode()).hexdigest() + ext  # hex plano: lo sirve /uploads/[...path]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", required=True)
    ap.add_argument("--cache", default="")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    plan, up = json.load(open(a.plan)), os.environ["UPLOAD_DIR"]
    jobs = [(fid, ".pdf", os.path.join(up, rel)) for fid, rel in plan["files"].items()]
    for f in set(plan["photos"].values()):
        fid, ext = f.rsplit(".", 1)
        jobs.append((fid, "." + ext, os.path.join(up, photo_name(fid, "." + ext))))
    if a.dry_run:
        ok = {d for *_, d in jobs}
    else:
        with ThreadPoolExecutor(6) as ex:
            res = list(ex.map(lambda j: get(*j, a.cache), jobs))
        ok = {d for (*_, d), r in zip(jobs, res) if r}
    print(f"archivos listos {len(ok)}/{len(jobs)}")

    sql = ["begin;",
           # quita fichas del Drive de todos; las del admin (otras rutas) se quedan
           "update products set datasheets = coalesce((select jsonb_agg(e) from jsonb_array_elements(datasheets) e "
           "where e->>'url' not like '/uploads/fichas/%'), '[]'::jsonb) where datasheets::text like '%/uploads/fichas/%';"]
    for pid, lst in plan["links"].items():
        arr = [{"label": l, "url": u} for l, u in lst if os.path.join(up, u[len("/uploads/"):]) in ok]
        if arr:
            sql.append(f"update products set datasheets = coalesce(datasheets,'[]'::jsonb) || {q(json.dumps(arr, ensure_ascii=False))}::jsonb where id = {q(pid)};")
    for pid, f in plan["photos"].items():
        fid, ext = f.rsplit(".", 1)
        name = photo_name(fid, "." + ext)
        if os.path.join(up, name) in ok:
            sql.append(f"update products set images = {q(json.dumps(['/uploads/' + name]))}::jsonb "
                       f"where id = {q(pid)} and jsonb_array_length(coalesce(images,'[]'::jsonb)) = 0;")
    sql.append("select count(*) filter (where jsonb_array_length(coalesce(datasheets,'[]'::jsonb))>0), "
               "count(*) filter (where jsonb_array_length(coalesce(images,'[]'::jsonb))>0) from products;")
    sql.append("rollback;" if a.dry_run else "commit;")
    print("productos con ficha / con foto:", psql("\n".join(sql), read=True).strip().splitlines()[-1],
          "DRY-RUN" if a.dry_run else "aplicado")


if __name__ == "__main__":
    main()
