#!/usr/bin/env python3
"""Empareja fichas técnicas (y fotos) del Drive del cliente con productos. Genera plan.json para apply_fichas.py.

  python3 match_fichas.py --tree tree.json --models models.tsv --text-dir txt [--text-dir ocr] --out plan.json
  python3 match_fichas.py --self-test

models.tsv: id, brand, model, n_datasheets, n_images (psql -At -F'\t').
--text-dir: <driveId>.txt con el texto de cada PDF que no se empareja por nombre
  (pdftotext -l 4; los escaneados con pdftoppm + tesseract). Puede repetirse; gana el primero con texto.
Reglas:
  1. Por nombre de archivo o carpeta, solo contra productos de la marca de la carpeta (evita «2020» -> Varta 2020).
  2. Leviton: formato US (5662-I, CR15-GY) -> MX (05662-00I, 0CR15-0GY).
  3. Si el nombre no da modelo, por texto/OCR; si el nombre parece un solo modelo, solo variantes de ese modelo
     (las hojas individuales listan productos «relacionados»).
  4. Fuera instructivos en francés, hojas de empaque PK-* y de limpieza; duplicados «(1)» cuentan una vez.
  5. Fotos jpg/png/webp cuyo nombre es el modelo, solo para productos sin imagen.
"""
import argparse, collections, json, os, re, unicodedata

F = "/FICHAS TECNICAS /"
BR = {"LEVITON": ["Leviton"], "LUMMI": ["Lummi Mustri"], "POLIFLEX": ["Poliflex", "Tubos Mexicanos Flexibles"], "ROYER": ["Royer"],
      "SIMON": ["Simon"], "TISHMAN": ["Tishman"], "3 M": ["3M"], "ANCLO": ["Anclo"], "JACHT": ["Jach Iluminación"], "IKURA": ["Ikura"],
      "EATON": ["Eaton", "Crouse Hinds", "Cooper Wiring Devices", "Bussman", "Cooper Lighting", "Cooper Power System"],
      "MAGG": ["Electromagg"], "PHILIPS": ["Philips"], "TECNOLITE": ["Tecnolite"], "THORSMANN": ["Thorsman"], "AMANCO TUBO CONDUIT": ["Amanco"]}
EXT = re.compile(r"\.(pdf|jpe?g|png|gif|webp)$", re.I)
TOK = re.compile(r"[A-Z0-9][A-Z0-9\-./]{2,24}[A-Z0-9]")


def nm(m):
    return re.sub(r"[\s\-_./+,:]+", "", (m or "").upper())


def slug(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:70] or "x"


def lev(t):
    """Leviton US -> MX: parte izquierda a 5, sufijo a 3, rellenando con ceros."""
    m = re.fullmatch(r"([0-9A-Z]{3,5})(?:-([0-9A-Z]{1,3}))?", t)
    return [m.group(1).zfill(5) + (m.group(2) or "").zfill(3)] if m and re.search(r"\d", m.group(1)) else []


def stem(path):
    n = path.split("/")[-1]
    while EXT.search(n := re.sub(r"\s*\(\d+\)\s*$", "", n)):
        n = EXT.sub("", n)
    n = re.sub(r"^(fichas?\s+t[eé]cnicas?\s+(del?\s+)?|product spec or info sheet\s*-\s*|ficha-tecnica-|ry-)", "", n, flags=re.I)
    return re.sub(r"[-_ ]*(latam[-_ ]*)?(data[-_ ]?sheet|esp)\b", "", n, flags=re.I).strip()


def name_keys(path, folders=True):
    s = stem(path)
    toks = [s] + re.split(r"[\s_:]+|-Y-|_Y_", s) + (path.split("/")[-3:-1] if folders else [])
    out = []
    for t in toks:
        t = t.strip().upper()
        out += [nm(t)] + lev(t)
    return [c for c in dict.fromkeys(out) if len(c) >= 3]


def text_keys(txt):
    out = set()
    for t in TOK.findall(txt.upper()):
        out.add(nm(t))
        out.update(lev(t))
    return out


class Catalog:
    def __init__(self, rows):
        self.by = collections.defaultdict(lambda: collections.defaultdict(set))
        self.model, self.nimg = {}, {}
        for i, b, m, _nds, nimg in rows:
            k = nm(m)
            self.model[i], self.nimg[i] = k, int(nimg or 0)
            if len(k) >= 3 and re.search(r"\d", k):
                self.by[b][k].add(i)

    def lookup(self, keys, brands, minlen):
        src = [self.by[b] for b in brands + [""]] if brands else list(self.by.values())
        return {i for k in keys if len(k) >= minlen for d in src for i in d.get(k, ())}


