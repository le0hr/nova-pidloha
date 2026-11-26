"""Convert the My Room carpet price list (.docx, prices in EUR per m²) into an importer workbook (sheet "Підлога").

Product = model (Sunset, Gloria…), variation = colour × width group: the 3 m roll is priced apart from 2/4/5 m, so a
colour gets one variation per price, each with its roll widths; the site picks the variation by the chosen width.
Price per m² of a cut («Відріз (Є, м2)»): EUR × 52 + 35% + 50, rounded to whole hryvnias, never below the supplier's
minimum recommended price. Every product is inactive until it has photos.

Usage: .venv/bin/python scripts/convert_carpet_myroom.py PRICE.docx OUT.xlsx REPORT.json
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

import openpyxl

RATE, MARKUP, ADD = 52, 1.35, 50
CATEGORY = "Ковролін"
# factory column -> (name in product titles, brand in the CMS dictionary)
FACTORIES = {
    "AW": ("AW", "Associated Weavers Europe N.V."), "Condor": ("Condor", "Condor Carpets"), "Timzo": ("Timzo", "TIMZO"),
    "Balta": ("Balta", "BALTA"), "Ideal": ("Ideal", "BIG Ideal"), "Real": ("Real", "Beaulieu Real"), "Vebe": ("Vebe", "Vebe"),
}
# supplier typos: a Cyrillic «а» in Maybach, «Imagianation» for Ideal Imagination
NAMES = {"Maybаch": "Maybach", "Imagianation": "Imagination"}
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def stable(*parts: object) -> str:
    return hashlib.sha256("|".join(str(p) for p in parts).encode()).hexdigest()[:10]


def num(value: str) -> float:
    return float(value.replace("\xa0", "").replace(" ", "").replace(",", "."))


def rows(path: Path) -> list[list[str]]:
    body = ET.fromstring(zipfile.ZipFile(path).read("word/document.xml")).find(f"{W}body")
    out = []
    for tr in body.iter(f"{W}tr"):
        out.append([" ".join("".join(t.text or "" for t in tc.iter(f"{W}t")).split()) for tc in tr.findall(f"{W}tc")])
    return out


def main() -> None:
    src, out, report = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    table = rows(src)
    header = table[0]
    assert header[:8] == ["Назва", "Колір", "Код", "Ширина", "Фабрика", "Рулон", "Відріз",
                          "Мінімальна рекомендована ціна (грн)"], header
    items = []
    for cells in table[1:]:
        if not cells[0] or not re.match(r"^\d", cells[6] or ""):
            continue  # the units row «(Є, м2)»
        model = NAMES.get(cells[0], cells[0])
        short, brand = FACTORIES[cells[4]]
        widths = sorted(num(w) for w in re.findall(r"\d+(?:[.,]\d+)?", cells[3]))
        formula = round(num(cells[6]) * RATE * MARKUP + ADD)
        minimum = num(cells[7])
        items.append({"model": model, "product": f"Ковролін {short} {model}", "brand": brand, "colour": f"{model} {cells[1]}",
                      "code": cells[2], "widths": ", ".join(f"{w:g}" for w in widths), "eur": num(cells[6]),
                      "price": max(formula, round(minimum)), "formula": formula, "minimum": minimum})
    products: dict[str, list] = defaultdict(list)
    for i in items:
        products[i["product"]].append(i)

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Підлога"
    ws.append(["ID товару", "Назва", "Клас", "Бренд", "ID Варіації", "Тип покриття", "Покриття", "Ширина рулону",
               "Ціна", "Активний", "код постачальника"])
    for product, group in products.items():
        pid = "cm-" + stable(CATEGORY, product)
        for n, i in enumerate(group):
            first = n == 0
            ws.append([pid, product if first else None, CATEGORY if first else None, i["brand"] if first else None,
                       "cmv-" + stable(pid, i["colour"], i["widths"]), CATEGORY, i["colour"], i["widths"], i["price"], "ні",
                       i["code"]])
    for cell in ws[1]:
        cell.font = openpyxl.styles.Font(bold=True)
    wb.save(out)
    Path(report).write_text(json.dumps(items, ensure_ascii=False, indent=1))
    below = [i for i in items if i["formula"] < i["minimum"]]
    print(f"products {len(products)}, variations {len(items)}, colours {len({i['colour'] for i in items})}, "
          f"raised to the minimum price {len(below)}")


if __name__ == "__main__":
    main()
