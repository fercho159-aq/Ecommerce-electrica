#!/usr/bin/env python3
"""Reclasifica products a la taxonomía del cliente (src/data/taxonomy.ts) y llena attrs normalizados.

Uso:
  DATABASE_URL=postgresql:///electrica_dev_b?host=/tmp python3 scripts/reclassify.py [--dry-run]
  python3 scripts/reclassify.py --self-test

Idempotente: recalcula todo desde specs + nombre + brand y solo actualiza filas que cambian.
Sin driver de Postgres instalado: lee y escribe con `psql` (JSON por stdin).
"""
import json
import os
import re
import subprocess
import sys
from collections import Counter

# ---- Taxonomía: subcategorías válidas y attrs que acepta cada una (espejo de src/data/taxonomy.ts) ----
LUZ = {"potencia", "temperatura", "control", "voltaje"}
CABLE = {"calibre", "color", "material", "presentacion"}
CANAL = {"diametro", "material"}
SUBS = {
    "iluminacion": {
        "focos": LUZ | {"casquillo", "forma"},
        "tubos-balastros-drivers": LUZ | {"tipo", "longitud", "tamano", "voltaje_salida", "uso", "ip", "tipo_perfil", "longitud_perfil", "difusor", "material_perfil"},
        "iluminacion-interior": LUZ | {"tipo_luminaria"},
        "iluminacion-exterior": LUZ | {"tipo_luminaria", "ip"},
        "industrial-comercial": LUZ | {"tipo_luminaria", "ip"},
        "emergencia-senalizacion": LUZ | {"tipo"},
    },
    "placas-apagadores-contactos": {
        "apagadores-placas-contactos": {"color", "linea", "funcion", "tipo_apagador", "tipo_contacto", "modulos", "amperaje", "modulos_placa", "material_placa", "smart"},
        "contactos-clavijas-industriales": {"color", "nema", "acople", "amperaje", "voltaje"},
    },
    "cables-conductores": {
        "cable-thw-thhw": CABLE | {"aislamiento"},
        "cable-uso-rudo": CABLE | {"polos"},
        "cable-duplex": CABLE | {"tipo"},
        "cable-desnudo": CABLE,
        "cable-multiplex": CABLE | {"configuracion"},
        "datos-telecom": CABLE | {"tipo", "categoria_red"},
        "accesorios-cable": CABLE | {"tipo"},
    },
    "canalizacion-tuberia": {
        "tuberia-conduit": CANAL | {"tipo_pared"},
        "poliductos-flexible": CANAL | {"tipo"},
        "canaletas-ductos": CANAL | {"medida", "tipo"},
        "charolas-portacables": CANAL | {"ancho", "tipo"},
        "cajas-condulets": CANAL | {"forma", "ko", "profundidad", "serie"},
        "conectores-accesorios": CANAL | {"tipo", "compatible"},
        "soporteria-fijacion": CANAL | {"tipo", "calibre_pija", "largo"},
    },
    "herramientas-varios": {  # los llena scripts/import_marcas.py; classify() conserva sus attrs
        "herramientas-manuales": {"tipo"}, "herramientas-electricas": {"tipo"}, "medicion-prueba": {"tipo"},
        "epp-seguridad": {"tipo", "talla"}, "pilas-linternas": {"tipo", "formato"}, "escaleras-peldanos": {"tipo", "peldanos"},
        "ventiladores-extractores": {"tipo"}, "timbres-alarmas": {"tipo"}, "ferreteria-varios": {"tipo"},
    },
    "control-distribucion": {
        "interruptores-centros-carga": {"voltaje", "amperaje", "polos", "circuitos", "tipo"},
        "tableros-gabinetes": {"voltaje", "espacios", "instalacion", "amperaje"},
        "bases-medidores": {"voltaje", "medidores", "amperaje"},
        "transformadores": {"voltaje", "capacidad", "tipo"},
        "proteccion-electrica": {"voltaje", "tipo"},
    },
}
SUB_TO_CAT = {s: c for c, subs in SUBS.items() for s in subs}
# Destino cuando ninguna regla aplica (se reporta como "sin clasificar").
GENERIC = {"iluminacion": "iluminacion-interior", "placas-apagadores-contactos": "apagadores-placas-contactos",
           "cables-conductores": "accesorios-cable", "canalizacion-tuberia": "conectores-accesorios",
           "control-distribucion": "interruptores-centros-carga"}
OLD_CAT = {"iluminacion": "iluminacion", "interruptores-contactos": "placas-apagadores-contactos",
           "cables-conductores": "cables-conductores", "canalizacion": "canalizacion-tuberia",
           "tableros-proteccion": "control-distribucion", "herramientas": "cables-conductores"}
