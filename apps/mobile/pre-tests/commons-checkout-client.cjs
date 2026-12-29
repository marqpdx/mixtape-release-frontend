// No network/provider calls: real checkout transport/state with controlled responses.
const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
const config = { pilotCommons: true, commonsMapPreview: true, appEnv: 'development', apiUrl: 'http://127.0.0.1:8010' };
let calls = [], response, failure, sdkCalls = [], sheetResult = {};
const sdk = {
  initStripe: async data => sdkCalls.push(['init', data]),
  initPaymentSheet: async data => { sdkCalls.push(['sheet', data]); return {}; },
  presentPaymentSheet: async () => sheetResult,
  handleURLCallback: async url => { sdkCalls.push(['return', url]); return true; },
};
const fetch = async (url, options) => {
  calls.push({ url, options });
  if (failure) throw Error('Connection lost');
  return { ok: response.status < 400, status: response.status, json: async () => response.data };
};
function load(file) {
  const m = { exports: {} };
  new Function('module', 'exports', 'require', 'fetch', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText)(m, m.exports, name => {
    if (name === '../../config/env') return { config };
    if (name === '@stripe/stripe-react-native') return sdk;
    throw Error('Unexpected import ' + name);
  }, fetch);
  return m.exports;
}
const client = load('src/services/commons/checkout.ts');
const payments = load('src/services/commons/payments.ts');
const offering = { slug: 'coat', price: 5300, currency: 'USD', availability: 'available', fulfilment_options: ['pickup'] };
const buyer = { name: ' Test Shopper ', email: ' shopper@example.test ' };
const valid = { order_id: 'order-1', guest_access_token: 'mock-capability', client_secret: 'mock-intent',
  publishable_key: 'pk_test_fixture', stripe_account: 'acct_fixture', amount: 5300, currency: 'USD', hold_expires_at: '2099-01-01T00:00:00Z' };
(async () => {
  assert(client.localTestCheckout()); assert(client.canBuy(offering));
  for (const changes of [{ slug: undefined }, { availability: 'sold' }, { availability: 'on_hold' }, { fulfilment_options: [] }, { price: -1 }]) {
    assert(!client.canBuy({ ...offering, ...changes }));
  }
  for (const url of ['https://api.crossroads.place', 'https://demo-api.example.test', 'http://10.0.0.218.attacker.test']) {
    config.apiUrl = url; assert(!client.localTestCheckout());
  }
  config.apiUrl = 'http://127.0.0.1:8010'; config.appEnv = 'production'; assert(!client.localTestCheckout()); config.appEnv = 'development';
  assert(client.buyerError({ name: '', email: 'invalid' }));
  assert.equal(client.holdSeconds('2026-01-01T00:00:30Z', Date.parse('2026-01-01T00:00:00Z')), 30);
  assert.equal(client.holdSeconds(null), 0); assert.equal(client.holdSeconds('bad'), 0);
  assert(client.orderConfirmed('confirmed')); assert(!client.orderConfirmed('pending'));
  response = { status: 201, data: valid };
  const key = client.checkoutKey('shop', 'leaf');
  const session = await client.startCheckout(key, 'shop', offering, buyer);
  assert.equal(calls.length, 1);
  const options = calls[0].options;
  assert.equal(options.credentials, 'omit'); assert(!('Authorization' in options.headers));
  assert.deepEqual(JSON.parse(options.body), { shop_slug: 'shop', offering_slug: 'coat', buyer_name: 'Test Shopper',
    buyer_email: 'shopper@example.test', fulfilment_method: 'pickup', payment_mode: 'test' });
  assert.equal(await client.startCheckout(key, 'shop', offering, buyer), session); assert.equal(calls.length, 1);
  response = { status: 200, data: { status: 'pending', order_id: 'order-1' } };
  await client.readGuestOrder(session); assert(calls.at(-1).url.endsWith('/api/bazaar/checkout/order-1?t=mock-capability'));
  config.apiUrl = 'http://10.0.0.218:8010'; const before = calls.length;
  await assert.rejects(client.readGuestOrder(session), /connection changed/); assert.equal(calls.length, before);
  config.apiUrl = 'http://127.0.0.1:8010';
  failure = true;
  const uncertain = client.checkoutKey('shop', 'other-leaf');
  await assert.rejects(client.startCheckout(uncertain, 'shop', offering, buyer), error => error.uncertain);
  failure = false; const lostCalls = calls.length;
  await assert.rejects(client.startCheckout(uncertain, 'shop', offering, buyer), /already have started/);
  assert.equal(calls.length, lostCalls);
  response = { status: 400, data: { code: 'offering_on_hold' } };
  const refused = client.checkoutKey('shop', 'held');
  await assert.rejects(client.startCheckout(refused, 'shop', offering, buyer), /on hold/);
  assert(!client.checkoutUncertain(refused));
  for (const changes of [{ publishable_key: 'pk_live_fixture' }, { stripe_account: undefined }, { client_secret: null }]) {
    await assert.rejects(payments.showTestPayment({ ...session, ...changes }, 'Shop', buyer), /valid test payment/);
    assert.equal(sdkCalls.length, 0);
  }
  sheetResult = { error: { code: 'Canceled' } };
  assert.equal(await payments.showTestPayment(session, 'Shop', buyer), 'canceled');
  assert.equal(sdkCalls[0][1].stripeAccountId, 'acct_fixture');
  assert.equal(sdkCalls[1][1].paymentIntentClientSecret, 'mock-intent');
  assert.equal(sdkCalls[1][1].allowsDelayedPaymentMethods, false);
  assert(!('applePay' in sdkCalls[1][1])); assert(!('googlePay' in sdkCalls[1][1]));
  sheetResult = {}; assert.equal(await payments.showTestPayment(session, 'Shop', buyer), 'submitted');
  sheetResult = { error: { code: 'Failed', message: 'provider payload must not leak' } };
  await assert.rejects(payments.showTestPayment(session, 'Shop', buyer), error => !error.message.includes('provider payload'));
  await payments.handlePaymentReturn('https://unrelated.test'); assert(!sdkCalls.some(row => row[0] === 'return'));
  await payments.handlePaymentReturn('mixtape://stripe-redirect'); assert(sdkCalls.some(row => row[0] === 'return'));
  console.log('PASS: local/test-only anonymous checkout, buyer validation, duplicate/uncertain submission guards, origin-bound capability, hold time, connected-account SDK setup and sanitized cancel/failure/return paths');
})().catch(error => { console.error(error); process.exitCode = 1; });