def brands_of(path):
    return BR.get(path[len(F):].split("/")[0])


def read_text(fid, dirs):
    for d in dirs:
        p = os.path.join(d, fid + ".txt")
        if os.path.exists(p) and os.path.getsize(p) > 200:
            return open(p, errors="ignore").read()
    return None


def match(tree, cat, text_dirs):
    links, photos, files = collections.defaultdict(dict), {}, {}
    for x in tree:
        p = x["path"]
        ext = os.path.splitext(p)[1].lower()
        name = p.split("/")[-1]
        if not p.startswith(F) or re.search(r"french|^pk-|cleaning", name, re.I):
            continue
        bs, s = brands_of(p), stem(p)
        if ext == ".pdf":
            ids = cat.lookup(name_keys(p), bs, 3 if bs else 5)
            if not ids and (t := read_text(x["id"], text_dirs)):
                ids = cat.lookup(text_keys(t), bs, 5)
                k = nm(s)
                if re.fullmatch(r"[A-Z0-9]{4,14}", k) and re.search(r"\d", k):
                    ids = {i for i in ids if cat.model[i].startswith(k[:5])}
            if not ids:
                continue
            folder = p[len(F):].split("/")[0].strip()
            rel = f"fichas/{slug((BR.get(folder) or [folder])[0])}/{slug(s)}-{x['id'][:6]}.pdf"
            label = "Instructivo" if re.search(r"instruc", name, re.I) else "Ficha técnica"
            for i in ids:
                if nm(s) not in links[i]:
                    links[i][nm(s)] = (label, "/uploads/" + rel)
                    files[x["id"]] = rel
        elif ext in (".jpg", ".png", ".webp"):
            for i in cat.lookup(name_keys("/" + s, folders=False), bs, 4):
                if cat.nimg[i] == 0:
                    photos.setdefault(i, x["id"] + ext)
    return {"links": {i: list(d.values()) for i, d in links.items()}, "files": files, "photos": photos}


def self_test():
    assert lev("5662-I") == ["05662" + "00I"] and lev("CR15-GY") == ["0CR15" + "0GY"] and lev("ABC") == []
    assert stem("/x/Product Spec or Info Sheet - T5633-W_Esp.pdf") == "T5633-W"
    assert stem("/x/WD7222.pdf (1).pdf") == "WD7222" and stem("/x/FICHA-TECNICA-TLT51640.pdf") == "TLT51640"
    cat = Catalog([("a", "Leviton", "05662-00I", 0, 0), ("b", "Varta", "2020", 0, 0), ("c", "Leviton", "05662-00W", 0, 0),
                   ("d", "Leviton", "05663-00I", 0, 0)])
    tree = [{"id": "f1", "path": F + "LEVITON/Product Spec or Info Sheet - 5662-I.pdf"},
            {"id": "f2", "path": F + "LEVITON/Sheet - REV MAR 2020.pdf"},
            {"id": "f3", "path": F + "LEVITON/Sheet - REV MAR 2020 (1).pdf"},
            {"id": "f4", "path": F + "LEVITON/PK-93480-10-02-0J.pdf"},
            {"id": "f5", "path": F + "LEVITON/Receptaculos/05662-00I.jpg"}]
    plan = match(tree, cat, [])
    assert set(plan["links"]) == {"a"}, plan  # f2/f3: «2020» no toca Varta; f4 fuera
    assert plan["photos"] == {"a": "f5.jpg"}
    print("self-test ok")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tree"), ap.add_argument("--models"), ap.add_argument("--out")
    ap.add_argument("--text-dir", action="append", default=[])
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args()
    if a.self_test:
        return self_test()
    cat = Catalog(l.rstrip("\n").split("\t")[:5] for l in open(a.models))
    plan = match(json.load(open(a.tree)), cat, a.text_dir)
    json.dump(plan, open(a.out, "w"), ensure_ascii=False)
    print(f"productos con ficha {len(plan['links'])}, PDFs {len(plan['files'])}, fotos {len(plan['photos'])}")


if __name__ == "__main__":
    main()
