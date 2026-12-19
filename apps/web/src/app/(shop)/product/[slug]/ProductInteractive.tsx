"use client";

import { useMemo, useState } from "react";
import { SIDES, addonGroup, addonQuantityKind, selectedAddons, validAddonChoice } from "@/lib/catalog/addons";
import AccessoriesSection from "@/components/product/AccesoriesSelector";
import AddToCartButton from "@/components/product/AddToCartButton";
import LeadButton from "@/components/lead/LeadButton";
import LineIcon from "@/components/LineIcon";
import ProductGallery from "@/components/product/ProductGallery";
import VariationSelector from "@/components/product/DoorVariationSelector";
import type { VariationState } from "@/types/product";
import TableVariationSelector from "@/components/product/TableVariationSelector";
import { extraFields, attributeValue, visibleExtraFields, galleryLooks, lookImage, sameDecor } from "@/lib/catalog/variations";
import FloorConfigurator from "@/components/product/FloorConfigurator";
import type { ProductVariation } from "@/types/product";
import { ProductReturnData } from "@/types/product";
import type { ProductConfig } from "@/lib/catalog/item-link";
import { boardSize, packArea } from "@/lib/catalog/floor";
import { maxLength, rollWidths, snapLength } from "@/lib/catalog/roll";
import { allowedValues, nearestStandard, sizeKeys, sizeOf, sizePercent, sizedPrice, snapSize, standardFromCharacteristics,
  standardSizes, variationForSize, type Size } from "@/lib/catalog/sizing";

const NO_ACCENT = "Без скла";

const variationKey = (variation: Pick<VariationState, "decor" | "decor_color" | "decor_glass">) =>
  JSON.stringify([variation.decor, variation.decor_color, variation.decor_glass]);

const toState = (variation: ProductVariation, previous?: VariationState): VariationState => ({
  decor: variation.decor?.name ?? "",
  decor_color: variation.decor_color?.name ?? "",
  decor_glass: variation.decor_glass?.name ?? NO_ACCENT,
  sizeMode: previous?.sizeMode ?? "standard",
  width: previous?.width ?? 750,
  height: previous?.height ?? 2050,
  image: variation?.image ?? null,
});

function buildOptions(variations: ProductVariation[], selection: VariationState) {
  const decor = new Set<string>();
  const colors = new Set<string>();
  const glasses = new Set<string>();

  variations.forEach((variation) => {
    const decorName = variation.decor?.name ?? "";
    const colorName = variation.decor_color?.name ?? "";
    const accentName = variation.decor_glass?.name?.trim() ?? "";
    if (decorName) decor.add(decorName);
    if (decorName === selection.decor && colorName) colors.add(colorName);
    if (decorName === selection.decor && colorName === selection.decor_color && accentName) glasses.add(accentName);
  });

  const sort = (values: Set<string>) => Array.from(values).sort((a, b) => a.localeCompare(b, "uk"));
  return { decor: sort(decor), decor_color: sort(colors), decor_glass: sort(glasses) };
}

/** Sizes of interior doors sold in the shop; others are made to order through a manager. */
const INTERIOR_SIZES = { width: [600, 700, 800, 900], height: [2000] };