# Subcategorías de la demo vieja (36 inactivos) → nuevas.
OLD_SUB = {
    "thw": "cable-thw-thhw", "thhw": "cable-thw-thhw", "tf": "cable-thw-thhw", "uso-rudo": "cable-uso-rudo",
    "multiconductor": "cable-uso-rudo", "cobre-desnudo": "cable-desnudo", "coaxial": "datos-telecom", "datos": "datos-telecom",
    "conduit-metalico": "tuberia-conduit", "corrugado": "poliductos-flexible", "charolas": "charolas-portacables",
    "accesorios": "conectores-accesorios", "canaletas": "canaletas-ductos", "cintas": "accesorios-cable",
    "reflectores": "iluminacion-exterior", "focos": "focos", "paneles": "industrial-comercial", "tubos": "tubos-balastros-drivers",
    "emergencia": "emergencia-senalizacion", "exterior": "iluminacion-exterior", "decorativa": "iluminacion-interior",
    "apagadores": "apagadores-placas-contactos", "contactos": "apagadores-placas-contactos", "dimmers": "apagadores-placas-contactos",
    "placas": "apagadores-placas-contactos", "sensores": "emergencia-senalizacion",
    "centros-carga": "interruptores-centros-carga", "termomagneticos": "interruptores-centros-carga",
    "diferenciales": "interruptores-centros-carga", "contactores": "interruptores-centros-carga",
    "fusibles": "interruptores-centros-carga", "supresores": "proteccion-electrica",
}


def low(s):
    return (s or "").lower()


# ---------------- Normalizadores ----------------
def num(s):
    """'8.5' / '8,5' → '8.5'; '9.0' → '9'."""
    v = float(s.replace(",", "."))
    return str(int(v)) if v == int(v) else str(v)


def norm_potencia(spec, name=""):
    if re.search(r"m[aá]x", f"{spec} {name}", re.I):
        return None  # "60 W máx." es la capacidad de un luminario sin lámpara, no su consumo
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*W\b", spec or "") or re.search(r"(\d+(?:[.,]\d+)?)\s*W\b", name or "")
    if not m or float(m.group(1).replace(",", ".")) == 0:
        return None
    return num(m.group(1)) + "W"


def kelvin_label(k):
    if k < 2500: return "2200K Ámbar"
    if k < 2850: return "2700K Cálida"
    if k < 3500: return "3000K Cálida"
    if k < 4500: return "4000K Neutra"
    if k < 5700: return "5000K Blanca"
    return "6500K Fría"


LUZ_COLOR = [("cct", "CCT seleccionable"), ("tunable", "CCT seleccionable"), ("rgb", "RGB"), ("ámbar", "2200K Ámbar"),
             ("cálida suave", "2700K Cálida"), ("suave cálida", "2700K Cálida"), ("cálida", "3000K Cálida"),
             ("neutr", "4000K Neutra"), ("blanca fría", "5000K Blanca"), ("de día", "6500K Fría"), ("fría", "6500K Fría")]


def norm_temperatura(spec, name="", luz=""):
    ks = [int(k) for k in re.findall(r"(\d{4,5})\s*K?\b", spec or "") if 1500 <= int(k) <= 10000]
    if len({kelvin_label(k) for k in ks}) > 1 or re.search(r"\bCCT\b|tunable", f"{spec} {name}", re.I):
        return "CCT seleccionable"
    if ks:
        return kelvin_label(ks[0])
    if "rgb" in low(spec):
        return "RGB"
    m = re.search(r"\b(\d{4})\s*K\b", name or "")
    if m:
        return kelvin_label(int(m.group(1)))
    if re.search(r"\bRGB\b", name or ""):
        return "RGB"
    if "/" in (luz or ""):
        return "CCT seleccionable"
    for key, label in LUZ_COLOR:
        if key in low(luz):
            return label
    return None


def norm_control(atenuable, name="", linea=""):
    if re.search(r"smart|wi-?fi|connect", f"{name} {linea}", re.I):
        return "Smart"
    a = low(atenuable)
    if a.startswith("s") or any(k in a for k in ("pwm", "0-10", "0 - 10", "triac")) or "atenuable" in low(name):
        return "Dimeable"
    if a == "no":
        return "Estándar"
    return None


