#!/usr/bin/env python3
"""Trae las notas nuevas de las fuentes de Nenúfar.

Lee feeds/fuentes.json, descarga cada RSS o Atom, se queda con las notas
de las últimas horas que todavía no se vieron, intenta bajar el texto
completo de cada una y escribe data/crudo.json. No traduce ni resume:
eso lo hace la tarea programada de Claude (ver feeds/TAREA.md).

Uso:
  python3 feeds/traer.py                 # corrida normal
  python3 feeds/traer.py --horas 48      # ventana de tiempo
  python3 feeds/traer.py --archivo x.xml --tema ia --fuente Prueba   # probar con un archivo local

Solo usa la biblioteca estándar de Python.
"""
import argparse
import hashlib
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / "feeds" / "fuentes.json"
CRUDO = RAIZ / "data" / "crudo.json"
VISTAS = RAIZ / "data" / "vistas.json"
REPORTE = RAIZ / "data" / "reporte-fuentes.json"
AGENTE = "Mozilla/5.0 (compatible; NenufarLector/0.1; uso personal)"
NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "media": "http://search.yahoo.com/mrss/",
    "content": "http://purl.org/rss/1.0/modules/content/",
    "dc": "http://purl.org/dc/elements/1.1/",
}


def bajar(url, limite=3_000_000):
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "*/*"})
    with urllib.request.urlopen(pedido, timeout=20) as r:
        return r.read(limite)


def limpiar(texto):
    texto = re.sub(r"<[^>]+>", " ", texto or "")
    return re.sub(r"\s+", " ", html.unescape(texto)).strip()


def fecha(valor):
    if not valor:
        return None
    valor = valor.strip()
    try:
        d = parsedate_to_datetime(valor)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(valor.replace("Z", "+00:00"))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def texto_de(nodo, *rutas):
    for ruta in rutas:
        hallado = nodo.find(ruta, NS)
        if hallado is not None and (hallado.text or "").strip():
            return hallado.text.strip()
    return ""


def imagen_de(nodo, cuerpo):
    for ruta in ("media:content", "media:thumbnail", "enclosure"):
        for el in nodo.findall(ruta, NS):
            url = el.get("url", "")
            tipo = el.get("type", "image")
            if url and ("image" in tipo or ruta != "enclosure"):
                return url
    m = re.search(r'<img[^>]+src="([^"]+)"', cuerpo or "")
    return m.group(1) if m else ""


def leer_feed(datos):
    raiz = ET.fromstring(datos)
    notas = []
    if raiz.tag.endswith("feed"):  # Atom
        for e in raiz.findall("atom:entry", NS):
            enlace = ""
            for l in e.findall("atom:link", NS):
                if l.get("rel", "alternate") == "alternate":
                    enlace = l.get("href", "")
                    break
            cuerpo = texto_de(e, "atom:content", "atom:summary")
            notas.append({
                "titulo": limpiar(texto_de(e, "atom:title")),
                "url": enlace,
                "descripcion": limpiar(cuerpo)[:1200],
                "publicada": fecha(texto_de(e, "atom:published", "atom:updated")),
                "imagen": imagen_de(e, cuerpo),
            })
    else:  # RSS 2.0
        for i in raiz.iter("item"):
            cuerpo = texto_de(i, "content:encoded", "description")
            notas.append({
                "titulo": limpiar(texto_de(i, "title")),
                "url": texto_de(i, "link"),
                "descripcion": limpiar(cuerpo)[:1200],
                "publicada": fecha(texto_de(i, "pubDate", "dc:date")),
                "imagen": imagen_de(i, cuerpo),
            })
    return [n for n in notas if n["titulo"] and n["url"]]


