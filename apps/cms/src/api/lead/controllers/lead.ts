import { CheckoutError, ensure, equal } from '../../../checkout/domain';
import { submitLead } from '../../../leads';

/** Called only by the site's /api/lead route, which holds the shared secret (CHECKOUT_API_SECRET). */
export default {
  async submit(ctx: any) {
    ctx.set('Cache-Control', 'no-store');
    try {
      const key = process.env.CHECKOUT_API_SECRET || '';
      ensure(key.length >= 32 && equal(ctx.get('x-checkout-key'), key), 'Доступ заборонено', 403);
      ctx.body = await submitLead(strapi, ctx.request.body);
    } catch (error) {
      if (error instanceof CheckoutError) { ctx.status = error.status; ctx.body = {error: error.message}; }
      else { strapi.log.error('Lead submit failed', error); ctx.status = 500; ctx.body = {error: 'Не вдалося надіслати заявку. Зателефонуйте нам, будь ласка.'}; }
    }
  },
};