def norm_voltaje(spec, name=""):
    s = spec or ""
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*V\s*(?:CD|DC|cc)", s, re.I) or (re.search(r"^\s*(\d+(?:[.,]\d+)?)\s*V\s*$", s) if re.match(r"^\s*(3|3\.\d|5|12|24|48)\s*V", s) else None)
    if m and float(m.group(1).replace(",", ".")) < 60:
        return num(m.group(1)) + "V CD"
    vs = [float(x.replace(",", ".")) for x in re.findall(r"(\d+(?:[.,]\d+)?)", s)]
    vs = [v for v in vs if v >= 90]
    if not vs:
        m = re.search(r"\b(127|220|440)\s*V", name or "")
        return f"{m.group(1)}V" if m else None
    lo, hi = min(vs), max(vs)
    if lo <= 130 and hi >= 200:
        return "Multivoltaje"
    if hi <= 140:
        return "127V"
    if hi <= 260:
        return "220V"
    return "440V"


CASQUILLO = {"GX5.3": "GU5.3 (MR16)", "GU5.3": "GU5.3 (MR16)", "MR16": "GU5.3 (MR16)"}


def norm_casquillo(spec, name=""):
    s = re.split(r"\s+x\s*\d|\s*/", (spec or "").strip(), flags=re.I)[0].strip().upper()
    if not s or "LED" in s:
        m = re.search(r"\bbase\s+(E\d{2}|GU10|GX5\.3|GU5\.3|G\d+(?:\.\d+)?|B22)\b", name or "", re.I)
        s = m.group(1).upper() if m else ""
    return CASQUILLO.get(s, s) or None


def norm_ip(*vals):
    for v in vals:
        m = re.search(r"(\d{2})", v or "")
        if m:
            return "IP" + m.group(1)
    return None


COLORES = [  # (palabra clave, valor del vocabulario)
    ("sin tecla", None), ("marfil", "Marfil/hueso"), ("hueso", "Marfil/hueso"), ("blanc", "Blanco"), ("white", "Blanco"),
    ("grafito", "Gris"), ("gris", "Gris"), ("negro", "Negro"), ("black", "Negro"), ("aluminio", "Plata/aluminio"),
    ("plata", "Plata/aluminio"), ("acero", "Plata/aluminio"), ("cromo", "Plata/aluminio"), ("satin", "Plata/aluminio"),
    ("cava", "Cava"), ("café", "Café"), ("cafe", "Café"), ("madera", "Café"), ("bronce", "Café"), ("oro", "Dorado"),
    ("dorad", "Dorado"), ("rojo", "Rojo"), ("verde", "Verde"), ("azul", "Azul"), ("amarill", "Amarillo"), ("naranja", "Naranja"),
]


def norm_color(spec):
    s = low(spec)
    for key, val in COLORES:
        if key in s:
            return val
    return None


def norm_linea(spec):
    m = re.search(r"simon\s*(25|26|82)", spec or "", re.I)
    if m:
        return f"Línea {m.group(1)}"
    for l in ("Modus Pro", "Modus", "Living Light", "Living Now", "Orión", "Alfa", "Zenit"):
        if l.lower() in low(spec):
            return l
    return None


def norm_calibre(name):
    m = re.search(r"(\d+/0|\b\d{1,2})\s*AWG", name or "", re.I) or re.search(r"\b\d\s*x\s*(\d{1,2})\b", name or "")
    return m.group(1) if m else None


def norm_diametro(name):
    m = re.search(r'(\d+\s+\d/\d|\d/\d|\d+)\s*(?:"|”|pulg)', name or "")
    return f'{m.group(1)}"' if m else None


def norm_amperaje(spec, name=""):
    m = re.search(r"(\d+)\s*A\b", spec or "") or re.search(r"(\d+)\s*A\b", name or "")
    return f"{m.group(1)}A" if m else None


