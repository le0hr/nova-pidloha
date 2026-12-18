"""Storefront category structure built on top of workbook classes."""

from app.models.catalog import Catalog, Product, Source
from app.strapi.mapping import category_path, category_slug, desired_records, import_filters, stable_id


def product(external_id: str, category: str, sheet: str = "Двері", **fields) -> Product:
    return Product(
        external_id=external_id,
        name=f"P{external_id}",
        category=category,
        source=Source(sheet=sheet, row=2),
        **fields,
    )


def test_door_subclass_becomes_filter() -> None:
    cases = {
        "Каркасно-щитові": "Каркасно-щитові",
        # Synonyms from different suppliers give one filter value.
        "Збірні": "Збірні",
        "Збірної конструкції": "Збірні",
        "Розсувні, збірні": "Збірні",
        "Двостороннє полотно": "Збірні",
        "Прихований монтаж, внутрішнє відкривання": "Приховані",
        "Дверний блок прихованого монтажу, зовнішнє відкривання": "Приховані",
    }
    for subclass, value in cases.items():
        door = product("1", "Міжкімнатні", attributes={"підклас": subclass})
        assert category_path(door) == ["Двері", "Міжкімнатні"], subclass
        assert import_filters(door) == {"Конструкція": value}, subclass
    # City Line rows have no subclass; their doors are frame-and-panel.
    assert import_filters(product("1", "Міжкімнатні", brand="City Line")) == {"Конструкція": "Збірні"}
    # Unknown subclass or brand: no value.
    assert import_filters(product("1", "Міжкімнатні", attributes={"підклас": "Нове"})) == {}
    assert import_filters(product("1", "Накладки на вхідні двері", attributes={"підклас": "Збірні"})) == {}


def test_entrance_doors_and_vinyl_go_to_short_categories() -> None:
    flat = product("1", "Вхідні/Квартирні")
    assert category_path(flat) == ["Двері", "Вхідні"]
    assert import_filters(flat) == {"Тип дверей": "Квартирні"}
    assert category_path(product("3", "Вхідні двері/Вуличні")) == ["Двері", "Вхідні"]
    vinyl = product("2", "Вінілова підлога/Замкова SPC", sheet="Підлога")
    assert category_path(vinyl) == ["Підлога", "Вінілова підлога"]
    assert import_filters(vinyl) == {"Тип вінілу": "Замкова SPC"}

    records = desired_records(Catalog(products=[flat, vinyl]), {})
    # The entrance category is the same CMS record as before the subcategories were merged.
    key = stable_id("categories", "Двері", "Вхідні")
    assert records["categories"][key]["slug"] == "dveri-vhidni"
    assert records["categories"][key]["parent"] == {"$entity": "categories", "$id": stable_id("categories", "Двері")}
    assert {c["name"] for c in records["categories"].values()} == {"Двері", "Вхідні", "Підлога", "Вінілова підлога"}
    slugs = {g["slug"] for g in records["filter-groups"].values()} | {v["slug"] for v in records["filter-codes"].values()}
    assert slugs == {"typ-dverei", "typ-dverei-kvartyrni", "typ-vinilu", "typ-vinilu-zamkova-spc"}
    value = records["filter-codes"][stable_id("filter-codes", "Тип вінілу", "Замкова SPC")]
    assert records["products"]["2"]["filter_values"] == [{"$entity": "filter-codes", "$id": value["external_id"]}]


def test_class_alias_and_hidden_services() -> None:
    assert category_path(product("1", "Профіль", sheet="Фурнітура")) == [
        "Фурнітура",
        "З’єднувальний профіль",
    ]
    for hidden in ("Послуга", "Акційний комплект", "Наповнення", "Випрямляч"):
        assert category_path(product("1", hidden, sheet="Фурнітура")) is None


def test_records_reuse_existing_category_ids_and_hide_services() -> None:
    catalog = Catalog(
        products=[
            product("door", "Міжкімнатні", attributes={"підклас": "Каркасно-щитові"}),
            product("service", "Послуга", sheet="Фурнітура"),
        ]
    )
    records = desired_records(catalog, {})
    leaf = stable_id("categories", "Двері", "Міжкімнатні")
    # Same external_id/slug as the category in the CMS, so imports reuse it.
    assert records["categories"][leaf]["slug"] == category_slug("Міжкімнатні", "Двері") == "dveri-mizhkimnatni"
    assert records["products"]["door"]["category"] == {"$entity": "categories", "$id": leaf}
    assert records["products"]["door"]["active"] is True
    assert records["products"]["service"]["category"] is None
    assert records["products"]["service"]["active"] is False
    assert not any(c["name"] == "Послуга" for c in records["categories"].values())
