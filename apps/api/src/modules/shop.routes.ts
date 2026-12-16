/**
 * Shop (the `shop` group of endpoints.ts): the public product catalogue, and the signed-in customer's product cart,
 * checkout and orders. A customer only ever sees their own cart and orders; another customer's order id answers 404.
 *
 * Totals, delivery and stock are computed in domain/shop.ts. An online order stays unpaid until
 * POST /me/payments/verify (booking.routes.ts) proves the gateway captured the payment.
 */
import type { Address, Customer, Order, PaymentMethod } from '@fixit/api-client';
import { requireCustomer } from '../auth/guards';
import { cancelOrder, checkout, findOrder, findProduct, recalcShopCart, setShopCartItem, shopCartOf } from '../domain/shop';
import { notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { paginate } from '../http/util';
import type { Where } from '../store/store';

const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];
const PRODUCT_SORTS = ['price_asc', 'price_desc', 'rating', 'popular'];
const MAX_REASON = 500;

const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

function quantityOf(v: unknown, fallback: number): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) validation('Quantity must be a number', { quantity: ['Invalid quantity'] });
  return v;
}
function validMethod(m: unknown): PaymentMethod {
  if (!PAYMENT_METHODS.includes(m as PaymentMethod)) validation('Choose a payment method', { paymentMethod: ['Invalid payment method'] });
  return m as PaymentMethod;
}
async function ownAddress(ctx: Ctx, c: Customer, id: unknown): Promise<Address> {
  const a = typeof id === 'string' && id ? await ctx.store.addresses.findOne({ id, owner: c.id }) : undefined;
  if (!a) validation('Please choose a valid address', { addressId: ['Address not found'] });
  return a;
}
/** The customer's order by id or reference; someone else's order is a 404. The result is the tracked document. */
async function ownOrder(ctx: Ctx, c: Customer, id: string): Promise<Order> {
  const o = await findOrder(ctx.store, id);
  if (o.customer.id !== c.id) notFound('Order');
  return o;
}

export const shopRoutes: RouteDef[] = [
  /* ---------------- Public catalogue ---------------- */
  route('get', '/shop/categories', (ctx) => ctx.store.productCategories.find({ active: true })),

  route('get', '/shop/products', async (ctx) => {
    const where: Where = { active: true };
    const categoryId = ctx.query('categoryId');
    if (categoryId) {
      // Accepts a category id or slug.
      const bySlug = await ctx.store.productCategories.findOne({ slug: categoryId });
      where.categoryId = bySlug && bySlug.id !== categoryId ? [categoryId, bySlug.id] : categoryId;
    }
    if (ctx.queryBool('inStock')) where.stock = { gt: 0 };
    let list = await ctx.store.products.find(where);
    const input = ctx.listQuery();
    const sort = ctx.query('sort');
    if (sort === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sort === 'rating') list = [...list].sort((a, b) => b.rating - a.rating);
    else if (sort === 'popular' || !sort) list = [...list].sort((a, b) => b.ratingCount - a.ratingCount);
    const custom = !sort || PRODUCT_SORTS.includes(sort);
    return paginate(list, custom ? { ...input, sort: undefined } : input);
  }),

  route('get', '/shop/products/:id', async (ctx) => {
    const p = await findProduct(ctx.store, ctx.param('id'));
    if (!p.active) notFound('Product');
    return p;
  }),

  /* ---------------- Product cart ---------------- */
  route('get', '/me/shop/cart', async (ctx) => {
    const c = await requireCustomer(ctx);
    return recalcShopCart(ctx.store, await shopCartOf(ctx.store, c));
  }),

  route('post', '/me/shop/cart/items', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ productId?: unknown; quantity?: unknown }>();
    const productId = text(data.productId);
    if (!productId) validation('productId is required', { productId: ['Required'] });
    const quantity = quantityOf(data.quantity, 1);
    const product = await findProduct(ctx.store, productId);
    const cart = await shopCartOf(ctx.store, c);
    const existing = cart.items.find((i) => i.productId === product.id);
    return setShopCartItem(ctx.store, cart, product, (existing?.quantity ?? 0) + quantity);
  }),

  route('patch', '/me/shop/cart/items/:productId', async (ctx) => {
    const c = await requireCustomer(ctx);
    const { quantity } = await ctx.body<{ quantity?: unknown }>();
    const product = await findProduct(ctx.store, ctx.param('productId'));
    return setShopCartItem(ctx.store, await shopCartOf(ctx.store, c), product, quantityOf(quantity, 1));
  }),

  route('delete', '/me/shop/cart/items/:productId', async (ctx) => {
    const c = await requireCustomer(ctx);
    const cart = await shopCartOf(ctx.store, c);
    cart.items = cart.items.filter((i) => i.productId !== ctx.param('productId'));
    return recalcShopCart(ctx.store, cart);
  }),

  /* ---------------- Checkout & orders ---------------- */
  route('post', '/me/shop/orders', async (ctx) => {
    const c = await requireCustomer(ctx);
    const data = await ctx.body<{ addressId?: unknown; paymentMethod?: unknown; couponCode?: unknown }>();
    const address = await ownAddress(ctx, c, data.addressId);
    const paymentMethod = validMethod(data.paymentMethod);
    if (data.couponCode !== undefined && data.couponCode !== null && typeof data.couponCode !== 'string') validation('Invalid coupon code', { couponCode: ['Invalid'] });
    const couponCode = data.couponCode === undefined ? undefined : text(data.couponCode)?.trim().toUpperCase() || null;
    // For online methods the order is created unpaid together with a gateway order; it is marked PAID only by /me/payments/verify.
    const result = await checkout(ctx.store, { customer: c, cart: await shopCartOf(ctx.store, c), address, paymentMethod, couponCode }, ctx.services.gateway);
    ctx.status(201);
    return result.payment ? { order: result.order, payment: result.payment } : { order: result.order };
  }),

  route('get', '/me/shop/orders', async (ctx) => {
    const c = await requireCustomer(ctx);
    return ctx.store.orders.list(ctx.listQuery(), { customerId: c.id });
  }),

  route('get', '/me/shop/orders/:id', async (ctx) => ownOrder(ctx, await requireCustomer(ctx), ctx.param('id'))),

  route('post', '/me/shop/orders/:id/cancel', async (ctx) => {
    const c = await requireCustomer(ctx);
    const o = await ownOrder(ctx, c, ctx.param('id'));
    const reason = text((await ctx.body<{ reason?: unknown }>()).reason)?.trim();
    if (!reason) validation('Please tell us why you are cancelling', { reason: ['Required'] });
    if (reason.length > MAX_REASON) validation(`Reason must be at most ${MAX_REASON} characters`, { reason: ['Too long'] });
    return cancelOrder(ctx.store, o, reason, true, c.name);
  }),
];
