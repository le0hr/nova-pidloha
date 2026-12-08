"""Adapter for cms/src/api schemas (Strapi 5).

Symbolic references keep the whole plan reviewable before new documentIds exist.
Only this module knows how domain attributes become CMS relations or components.
"""

import hashlib
import json
import re
from typing import Any

from app.models.catalog import Catalog, Product
from app.models.import_plan import MediaAsset
from app.parser.headers import normalize
from app.strapi.columns import classify, marks

ORDER = (
    "media",
    "categories",
    "brands",
    "decors",
    "decor-colors",
    "decor-glasses",
    "constructions",
    "edges",
    "opening-sides",
    "filter-groups",
    "filter-codes",
    "architrave-types",
    "badges",
    "products",
    "product-variations",
)
# Target collection and cardinality of importer-owned relation fields.
RELATIONS: dict[str, dict[str, tuple[str, bool]]] = {
    "categories": {"parent": ("categories", False)},
    "decor-colors": {"decor": ("decors", False)},
    "filter-groups": {"categories": ("categories", True)},
    "filter-codes": {"filter_group": ("filter-groups", False)},
    "products": {
        "category": ("categories", False),
        "brand": ("brands", False),
        "filter_values": ("filter-codes", True),
        "addons": ("architrave-types", True),
        "badges": ("badges", True),
        "image": ("media", False),
    },
    "product-variations": {
        "products": ("products", True),
        "decor": ("decors", False),
        "decor_color": ("decor-colors", False),
        "decor_glass": ("decor-glasses", False),
        "construction": ("constructions", False),
        "edge": ("edges", False),
        "opening_side": ("opening-sides", False),
        "addons": ("architrave-types", True),
        "filter_values": ("filter-codes", True),
        "image": ("media", False),
    },
}


def stable_id(kind: str, *parts: str) -> str:
    material = json.dumps([normalize(p) for p in parts], ensure_ascii=False)
    return kind + "-" + hashlib.sha256(material.encode()).hexdigest()[:24]


def reference(entity: str, external_id: str) -> dict[str, str]:
    return {"$entity": entity, "$id": external_id}


def slug(entity: str, external_id: str) -> str:
    readable = re.sub("[^a-z0-9-]+", "-", external_id.casefold()).strip("-")
    return f"{entity}-{readable or stable_id(entity, external_id)}"


# Preserve the storefront's established category URLs.
CATEGORY_SLUGS = {
    "міжкімнатні": "mizhkimnatni",
    "міжкімнатні двері": "mizhkimnatni",
    "двері міжкімнатні": "mizhkimnatni",
    "вхідні": "vhidni",
    "вхідні двері": "vhidni",
    "двері вхідні": "vhidni",
    "підлога": "pidloha",
    "фурнітура": "furnitura",
}
TRANSLITERATION = dict(
    zip(
        "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя",
        [
            "a",
            "b",
            "v",
            "h",
            "g",
            "d",
            "e",
            "ye",
            "zh",
            "z",
            "y",
            "i",
            "yi",
            "y",
            "k",
            "l",
            "m",
            "n",
            "o",
            "p",
            "r",
            "s",
            "t",
            "u",
            "f",
            "kh",
            "ts",
            "ch",
            "sh",
            "shch",
            "",
            "yu",
            "ya",
        ],
    )
)


# Storefront structure on top of the supplier workbook classes.
# Few categories, the details are filters: every interior door is in Двері/Міжкімнатні, every vinyl floor in
# Підлога/Вінілова підлога, entrance doors are in Двері/Квартирні and Двері/Вуличні.
# Door subclass ("підклас") -> value of the filter «Конструкція».
DOOR_CONSTRUCTIONS = {
    "збірні": "Збірні",
    "збірної конструкції": "Збірні",
    "розсувні, збірні": "Збірні",
    "двостороннє полотно": "Збірні",
    "каркасно-щитові": "Каркасно-щитові",
    "соснові": "Соснові",
}
DOOR_CLASSES = {"міжкімнатні", "міжкімнатні двері", "двері міжкімнатні"}
# Brands whose workbook rows have no subclass; City Line doors are all frame-and-panel (збірні).
DOOR_BRAND_CONSTRUCTIONS = {"city line": "Збірні"}
VINYL_CLASS = "вінілова підлога"
ENTRANCE_CLASSES = {"вхідні", "вхідні двері", "двері вхідні"}
# Entrance categories used to be under Двері/Вхідні: their IDs and URLs keep that scope, so they stay the same records.
CATEGORY_SCOPES = {
    ("двері", "квартирні"): ("Двері", "Вхідні"),
    ("двері", "вуличні"): ("Двері", "Вхідні"),
}
# Filters the importer sets itself: name -> (slug, category the group belongs to).
IMPORT_FILTERS = {
    "Конструкція": ("konstruktsiia", ("Двері", "Міжкімнатні")),
    "Тип вінілу": ("typ-vinilu", ("Підлога", "Вінілова підлога")),
}
# Workbook classes merged into an existing class.
CLASS_ALIASES = {"профіль": "З’єднувальний профіль"}
# Services and door options are not storefront goods: imported inactive and without a category.
HIDDEN_CLASSES = {"послуга", "акційний комплект", "наповнення", "випрямляч"}