# ---------------- Clasificación ----------------
def classify_lighting(p, sp, name, linea, hint_ext):
    """Devuelve (subcategoría, tipo_luminaria|tipo|None) para Tecnolite / iluminación."""
    n, l = low(name), low(linea)
    seg = [x.strip() for x in l.split("/")]
    first = seg[0] if seg else ""
    if re.search(r"\b(driver|transformador|fuente|balastro)\b", n) and "requiere driver" not in n:
        return "tubos-balastros-drivers", "Driver/fuente LED" if "balastro" not in n else "Balastro"
    if "perfil" in n:
        return "tubos-balastros-drivers", "Perfil de aluminio"
    if "tubo" in n or "tubos t" in l:
        return "tubos-balastros-drivers", "Tubo fluorescente" if "fluorescente" in n else "Tubo LED"
    if "emergencia" in l or "emergencia" in n:
        return "emergencia-senalizacion", "Lámpara de emergencia (2 cabezas)" if "2x" in n else "Lámpara de emergencia"
    if "letrero" in n or "salida" in n and "led" in n:
        return "emergencia-senalizacion", "Letrero de salida LED"
    if "sensor" in n or "alarma" in l:
        return "emergencia-senalizacion", "Sensor de movimiento"
    if "linterna" in l or "linterna" in n:
        return "emergencia-senalizacion", "Linterna"
    if "prueba de vapor" in l:
        return "industrial-comercial", "Hermética/estanca"
    if first == "industrial":
        if "poste" in l:
            return "iluminacion-exterior", "Alumbrado público"
        if "arbotante" in l:
            return "iluminacion-exterior", "Arbotante"
        return "industrial-comercial", "Highbay/campana"
    if "ufo" in n or "campana" in n or "highbay" in n:
        return "industrial-comercial", "Highbay/campana"
    if first == "oficinas":
        if "panel" in l or "gabinete" in l:
            return "industrial-comercial", "Panel de oficina"
        return "industrial-comercial", "Lineal/suspendida"
    if "panel" in n or "gabinete" in n:
        return "industrial-comercial", "Panel de oficina"
    if "suburban" in n or "vialidad" in n:
        return "iluminacion-exterior", "Alumbrado público"
    # Focos / lámparas
    if first in ("acento", "colors", "decorativo", "filamento", "luz general") or (first == "iluminación" and seg[1:2] == ["lámparas"]) \
            or re.match(r"(foco|lámpara fluorescente|lámparas? (beam|flash|peanut|globe|bulb|glare|luster|bright|colors|lhb))", n) \
            or (first == "kit") or (first == "tecnolite connect" and re.search(r"foco|lámpara\b|bulbo|a19", n)):
        return "focos", None
    exterior = first in ("arquitectónico", "solar") or hint_ext or "exterior" in n
    if exterior:
        t = ("Reflector" if re.search(r"reflector|proyector", f"{l} {n}") else
             "Manguera LED" if re.search(r"tira|manguera|stripe", f"{l} {n}") else
             "Estaca de jardín" if "estaca" in l or "estaca" in n else
             "Farol" if re.search(r"farol|poste", l) else
             "Empotrado de piso/pared" if re.search(r"empotrad|cortesía|sumergible", f"{l} {n}") else
             "Arbotante" if re.search(r"arbotante|muro|pared", f"{l} {n}") else
             "Colgante" if "suspendid" in l else
             "Plafón/sobreponer" if re.search(r"plaf|sobreponer", l) else None)
        return "iluminacion-exterior", t
    t = ("Riel/spot" if "riel" in f"{l} {n}" else
         "Tira LED" if re.search(r"tira|stripe|strip", f"{l} {n}") else
         "Lámpara de mesa/pie" if re.search(r"lectura|mesa|\bpie\b", l) else
         "Colgante" if re.search(r"suspend", f"{l} {n}") else
         "Empotrado" if "empotrad" in f"{l} {n}" else
         "Muro" if re.search(r"arbotante|muro|pared", f"{l} {n}") else
         "Plafón/sobreponer" if re.search(r"plaf|sobreponer|regleta|spot|interior", f"{l} {n}") else None)
    return "iluminacion-interior", t