class Parrafos(HTMLParser):
    """Junta los párrafos de una página y su imagen principal (og:image)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parrafos, self.actual, self.dentro, self.saltar = [], [], False, 0
        self.og_imagen = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and a.get("property") == "og:image":
            self.og_imagen = a.get("content", "")
        if tag in ("script", "style", "nav", "footer", "aside", "form"):
            self.saltar += 1
        if tag == "p" and not self.saltar:
            self.dentro, self.actual = True, []

    def handle_endtag(self, tag):
        if tag in ("script", "style", "nav", "footer", "aside", "form") and self.saltar:
            self.saltar -= 1
        if tag == "p" and self.dentro:
            t = re.sub(r"\s+", " ", "".join(self.actual)).strip()
            if len(t) > 60:
                self.parrafos.append(t)
            self.dentro = False

    def handle_data(self, data):
        if self.dentro and not self.saltar:
            self.actual.append(data)


# Párrafos que no son parte de la nota: suscripciones, avisos legales, cookies, logins.
RUIDO = re.compile(
    r"newsletter|sign up|sign in|subscribe|suscr[ií]b|terms of (use|service)|privacy policy|"
    r"pol[ií]tica de (cookies|privacidad)|usamos cookies|we use cookies|\blog ?in\b|inicio de sesi[oó]n|contraseña|"
    r"by providing your information|by submitting your information|no results found|"
    r"become a (subscribing )?member|^related stories|direcci[oó]n (de )?correo|nuestros socios|tratamiento de datos|"
    r"plan con anuncios|\.\.\.\s*$|…\s*$|^en (xataka|espinof|genbeta)\s*\|",
    re.IGNORECASE,
)


def texto_completo(url):
    try:
        p = Parrafos()
        p.feed(bajar(url).decode("utf-8", "replace"))
    except Exception:
        return [], ""
    vistos, parrafos = set(), []
    for t in p.parrafos:
        t = re.split(r"\s*Related Stories\b", t)[0].strip()
        if len(t) < 60 or t in vistos or RUIDO.search(t):
            continue
        vistos.add(t)
        parrafos.append(t)
    parrafos = parrafos[:60]
    # Menos de 3 párrafos suele ser un muro de pago o una página que no es la nota.
    return (parrafos if len(parrafos) >= 3 else []), p.og_imagen


def id_de(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def cargar(ruta, vacio):
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return vacio


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--horas", type=int, default=36)
    ap.add_argument("--max-por-fuente", type=int, default=2)
    ap.add_argument("--sin-texto", action="store_true", help="no bajar el texto completo")
    ap.add_argument("--archivo", help="probar con un RSS local en vez de la lista de fuentes")
    ap.add_argument("--tema", default="ia")
    ap.add_argument("--fuente", default="Prueba")
    ap.add_argument("--idioma", default="en")
    args = ap.parse_args()

    if args.archivo:
        fuentes = [(args.tema, {"nombre": args.fuente, "idioma": args.idioma, "rss": args.archivo})]
    else:
        temas = cargar(FUENTES, {"temas": []})["temas"]
        fuentes = [(t["id"], f) for t in temas for f in t["fuentes"] if f.get("activo", True)]

    vistas = set(cargar(VISTAS, []))
    desde = datetime.now(timezone.utc) - timedelta(hours=args.horas)
    salida, reporte = [], {}

    for tema, f in fuentes:
        try:
            datos = Path(f["rss"]).read_bytes() if args.archivo else bajar(f["rss"])
            notas = leer_feed(datos)
            reporte[f["nombre"]] = {"ok": True, "notas_en_feed": len(notas)}
        except Exception as e:
            reporte[f["nombre"]] = {"ok": False, "error": f"{type(e).__name__}: {e}"[:200]}
            print(f"  ✗ {f['nombre']}: {reporte[f['nombre']]['error']}", file=sys.stderr)
            continue
        nuevas = [n for n in notas if id_de(n["url"]) not in vistas
                  and (n["publicada"] is None or n["publicada"] >= desde)]
        nuevas.sort(key=lambda n: n["publicada"] or desde, reverse=True)
        for n in nuevas[: args.max_por_fuente]:
            texto, og = ([], "") if (args.sin_texto or args.archivo) else texto_completo(n["url"])
            salida.append({
                "id": id_de(n["url"]),
                "tema": tema,
                "fuente": f["nombre"],
                "idioma_original": f.get("idioma", "en"),
                "url": n["url"],
                "titulo": n["titulo"],
                "descripcion": n["descripcion"],
                "texto": texto,
                "imagen": n["imagen"] or og,
                "publicada": (n["publicada"] or datetime.now(timezone.utc)).isoformat(),
            })
        reporte[f["nombre"]]["nuevas"] = min(len(nuevas), args.max_por_fuente)
        print(f"  ✓ {f['nombre']}: {reporte[f['nombre']]['nuevas']} nuevas", file=sys.stderr)

    CRUDO.parent.mkdir(exist_ok=True)
    CRUDO.write_text(json.dumps({"generado": datetime.now(timezone.utc).isoformat(), "notas": salida},
                                ensure_ascii=False, indent=2), encoding="utf-8")
    REPORTE.write_text(json.dumps(reporte, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(salida)} notas nuevas en {CRUDO.relative_to(RAIZ)}", file=sys.stderr)


if __name__ == "__main__":
    main()
