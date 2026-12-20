import ShopLayout from "../(shop)/layout";

/**
 * The shop's header and footer, without the shop's loading skeleton: legal pages answer at the site root, so a wrong
 * address must get a real 404 status, and a streamed skeleton goes out with 200 before the page knows it is missing.
 */
export const dynamic = "force-dynamic";
export default ShopLayout;