def placa_attrs(sp, name, linea):
    """Atributos de placas/apagadores/contactos (Simon y smart Tecnolite)."""
    n, t, fam, l = low(name), low(sp.get("Tipo")), low(sp.get("Familia")), low(linea)
    a = {"linea": norm_linea(sp.get("Línea") or name), "color": norm_color(sp.get("Color / acabado") or sp.get("Acabado"))}
    if re.search(r"placa|tapa|tecla|chasis|marco", t) or (not t and re.match(r"(placa|tapa|tecla)", n)):
        f = "Placa"
    elif re.search(r"contacto|toma|cargador|clavija", t) or "contactos" in l or "multicontacto" in l or "power" in l:
        f = "Contacto"
    elif re.search(r"apagador|interr|dimmer|botón|conmutador|timbre|zumbador|pulsador", t) or "apagadores" in l:
        f = "Apagador"
    elif re.search(r"automatiz|kit", t) or re.search(r"confort|monitoreo|seguridad", l):
        f = "Automatización"
    elif re.match(r"(placa|tapa|tecla)", n):
        f = "Placa"
    elif re.match(r"(contacto|toma|clavija)", n):
        f = "Contacto"
    elif re.match(r"(apagador|interruptor|dimmer)", n):
        f = "Apagador"
    elif t:
        f = "Accesorio"
    else:
        f = None
    a["funcion"] = f
    if f == "Apagador":
        a["tipo_apagador"] = ("Dimmer" if re.search(r"dimmer|regulador", f"{n} {fam}") else
                              "Pulsador/timbre" if re.search(r"pulsador|timbre|zumbador", f"{n} {fam} {t}") else
                              "4 vías" if re.search(r"4\s*v[ií]as", n) else
                              "Escalera/3 vías" if re.search(r"escalera|3\s*v[ií]as|conmutad", f"{n} {l}") else "Sencillo (1 vía)")
    if f == "Contacto":
        a["tipo_contacto"] = ("Con USB" if "usb" in n else
                              "Voz y datos" if re.search(r"rj|tv|coaxial|datos|tel[eé]f|voz|informática|hdmi", f"{n} {fam}") else
                              "A prueba de agua" if re.search(r"prueba de agua|ip\d\d|intemperie", n) else
                              "Dúplex" if re.search(r"d[uú]plex|doble", n) else
                              "Con tierra física" if re.search(r"tierra|polariz", n) else "Sencillo")
    mods = sp.get("Módulos")
    m = re.match(r"^\s*(\d(?:\.5)?)\s*$", mods or "") or re.search(r"(\d(?:\.5)?)\s*m[oó]dulos?", n)
    if m:
        a["modulos_placa" if f == "Placa" else "modulos"] = m.group(1)
    if f in ("Apagador", "Contacto"):
        m = re.search(r"\b(10|15|16|20|30)\s*A\b", f"{sp.get('Intensidad máxima')} {name}")
        a["amperaje"] = f"{m.group(1)}A" if m else None
    if f == "Placa":
        mat = low(sp.get("Material") or sp.get("Material de placa"))
        a["material_placa"] = ("Aluminio" if "aluminio" in mat else "Acero inoxidable" if "acero" in mat or "inox" in mat else
                               "Plástico/nylon" if re.search(r"pl[aá]stic|policarb|nylon|termopl|urea", mat) else None)
    smart = [s for k, s in (("alexa", "Alexa"), ("google", "Google Home"), ("apple|homekit", "Apple Home")) if re.search(k, n)]
    if smart:
        a["smart"] = smart[0]
    return a


# Importados de la tabla del cliente: ya traen category/subcategory (scripts/import_articulos.py); solo se llenan attrs.
FIXED_SOURCES = {"articulos-2026-11"}


