/**
 * Popularity: the default order of the catalog, higher first. Every product, and every floor variation (the catalog shows
 * each floor colour as its own card), starts with a random 1–1000, so brands and collections are mixed. Managers change it
 * by hand: more than 1000 is above everything else.
 */
const PRODUCT = 'api::product.product';
const VARIATION = 'api::product-variation.product-variation';
const MAX = 1000;
const ACTIONS = ['create', 'update', 'clone', 'publish'];

/** Rows without a number: the one of their other version (draft / published), else a random one. */
async function fill(strapi: any, uid: string, where: any) {
  const query = strapi.db.query(uid);
  const rows = await query.findMany({ select: ['id', 'documentId'], where: { $and: [where, { popularity: { $null: true } }, ...(uid === VARIATION ? [{ kind: 'floor' }] : [])] } });
  for (const documentId of new Set<string>(rows.map((row: any) => row.documentId))) {
    const other = await query.findOne({ select: ['popularity'], where: { documentId, popularity: { $notNull: true } } });
    // Plain write: the draft does not become "modified".
    await query.updateMany({ where: { documentId, popularity: { $null: true } }, data: { popularity: other?.popularity ?? 1 + Math.floor(Math.random() * MAX) } });
  }
}

export function registerPopularity(strapi: any) {
  strapi.documents.use(async (context: any, next: () => Promise<any>) => {
    const result = await next();
    const documentId = result?.documentId ?? context.params?.documentId;
    if ([PRODUCT, VARIATION].includes(context.uid) && ACTIONS.includes(context.action) && documentId) await fill(strapi, context.uid, { documentId });
    return result;
  });
}

/** Records made before the field existed. */
export async function seedPopularity(strapi: any) {
  for (const uid of [PRODUCT, VARIATION]) await fill(strapi, uid, {});
}