def door_construction(product: Product) -> str | None:
    subclass = normalize(product.attributes.get("підклас"))
    if "прихован" in subclass:
        return "Приховані"
    if subclass:
        return DOOR_CONSTRUCTIONS.get(subclass)
    return DOOR_BRAND_CONSTRUCTIONS.get(normalize(product.brand))


def workbook_path(product: Product) -> list[str] | None:
    """Class names as the workbook gives them, or None for hidden service/option classes."""
    path = product.category or product.source.sheet
    if normalize(path.split("/")[0]) != normalize(product.source.sheet):
        path = product.source.sheet + "/" + path
    parts = [part.strip() for part in path.split("/") if part.strip()]
    if not parts or normalize(parts[-1]) in HIDDEN_CLASSES:
        return None
    parts[-1] = CLASS_ALIASES.get(normalize(parts[-1]), parts[-1])
    return parts


def category_path(product: Product) -> list[str] | None:
    """Storefront category names from root to leaf, or None for hidden service/option classes."""
    parts = workbook_path(product)
    if parts is None or len(parts) < 3:
        return parts
    middle = normalize(parts[1])
    if middle in DOOR_CLASSES or middle == VINYL_CLASS:
        return parts[:2]
    if middle in ENTRANCE_CLASSES:
        return [parts[0], *parts[2:]]
    return parts


def import_filters(product: Product) -> dict[str, str]:
    """Filter values known from the workbook class, e.g. {"Конструкція": "Збірні"}."""
    parts = workbook_path(product) or []
    middle = normalize(parts[1]) if len(parts) > 1 else ""
    if middle in DOOR_CLASSES:
        value = parts[2] if len(parts) > 2 else door_construction(product)
        return {"Конструкція": value} if value else {}
    if middle == VINYL_CLASS and len(parts) > 2:
        return {"Тип вінілу": parts[2]}
    return {}


def category_slug(name: str, *scope: str) -> str:
    def readable(value: str) -> str:
        value = normalize(value)
        if value in CATEGORY_SLUGS:
            return CATEGORY_SLUGS[value]
        value = "".join(TRANSLITERATION.get(c, c) for c in value if c not in "'’ʼ")
        return re.sub("[^a-z0-9]+", "-", value).strip("-")

    # Include parent names so equally named subclasses have distinct URLs.
    result = "-".join(filter(None, (readable(p) for p in (*scope, name))))
    if not result:
        raise ValueError(f"Category {name!r} needs a readable name for its URL.")
    return result


def filter_slug(name: str, *scope: str) -> str:
    """Keep Cyrillic names readable; scope values by their filter group."""
    parts = []
    for part in (*scope, name):
        value = normalize(part)
        value = "".join(c for c in value if c not in "'’ʼ")
        readable = re.sub(r"[\W_]+", "-", value).strip("-")
        if not readable and value:
            readable = stable_id("symbol", value)
        parts.append(readable)
    result = "-".join(filter(None, parts))
    if not result:
        raise ValueError(f"Filter {name!r} needs a readable name for its URL.")
    return result