def classify(p):
    """p = fila {id, name, brand, category, subcategory, specs, attrs, source}. Devuelve (cat, sub, attrs, clasificado)."""
    sp, name, brand = p.get("specs") or {}, p.get("name") or "", p.get("brand") or ""
    n, linea, old_sub, old_cat = low(name), sp.get("Línea") or "", p.get("subcategory") or "", p.get("category") or ""
    a, ok, tipo = {}, True, None
    is_simon = brand == "Simon" or re.match(r"simon\s*(25|26|82)", linea, re.I)
    # Hogar inteligente de Tecnolite que va en pared o es domótica (cámaras, cerraduras, router)
    smart_wall = re.match(r"(energía|confort|monitoreo|seguridad / cerraduras)", low(linea)) and "tira led" not in n
    sensor = re.match(r"sensor", n)
    hint_ext = old_sub in ("iluminacion-exterior", "exterior", "reflectores")

    if p.get("source") in FIXED_SOURCES and old_sub in SUB_TO_CAT:
        sub = old_sub
        if SUB_TO_CAT[sub] == "iluminacion":
            s2, t2 = classify_lighting(p, sp, name, linea, hint_ext)
            tipo = t2 if s2 == sub else None
    elif is_simon or smart_wall or (old_cat in ("interruptores-contactos", "placas-apagadores-contactos") and not sensor):
        sub = "apagadores-placas-contactos"
    elif brand == "Tecnolite" or old_cat == "iluminacion" or sensor:
        sub, tipo = classify_lighting(p, sp, name, linea, hint_ext)
    elif old_sub in OLD_SUB:
        sub = OLD_SUB[old_sub]
    elif SUB_TO_CAT.get(old_sub):
        sub = old_sub  # ya está en la taxonomía
    else:
        sub = GENERIC.get(OLD_CAT.get(old_cat, old_cat), "iluminacion-interior")
        ok = False

    cat = SUB_TO_CAT[sub]
    if cat == "herramientas-varios" or sub == "soporteria-fijacion":  # attrs vienen del Excel/import_marcas.py; no se recalculan
        return cat, sub, {k: v for k, v in (p.get("attrs") or {}).items() if k in SUBS[cat][sub]}, ok
    if cat == "placas-apagadores-contactos":
        a = placa_attrs(sp, name, linea)
        if smart_wall:
            a["funcion"] = a.get("funcion") or "Automatización"
        m = re.search(r"\b(L\d{1,2}-\d{2}|\d-\d{2})", name)
        a["nema"] = m.group(1) if m else None
        a["acople"] = ("Media vuelta (twist-lock)" if m.group(1).startswith("L") else "Recta") if m else None
        a["amperaje"] = a.get("amperaje") or norm_amperaje("", name)
        a["voltaje"] = norm_voltaje("", name)
    if cat == "iluminacion":
        a = {
            "potencia": norm_potencia(sp.get("Potencia"), name) or norm_potencia(sp.get("Lámpara")),
            "temperatura": norm_temperatura(sp.get("Temperatura de color") or sp.get("Temp. Color"), name, sp.get("Color de luz")),
            "control": norm_control(sp.get("Atenuable"), name, linea),
            "voltaje": norm_voltaje(sp.get("Voltaje") or sp.get("Alimentación") or sp.get("ALIMENTACIÓN")) or norm_voltaje("", name),
            "tipo_luminaria": tipo, "tipo": tipo,
            "ip": norm_ip(sp.get("Grado IP"), sp.get("IP"), (re.search(r"\bIP\s?\d\d", name) or [""])[0]),
        }
        if sub == "focos":
            a["casquillo"] = norm_casquillo(sp.get("Base / rosca"), name)
            l = low(linea)
            a["forma"] = ("Reflector/PAR" if re.search(r"acento|par\s?\d|mr1|gu10|ar111|reflector", f"{l} {n}") else
                          "Vela" if "vela" in f"{l} {n}" else "Globo" if "globo" in f"{l} {n}" or "globe" in n else
                          "Espiral (CFL)" if "fluorescente" in n or "espiral" in n else
                          "A19 (bulbo estándar)" if "a19" in f"{l} {n}" or "bulb" in n else
                          "Reflector/PAR" if re.search(r"gx5\.3|gu10|gu5\.3", n) else
                          "Alta potencia" if "alta potencia" in l else "Circular" if re.search(r"circular|rectangular", l) else
                          "Decorativo" if re.search(r"decorativ|filamento|colors", l) else "Ampolleta" if "ampolleta" in l else None)
        if sub == "tubos-balastros-drivers":
            m = re.search(r"\b(T5|T8)\b", f"{linea} {name}")
            a["tamano"] = m.group(1) if m else None
            m = re.search(r"(\d{2,3})\s*cm", name)
            a["longitud"] = {"60": "2' (60cm)", "120": "4' (120cm)", "240": "8' (240cm)"}.get(m.group(1)) if m else None
            m = re.search(r"(\d+(?:\.\d+)?)\s*V", sp.get("Tensión salida") or sp.get("Voltaje de salida") or "")
            a["voltaje_salida"] = num(m.group(1)) + "V" if m else None
    # Atributos que se pueden sacar del nombre en categorías sin specs ricas
    if cat == "cables-conductores":
        a.setdefault("calibre", norm_calibre(name))
        a.setdefault("material", "Cobre" if re.search(r"cobre|thw|thhw|tf|uso rudo|awg", n) else None)
        a.setdefault("presentacion", "Rollo 100m" if re.search(r"rollo|100\s*m", n) else None)
        a["aislamiento"] = "THHW-LS" if "thhw" in n else "THW-LS" if "thw-ls" in n else "THW" if re.search(r"\bthw\b", n) else None
        m = re.search(r"\b([234])\s*x\s*\d", n)
        a["polos"] = m.group(1) if m else None
        a["tipo"] = ("UTP" if "utp" in n else "Coaxial (RG6/RG59)" if "coaxial" in n else "Cinta aislante" if "cinta" in n else
                     "Herramienta" if re.search(r"pinza|desarmador|pelacables|mult[ií]metro|detector|gu[ií]a pasa", n) else None)
        if a["tipo"] == "Herramienta" and p.get("source") not in FIXED_SOURCES:
            ok = False  # no hay subcategoría de herramientas en la taxonomía
        m = re.search(r"cat\s*(5e|6a|6)", n)
        a["categoria_red"] = f"Cat{m.group(1).upper() if m.group(1) == '6a' else m.group(1)}" if m else None
    if cat == "canalizacion-tuberia":
        a.setdefault("diametro", norm_diametro(name))
        a["material"] = "PVC" if re.search(r"pvc|plástic|poliflex|corrugado", n) else "Galvanizada" if "galvaniz" in n else None
        a["tipo"] = ("Corrugado flexible" if "corrugado" in n else "Canaleta plástica" if "canaleta" in n else
                     "Escalera" if "escalera" in n else "Curva" if "curva" in n else None)
        m = re.search(r"(\d+x\d+)\s*mm", n)
        a["medida"] = f"{m.group(1)}mm" if m else None
        m = re.search(r"(\d+)\s*cm", n)
        a["ancho"] = f"{m.group(1)}cm" if m and sub == "charolas-portacables" else None
    if cat == "control-distribucion":
        a["amperaje"] = norm_amperaje("", name)
        m = re.search(r"\b(\d)\s*P\b", name) or re.search(r"(\d+)\s*polos", n)
        a["polos" if "centro" not in n else "circuitos"] = m.group(1) if m else None
        a["voltaje"] = norm_voltaje("", name)
        a["tipo"] = ("Diferencial (GFCI)" if "gfci" in n or "diferencial" in n else "Termomagnético" if "termomagn" in n else
                     "Centro de carga" if "centro de carga" in n else "Fusible" if "fusible" in n else "Contactor" if "contactor" in n else
                     "Supresor de picos (TVSS)" if "supresor" in n else None)
    allowed = SUBS[cat][sub]
    attrs = {k: v for k, v in a.items() if v and k in allowed}
    if p.get("source") in FIXED_SOURCES:  # lo ya cargado (p. ej. del Excel por marca, import_marcas.py) manda; lo calculado solo rellena huecos
        attrs = {**attrs, **{k: v for k, v in (p.get("attrs") or {}).items() if v and k in allowed}}
    return cat, sub, attrs, ok