export default function DynamicField({ product, config }: { product: ProductReturnData;
  /** Configuration from a cart link. */
  config?: ProductConfig }) {
  const variations = product.variations;
  // A variation that is gone from the catalog opens the page with the defaults.
  const [linked] = useState(() => variations.find((variation) => variation.slug === config?.variation));
  const [linkedAddons] = useState(() => !linked ? [] : [...(linked.addons ?? []), ...(product.addons ?? [])].flatMap((addon) => {
    const entry = config!.addons.find((item) => item.id === addon.id);
    return entry ? [{ addon, choice: validAddonChoice(addon, entry.choice) }] : [];
  }));
  const [addonSelection, setAddonSelection] = useState<Record<string, string>>(() =>
    Object.fromEntries(linkedAddons.map(({ addon }) => [addonGroup(addon), addon.id])));
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>(() =>
    // Casing: one side is chosen from the start.
    Object.fromEntries([
      ...[...(product.addons ?? []), ...variations.flatMap((variation) => variation.addons ?? [])]
        .filter((addon) => addonQuantityKind(addon) === "sides").map((addon) => [addonGroup(addon), SIDES[0]] as const),
      ...linkedAddons.map(({ addon, choice }) => [addonGroup(addon), choice] as const),
    ]));
  const category = product.category?.slug ?? "";

  const isFloor = category === "pidloha" || category.startsWith("pidloha-");
  const isMizhkimnatni = !isFloor;
  // Hardware (locks, handles, hinges) uses the same template with colour only: no size step.
  const isHardware = category === "furnitura" || category.startsWith("furnitura-");

  // Doors with sized variations (width/height in the supplier file): standard sizes are variations.
  const keys = useMemo(() => sizeKeys(variations), [variations]);
  const hasSizes = Boolean(keys.width || keys.height);
  const withSize = (state: VariationState, variation: ProductVariation): VariationState => {
    if (!hasSizes || state.sizeMode === "custom") return state;
    const size = sizeOf(variation);
    return { ...state, width: size.width ?? state.width, height: size.height ?? state.height };
  };

  // Doors priced the same in every size: standard sizes from the characteristics.
  const isDoor = !isFloor && !isHardware;
  const isInterior = category === "dveri-mizhkimnatni" || category.startsWith("dveri-mizhkimnatni-");
  const fallbackStandard = useMemo(() => standardFromCharacteristics(product.characteristics), [product.characteristics]);
  const [selection, setSelection] = useState<VariationState>(() => {
    const start = linked ?? variations[0];
    const state = toState(start);
    const widths = fallbackStandard.width;
    const initial = hasSizes ? withSize(state, start)
      : { ...state, width: widths.includes(800) ? 800 : widths[0], height: fallbackStandard.height[0] };
    if (!linked) return initial;
    const width = config?.width ?? initial.width, height = config?.height ?? initial.height;
    return { ...initial, width, height,
      sizeMode: hasSizes && (width !== initial.width || height !== initial.height) ? "custom" : initial.sizeMode };
  });
  const [selectedSlug, setSelectedSlug] = useState((linked ?? variations[0]).slug);
  const picked = variations.find((variation) => variation.slug === selectedSlug) ?? variations[0];
  // Linoleum / carpet: a cut from a roll. A colour may have one variation per price of a width (carpet: 3 m costs more
  // than 2/4/5 m), so the widths of all its variations are offered and the chosen width picks the variation.
  const [rollCut, setRollCut] = useState(() => ({ width: linked && config?.cut?.width || 0, length: linked && config?.cut?.length || 3 }));
  const rollRows = variations.filter((row) => sameDecor(row, picked) && rollWidths(row).length);
  const widths = [...new Set(rollRows.flatMap((row) => rollWidths(row)))].sort((a, b) => a - b);
  const cutWidth = widths.includes(rollCut.width) ? rollCut.width : widths.find((width) => width >= 3) ?? widths[widths.length - 1] ?? 0;
  const selectedVariation = rollRows.find((row) => rollWidths(row).includes(cutWidth)) ?? picked;
  // Variation add-ons (doors: per colour; Classen floors: the skirting made for this decor) plus the product's own.
  const addons = useMemo(() => {
    const seen = new Set<string>();
    return [...(selectedVariation.addons ?? []), ...(product.addons ?? [])].filter((addon) => !seen.has(addon.id) && seen.add(addon.id));
  }, [selectedVariation.addons, product.addons]);
  const chosenAddons = selectedAddons(addons, addonSelection, addonQuantities);
  // One gallery photo per look; another edge/size/side keeps the photo of the same colour.
  const gallery = galleryLooks(variations, selectedVariation);
  const options = useMemo(() => buildOptions(variations, selection), [variations, selection]);
  // Swatch photo of every colour of the chosen decor.
  const swatches = useMemo(() => Object.fromEntries(variations
    .filter((variation) => (variation.decor?.name ?? "") === selection.decor && variation.decor_color?.image)
    .map((variation) => [variation.decor_color!.name, variation.decor_color!.image!])), [variations, selection.decor]);
  const productName = product.name;
  const additionalCount = visibleExtraFields(variations, selectedVariation).length;
  const hasExtraAttributes = additionalCount > 0;
  const baseCount = Object.values(options).filter((values) => values.length > 0).length;
  // Lowest price per colour of the current decor (sizes and glass vary the price on their own).
  const colorPrices = new Map<string, number>();
  for (const row of variations) {
    if ((row.decor?.name ?? "") !== selection.decor) continue;
    const color = row.decor_color?.name ?? "";
    colorPrices.set(color, Math.min(colorPrices.get(color) ?? Infinity, Number(row.price)));
  }
  const colorNote = new Set(colorPrices.values()).size > 1 ? undefined : "(не впливає на ціну)";

  // Another variation keeps the chosen add-ons it also offers; the rest are cleared.
  const keepAddons = (variation: ProductVariation) => {
    const offered = new Set([...(variation.addons ?? []), ...(product.addons ?? [])].map((addon) => addon.id));
    setAddonSelection((current) => Object.fromEntries(Object.entries(current).filter(([, id]) => offered.has(id))));
  };

  const selectVariation = (variation: ProductVariation) => {
    if (variation.slug !== selectedSlug) keepAddons(variation);
    setSelectedSlug(variation.slug);
    setSelection((current) => withSize(toState(variation, current), variation));
  };

  const updateSelection = (partial: Partial<VariationState>) => {
    const requested = { ...selection, ...partial };
    const exact = variations.filter((row) => variationKey(toState(row)) === variationKey(requested));
    const candidates = exact.length ? exact : variations.filter((row) => {
      const state = toState(row);
      return state.decor === requested.decor &&
        (Object.hasOwn(partial, "decor") || state.decor_color === requested.decor_color);
    });
    // Keep side, size and other choices when the decor/colour/glass changes, if such a row exists.
    const sameExtras = (row: ProductVariation) => extraFields(variations).every((field) =>
      attributeValue(row, field.key) === attributeValue(selectedVariation, field.key));
    const next = candidates.find((row) => row.slug === selectedSlug) ??
      candidates.find((row) => sameExtras(row) && row.width === selectedVariation.width && row.height === selectedVariation.height) ??
      candidates.find(sameExtras) ??
      candidates[0] ?? selectedVariation;
    if (next.slug !== selectedSlug) keepAddons(next);
    setSelectedSlug(next.slug);
    setSelection(withSize(toState(next, requested), next));
  };

  // Size: only buttons; any other size goes through a manager (no typed sizes, no non-standard surcharge).
  const standard = hasSizes ? standardSizes(variations, selectedVariation) : null;
  const own = {
    width: standard ? (keys.width ? standard.widths : []) : fallbackStandard.width,
    height: standard ? (keys.height ? standard.heights : []) : fallbackStandard.height,
  };
  // Interior doors: always 600–900 × 2000 (of those a sized model really has); entrance doors keep their own sizes.
  const pick = (dimension: keyof typeof INTERIOR_SIZES) => {
    if (!isInterior) return own[dimension];
    const shared = INTERIOR_SIZES[dimension].filter((value) => !keys[dimension] || own[dimension].includes(value));
    return shared.length ? shared : own[dimension];
  };
  const standards = { width: pick("width"), height: pick("height") };
  const rules = { width: [], height: [] };
  const allowed = { width: allowedValues(standards.width, rules.width), height: allowedValues(standards.height, rules.height) };
  // Another decor may allow fewer sizes: the chosen size is always shown and priced rounded to what is allowed now.
  const chosenSize: Size = { width: snapSize(selection.width, allowed.width), height: snapSize(selection.height, allowed.height) };
  const percent = (standards.width.length ? sizePercent(chosenSize.width, standards.width, rules.width) : 0) +
    (standards.height.length ? sizePercent(chosenSize.height, standards.height, rules.height) : 0);
  const isCustomSize = percent > 0 || (["width", "height"] as const).some((dimension) =>
    standards[dimension].length > 0 && !standards[dimension].includes(chosenSize[dimension]));
  const pricedVariation = percent ? { ...selectedVariation, price: sizedPrice(selectedVariation.price, 1 + percent / 100) } : selectedVariation;
  const pickSize = (next: Partial<Size>) => {
    const wanted = { ...chosenSize, ...next };
    let custom = isCustomSize;
    if (hasSizes) {
      // The price is that of the nearest standard size.
      const base = { width: keys.width ? nearestStandard(wanted.width, standards.width) : undefined,
        height: keys.height ? nearestStandard(wanted.height, standards.height) : undefined };
      const row = variationForSize(variations, selectedVariation, base);
      const rowSize = sizeOf(row);
      custom = (rowSize.width !== undefined && rowSize.width !== wanted.width) || (rowSize.height !== undefined && rowSize.height !== wanted.height);
      if (row.slug !== selectedSlug) keepAddons(row);
      setSelectedSlug(row.slug);
    }
    setSelection((current) => ({ ...current, ...wanted, sizeMode: custom ? "custom" : "standard" }));
  };
  const sizes = isDoor && (standards.width.length || standards.height.length) ? {
    widths: standards.width,
    heights: standards.height,
    value: chosenSize,
    rules,
    allowed,
    percent,
    custom: isCustomSize,
    notes: product.sizeNotes.filter((note) => chosenSize[note.dimension] === note.value).map((note) => note.text),
    onPick: pickSize,
    productName,
  } : undefined;
  // Cart: the chosen size when both are known (sized variations keep their own width/height otherwise).
  const cartSize = sizes && standards.width.length && standards.height.length ? { ...chosenSize, custom: isCustomSize, percent } : undefined;

  // Floor: quantity in m², sold by whole packs (pack area comes from the variation data).
  const floorPackArea = packArea(selectedVariation);
  const PACK_AREA = floorPackArea ?? 1;
  // Whole packs, so switching colour (another pack area) keeps the count; starts at the minimum order.
  const [floorPacks, setFloorPacks] = useState(linked && config?.packs || 1);
  const floorQtyM2 = floorPacks * PACK_AREA;
  const [floorUnit, setFloorUnit] = useState<"m2" | "pack">("m2");
  const STOCK_M2 = 0;
  const PRICE_PER_M2 = selectedVariation.price;
  const packsApprox = floorPacks;
  const packPrice = Math.round(PRICE_PER_M2 * PACK_AREA * 100) / 100;
  const totalPrice = Math.round(packsApprox * packPrice);
  // Another colour keeps the cut when it has that width.
  const rollMax = maxLength(selectedVariation);
  const cut = widths.length ? { width: cutWidth, length: snapLength(rollCut.length, rollMax) } : undefined;

  return (
    <div className="product-detail-layout grid grid-cols-1 gap-8 lg:grid-cols-2 md:gap-10 lg:gap-12 items-start">
      <div className="product-detail-media min-w-0 w-full animate-slide-left" style={{ animationDelay: "0.18s" }}>
        <ProductGallery
          edgeBadge={undefined}
          variations={gallery.items}
          activeIndex={gallery.activeIndex}
          onSelectVariation={(item) => selectVariation(gallery.select(item))}
        />
        {selectedVariation.note && (
          <p className="mt-3 flex items-start gap-2 text-fs13 leading-snug text-[#666]">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-[2px] size-[14px] shrink-0 fill-none stroke-[#9e9e9e]" strokeWidth="1.5"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.8v.1" strokeLinecap="round" /></svg>
            {selectedVariation.note}
          </p>
        )}
      </div>

      {/* Configurator */}
      <div className="min-w-0 w-full flex flex-col animate-slide-right" style={{ animationDelay: "0.20s" }}>
        {isMizhkimnatni && (
          <div className="flex flex-col gap-6">
            <VariationSelector value={selection} onChange={updateSelection} options={options} swatches={swatches}
              additionalCount={additionalCount} sizes={sizes} colorNote={colorNote}
              beforeDimensions={hasExtraAttributes ? (
                <TableVariationSelector variations={variations} selected={selectedVariation} onSelect={selectVariation}
                  startStep={baseCount + 1} total={baseCount + additionalCount + (sizes ? 1 : 0)} />
              ) : null}
            />
          </div>
        )}

        {isFloor && (
          <FloorConfigurator
            variations={variations}
            value={selection}
            options={options}
            swatches={swatches}
            onChange={updateSelection}
            qtyM2={floorQtyM2}
            onQtyChange={(m2) => setFloorPacks(Math.max(1, Math.round(m2 / PACK_AREA)))}
            unit={floorUnit}
            onUnitChange={setFloorUnit}
            packArea={PACK_AREA}
            stockM2={STOCK_M2}
            pricePerM2={PRICE_PER_M2}
            byPack={floorPackArea !== null}
            boardSize={boardSize(selectedVariation)}
            roll={cut ? { widths, ...cut, max: rollMax, onChange: (next) => setRollCut({ width: next.width ?? cut.width, length: next.length !== undefined ? snapLength(next.length, rollMax) : cut.length }) } : undefined}
            totalPrice={totalPrice}
            packsApprox={packsApprox}
          />
        )}

        <div className="mt-6 md:mt-8">
          <AccessoriesSection addons={addons} selected={addonSelection} onChange={setAddonSelection}
            quantities={addonQuantities} onQuantityChange={setAddonQuantities} />
        </div>
        <div className="mt-6 md:mt-8">
          <AddToCartButton
            variation={{ ...pricedVariation, image: lookImage(variations, selectedVariation) }}
            productName={productName}
            productSlug={product.slug}
            editLine={linked ? config?.line : undefined}
            addons={chosenAddons}
            size={cartSize}
            pack={isFloor ? { area: floorPackArea, qty: cut ? 1 : packsApprox } : undefined}
            cut={cut}
          />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <LeadButton request={{ kind: "measure", source: "product", productName }}
              className="flex min-h-11 items-center justify-center gap-2 border border-[#e0e0e0] bg-white px-2 text-fs13 font-semibold text-[#1a1a1a] transition-colors hover:border-[#e53935] hover:text-[#e53935]">
              <LineIcon name="ruler" className="w-5 text-[#e53935]" />Безкоштовний замір
            </LeadButton>
            <LeadButton request={{ kind: "consultation", source: "product", productName }}
              className="flex min-h-11 items-center justify-center gap-2 border border-[#e0e0e0] bg-white px-2 text-fs13 font-semibold text-[#1a1a1a] transition-colors hover:border-[#e53935] hover:text-[#e53935]">
              <LineIcon name="phone" className="w-5 text-[#e53935]" />Консультація
            </LeadButton>
          </div>
        </div>
      </div>
    </div>
  );
}