def desired_records(
    catalog: Catalog, assets: dict[str, MediaAsset]
) -> dict[str, dict[str, dict[str, Any]]]:
    records: dict[str, dict[str, dict[str, Any]]] = {entity: {} for entity in ORDER}

    def named(entity: str, name: str, *scope: str, **fields: Any) -> dict[str, str]:
        key = stable_id(entity, *scope, name)
        data = {"external_id": key, "name": name, **fields}
        if entity in {"categories", "brands", "filter-groups", "filter-codes"}:
            data["slug"] = fields.get("slug") or (
                category_slug(name, *scope)
                if entity == "categories"
                else filter_slug(name, *scope)
                if entity in {"filter-groups", "filter-codes"}
                else slug(entity, key)
            )
        records[entity].setdefault(key, data)
        return reference(entity, key)

    def image_ref(name: str | None) -> dict[str, str] | None:
        if name is None:
            return None
        if name.startswith("/uploads/"):
            records["media"].setdefault(name, {"url": name})
            return reference("media", name)
        asset = assets[name]
        records["media"][asset.sha256] = {"name": asset.name, "sha256": asset.sha256}
        return reference("media", asset.sha256)

    categories: dict[str, dict[str, str]] = {}
    for p in sorted(catalog.products, key=lambda p: p.external_id):
        parts = category_path(p)
        if parts is None:
            continue
        parent = None
        for index, part in enumerate(parts):
            scope = CATEGORY_SCOPES.get(tuple(normalize(p) for p in parts[: index + 1]), parts[:index])
            parent = named("categories", part, *scope, parent=parent)
        if parent is not None:
            categories[p.external_id] = parent

    product_filters: dict[str, list[dict[str, str]]] = {p.external_id: [] for p in catalog.products}
    variation_filters: dict[str, list[dict[str, str]]] = {
        v.external_id: [] for v in catalog.variations
    }
    variations = {v.external_id: v for v in catalog.variations}
    for f in catalog.filters:
        pid = (
            f.target_external_id
            if f.target_type == "product"
            else variations[f.target_external_id].product_external_id
        )
        group = named("filter-groups", f.name, type="select", categories=[])
        group_data = records["filter-groups"][group["$id"]]
        category_ref = categories.get(pid)  # hidden service classes have no category
        if category_ref is not None and category_ref not in group_data["categories"]:
            group_data["categories"].append(category_ref)
        value = named("filter-codes", f.value, f.name, filter_group=group)
        if value not in product_filters[pid]:
            product_filters[pid].append(value)
        if f.target_type == "variation":
            variation_filters[f.target_external_id].append(value)

    for p in catalog.products:
        for name, text in import_filters(p).items():
            group_slug, scope = IMPORT_FILTERS[name]
            owner = reference("categories", stable_id("categories", *scope))
            group = named("filter-groups", name, slug=group_slug, type="select", categories=[owner])
            value_slug = group_slug + "-" + category_slug(text)
            value = named("filter-codes", text, name, slug=value_slug, filter_group=group)
            if value not in product_filters[p.external_id]:
                product_filters[p.external_id].append(value)

    def addon_ref(brand: str | None, a: Any) -> dict[str, str]:
        """One record per brand + group + name: the name already holds size, finish and colour, and one moulding
        item is shared by every door of the brand (before, each variation got its own copy). A different price
        under the same name keeps its own record instead of silently changing what the other doors cost."""
        data = {
            "name": a.name,
            "group": a.group,
            "price": str(a.price) if a.price is not None else None,
            "additionalCost": str(a.price_delta) if a.price_delta is not None else None,
        }
        key = stable_id("addon", brand or "", a.group or "", a.name)
        existing = records["architrave-types"].get(key)
        if existing is not None and (existing["price"], existing["additionalCost"]) != (
            data["price"],
            data["additionalCost"],
        ):
            key = stable_id(
                "addon", brand or "", a.group or "", a.name, data["price"] or "", data["additionalCost"] or ""
            )
        records["architrave-types"].setdefault(key, {"external_id": key, **data})
        return reference("architrave-types", key)

    brand_of = {p.external_id: p.brand for p in catalog.products}
    product_of = {p.external_id: p for p in catalog.products}
    extras: dict[str, list[dict[str, str]]] = {}
    for p in sorted(catalog.products, key=lambda p: p.external_id):
        extras[p.external_id] = []
        for a in p.addons:
            ref = addon_ref(p.brand, a)
            if ref not in extras[p.external_id]:
                extras[p.external_id].append(ref)
        prices = [v.price for v in p.variations if v.active]
        price = p.price if p.price is not None else min(prices) if prices else None
        records["products"][p.external_id] = {
            "external_id": p.external_id,
            "name": p.name,
            "slug": slug("product", p.external_id),
            "description": p.description,
            "shortDescription": p.short_description,
            "price": str(price) if price is not None else None,
            "category": categories.get(p.external_id),
            "brand": named("brands", p.brand) if p.brand else None,
            "active": p.external_id in categories
            and p.active
            and (not p.variations or any(v.active for v in p.variations)),
            "characteristics": product_characteristics(p),
            "addons": extras[p.external_id],
            "filter_values": product_filters[p.external_id],
        }
        # Price-list marks become badges (CMS «Значок», matched by name; colours are set in the CMS).
        # Only added: the diff keeps every badge the product already has, so hand-added ones stay.
        marked = [name for name, mark in (("Новинка", "новинка"), ("Акція", "акці"), ("Розпродаж", "розпродаж"))
                  if mark in marks(p.attributes)]
        if marked:
            records["products"][p.external_id]["badges"] = [named("badges", name) for name in marked]
        # Combined tables attach the photo to variations; preserve a hand-managed product image.
        if p.image:
            records["products"][p.external_id]["image"] = image_ref(p.image)

    for v in sorted(catalog.variations, key=lambda v: v.external_id):
        variation_extras = list(extras[v.product_external_id])
        for a in v.addons:
            ref = addon_ref(brand_of.get(v.product_external_id), a)
            if ref not in variation_extras:
                variation_extras.append(ref)
        fields = classify(v)[0]
        if fields["availability"] is None and "під замовлення" in marks(product_of[v.product_external_id].attributes):
            fields["availability"] = "on_order"
        for field, entity in (("construction", "constructions"), ("edge", "edges"), ("opening_side", "opening-sides")):
            fields[field] = named(entity, fields[field]) if fields[field] else None
        labels = {
            normalize(a.display_name): v.attributes.get(a.key) for a in v.attribute_definitions
        }

        decor = attribute(v.external_id, labels, "тип покриття", "декор", "decor")
        color = attribute(v.external_id, labels, "покриття", "колір", "color")
        glass = attribute(v.external_id, labels, "скло", "glass")
        decor_ref = named("decors", decor) if decor else None
        records["product-variations"][v.external_id] = {
            "external_id": v.external_id,
            "slug": slug("variation", v.external_id),
            "products": [reference("products", v.product_external_id)],
            "price": str(v.price),
            "active": v.active,
            "sku": v.sku,
            "note": v.note,
            "supplier_code": v.supplier_code,
            **fields,
            "decor": decor_ref,
            "decor_color": named("decor-colors", color, decor or "", decor=decor_ref)
            if color
            else None,
            "decor_glass": named("decor-glasses", glass) if glass else None,
            "addons": variation_extras,
            "filter_values": variation_filters[v.external_id],
        }
        if v.image:
            records["product-variations"][v.external_id]["image"] = image_ref(v.image)
    return records


