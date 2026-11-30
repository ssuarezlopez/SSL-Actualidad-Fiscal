"""Genera una biblioteca HTML autónoma a partir del registro tributario."""
from datetime import date
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "datos" / "SSL_Biblioteca_Tributaria.json"
FIELDS = {
    "articulos": "Normativa aplicable",
    "regulacion_anterior": "Antes",
    "regulacion_nueva": "Cambio",
    "criterio": "Criterio",
    "alcance": "Alcance",
    "afectados": "A quién afecta",
    "excepciones": "Requisitos y límites",
    "ejemplo": "Ejemplo",
    "riesgos": "Riesgos",
    "actuaciones": "Actuación del despacho",
    "plazos": "Fechas clave",
    "comunicacion_cliente": "Comunicación para clientes",
    "vigencia": "Estado",
}


def official_link(label, url):
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise ValueError(f"La fuente requiere una URL HTTPS: {url}")
    return f'<a href="{escape(url)}">{escape(label)}</a>'


def display_date(value):
    return date.fromisoformat(value).strftime("%d/%m/%Y")


def territory_options(territories, keys):
    return "".join(f'<option value="{escape(key)}">{escape(territories[key])}</option>' for key in keys)


def render_isd(territories):
    template = (ROOT / "scripts" / "isd.html").read_text(encoding="utf-8")
    simulators = (
        ("Sucesiones", "herencia", 'id="usufruct"',
         "En el supuesto ordinario entre residentes, selecciona la comunidad de residencia habitual del causante. El artículo 28 de la Ley 22/2009 toma como referencia los cinco años anteriores al devengo."),
        ("Donaciones", "donacion", "",
         "En el supuesto ordinario entre residentes, selecciona la comunidad donde radica el inmueble donado. Para el dinero y los demás bienes muebles, selecciona la de residencia habitual del donatario conforme al artículo 28 de la Ley 22/2009."),
    )
    return "\n".join(template.replace("{{seccionisd}}", title.lower())
                     .replace("{{tituloisd}}", title)
                     .replace("{{operacionisd}}", operation)
                     .replace("{{anclausufructo}}", anchor)
                     .replace("{{conexionisd}}", connection)
                     .replace("{{territoriosisd}}", territories)
                     for title, operation, anchor, connection in simulators)


def render_record(record):
    reference = record["referencia"]
    dates = [
        f'Publicado el {display_date(record["fecha_publicacion"])}',
        f'Verificado el {display_date(record["fecha_verificacion"])}',
    ]
    if record.get("fecha_aplicacion"):
        dates.append(f'Aplicable desde el {display_date(record["fecha_aplicacion"])}')
    details = "".join(
        f"<dt>{label}</dt><dd>{escape(record[field])}</dd>"
        for field, label in FIELDS.items() if record.get(field)
    )
    links = [official_link(reference, record["fuente_url"])]
    links.extend(official_link(source["nombre"], source["url"])
                 for source in record.get("fuentes_adicionales", []))
    return f"""
    <article id="{escape(record['id'])}" data-impuesto="{escape(record['impuesto'])}">
      <p class="category">{escape(record['tipo'])} · {escape(record['materia'])}</p>
      <h2>{escape(record['titulo'])}</h2>
      <p class="metadata">{" · ".join(dates)}</p>
      <dl>{details}</dl>
      <p class="sources">{" · ".join(links)}</p>
    </article>"""


def build():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    records = sorted(data["registros"], key=lambda row: row["fecha_publicacion"], reverse=True)
    ids = [record["id"] for record in records]
    if len(ids) != len(set(ids)) or any(not re.fullmatch(r"[a-zA-Z0-9_-]+", key) for key in ids):
        raise ValueError("Los identificadores de las fichas deben ser únicos y aptos para enlaces.")
    taxes = sorted({record["impuesto"] for record in records})
    options = "".join(f"<option>{escape(tax)}</option>" for tax in taxes)
    pending = "".join(
        f'<li>{escape(", ".join(item["fuentes"]))} · {escape(item["periodo"])}. '
        f'{escape(item["estado"])}</li>'
        for item in data.get("pendientes", [])
    )
    catalog = json.loads((ROOT / "datos" / "catalogo_boe.json").read_text(encoding="utf-8"))
    tpo = json.loads((ROOT / "datos" / "tpo_vivienda.json").read_text(encoding="utf-8"))
    irpf = json.loads((ROOT / "datos" / "irpf_general.json").read_text(encoding="utf-8"))
    isd = {
        territory: json.loads((ROOT / "datos" / f"isd_{territory}.json").read_text(encoding="utf-8"))
        for territory in ("estatal", "madrid", "andalucia", "galicia")
    }
    isd = {"canarias": isd["estatal"], "madrid": isd["madrid"], "andalucia": isd["andalucia"],
           "castilla-y-leon": isd["estatal"], "galicia": {**isd["galicia"], "tarifa": isd["estatal"]["tarifa"]}}
    territories = tpo["territorios"]
    catalog_links = "\n".join(
        f'<li>{official_link(item["nombre"], item["url"])}<p>{escape(item["uso"])}</p></li>'
        for item in catalog
    )
    first_date = min(rule["desde"] for rule in tpo["reglas"])
    last_date = max(rule["hasta"] for rule in tpo["reglas"])
    editions = []
    for path in sorted((ROOT / "docs" / "informes").glob("*.html"), reverse=True):
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", path.stem):
            label = display_date(path.stem)
            editions.append(f'<li><a href="informes/{path.name}">Actualidad Fiscal · {label}</a></li>')
    archive = '<ul>' + "".join(editions) + '</ul>' if editions else '<p>Ediciones pendientes de publicación.</p>'
    replacements = {
        "{{informes}}": archive,
        "{{codigos}}": catalog_links,
        "{{territorios}}": territory_options(territories, territories),
        "{{operacionestpo}}": territory_options({key: item["label"] for key, item in tpo["otras_operaciones"].items()}, tpo["otras_operaciones"]),
        "{{territoriosirpf}}": territory_options(territories, irpf["autonomicas"]),
        "{{simuladoresisd}}": render_isd(territory_options(territories, isd)),
        "{{tpoinicio}}": first_date,
        "{{tpofin}}": last_date,
        "{{tpodatos}}": json.dumps(tpo, ensure_ascii=False).replace("<", r"\u003c"),
        "{{isddatos}}": json.dumps(isd, ensure_ascii=False),
        "{{irpfdatos}}": json.dumps(irpf, ensure_ascii=False).replace("<", r"\u003c"),
        "{{otrossimuladores}}": (ROOT / "scripts" / "irpf_isd.js").read_text(encoding="utf-8"),
        "{{tposcript}}": (ROOT / "scripts" / "tpo.js").read_text(encoding="utf-8"),
        "{{actualizado}}": display_date(data["actualizado"]),
        "{{impuestos}}": options,
        "{{fichas}}": "".join(map(render_record, records)),
        "{{pendientes}}": pending,
    }
    page = (ROOT / "scripts" / "biblioteca.html").read_text(encoding="utf-8")
    page = re.sub(r"\{\{[a-z]+\}\}", lambda match: replacements[match[0]], page)
    (ROOT / "docs" / "index.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build()