# ---------------- BD vía psql ----------------
def psql(db, sql, stdin=None):
    r = subprocess.run(["psql", db, "-v", "ON_ERROR_STOP=1", "-Atq", "-c" if stdin is None else "-f", sql if stdin is None else "-"],
                       input=stdin, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"psql falló: {r.stderr}")
    return r.stdout


def main(dry):
    db = os.environ.get("DATABASE_URL") or sys.exit("Falta DATABASE_URL")
    rows = json.loads(psql(db, "select coalesce(json_agg(json_build_object('id',id,'name',name,'brand',brand,'category',category,"
                               "'subcategory',subcategory,'specs',specs,'attrs',attrs,'active',active,'source',source)),'[]') from products where source is distinct from 'admin'"))
    out, counts, unclassified, changed = [], Counter(), [], 0
    for p in rows:
        cat, sub, attrs, ok = classify(p)
        counts[(cat, sub)] += 1
        if not ok:
            unclassified.append(p)
        if (cat, sub, attrs) != (p["category"], p["subcategory"], p["attrs"] or {}):
            changed += 1
            out.append({"id": p["id"], "category": cat, "subcategory": sub, "attrs": attrs})

    for (cat, sub), c in sorted(counts.items()):
        print(f"{cat:30} {sub:34} {c:5}")
    print(f"\nTotal {len(rows)} · cambian {changed} · sin clasificar {len(unclassified)} ({100 * len(unclassified) / max(len(rows), 1):.1f}%)")
    for p in unclassified[:40]:
        print(f"  sin clasificar: [{'activo' if p['active'] else 'inactivo'}] {p['brand']} · {p['name']} ({p['category']}/{p['subcategory']})")
    if dry or not out:
        return
    data = json.dumps(out, ensure_ascii=False)
    assert "$rc$" not in data
    psql(db, None, f"""update products p set category = x.category, subcategory = x.subcategory, attrs = x.attrs, updated_at = now()
from jsonb_to_recordset($rc${data}$rc$::jsonb) as x(id text, category text, subcategory text, attrs jsonb) where p.id = x.id;""")
    print(f"Actualizados {len(out)} productos.")