def product_characteristics(product: Product) -> list[dict[str, Any]]:
    """Workbook characteristics; a door's «підклас» becomes «Конструкція» unless the workbook already has one."""
    result = [c.model_dump(mode="json") for c in product.characteristics]
    subclass = str(product.attributes.get("підклас") or "").strip()
    parts = [normalize(part) for part in category_path(product) or []]
    door = bool(parts) and (parts[0] == "двері" or any(part in DOOR_CLASSES for part in parts))
    if subclass and door and not any(c["name"].casefold().startswith("конструкц") for c in result):
        result.append({"name": "Конструкція", "value": subclass, "unit": None})
    return sorted(result, key=lambda c: c["name"])


def resolve(value: Any, identifiers: dict[tuple[str, str], str], *, pending: bool = False) -> Any:
    if isinstance(value, dict):
        if set(value) == {"$entity", "$id"}:
            key = (value["$entity"], value["$id"])
            if pending:
                return identifiers.get(key, f"pending:{key}")
            return identifiers[key]
        return {key: resolve(item, identifiers, pending=pending) for key, item in value.items()}
    if isinstance(value, list):
        return [resolve(item, identifiers, pending=pending) for item in value]
    return value


def relation_id(value: Any, media: bool = False) -> str | None:
    if value is None:
        return None
    if not isinstance(value, dict) or value.get("id" if media else "documentId") is None:
        raise ValueError(
            "A populated Strapi relation is missing its ID. Check token read permissions."
        )
    return str(value["id" if media else "documentId"])


def project_remote(entity: str, data: dict[str, Any], fields: dict[str, Any]) -> dict[str, Any]:
    result = {key: data.get(key) for key in fields}
    for key, (target, many) in RELATIONS.get(entity, {}).items():
        if key not in fields:
            continue
        if key not in data:
            raise ValueError(
                f"{entity}.{key} missing from populated response; check permissions/schema."
            )
        value = data[key]
        if many:
            if not isinstance(value, list):
                raise ValueError(f"{entity}.{key} must be a populated array.")
            result[key] = sorted(relation_id(item, target == "media") for item in value)
        else:
            result[key] = relation_id(value, target == "media")
    if "options" in result:
        result["options"] = [
            {"name": o.get("name"), "value": o.get("value"), "changesLook": bool(o.get("changesLook"))}
            for o in data.get("options") or []
        ]
    if result.get("packArea") is not None:
        result["packArea"] = float(result["packArea"])
    if "characteristics" in result:
        result["characteristics"] = [
            {k: c.get(k) for k in ("name", "value", "unit")}
            for c in data.get("characteristics") or []
        ]
    return result


def attribute(external_id: str, labels: dict[str, Any], *names: str) -> str | None:
    values = {str(labels[n]) for n in names if labels.get(n) is not None}
    if len(values) > 1:
        raise ValueError(f"Variation {external_id}: conflicting CMS aliases {names}.")
    return next(iter(values), None)
