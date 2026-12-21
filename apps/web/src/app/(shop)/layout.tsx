import Header from "@/components/layout/shop/Header";
import Footer from "@/components/layout/shop/Footer";
import CartDrawerWrapper from "@/components/cart/DrawerWrapper";
import { getCategories } from "@/lib/services/category.service";
import { CheckoutAvailabilityProvider } from "@/components/checkout/CheckoutAvailability";
import { checkoutEnabled, getLeadActions, getLeadOffer, getSiteContacts } from "@/lib/site-contacts";
import LeadDialog from "@/components/lead/LeadDialog";
import LeadOffer from "@/components/lead/LeadOffer";
import { getLegalLinks, getSeller } from "@/lib/services/legal.service";

// Catalog data is fetched at runtime; image builds do not need a live CMS.
export const dynamic = "force-dynamic";

export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The menu needs no category texts (they are long SEO copy): keep them out of every page's client payload.
  const [all, contacts, offer, actions, seller, legal] = await Promise.all([getCategories(), getSiteContacts(), getLeadOffer(), getLeadActions(), getSeller(), getLegalLinks()]);
  const categories = all.map(category => ({ ...category, description: undefined }));
  const widgetContacts = { phone: contacts.phone, viber: contacts.viber, telegram: contacts.telegram };
  return (
    <CheckoutAvailabilityProvider value={{ enabled: checkoutEnabled(), phone: contacts.phone }}>
      <div className="min-h-screen bg-[#fdfdfd]">
        <Header categories={categories} actions={actions} contacts={widgetContacts} />
        <main className="min-h-[70vh]">{children}</main>
        <Footer contacts={contacts} seller={seller} legal={legal} />
        <CartDrawerWrapper />
        <LeadDialog />
        <LeadOffer offer={offer} contacts={widgetContacts} />
      </div>
    </CheckoutAvailabilityProvider>
  );
}