def self_test():
    assert norm_potencia("9 W") == "9W" and norm_potencia("", "Foco 8.5 W 3000 K") == "8.5W" and norm_potencia("0 W") is None
    assert norm_potencia("6.5-160W") == "160W" and norm_potencia("60 W máx.") is None
    assert norm_temperatura("3000 K") == "3000K Cálida" and norm_temperatura("6500 K") == "6500K Fría"
    assert norm_temperatura("3000 K / 4000 K / 6500 K") == "CCT seleccionable" and norm_temperatura("3000/4000/6500") == "CCT seleccionable"
    assert norm_temperatura("2200 K") == "2200K Ámbar" and norm_temperatura("4100 K") == "4000K Neutra" and norm_temperatura("5000 K") == "5000K Blanca"
    assert norm_temperatura("", "", "Luz de día") == "6500K Fría" and norm_temperatura("", "Foco 4000 K") == "4000K Neutra"
    assert norm_control("Sí") == "Dimeable" and norm_control("No") == "Estándar" and norm_control("No", "Foco Smart") == "Smart"
    assert norm_control("0 - 10V") == "Dimeable" and norm_control(None) is None
    assert norm_voltaje("100V~ - 240V~") == "Multivoltaje" and norm_voltaje("127 V ~") == "127V" and norm_voltaje("100 - 127 V") == "127V"
    assert norm_voltaje("24 VCD") == "24V CD" and norm_voltaje("3.7 VCD") == "3.7V CD" and norm_voltaje("", "Contactor 3P 25A 220V") == "220V"
    assert norm_casquillo("E27") == "E27" and norm_casquillo("GX5.3") == "GU5.3 (MR16)" and norm_casquillo("GU10 x 2") == "GU10"
    assert norm_casquillo("Integrado LED") is None and norm_casquillo("", "Foco LED base E27 Hidrus") == "E27"
    assert norm_ip("65") == "IP65" and norm_ip(None, "IP66") == "IP66" and norm_ip(None, None) is None
    assert norm_color("Blanco") == "Blanco" and norm_color("Grafito mate") == "Gris" and norm_color("Marfil") == "Marfil/hueso"
    assert norm_color("Aluminio") == "Plata/aluminio" and norm_color("Sin tecla / mecanismo") is None and norm_color("Blanco/Grafito") == "Blanco"
    assert norm_linea("Simon 25 Plus") == "Línea 25" and norm_linea("Simon 82") == "Línea 82"
    assert norm_calibre("Cable THW 10 AWG") == "10" and norm_calibre("Cable Uso Rudo 3x12") == "12" and norm_calibre("THW 1/0 AWG") == "1/0"
    assert norm_diametro('Tubo Conduit Galvanizado 1" (3m)') == '1"' and norm_diametro('Curva PVC 3/4"') == '3/4"'
    assert norm_amperaje("16A") == "16A" and norm_amperaje("", "Termomagnético 2P 40A") == "40A"
    c = classify({"name": "Foco LED base E27 9 W 3000 K", "brand": "Tecnolite", "category": "iluminacion", "subcategory": "focos-y-lamparas",
                  "specs": {"Línea": "Luz General / A19", "Potencia": "9 W", "Base / rosca": "E27", "Atenuable": "No"}})
    assert c[:2] == ("iluminacion", "focos") and c[2] == {"potencia": "9W", "temperatura": "3000K Cálida", "control": "Estándar",
                                                            "casquillo": "E27", "forma": "A19 (bulbo estándar)"}, c
    c = classify({"name": "Placa 2 módulos grafito Simon 25 Plus", "brand": "Simon", "category": "interruptores-contactos", "subcategory": "simon-25-plus",
                  "specs": {"Tipo": "Placa", "Línea": "Simon 25 Plus", "Módulos": "2", "Material": "Policarbonato", "Color / acabado": "Grafito mate"}})
    assert c[1] == "apagadores-placas-contactos" and c[2] == {"linea": "Línea 25", "color": "Gris", "funcion": "Placa",
                                                               "modulos_placa": "2", "material_placa": "Plástico/nylon"}, c
    c = classify({"name": "Lámpara UFO Dexor I 100 W 6500 K Negro", "brand": "Tecnolite", "category": "iluminacion", "subcategory": "iluminacion-interior",
                  "specs": {"Línea": "Industrial / Suspendidos / UFO"}})
    assert c[1] == "industrial-comercial" and c[2]["tipo_luminaria"] == "Highbay/campana"
    c = classify({"name": "Interruptor Termomagnético 2P 40A", "brand": "Schneider Electric", "category": "tableros-proteccion", "subcategory": "termomagneticos", "specs": {}})
    assert c[1] == "interruptores-centros-carga" and c[2] == {"amperaje": "40A", "polos": "2", "tipo": "Termomagnético"}, c
    c = classify({"name": "Pila Duracell aa", "brand": "Duracell", "category": "herramientas-varios", "subcategory": "pilas-linternas",
                  "specs": {}, "attrs": {"tipo": "Pila alcalina", "formato": "AA", "basura": "x"}, "source": "articulos-2026-11"})
    assert c == ("herramientas-varios", "pilas-linternas", {"tipo": "Pila alcalina", "formato": "AA"}, True), c
    c = classify({"name": "Varilla roscada 1/2", "brand": "", "category": "canalizacion-tuberia", "subcategory": "soporteria-fijacion",
                  "specs": {}, "attrs": {"tipo": "Varilla roscada", "largo": "1 m"}, "source": "articulos-2026-11"})
    assert c[1] == "soporteria-fijacion" and c[2] == {"tipo": "Varilla roscada", "largo": "1 m"}, c
    print("self-test OK")


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        main("--dry-run" in sys.argv)
