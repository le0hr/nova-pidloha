const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const path = require('node:path');
// Uses an isolated database. Never opens the developer or production database.
process.env.DATABASE_CLIENT = 'sqlite';
process.env.DATABASE_FILENAME = `.tmp/checkout-test-${randomBytes(6).toString('hex')}.db`;
process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.STRAPI_TELEMETRY_DISABLED = 'true';
// Never message the real manager chat from tests (apps/cms/.env may hold a live bot).
for (const key of ['TELEGRAM_BOT_TOKEN','TELEGRAM_CHAT_ID','TELEGRAM_MANAGER_IDS','TELEGRAM_WEBHOOK_SECRET']) process.env[key] = '';
process.env.LIQPAY_PUBLIC_KEY = 'sandbox_checkout_test';
process.env.LIQPAY_PRIVATE_KEY = 'test-private-key-not-a-real-secret';
process.env.LIQPAY_TEST_MODE = 'true';
process.env.WEB_PUBLIC_URL = 'http://localhost:3000';
process.env.PUBLIC_URL = 'http://localhost:1337';
process.env.CHECKOUT_API_SECRET = 'test-shared-secret'.repeat(3);
const {createStrapi} = require('@strapi/strapi');
const orders = require('../dist/src/checkout/orders');
const liqpay = require('../dist/src/checkout/liqpay');
const domain = require('../dist/src/checkout/domain');
const leads = require('../dist/src/leads');
async function run() {
  const app = await createStrapi({appDir: path.resolve(__dirname, '..'), distDir: path.resolve(__dirname, '../dist')}).load();
  try {
    const addon = await app.documents('api::architrave-type.architrave-type').create({data: {name:'Притворна планка', additionalCost: 100, group:'Притворна планка'}, status:'published'});
    const product = await app.documents('api::product.product').create({data: {name:'Двері', slug:'test-door', active:true}, status:'published'});
    const variation = await app.documents('api::product-variation.product-variation').create({data: {slug:'test-door-oak', price:'1000.50', active:true, products:[product.documentId], addons:[addon.documentId]}, status:'published'});
    const token = 'a'.repeat(64);
    const item = {id:'test-door-oak:box', variationSlug:variation.slug, qty:2, price:1, addons:[{id:addon.documentId, price:0}]};
    const body = {step:'cart', items:[item]};
    let saved = await orders.save(app, token, body);
    assert.equal(saved.totalMinor, 220100, 'server prices override the browser');
    assert.equal(saved.checkoutStep, 'cart');
    body.contacts = {firstName:'Іван', lastName:'Тест', phone:'+38 (067) 123-45-67', email:'test@example.com', isCompany:true, companyName:'ТОВ Тест', edrpou:'12345678'};
    body.step = 'contacts';
    saved = await orders.save(app, token, body);
    const number = saved.number;
    body.step='delivery'; body.delivery={method:'address',address:'Черкаси, вул. Тестова 1'};
    await orders.save(app, token, body);
    body.step='payment'; body.payment='card'; await orders.save(app,token,body);
    body.step='confirmation'; body.comment='Зателефонуйте'; saved=await orders.save(app,token,body);
    assert.equal(saved.number,number);
    const row = await orders.find(app,token);
    assert.equal(row.phone,'+380671234567'); assert.equal(row.edrpou,'12345678'); assert.equal(row.comment,'Зателефонуйте');
    assert.equal(row.items[0].addons[0].price,10000); assert.equal(row.history.length,6);
    await assert.rejects(orders.submit(app, token, 1), /Ціни змінилися/);
    const submitted = await orders.submit(app, token, saved.totalMinor);
    const repeated = await orders.submit(app, token, saved.totalMinor);
    assert.deepEqual(submitted.checkout, repeated.checkout, 'repeat submit uses the same authorization');
    const request=JSON.parse(Buffer.from(submitted.checkout.data,'base64').toString());
    assert.equal(request.action,'hold'); assert.equal(request.amount,'2201.00'); assert.equal(request.version,7);
    assert.equal(request.server_url,'http://localhost:1337/api/checkout/liqpay/callback');
    assert.equal('private_key' in request,false);
    await assert.rejects(orders.save(app,token,body), /вже оформлено/);
    let payload={public_key:process.env.LIQPAY_PUBLIC_KEY, order_id:request.order_id, amount:2201, currency:'UAH', status:'hold_wait', payment_id:123, transaction_id:456};
    const signed=liqpay.signed(payload,process.env.LIQPAY_PRIVATE_KEY);
    assert.deepEqual(liqpay.decode(signed),payload);
    assert.throws(()=>liqpay.decode({...signed,signature:'x'}), /підпис/);
    assert.throws(()=>liqpay.decode({...signed,data:Buffer.from('{}').toString('base64')}), /підпис/);
    await assert.rejects(orders.applyPayment(app,{...payload,amount:1}), /не збігаються/);
    await assert.rejects(orders.applyPayment(app,{...payload,currency:'USD'}), /не збігаються/);
    await assert.rejects(orders.applyPayment(app,{...payload,public_key:'another'}), /не збігаються/);
    await orders.applyPayment(app,payload); await orders.applyPayment(app,payload);
    let paidOrder=await orders.find(app,token);
    assert.equal(paidOrder.paymentStatus,'held'); assert.equal(paidOrder.orderStatus,'awaiting_confirmation');
    const eventCount=paidOrder.history.length;
    await orders.applyPayment(app,{...payload,status:'processing'});
    paidOrder=await orders.find(app,token); assert.equal(paidOrder.paymentStatus,'held'); assert.equal(paidOrder.history.length,eventCount);
    await orders.applyPayment(app,{...payload,status:'success'});
    assert.equal((await orders.find(app,token)).paymentStatus,'paid');
    await orders.applyPayment(app,{...payload,status:'reversed'});
    await orders.applyPayment(app,payload);
    assert.equal((await orders.find(app,token)).paymentStatus,'reversed');
    const other='b'.repeat(64);
    assert.equal(await orders.find(app,other),null,'another session cannot read the order');
    const manualSession=randomBytes(32).toString('hex');
    const manualDraft=await orders.save(app,manualSession,{...body,payment:'invoice'});
    const manualResult=await orders.submit(app,manualSession,manualDraft.totalMinor);
    assert.equal(manualResult.checkout,undefined); assert.equal(manualResult.order.paymentStatus,'unpaid'); assert.equal(manualResult.order.orderStatus,'awaiting_confirmation');
    const pickup={method:'pickup',pickupShop:{lat:49.438958423807314,lng:32.05061177492442}};
    const personBody={...body,contacts:{...body.contacts,isCompany:false}};
    const storeSession=randomBytes(32).toString('hex');
    await assert.rejects(orders.save(app,storeSession,{...personBody,payment:'store'}), /лише для самовивозу/);
    await orders.save(app,storeSession,{...personBody,delivery:pickup,payment:'store'});
    await orders.save(app,storeSession,{...personBody,step:'delivery',payment:undefined});
    assert.equal((await orders.find(app,storeSession)).paymentMethod,null,'pickup changed to delivery: payment in the shop is dropped');
    const storeDraft=await orders.save(app,storeSession,{...personBody,delivery:pickup,payment:'store'});
    const storeResult=await orders.submit(app,storeSession,storeDraft.totalMinor);
    assert.equal(storeResult.checkout,undefined); assert.equal(storeResult.order.paymentMethod,'store'); assert.equal(storeResult.order.orderStatus,'awaiting_confirmation');
    await assert.rejects(orders.save(app,randomBytes(32).toString('hex'),{...body,delivery:pickup,payment:'store'}), /не для юридичних/);
    const invoiceSession=randomBytes(32).toString('hex');
    await assert.rejects(orders.save(app,invoiceSession,{...personBody,payment:'invoice'}), /за рахунком/);
    await assert.rejects(orders.save(app,invoiceSession,{...body,contacts:{...body.contacts,edrpou:'123456789'}}), /код ЄДРПОУ або ФОП/);
    await orders.save(app,invoiceSession,{...body,contacts:{...body.contacts,companyName:'ФОП Тест',edrpou:'1234567890'},payment:'invoice'});
    assert.equal((await orders.find(app,invoiceSession)).edrpou,'1234567890');
    await orders.save(app,invoiceSession,{...personBody,step:'contacts',payment:undefined});
    assert.equal((await orders.find(app,invoiceSession)).paymentMethod,null,'no company details any more: the invoice is dropped');
    const refusedSession=randomBytes(32).toString('hex');
    await assert.rejects(orders.save(app,refusedSession,{...body,payment:'cod'}), /спосіб оплати/);
    await orders.save(app,refusedSession,{...body,step:'contacts',payment:undefined});
    assert.equal((await orders.find(app,refusedSession)).paymentMethod??null,null,'no payment method before the customer picks one');
    await assert.rejects(orders.save(app,other,{...body,items:[{...item,qty:-1}]}), /кількість/);
    await assert.rejects(orders.save(app,other,{...body,items:[{...item,addons:[{id:'forged'}]}]}), /Доповнення/);
    await assert.rejects(orders.save(app,other,{...body,items:[{...item,addons:[{id:addon.documentId},{id:addon.documentId}]}]}), /Доповнення/);
    const retryToken = randomBytes(32).toString('hex');
    const retryDraft = await orders.save(app,retryToken,body);
    const firstTry = await orders.submit(app,retryToken,retryDraft.totalMinor);
    const firstId=JSON.parse(Buffer.from(firstTry.checkout.data,'base64').toString()).order_id;
    const failedPayload={...payload,order_id:firstId,status:'failure'};
    await orders.applyPayment(app,failedPayload);
    const originalFetch=global.fetch;
    try {
      global.fetch=async()=>({ok:true,json:async()=>({...failedPayload,status:'processing'})});
      await assert.rejects(orders.retryPayment(app,retryToken),/підтвердити відмову/);
      global.fetch=async()=>({ok:true,json:async()=>failedPayload});
      const nextTry=await orders.retryPayment(app,retryToken);
      const nextId=JSON.parse(Buffer.from(nextTry.checkout.data,'base64').toString()).order_id;
      assert.notEqual(firstId,nextId);
      assert.equal((await orders.find(app,retryToken)).paymentStatus,'pending');
      assert.equal(await app.db.query(orders.PAYMENT).count({where:{order:(await orders.find(app,retryToken)).id}}),2);
    } finally {global.fetch=originalFetch;}
    const changedToken = randomBytes(32).toString('hex');
    const changed = await orders.save(app,changedToken,body);
    await app.documents('api::product-variation.product-variation').update({documentId:variation.documentId,data:{price:'1001.50'},status:'published'});
    await assert.rejects(orders.submit(app,changedToken,changed.totalMinor),/Ціни змінилися/);
    assert.equal((await orders.find(app,changedToken)).orderStatus,'draft');
    const shadow=app.plugin('graphql').service('extension').shadowCRUD(orders.ORDER);
    assert.equal(shadow.isEnabled(),false);
    const checkoutController=app.controller('api::order.checkout');
    const ctx={get:()=>'',set:()=>{},request:{body:{}}};
    await checkoutController.status(ctx); assert.equal(ctx.status,403);
    const otherCtx={get:name=>name==='x-checkout-key'?process.env.CHECKOUT_API_SECRET:'c'.repeat(64),set:()=>{},request:{body:{}}};
    await checkoutController.status(otherCtx); assert.equal(otherCtx.status,404);
    const noKeysToken=randomBytes(32).toString('hex');
    const noKeysDraft=await orders.save(app,noKeysToken,body);
    const key=process.env.LIQPAY_PRIVATE_KEY;
    delete process.env.LIQPAY_PRIVATE_KEY;
    try {await assert.rejects(orders.submit(app,noKeysToken,noKeysDraft.totalMinor),/тимчасово недоступна/);}
    finally {process.env.LIQPAY_PRIVATE_KEY=key;}
    assert.equal((await orders.find(app,noKeysToken)).orderStatus,'draft');
    const emptied=await orders.save(app,noKeysToken,{...body,step:'cart',items:[]});
    assert.equal(emptied.totalMinor,0);assert.deepEqual(emptied.items,[]);
    await assert.rejects(orders.submit(app,noKeysToken,0),/Кошик порожній/);
    const config=await app.plugin('content-manager').service('content-types').findConfiguration(app.contentTypes[orders.ORDER]);
    assert.equal(config.settings.mainField,'number'); assert.equal(config.metadatas.paymentStatus.edit.editable,false);
    assert.equal(config.metadatas.managerNotes.edit.editable,true);
    const payment = await app.db.query(orders.PAYMENT).findOne({where:{providerOrderId:request.order_id}});
    assert.ok(payment.heldAt && payment.holdReviewAt); assert.equal(payment.events.length,3);
    assert.equal(domain.paymentState('sandbox',true),'test'); assert.equal(domain.paymentState('sandbox',false),'pending');

    // --- kind: product from its root category, variation from its product -----------------------------------------
    const cat = async (slug, parent, kind) => (await app.documents('api::category.category').create({data:{name:slug, slug, kind, ...(parent ? {parent} : {})}, status:'published'})).documentId;
    const doorRoot = await cat('root-a', null, 'door');
    const floorCat = await cat('sub-b', await cat('root-b', null, 'floor')), doorCat = await cat('sub-a2', await cat('sub-a', doorRoot));
    const kinds = async (uid, documentId) => (await app.db.query(uid).findMany({where:{documentId}})).map(r => r.kind).join();
    const P = 'api::product.product', V = 'api::product-variation.product-variation';
    const tree = async id => (await app.db.query('api::category.category').findMany({where:{documentId:id}})).map(r => r.isSub).join();
    assert.equal(await tree(doorRoot), 'false,false'); assert.equal(await tree(doorCat), 'true,true');
    await app.documents('api::category.category').update({documentId:doorCat, data:{kind:'floor'}});
    const kp = await app.documents(P).create({data:{name:'Вид', slug:'test-kind', category:doorCat, kind:'hardware'}, status:'published'});
    const kv = await app.documents(V).create({data:{slug:'test-kind-v', price:'1', packArea:2.5, products:[kp.documentId]}, status:'published'});
    assert.equal(await kinds(P, kp.documentId), 'door,door'); assert.equal(await kinds(V, kv.documentId), 'door,door');
    await app.documents('api::category.category').update({documentId:doorRoot, data:{kind:'hardware'}});
    assert.equal(await kinds(P, kp.documentId), 'hardware,hardware', 'a root category changes everything under it'); assert.equal(await kinds(V, kv.documentId), 'hardware,hardware');
    await app.documents(P).update({documentId:kp.documentId, data:{category:floorCat}, status:'published'});
    assert.equal(await kinds(P, kp.documentId), 'floor,floor'); assert.equal(await kinds(V, kv.documentId), 'floor,floor', 'variations follow the product');
    await app.documents(V).update({documentId:kv.documentId, data:{kind:'door'}});
    assert.equal(await kinds(V, kv.documentId), 'floor,floor', 'a typed kind is corrected');
    await app.documents(V).update({documentId:kv.documentId, data:{price:'2'}, status:'published'});
    assert.equal((await app.documents(V).findOne({documentId:kv.documentId, status:'published'})).packArea, 2.5);
    await app.documents(P).update({documentId:kp.documentId, data:{category:null}});
    assert.equal(await kinds(V, kv.documentId), ',');

    // --- product price: the lowest active variation, draft and published apart; variation price is a number --------
    const D = app.documents(V), price = async () => { const rows = await app.db.query(P).findMany({where:{documentId:pp.documentId}});
      return [false, true].map(pub => { const r = rows.find(x => !!x.publishedAt === pub); return r ? Number(r.price) : null; }).join(); };
    const pp = await app.documents(P).create({data:{name:'Ціна', slug:'test-price'}, status:'published'});
    const grey = (await app.documents('api::decor-color.decor-color').create({data:{name:'Сірий'}, status:'published'})).documentId;
    const pv = (slug, value, data = {}) => D.create({data:{slug, price:value, products:[pp.documentId], decor_color:grey, ...data}, status:'published'});
    const a = await pv('test-price-a', '500'), b = await pv('test-price-b', '300.5'); await pv('test-price-c', '100', {active:false});
    assert.equal(await price(), '300.5,300.5', 'inactive variations do not count');
    await D.update({documentId:b.documentId, data:{price:'450'}}); assert.equal(await price(), '450,300.5', 'an unpublished price stays off the site');
    await D.publish({documentId:b.documentId}); assert.equal(await price(), '450,450');
    await app.documents(P).update({documentId:pp.documentId, data:{price:1}, status:'published'}); assert.equal(await price(), '450,450', 'a typed price is corrected');
    await D.update({documentId:b.documentId, data:{active:false}, status:'published'}); assert.equal(await price(), '500,500');
    await D.update({documentId:b.documentId, data:{active:true}, status:'published'}); await D.delete({documentId:b.documentId}); assert.equal(await price(), '500,500');
    await D.unpublish({documentId:a.documentId}); assert.equal((await price()).split(',')[0], '500');
    for (const bad of ['1 200', '1200 грн', '12,5', '0', '0.00', '', '-5', null]) await assert.rejects(pv('test-price-bad', bad), undefined, `price ${bad}`);
    await D.delete({documentId:(await pv('test-price-ok', '809.76')).documentId});

    // --- variation title, automatic slugs, checks before publishing ------------------------------------------------
    const dict = async (uid, name) => (await app.documents(uid).create({data:{name}, status:'published'})).documentId;
    const C = 'api::decor-color.decor-color', decorId = await dict('api::decor.decor', 'PP'), colorId = (await app.documents(C).create({data:{name:'Білий мат', decor:decorId}, status:'published'})).documentId, edgeId = await dict('api::edge.edge', 'Чорна');
    const ip = await app.documents(P).create({data:{name:'Двері Тест Назви'}}), ip2 = await app.documents(P).create({data:{name:'Двері Тест Назви'}});
    assert.match(ip.slug, /^dveri-test-nazvi/); assert.notEqual(ip.slug, ip2.slug, 'the same name gets another address');
    const iv = await D.create({data:{price:'10', products:[ip.documentId], decor:decorId, decor_color:colorId, edge:edgeId, width:800, height:2000}});
    const titles = async () => (await app.db.query(V).findMany({where:{documentId:iv.documentId}, orderBy:{id:'asc'}})).map(r => r.title);
    assert.match(iv.slug, /^variation-[0-9a-f]{12}$/); assert.equal(iv.title, 'PP · Білий мат · Чорна · 800×2000');
    await assert.rejects(app.documents(P).publish({documentId:ip.documentId}), /вкажіть: категорію/);
    await app.documents(P).update({documentId:ip.documentId, data:{category:doorCat}}); await app.documents(P).publish({documentId:ip.documentId});
    await D.publish({documentId:iv.documentId});
    await app.documents(C).update({documentId:colorId, data:{name:'Білий'}, status:'published'});
    assert.deepEqual(await titles(), ['PP · Білий · Чорна · 800×2000', 'PP · Білий · Чорна · 800×2000'], 'a renamed colour renames variations');
    const colorTitles = async () => (await app.db.query(C).findMany({where:{documentId:colorId}})).map(r => r.title).join();
    assert.equal(await colorTitles(), 'Білий · PP,Білий · PP');
    await app.documents('api::decor.decor').update({documentId:decorId, data:{name:'PVC'}, status:'published'});
    assert.equal(await colorTitles(), 'Білий · PVC,Білий · PVC'); assert.equal((await titles())[0], 'PVC · Білий · Чорна · 800×2000');
    const empty = await D.create({data:{price:'10'}}); await assert.rejects(D.publish({documentId:empty.documentId}), /вкажіть: товар, колір/);

    // --- linoleum: a cut from a roll, price per m² × width × length --------------------------------------------------
    const lino = await D.create({data:{slug:'test-lino', price:'300', products:[pp.documentId], decor_color:grey, rollWidths:'2, 3, 4', rollLength:25}, status:'published'});
    const cutToken = randomBytes(32).toString('hex');
    const cutLine = (cut) => ({step:'cart', items:[{id:'lino', variationSlug:lino.slug, qty:1, cut}]});
    await orders.save(app, cutToken, cutLine({width:3, length:4.2}));
    const lc = (await orders.find(app, cutToken)).items[0];
    assert.equal(lc.unit, 378000, '300 ₴ × 3 × 4,2 m'); assert.deepEqual(lc.cut, {width:3, length:4.2, area:12.6}); assert.ok(lc.mods.some(m => m.startsWith('Відріз: 3 × 4,2 м')));
    for (const bad of [undefined, {width:5, length:2}, {width:3, length:0.5}, {width:3, length:26}, {width:3, length:2.05}]) await assert.rejects(orders.save(app, cutToken, cutLine(bad)), /відріз|ширини/i, JSON.stringify(bad));

    // --- add-on pieces: casing by door sides, everything else 1 ----------------------------------------------------
    const casing = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Лиштва', additionalCost:100, group:'Лиштва'}, status:'published'});
    const casingSet = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Лиштва плоска, 1 комплект (2,5 шт.)', additionalCost:2800, group:'Лиштва'}, status:'published'});
    const cladding = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Комплект обшивки: лиштва + добір, 1 комплект', additionalCost:1630, group:'Комплект обшивки'}, status:'published'});
    const frame = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Коробка 90х38х2070, 1 шт.', additionalCost:1020, group:'Коробка'}, status:'published'});
    const frameSet = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Алюмінієва коробка, 2,5 шт. Включає випрямляч', additionalCost:5885, group:'Коробка'}, status:'published'});
    const extension = await app.documents('api::architrave-type.architrave-type').create({data:{name:'Добірна дошка МДФ 100х10х2070 мм, 1 шт.', additionalCost:600, group:'Добірна дошка'}, status:'published'});
    const joint = await app.documents('api::architrave-type.architrave-type').create({data:{name:'З’єднувач для добірної дошки, 1 шт.', additionalCost:51, group:'З’єднувач'}, status:'published'});
    const trimmed = await app.documents('api::product-variation.product-variation').create({data:{slug:'test-door-trim', price:'1000', active:true,
      products:[product.documentId], addons:[addon.documentId, casing.documentId, casingSet.documentId, cladding.documentId, frame.documentId, frameSet.documentId, extension.documentId, joint.documentId]}, status:'published'});
    const pieces = (id, qty) => ({step:'cart', items:[{id:'trim', variationSlug:trimmed.slug, qty:1, addons:[{id, qty}]}]});
    const trimToken = randomBytes(32).toString('hex');
    for (const [id, qty, unit, note] of [
      [casing.documentId, 2.5, 125000, 'на одну сторону (2,5 шт)'], [casing.documentId, 5, 150000, 'на дві сторони (5 шт)'],
      [casingSet.documentId, 1, 380000, 'на одну сторону (1 комплект)'], [casingSet.documentId, 2, 660000, 'на дві сторони (2 комплекти)'],
      [cladding.documentId, 1, 263000, '1 комплект'],
      [extension.documentId, 2.5, 250000, 'на одні двері (2,5 шт)'], [joint.documentId, 1, 105100, 'добірної дошки'],
      [frame.documentId, 2.5, 355000, 'на одні двері (2,5 шт)'], [frameSet.documentId, 1, 688500, 'на одні двері (1 комплект)'],
    ]) {
      await orders.save(app, trimToken, pieces(id, qty));
      const line = (await orders.find(app, trimToken)).items[0];
      assert.equal(line.unit, unit); assert.ok(line.addons[0].name.endsWith(note), line.addons[0].name);
    }
    for (const qty of [undefined, 1, 5]) for (const id of [frame.documentId, extension.documentId]) await assert.rejects(orders.save(app, trimToken, pieces(id, qty)), /кількість/i);
    for (const qty of [2.5, 5]) for (const id of [casingSet.documentId, cladding.documentId, frameSet.documentId]) await assert.rejects(orders.save(app, trimToken, pieces(id, qty)), /кількість/i);
    for (const qty of [1, undefined, 3]) await assert.rejects(orders.save(app, trimToken, pieces(casing.documentId, qty)), /кількість/i);
    await assert.rejects(orders.save(app, trimToken, pieces(addon.documentId, 5)), /кількість/i);

    // --- floor: price per m² × pack area; doors: size rules from the CMS -------------------------------------------
    const floor = await app.documents('api::product.product').create({data:{name:'Ламінат', slug:'test-floor', active:true}, status:'published'});
    const floorRow = await app.documents('api::product-variation.product-variation').create({data:{slug:'test-floor-oak', price:'500', active:true,
      products:[floor.documentId], packArea:2.13}, status:'published'});
    const side = await app.documents('api::opening-side.opening-side').create({data:{name:'Ліве'}, status:'published'});
    const sized = await app.documents('api::product.product').create({data:{name:'Двері розмір', slug:'test-door-size', active:true,
      size_rules:[{dimension:'height', min:1700, max:1990, step:10, percent:15}]}, status:'published'});
    const sizedRow = await app.documents('api::product-variation.product-variation').create({data:{slug:'test-door-size-white', price:'1000', active:true,
      products:[sized.documentId], opening_side: side.documentId, options:[{name:'Підготовка під замок', value:'Під замок'}]}, status:'published'});
    const sizeToken = randomBytes(32).toString('hex');
    const sizeBody = {step:'cart', items:[
      {id:'floor', variationSlug:floorRow.slug, qty:3, price:1},
      {id:'door-std', variationSlug:sizedRow.slug, qty:1, price:1, size:{width:800, height:2000}},
      {id:'door-low', variationSlug:sizedRow.slug, qty:1, price:1, size:{width:800, height:1950, custom:true, percent:15}},
    ]};
    const sizeDraft = await orders.save(app, sizeToken, sizeBody);
    const lines = (await orders.find(app, sizeToken)).items;
    assert.equal(lines[0].unit, 106500, 'floor pack = 500 ₴/m² × 2.13 m²'); assert.equal(lines[0].packArea, 2.13);
    assert.equal(lines[1].unit, 100000, 'standard size costs the standard price');
    assert.equal(lines[2].unit, 115000, 'non-standard height +15%');
    assert.deepEqual(lines[2].size, {width:800, height:1950, percent:15});
    assert.ok(lines[1].mods.includes('Сторона відкривання: Ліве'), 'variation parameters go to the order line');
    assert.ok(lines[1].mods.includes('Підготовка під замок: Під замок'), 'other options too');
    assert.ok(lines[2].mods.includes('Нестандартний розмір: 800×1950 мм (+15%)')); assert.ok(lines[1].mods.includes('Розмір: 800×2000 мм'));
    assert.equal(sizeDraft.totalMinor, 3 * 106500 + 100000 + 115000);
    await assert.rejects(orders.save(app, sizeToken, {step:'cart', items:[{id:'x', variationSlug:sizedRow.slug, qty:1, size:{width:800, height:1955}}]}), /розмір/i, 'off the 10 mm step');
    await assert.rejects(orders.save(app, sizeToken, {step:'cart', items:[{id:'x', variationSlug:sizedRow.slug, qty:1, size:{width:750, height:2000}}]}), /розмір/i, 'no width rule');

    // --- manager confirmation: card hold is captured first, an invoice order is just confirmed ------------------------------------
    const holdToken = randomBytes(32).toString('hex');
    const holdDraft = await orders.save(app, holdToken, body);
    const holdSubmit = await orders.submit(app, holdToken, holdDraft.totalMinor);
    const holdId = JSON.parse(Buffer.from(holdSubmit.checkout.data,'base64').toString()).order_id;
    await orders.applyPayment(app, {...payload, order_id:holdId, amount:holdDraft.totalMinor / 100, status:'hold_wait'});
    const holdOrder = await orders.find(app, holdToken);
    assert.equal(holdOrder.paymentStatus, 'held');
    const realFetch = global.fetch;
    try {
      global.fetch = async () => ({ok:true, json:async()=>({status:'error', err_description:'hold expired'})});
      await assert.rejects(orders.confirmOrder(app, holdOrder.number, 'Менеджер'), /не списав/);
      assert.equal((await orders.find(app, holdToken)).orderStatus, 'awaiting_confirmation', 'failed capture leaves the order waiting');
      let sent;
      global.fetch = async (url, init) => { if (String(url).includes('liqpay')) sent = Object.fromEntries(new URLSearchParams(init.body)); return {ok:true, json:async()=>({ok:true, status:'success'})}; };
      await orders.confirmOrder(app, holdOrder.number, 'Менеджер');
      assert.equal(JSON.parse(Buffer.from(sent.data,'base64').toString()).action, 'hold_completion');
    } finally { global.fetch = realFetch; }
    const confirmed = await orders.find(app, holdToken);
    assert.equal(confirmed.orderStatus, 'confirmed'); assert.equal(confirmed.paymentStatus, 'paid'); assert.equal(confirmed.confirmedBy, 'Менеджер');
    assert.equal((await app.db.query(orders.PAYMENT).findOne({where:{providerOrderId:holdId}})).status, 'paid');
    await assert.rejects(orders.confirmOrder(app, holdOrder.number, 'Менеджер'), /вже підтверджено/);
    await assert.rejects(orders.cancelOrder(app, holdOrder.number, 'Менеджер'), /вже підтверджено/);
    // cancel: the card hold is released at LiqPay first; an invoice order is just cancelled
    const cancelToken = randomBytes(32).toString('hex');
    const cancelDraft = await orders.save(app, cancelToken, body);
    const cancelSubmit = await orders.submit(app, cancelToken, cancelDraft.totalMinor);
    const cancelId = JSON.parse(Buffer.from(cancelSubmit.checkout.data,'base64').toString()).order_id;
    await assert.rejects(orders.cancelOrder(app, (await orders.find(app, cancelToken)).number, 'Менеджер'), /оплата ще в процесі/);
    await orders.applyPayment(app, {...payload, order_id:cancelId, amount:cancelDraft.totalMinor / 100, status:'hold_wait'});
    try {
      let released;
      global.fetch = async (url, init) => { if (String(url).includes('liqpay')) released = Object.fromEntries(new URLSearchParams(init.body)); return {ok:true, json:async()=>({ok:true, status:'reversed'})}; };
      await orders.cancelOrder(app, (await orders.find(app, cancelToken)).number, 'Менеджер');
      assert.equal(JSON.parse(Buffer.from(released.data,'base64').toString()).action, 'refund');
    } finally { global.fetch = realFetch; }
    const cancelled = await orders.find(app, cancelToken);
    assert.equal(cancelled.orderStatus, 'cancelled'); assert.equal(cancelled.paymentStatus, 'reversed');
    assert.equal((await app.db.query(orders.PAYMENT).findOne({where:{providerOrderId:cancelId}})).status, 'reversed');
    await assert.rejects(orders.confirmOrder(app, cancelled.number, 'Менеджер'), /не очікує/);
    const invoiceCancelToken = randomBytes(32).toString('hex');
    const invoiceCancelDraft = await orders.save(app, invoiceCancelToken, {...body, payment:'invoice'});
    await orders.submit(app, invoiceCancelToken, invoiceCancelDraft.totalMinor);
    await orders.cancelOrder(app, (await orders.find(app, invoiceCancelToken)).number, 'Менеджер');
    assert.equal((await orders.find(app, invoiceCancelToken)).orderStatus, 'cancelled');
    const invoiceToken = randomBytes(32).toString('hex');
    const invoiceDraft = await orders.save(app, invoiceToken, {...body, payment:'invoice'});
    await orders.submit(app, invoiceToken, invoiceDraft.totalMinor);
    await orders.confirmOrder(app, (await orders.find(app, invoiceToken)).number, 'Менеджер');
    assert.equal((await orders.find(app, invoiceToken)).orderStatus, 'confirmed');

    // --- lost LiqPay answers and abandoned payments ------------------------------------------------------------------
    const telegram = require('../dist/src/checkout/telegram');
    const cardOrder = async (status) => {
      const token = randomBytes(32).toString('hex');
      const draft = await orders.save(app, token, body);
      const submitted = await orders.submit(app, token, draft.totalMinor);
      const id = JSON.parse(Buffer.from(submitted.checkout.data,'base64').toString()).order_id;
      const paid = {...payload, order_id:id, amount:draft.totalMinor / 100};
      if (status) await orders.applyPayment(app, {...paid, status});
      return {token, id, paid, order: () => orders.find(app, token), attempt: () => app.db.query(orders.PAYMENT).findOne({where:{providerOrderId:id}}),
        expire: (ms) => app.db.query(orders.PAYMENT).updateMany({where:{providerOrderId:id}, data:{checkoutExpiresAt:new Date(Date.now() - ms).toISOString()}})};
    };
    let actions = [];
    // answers: action → reply object, or 'lost' (the request times out)
    const bank = (answers) => { actions = []; global.fetch = async (url, init) => {
      const {action} = JSON.parse(Buffer.from(Object.fromEntries(new URLSearchParams(init.body)).data,'base64').toString());
      actions.push(action);
      if (!answers[action] || answers[action] === 'lost') throw new Error('timeout');
      return {ok:true, json:async()=>answers[action]};
    }; };
    const missing = {result:'error', status:'error', err_code:'payment_not_found'};
    try {
      const lost = await cardOrder('hold_wait');
      bank({hold_completion:'lost', status:{...lost.paid, status:'success'}});
      await orders.confirmOrder(app, (await lost.order()).number, 'Менеджер');
      assert.deepEqual(actions, ['hold_completion','status']);
      assert.equal((await lost.order()).orderStatus, 'confirmed', 'captured although the answer was lost'); assert.equal((await lost.order()).paymentStatus, 'paid');

      const charged = await cardOrder('success');
      assert.ok(telegram.canConfirm(await charged.order()), 'a captured payment can still be confirmed');
      bank({refund:{status:'error', err_description:'немає коштів'}, status:{...charged.paid, status:'success'}});
      await assert.rejects(orders.cancelOrder(app, (await charged.order()).number, 'Менеджер'), /не повернув кошти/);
      assert.equal((await charged.order()).orderStatus, 'awaiting_confirmation', 'not cancelled while the money is kept');
      bank({refund:{status:'reversed'}});
      await orders.cancelOrder(app, (await charged.order()).number, 'Менеджер');
      assert.deepEqual(actions, ['refund']);
      assert.equal((await charged.order()).orderStatus, 'cancelled'); assert.equal((await charged.attempt()).status, 'reversed');

      const captured = await cardOrder('success');
      bank({});
      await orders.confirmOrder(app, (await captured.order()).number, 'Менеджер');
      assert.deepEqual(actions, [], 'no second capture'); assert.equal((await captured.order()).orderStatus, 'confirmed');

      const left = await cardOrder();
      bank({status:missing});
      await orders.reconcile(app, await left.attempt());
      assert.equal((await left.order()).paymentStatus, 'pending', 'the link is still valid');
      await assert.rejects(orders.retryPayment(app, left.token), /підтвердити відмову/);
      await left.expire(11 * 60000);
      await orders.reconcile(app, await left.attempt());
      assert.equal((await left.order()).paymentStatus, 'failed');
      assert.deepEqual(telegram.confirmButton(await left.order()).inline_keyboard.map(r => r[0].callback_data.split(':')[0]), ['cancel']);
      const again = await orders.retryPayment(app, left.token);
      assert.notEqual(JSON.parse(Buffer.from(again.checkout.data,'base64').toString()).order_id, left.id);
      assert.equal((await left.order()).paymentStatus, 'pending');

      const gone = await cardOrder(); await gone.expire(11 * 60000);
      bank({status:missing}); await orders.reconcile(app, await gone.attempt());
      bank({});
      await assert.rejects(orders.cancelOrder(app, (await gone.order()).number, 'Менеджер'), /Не вдалося перевірити/);
      bank({status:missing});
      await orders.cancelOrder(app, (await gone.order()).number, 'Менеджер');
      assert.equal((await gone.order()).orderStatus, 'cancelled'); assert.deepEqual(actions, ['status'], 'nothing to refund');

      const late = await cardOrder(); await late.expire(11 * 60000);
      bank({status:missing}); await orders.reconcile(app, await late.attempt());
      bank({status:{...late.paid, status:'hold_wait'}, refund:{status:'reversed'}});
      await orders.cancelOrder(app, (await late.order()).number, 'Менеджер');
      assert.deepEqual(actions, ['status','refund'], 'a late hold is released on cancel');

      const stuck = await cardOrder(); await stuck.expire(3600000);
      bank({status:{...stuck.paid, status:'3ds_verify'}}); await orders.reconcile(app, await stuck.attempt());
      assert.equal((await stuck.order()).paymentStatus, 'pending');
      await stuck.expire(25 * 3600000); await orders.reconcile(app, await stuck.attempt());
      assert.equal((await stuck.order()).paymentStatus, 'failed', 'abandoned at 3-D Secure');
    } finally { global.fetch = realFetch; }

    // --- Telegram: a message per reached stage with what is known, HTML escaped, button only when confirmable --------
    const messages = [];
    process.env.TELEGRAM_BOT_TOKEN = 'test-token'; process.env.TELEGRAM_CHAT_ID = '42';
    try {
      global.fetch = async (url, init) => { if (String(url).includes('api.telegram.org')) messages.push(JSON.parse(init.body)); return {ok:true, json:async()=>({ok:true, result:{}})}; };
      const tgToken = randomBytes(32).toString('hex');
      const tgBody = {...body, step:'cart', payment:'invoice', comment:'<b>дзвонити</b>'};
      await orders.save(app, tgToken, tgBody);
      await orders.save(app, tgToken, {...tgBody, step:'contacts'});
      await orders.save(app, tgToken, {...tgBody, step:'contacts'});
      await orders.save(app, tgToken, {...tgBody, step:'confirmation'});
      const tgDraft = await orders.save(app, tgToken, {...tgBody, step:'confirmation'});
      await orders.submit(app, tgToken, tgDraft.totalMinor);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.deepEqual(messages.map(m => m.text.split('\n')[0]), ['<b>👤 Залишив контакти</b>', '<b>📝 На сторінці підтвердження</b>', '<b>✅ Замовлення оформлено</b>'], 'cart is silent, repeats are silent');
      assert.equal(messages[0].chat_id, '42'); assert.match(messages[0].text, /\+380671234567/); assert.match(messages[0].text, /&lt;b&gt;дзвонити/);
      assert.equal(messages[0].reply_markup, undefined); assert.match(messages[2].reply_markup.inline_keyboard[0][0].callback_data, /^confirm:NP-/);
      assert.match(messages[2].reply_markup.inline_keyboard[1][0].callback_data, /^cancel:NP-/);
    } finally { global.fetch = realFetch; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; }

    // --- Site requests (free measurement / call back): phone normalised, repeats within 10 min not saved, Telegram text ------
    assert.equal(leads.normalizePhone('067 123 45 67'), '+380671234567');
    assert.equal(leads.normalizePhone('+38 (067) 123-45-67'), '+380671234567');
    assert.equal(leads.normalizePhone('12345'), '');
    await assert.rejects(() => leads.submitLead(app, {kind:'measure', phone:'123'}), /телефону/);
    const leadMessages = [];
    process.env.TELEGRAM_BOT_TOKEN = 'test-token'; process.env.TELEGRAM_CHAT_ID = '42';
    try {
      global.fetch = async (url, init) => { if (String(url).includes('api.telegram.org')) leadMessages.push(JSON.parse(init.body)); return {ok:true, json:async()=>({ok:true, result:{}})}; };
      await leads.submitLead(app, {kind:'measure', phone:'0671112233', name:'<Олег>', productName:'Двері', page:'/product/test-door', source:'product'});
      await leads.submitLead(app, {kind:'measure', phone:'+380671112233'});
      await leads.submitLead(app, {kind:'nonsense', phone:'0671112233'});
      for (const comment of ['Доставка', 'Доставка', 'Укладка']) await leads.submitLead(app, {kind:'consultation', phone:'0671112244', comment});
      assert.equal(await app.db.query('api::lead.lead').count({where:{phone:'+380671112244'}}), 2, 'another question from the same person is a new request');
      const saved = await app.db.query('api::lead.lead').findMany({where:{phone:'+380671112233'}});
      assert.deepEqual(saved.map(l => l.kind).sort(), ['callback', 'measure'], 'a repeat is not saved twice; unknown kind = callback');
      assert.equal(saved.find(l => l.kind === 'measure').leadStatus, 'new');
      assert.equal(leadMessages.length, 4); assert.match(leadMessages[0].text, /Безкоштовний замір/); assert.match(leadMessages[0].text, /&lt;Олег&gt;/);
      assert.match(leadMessages[0].text, /http:\/\/localhost:3000\/product\/test-door/);
    } finally { global.fetch = realFetch; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; }
    console.log('PASS checkout integration: persisted steps, CMS layout, authoritative totals, private sessions, card hold, duplicate submits/callbacks, invalid signatures/amounts, monotonic states, invoice, COD refused, floor packs, door size rules, manager confirmation with hold capture, cancel with hold release, Telegram stages, site requests.');
  } finally { await app.destroy(); }
}
run().catch(error=>{console.error(error); process.exitCode=1;});
