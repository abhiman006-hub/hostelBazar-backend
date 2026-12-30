import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import crypto from 'node:crypto';

// Ensure test env is set before loading app/env
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_at_least_32_characters_long';
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ||
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27017/hostelbazaar_test?replicaSet=rs0';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';

const { default: app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { User } = await import('../src/models/user.model.js');
const { Product } = await import('../src/models/product.model.js');
const { Order } = await import('../src/models/order.model.js');

const extractCookie = (res) => {
  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie')].filter(Boolean);
  if (!setCookies.length) return '';
  return setCookies.map((c) => c.split(';')[0]).join('; ');
};

let server;
let baseUrl;
let passed = 0;

const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    // eslint-disable-next-line no-console
    console.log(`  PASS  ${name}`);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`  FAIL  ${name}`);
    // eslint-disable-next-line no-console
    console.error(`        ${err.stack || err.message}`);
    throw err;
  }
};

const api = async (path, { method = 'GET', body, cookie, headers = {} } = {}) => {
  const opts = {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
  };

  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${path}`, opts);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { res, status: res.status, data, cookie: extractCookie(res) };
};

const run = async () => {
  // eslint-disable-next-line no-console
  console.log('\nHostelBazaar Integration & Concurrency Test Suite\n' + '='.repeat(52));

  await connectDB();

  // Ensure indexes exist before running transactions
  await Promise.all([User.syncIndexes(), Product.syncIndexes(), Order.syncIndexes()]);

  // Clean slate for test database only
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), Order.deleteMany({})]);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;

  let sellerCookie;
  let sellerId;
  let buyerACookie;
  let buyerAId;
  let buyerBCookie;
  let buyerBId;

  let product1;
  let product2;
  let raceProduct;
  let orderForComplete;
  let orderForBuyerCancel;
  let orderForSellerCancel;

  // ---- Health & Security ----
  await test('Health endpoint returns 200 and requestId header', async () => {
    const { res, status, data } = await api('/health');
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.data.database, 'connected');
    assert.ok(res.headers.get('x-request-id'));
  });

  await test('Unknown endpoint returns 404 with consistent error schema', async () => {
    const { status, data } = await api('/does-not-exist');
    assert.equal(status, 404);
    assert.equal(data.success, false);
    assert.equal(data.code, 'ROUTE_NOT_FOUND');
    assert.ok(data.requestId);
  });

  // ---- Authentication ----
  await test('Unauthenticated access to marketplace returns 401', async () => {
    const { status, data } = await api('/products');
    assert.equal(status, 401);
    assert.equal(data.success, false);
    assert.equal(data.code, 'AUTH_TOKEN_MISSING');
  });

  await test('Register student (seller) succeeds and sets HTTP-only cookie', async () => {
    const { res, status, data, cookie } = await api('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Rahul Kumar',
        email: 'rahul@hostel.edu',
        password: 'password123',
        confirmPassword: 'password123',
        role: 'admin', // Should be ignored!
      },
    });
    assert.equal(status, 201);
    assert.equal(data.success, true);
    assert.equal(data.data.user.role, 'student');
    assert.equal(data.data.user.password, undefined);
    const rawCookie = res.headers.get('set-cookie') || '';
    assert.ok(rawCookie.toLowerCase().includes('httponly'));
    assert.ok(cookie.length > 0);
    sellerCookie = cookie;
    sellerId = data.data.user._id;
  });

  await test('Reject duplicate email registration', async () => {
    const { status, data } = await api('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Rahul Clone',
        email: 'rahul@hostel.edu',
        password: 'password123',
        confirmPassword: 'password123',
      },
    });
    assert.equal(status, 409);
    assert.equal(data.code, 'EMAIL_ALREADY_EXISTS');
  });

  await test('Reject mismatched passwords on registration', async () => {
    const { status, data } = await api('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Bad User',
        email: 'bad@hostel.edu',
        password: 'password123',
        confirmPassword: 'differentpassword',
      },
    });
    assert.equal(status, 400);
    assert.equal(data.code, 'VALIDATION_ERROR');
  });

  await test('Register buyer A and buyer B', async () => {
    const a = await api('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Ananya Sharma',
        email: 'ananya@hostel.edu',
        password: 'password123',
        confirmPassword: 'password123',
      },
    });
    assert.equal(a.status, 201);
    buyerACookie = a.cookie;
    buyerAId = a.data.data.user._id;

    const b = await api('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Vikram Singh',
        email: 'vikram@hostel.edu',
        password: 'password123',
        confirmPassword: 'password123',
      },
    });
    assert.equal(b.status, 201);
    buyerBCookie = b.cookie;
    buyerBId = b.data.data.user._id;
  });

  await test('Reject wrong login credentials', async () => {
    const { status, data } = await api('/auth/login', {
      method: 'POST',
      body: {
        email: 'rahul@hostel.edu',
        password: 'wrongpassword',
      },
    });
    assert.equal(status, 401);
    assert.equal(data.code, 'INVALID_CREDENTIALS');
  });

  await test('Login succeeds and /auth/me returns authenticated user', async () => {
    const login = await api('/auth/login', {
      method: 'POST',
      body: {
        email: 'rahul@hostel.edu',
        password: 'password123',
      },
    });
    assert.equal(login.status, 200);
    sellerCookie = login.cookie;

    const me = await api('/auth/me', { cookie: sellerCookie });
    assert.equal(me.status, 200);
    assert.equal(me.data.data.user._id, sellerId);
    assert.equal(me.data.data.user.password, undefined);
  });

  // ---- Product validation & creation ----
  await test('Reject product creation without an image', async () => {
    const form = new FormData();
    form.append('title', 'No Image Item');
    form.append('description', 'Should fail because no photo is attached.');
    form.append('category', 'Books');
    form.append('price', '100');
    form.append('availableQuantity', '2');
    form.append('sellerRoomNumber', 'B-204');

    const { status, data } = await api('/products', {
      method: 'POST',
      body: form,
      cookie: sellerCookie,
    });
    assert.equal(status, 400);
    assert.equal(data.code, 'IMAGE_REQUIRED');
  });

  await test('Reject invalid price, zero quantity, and missing room number', async () => {
    const form = new FormData();
    form.append('title', 'Bad Listing');
    form.append('description', 'Testing validation error handling on backend.');
    form.append('category', 'Electronics');
    form.append('price', '-50');
    form.append('availableQuantity', '0');
    form.append('sellerRoomNumber', '');

    const { status, data } = await api('/products', {
      method: 'POST',
      body: form,
      cookie: sellerCookie,
    });
    assert.equal(status, 400);
    assert.equal(data.code, 'VALIDATION_ERROR');
  });

  await test('Seed test products with valid image metadata & query marketplace', async () => {
    [product1, product2, raceProduct] = await Product.create([
      {
        title: 'Casio Scientific Calculator',
        description: 'fx-991ES Plus in great working condition with cover.',
        category: 'Electronics',
        price: 350,
        image: { url: 'https://res.cloudinary.com/demo/image/upload/calc.jpg', publicId: 'test/calc' },
        availableQuantity: 5,
        reservedQuantity: 0,
        seller: sellerId,
        sellerRoomNumber: 'B-204',
        hostelName: 'Hostel B',
        status: 'active',
      },
      {
        title: 'Classmate Spiral Notebooks',
        description: 'Bundle of unruled spiral notebooks for semester exams.',
        category: 'Stationery',
        price: 60,
        image: { url: 'https://res.cloudinary.com/demo/image/upload/notes.jpg', publicId: 'test/notes' },
        availableQuantity: 10,
        reservedQuantity: 0,
        seller: sellerId,
        sellerRoomNumber: 'A-101',
        hostelName: 'Hostel A',
        status: 'active',
      },
      {
        title: 'Last Unit Study Lamp',
        description: 'Rechargeable LED desk lamp — only 1 unit left!',
        category: 'Daily Essentials',
        price: 450,
        image: { url: 'https://res.cloudinary.com/demo/image/upload/lamp.jpg', publicId: 'test/lamp' },
        availableQuantity: 1,
        reservedQuantity: 0,
        seller: sellerId,
        sellerRoomNumber: 'B-204',
        hostelName: 'Hostel B',
        status: 'active',
      },
    ]);

    const list = await api('/products', { cookie: buyerACookie });
    assert.equal(list.status, 200);
    assert.equal(list.data.data.products.length, 3);

    const search = await api('/products?search=calculator', { cookie: buyerACookie });
    assert.equal(search.status, 200);
    assert.equal(search.data.data.products.length, 1);
    assert.equal(search.data.data.products[0].title, 'Casio Scientific Calculator');

    const sorted = await api('/products?sort=price_asc', { cookie: buyerACookie });
    assert.equal(sorted.data.data.products[0].price, 60);

    const cat = await api('/products?category=Stationery', { cookie: buyerACookie });
    assert.equal(cat.data.data.products.length, 1);
  });

  await test('Reject modifying another student product (403)', async () => {
    const qtyAttempt = await api(`/products/${product1._id}/quantity`, {
      method: 'PATCH',
      body: { availableQuantity: 99 },
      cookie: buyerACookie,
    });
    assert.equal(qtyAttempt.status, 403);

    const statusAttempt = await api(`/products/${product1._id}/status`, {
      method: 'PATCH',
      body: { status: 'paused' },
      cookie: buyerACookie,
    });
    assert.equal(statusAttempt.status, 403);
  });

  // ---- Reservations & Snapshots ----
  await test('Reject self-reservation by seller', async () => {
    const { status, data } = await api('/orders', {
      method: 'POST',
      body: { productId: product1._id.toString(), quantity: 1 },
      cookie: sellerCookie,
    });
    assert.equal(status, 400);
    assert.equal(data.code, 'SELF_RESERVATION_NOT_ALLOWED');
  });

  await test('Reject excessive reservation quantity', async () => {
    const { status, data } = await api('/orders', {
      method: 'POST',
      body: { productId: product1._id.toString(), quantity: 10 },
      cookie: buyerACookie,
    });
    assert.equal(status, 409);
    assert.equal(data.code, 'INSUFFICIENT_INVENTORY');
  });

  await test('Buyer A reserves 2 calculators; inventory updates atomically', async () => {
    const { status, data } = await api('/orders', {
      method: 'POST',
      body: { productId: product1._id.toString(), quantity: 2 },
      cookie: buyerACookie,
    });
    assert.equal(status, 201);
    orderForComplete = data.data.order;
    assert.equal(orderForComplete.status, 'reserved');
    assert.equal(orderForComplete.quantity, 2);
    assert.equal(orderForComplete.unitPrice, 350);
    assert.equal(orderForComplete.totalPrice, 700);
    assert.equal(orderForComplete.sellerRoomNumber, 'B-204');
    assert.equal(data.data.inventory.availableQuantity, 3);
    assert.equal(data.data.inventory.reservedQuantity, 2);
  });

  await test('Order snapshot persists even after seller edits price and room number', async () => {
    const form = new FormData();
    form.append('price', '500');
    form.append('sellerRoomNumber', 'C-999');
    const edit = await api(`/products/${product1._id}`, {
      method: 'PATCH',
      body: form,
      cookie: sellerCookie,
    });
    assert.equal(edit.status, 200);
    assert.equal(edit.data.data.product.price, 500);
    assert.equal(edit.data.data.product.sellerRoomNumber, 'C-999');

    const purchases = await api('/orders/my-purchases', { cookie: buyerACookie });
    assert.equal(purchases.status, 200);
    const savedOrder = purchases.data.data.orders.find(
      (o) => o._id === orderForComplete._id
    );
    assert.equal(savedOrder.unitPrice, 350);
    assert.equal(savedOrder.totalPrice, 700);
    assert.equal(savedOrder.sellerRoomNumber, 'B-204');
  });

  await test('Seller manual offline quantity adjustment works without disturbing reservedQuantity', async () => {
    // 10 notebooks -> buyer reserves 3 -> avail 7, reserved 3 -> seller sells 2 offline -> sets avail to 5
    const resv = await api('/orders', {
      method: 'POST',
      body: { productId: product2._id.toString(), quantity: 3 },
      cookie: buyerACookie,
    });
    assert.equal(resv.status, 201);
    orderForBuyerCancel = resv.data.data.order;

    const adj = await api(`/products/${product2._id}/quantity`, {
      method: 'PATCH',
      body: { availableQuantity: 5 },
      cookie: sellerCookie,
    });
    assert.equal(adj.status, 200);
    assert.equal(adj.data.data.product.availableQuantity, 5);
    assert.equal(adj.data.data.product.reservedQuantity, 3);

    // Reject negative quantity
    const neg = await api(`/products/${product2._id}/quantity`, {
      method: 'PATCH',
      body: { availableQuantity: -1 },
      cookie: sellerCookie,
    });
    assert.equal(neg.status, 400);
  });

  // ---- Completion & Cancellation ----
  await test('Only seller can mark an order as collected (buyer rejected with 403)', async () => {
    const attempt = await api(`/orders/${orderForComplete._id}/complete`, {
      method: 'PATCH',
      cookie: buyerACookie,
    });
    assert.equal(attempt.status, 403);
  });

  await test('Seller confirms handover: reserved -> completed, availableQuantity unchanged', async () => {
    const res = await api(`/orders/${orderForComplete._id}/complete`, {
      method: 'PATCH',
      cookie: sellerCookie,
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.data.order.status, 'completed');
    // product1 had avail=3, reserved=2 -> after handover: avail=3, reserved=0
    assert.equal(res.data.data.inventory.availableQuantity, 3);
    assert.equal(res.data.data.inventory.reservedQuantity, 0);
  });

  await test('Completed order cannot be cancelled', async () => {
    const res = await api(`/orders/${orderForComplete._id}/cancel`, {
      method: 'PATCH',
      cookie: buyerACookie,
    });
    assert.equal(res.status, 409);
    assert.equal(res.data.code, 'ORDER_ALREADY_COMPLETED');
  });

  await test('Unrelated student (buyer B) cannot cancel buyer A order', async () => {
    const res = await api(`/orders/${orderForBuyerCancel._id}/cancel`, {
      method: 'PATCH',
      cookie: buyerBCookie,
    });
    assert.equal(res.status, 403);
  });

  await test('Buyer cancels reservation: quantity restored exactly once (even on double cancel)', async () => {
    // 5 concurrent cancel requests on same order
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        api(`/orders/${orderForBuyerCancel._id}/cancel`, {
          method: 'PATCH',
          cookie: buyerACookie,
        })
      )
    );
    const successes = results.filter((r) => r.status === 200);
    const conflicts = results.filter((r) => r.status === 409);
    assert.equal(successes.length, 1, 'Expected exactly 1 cancel to succeed');
    assert.equal(conflicts.length, 4, 'Expected 4 concurrent cancels to conflict');

    const freshProduct = await Product.findById(product2._id);
    // avail was 5, reserved was 3 -> after cancel MUST be avail=8, reserved=0
    assert.equal(freshProduct.availableQuantity, 8);
    assert.equal(freshProduct.reservedQuantity, 0);
  });

  await test('Soft-removed product preserves reserved order and seller cancellation restores stock', async () => {
    const resv = await api('/orders', {
      method: 'POST',
      body: { productId: product2._id.toString(), quantity: 2 },
      cookie: buyerBCookie,
    });
    assert.equal(resv.status, 201);
    orderForSellerCancel = resv.data.data.order;

    // Seller soft-removes product2 while order is reserved
    const rm = await api(`/products/${product2._id}/status`, {
      method: 'PATCH',
      body: { status: 'removed' },
      cookie: sellerCookie,
    });
    assert.equal(rm.status, 200);

    // Hidden from marketplace
    const mkt = await api('/products', { cookie: buyerACookie });
    assert.ok(!mkt.data.data.products.some((p) => p._id === product2._id.toString()));

    // Hidden from unrelated buyer on detail route
    const detail = await api(`/products/${product2._id}`, { cookie: buyerACookie });
    assert.equal(detail.status, 404);

    // Seller can still cancel the reserved order for the removed listing
    const cancel = await api(`/orders/${orderForSellerCancel._id}/cancel`, {
      method: 'PATCH',
      cookie: sellerCookie,
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.data.inventory.availableQuantity, 8);
    assert.equal(cancel.data.data.inventory.reservedQuantity, 0);
  });

  // ---- CRITICAL CONCURRENCY TESTS ----
  await test('Concurrency: two buyers race for the final 1 unit — exactly ONE succeeds', async () => {
    const [resA, resB] = await Promise.all([
      api('/orders', {
        method: 'POST',
        body: { productId: raceProduct._id.toString(), quantity: 1 },
        cookie: buyerACookie,
      }),
      api('/orders', {
        method: 'POST',
        body: { productId: raceProduct._id.toString(), quantity: 1 },
        cookie: buyerBCookie,
      }),
    ]);

    const successes = [resA, resB].filter((r) => r.status === 201);
    const failures = [resA, resB].filter((r) => r.status === 409);

    assert.equal(successes.length, 1, 'Only one student should win the last unit');
    assert.equal(failures.length, 1, 'The second student must receive 409');

    const freshRace = await Product.findById(raceProduct._id);
    assert.equal(freshRace.availableQuantity, 0);
    assert.equal(freshRace.reservedQuantity, 1);

    // Verify sold-out item disappears from marketplace listing
    const mkt = await api('/products', { cookie: buyerACookie });
    assert.ok(!mkt.data.data.products.some((p) => p._id === raceProduct._id.toString()));
  });

  await test('Concurrency: overlapping complete and cancel on same order — exactly ONE wins', async () => {
    const winningOrder = await Order.findOne({ product: raceProduct._id, status: 'reserved' });
    assert.ok(winningOrder);

    const [completeRes, cancelRes] = await Promise.all([
      api(`/orders/${winningOrder._id}/complete`, {
        method: 'PATCH',
        cookie: sellerCookie,
      }),
      api(`/orders/${winningOrder._id}/cancel`, {
        method: 'PATCH',
        cookie: winningOrder.buyer.toString() === buyerAId ? buyerACookie : buyerBCookie,
      }),
    ]);

    const successes = [completeRes, cancelRes].filter((r) => r.status === 200);
    const conflicts = [completeRes, cancelRes].filter((r) => r.status === 409);
    assert.equal(successes.length, 1, 'Exactly one state transition must win');
    assert.equal(conflicts.length, 1, 'The losing transition must conflict');

    const finalOrder = await Order.findById(winningOrder._id);
    const finalProduct = await Product.findById(raceProduct._id);

    if (finalOrder.status === 'completed') {
      assert.equal(finalProduct.availableQuantity, 0);
      assert.equal(finalProduct.reservedQuantity, 0);
    } else if (finalOrder.status === 'cancelled') {
      assert.equal(finalProduct.availableQuantity, 1);
      assert.equal(finalProduct.reservedQuantity, 0);
    } else {
      assert.fail(`Unexpected order status: ${finalOrder.status}`);
    }
  });

  await test('Logout clears cookie and prevents further access', async () => {
    const logout = await api('/auth/logout', { method: 'POST', cookie: sellerCookie });
    assert.equal(logout.status, 200);
    assert.ok(logout.res.headers.get('set-cookie')?.includes('hostelbazaar_token='));

    const meNoCookie = await api('/auth/me');
    assert.equal(meNoCookie.status, 401);
  });

  // eslint-disable-next-line no-console
  console.log(`\nAll ${passed} tests passed!\n`);
};

try {
  await run();
  if (server) server.close();
  await disconnectDB();
  process.exit(0);
} catch (err) {
  if (server) server.close();
  await disconnectDB();
  process.exit(1);
}
