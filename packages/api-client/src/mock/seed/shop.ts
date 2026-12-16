import type { Address, Customer, Order, OrderStatus, PaymentMethod, Product, ProductCartItem, ProductCategory, Transaction } from '../../types';
import { addDays, addMinutes, iso, slugify, type Rng } from '../util';

export interface StockHistoryEntry { at: string; delta: number; reason: string; by: string; balance: number }

const img = (seed: string) => `https://picsum.photos/seed/${seed}/600/600`;

export function seedProductCategories(): ProductCategory[] {
  return [
    { id: 'pcat_electrical', name: 'Lighting & Electrical', slug: 'lighting-electrical', active: true, productsCount: 0 },
    { id: 'pcat_cleaning', name: 'Cleaning Supplies', slug: 'cleaning-supplies', active: true, productsCount: 0 },
    { id: 'pcat_plumbing', name: 'Plumbing & Bath', slug: 'plumbing-bath', active: true, productsCount: 0 },
    { id: 'pcat_appliance', name: 'AC & Appliance Care', slug: 'ac-appliance-care', active: true, productsCount: 0 },
    { id: 'pcat_tools', name: 'Tools & Hardware', slug: 'tools-hardware', active: true, productsCount: 0 },
  ];
}

type PDef = [id: string, cat: string, name: string, price: number, mrp: number | null, unit: string, desc: string];
const PRODUCTS: PDef[] = [
  ['prod_led_bulb_9w', 'pcat_electrical', 'LED bulb 9W (pack of 4)', 34900, 44900, 'pack', 'Cool daylight B22 LED bulbs, 900 lumens each, 2-year replacement warranty.'],
  ['prod_extension_board', 'pcat_electrical', 'Extension board 4 socket + 2 USB', 44900, 59900, 'piece', '2 m cord, surge protection, individual switches and fast-charging USB ports.'],
  ['prod_led_strip', 'pcat_electrical', 'LED strip light 5 m (warm white)', 69900, 89900, 'roll', 'Cuttable 12V strip with adapter and 3M backing for shelves and cove lighting.'],
  ['prod_smart_plug', 'pcat_electrical', 'Wi-Fi smart plug 16A', 99900, 129900, 'piece', 'Control geysers and ACs from your phone; works with Alexa and Google Home.'],
  ['prod_modular_switch', 'pcat_electrical', 'Modular switch 6A (pack of 5)', 29900, 39900, 'pack', 'ISI-marked one-way switches compatible with standard modular plates.'],
  ['prod_bathroom_cleaner', 'pcat_cleaning', 'Bathroom cleaner 1 L', 17900, 19900, 'bottle', 'Removes hard-water stains and soap scum from tiles, taps and WC.'],
  ['prod_microfibre_cloth', 'pcat_cleaning', 'Microfibre cloth (pack of 4)', 19900, 24900, 'pack', '40x40 cm lint-free cloths for glass, steel and dusting.'],
  ['prod_drain_cleaner', 'pcat_cleaning', 'Drain cleaner powder 500 g', 14900, 17900, 'pack', 'Clears grease and hair blockages in kitchen and bathroom drains.'],
  ['prod_floor_cleaner', 'pcat_cleaning', 'Floor disinfectant 2 L (citrus)', 29900, 34900, 'bottle', 'Kills 99.9% germs, safe on marble and tiles.'],
  ['prod_kitchen_degreaser', 'pcat_cleaning', 'Kitchen degreaser spray 500 ml', 21900, 24900, 'bottle', 'Cuts through chimney and hob grease in minutes.'],
  ['prod_glass_cleaner', 'pcat_cleaning', 'Glass & mirror cleaner 500 ml', 12900, 14900, 'bottle', 'Streak-free shine for windows and mirrors.'],
  ['prod_tap_aerator', 'pcat_plumbing', 'Tap aerator (water saving)', 12900, 19900, 'piece', 'Fits standard 24 mm taps, saves up to 60% water without losing pressure.'],
  ['prod_shower_head', 'pcat_plumbing', 'Rain shower head 6 inch', 79900, 99900, 'piece', 'ABS chrome finish with anti-clog silicone nozzles.'],
  ['prod_teflon_tape', 'pcat_plumbing', 'PTFE thread seal tape (pack of 3)', 9900, 12900, 'pack', 'Leak-proof sealing for threaded pipe joints.'],
  ['prod_health_faucet', 'pcat_plumbing', 'Health faucet with 1 m hose', 59900, 79900, 'set', 'Brass body, ABS trigger and wall hook.'],
  ['prod_sink_strainer', 'pcat_plumbing', 'Stainless sink strainer', 14900, 19900, 'piece', 'Catches food waste, fits most kitchen sinks.'],
  ['prod_ac_filter_spray', 'pcat_appliance', 'AC filter cleaning spray 500 ml', 24900, 29900, 'bottle', 'Foaming cleaner for split AC filters and coils, removes dust and odour.'],
  ['prod_ac_cover', 'pcat_appliance', 'AC outdoor unit cover', 59900, 79900, 'piece', 'Waterproof, UV-resistant cover for 1 to 2 ton outdoor units.'],
  ['prod_descaler', 'pcat_appliance', 'Washing machine descaler (pack of 3)', 39900, 49900, 'pack', 'Removes limescale from drum and heater for top and front load machines.'],
  ['prod_fridge_mat', 'pcat_appliance', 'Fridge drawer mats (set of 6)', 29900, 39900, 'set', 'Washable anti-bacterial mats for vegetable trays.'],
  ['prod_ro_filter', 'pcat_appliance', 'RO sediment + carbon filter set', 89900, 109900, 'set', 'Compatible with most domestic RO purifiers; replace every 6 months.'],
  ['prod_stabiliser', 'pcat_appliance', 'Voltage stabiliser 4 kVA (AC)', 299900, 349900, 'piece', 'Protects 1.5 ton ACs from voltage fluctuations, 3-year warranty.'],
  ['prod_tool_kit', 'pcat_tools', 'Home tool kit 42 pieces', 149900, 199900, 'kit', 'Hammer, pliers, screwdriver set, tape and spanners in a carry case.'],
  ['prod_wall_anchors', 'pcat_tools', 'Wall anchor & screw kit (100 pcs)', 24900, 29900, 'kit', 'Assorted plastic anchors and screws for drywall and brick.'],
  ['prod_insulation_tape', 'pcat_tools', 'Electrical insulation tape (pack of 5)', 9900, 12900, 'pack', 'Flame-retardant PVC tape in assorted colours.'],
  ['prod_measuring_tape', 'pcat_tools', 'Measuring tape 5 m', 19900, 24900, 'piece', 'Auto-lock steel tape with magnetic hook.'],
];

export function seedProducts(rng: Rng, now: Date, categories: ProductCategory[]): { products: Product[]; stockHistory: Record<string, StockHistoryEntry[]> } {
  const stockHistory: Record<string, StockHistoryEntry[]> = {};
  const products = PRODUCTS.map(([id, catId, name, price, mrp, unit, description], i): Product => {
    const cat = categories.find((c) => c.id === catId);
    if (!cat) throw new Error(`Unknown product category ${catId}`);
    const lowStockThreshold = rng.pick([5, 10, 15]);
    // A handful of products are deliberately low or out of stock for the admin inventory screens.
    const stock = i === 1 ? 3 : i === 11 ? 0 : i === 17 ? 6 : rng.int(20, 180);
    const ratingCount = rng.int(5, 300);
    const received = stock + rng.int(10, 60);
    stockHistory[id] = [
      { at: iso(addDays(now, -rng.int(30, 60))), delta: received, reason: 'Initial stock received', by: 'Priya Raghavan', balance: received },
      { at: iso(addDays(now, -rng.int(1, 29))), delta: -(received - stock), reason: 'Sales', by: 'System', balance: stock },
    ];
    return {
      id, categoryId: cat.id, categoryName: cat.name, name, slug: slugify(name), description, images: [img(id), img(`${id}-2`)],
      price, mrp, stock, lowStockThreshold, active: i !== 25 || rng.chance(0.5), rating: Math.round((3.8 + rng.next() * 1.2) * 10) / 10, ratingCount, unit,
    };
  });
  for (const c of categories) c.productsCount = products.filter((p) => p.categoryId === c.id && p.active).length;
  return { products, stockHistory };
}

const ORDER_CHAIN: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const ORDER_PLAN: readonly (readonly [OrderStatus, number])[] = [['DELIVERED', 55], ['OUT_FOR_DELIVERY', 6], ['SHIPPED', 8], ['PACKED', 6], ['CONFIRMED', 6], ['PLACED', 5], ['CANCELLED', 8], ['RETURNED', 3], ['REFUNDED', 3]];
const METHODS: readonly (readonly [PaymentMethod, number])[] = [['UPI', 55], ['CARD', 25], ['NETBANKING', 8], ['WALLET', 7], ['PAY_AFTER_SERVICE', 5]];

export const DELIVERY_FEE = 4900;
export const FREE_DELIVERY_ABOVE = 49900;
export const deliveryFor = (subtotal: number) => (subtotal === 0 || subtotal >= FREE_DELIVERY_ABOVE ? 0 : DELIVERY_FEE);

export function seedOrders(rng: Rng, now: Date, deps: { customers: Customer[]; addresses: Record<string, Address[]>; products: Product[] }): { orders: Order[]; transactions: Transaction[] } {
  const orders: Order[] = [];
  const transactions: Transaction[] = [];
  for (let i = 0; i < 40; i++) {
    const customer = i % 5 === 0 ? (deps.customers[0] as Customer) : rng.pick(deps.customers);
    const address = rng.pick(deps.addresses[customer.id] ?? []);
    const picks = rng.sample(deps.products, rng.int(1, 3));
    const items: ProductCartItem[] = picks.map((p) => ({ productId: p.id, name: p.name, imageUrl: p.images[0] ?? null, unitPrice: p.price, quantity: rng.int(1, 3), stock: p.stock }));
    const subtotal = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const delivery = deliveryFor(subtotal);
    const discount = rng.chance(0.15) ? 5000 : 0;
    const total = subtotal + delivery - discount;
    const status = rng.weighted(ORDER_PLAN);
    const createdAt = addDays(now, -rng.int(0, 45));
    const paymentMethod = rng.weighted(METHODS);
    const reached = status === 'CANCELLED' ? ORDER_CHAIN.slice(0, rng.int(1, 3)) : status === 'RETURNED' || status === 'REFUNDED' ? ORDER_CHAIN : ORDER_CHAIN.slice(0, ORDER_CHAIN.indexOf(status) + 1);
    const timeline: Order['timeline'] = reached.map((s, k) => ({ status: s, at: iso(addMinutes(createdAt, k * rng.int(120, 900))), note: s === 'SHIPPED' ? 'Handed to delivery partner' : undefined }));
    const lastAt = timeline[timeline.length - 1]?.at ?? iso(createdAt);
    if (status === 'CANCELLED') timeline.push({ status: 'CANCELLED', at: iso(addMinutes(lastAt, 60)), note: rng.pick(['Customer requested cancellation', 'Item out of stock']) });
    if (status === 'RETURNED' || status === 'REFUNDED') timeline.push({ status: 'RETURNED', at: iso(addMinutes(lastAt, 1440)), note: 'Damaged on arrival' });
    if (status === 'REFUNDED') timeline.push({ status: 'REFUNDED', at: iso(addMinutes(lastAt, 2880)) });
    const prepaid = paymentMethod !== 'PAY_AFTER_SERVICE';
    const paymentStatus: Order['paymentStatus'] = status === 'REFUNDED' ? 'REFUNDED' : status === 'CANCELLED' && prepaid ? 'REFUNDED' : status === 'DELIVERED' ? 'PAID' : prepaid ? 'PAID' : 'PAY_AFTER_SERVICE';
    const id = `ord_${String(i + 1).padStart(4, '0')}`;
    orders.push({
      id, reference: `FO-${5001 + i}`, customer: { id: customer.id, name: customer.name, phone: customer.phone }, items, address, status, paymentStatus, paymentMethod,
      subtotal, delivery, discount, total, createdAt: iso(createdAt), timeline,
      invoiceUrl: status === 'DELIVERED' ? `https://mock.fixit.in/invoices/${id}.pdf` : null,
      trackingRef: ORDER_CHAIN.indexOf(status) >= ORDER_CHAIN.indexOf('SHIPPED') || status === 'RETURNED' || status === 'REFUNDED' ? `DLV${rng.int(100000000, 999999999)}` : null,
    });
    if (prepaid) transactions.push({ id: `txn_${id}_p`, orderId: id, reference: `pay_${rng.int(1e9, 9e9).toString(16)}`, customer: { id: customer.id, name: customer.name }, amount: total, method: paymentMethod, status: paymentStatus === 'REFUNDED' ? 'REFUNDED' : 'SUCCESS', gatewayRef: `order_${rng.int(1e9, 9e9).toString(16)}`, createdAt: iso(addMinutes(createdAt, 1)), type: 'PAYMENT' });
    if (paymentStatus === 'REFUNDED') transactions.push({ id: `txn_${id}_r`, orderId: id, reference: `rfnd_${rng.int(1e9, 9e9).toString(16)}`, customer: { id: customer.id, name: customer.name }, amount: total, method: paymentMethod, status: 'SUCCESS', gatewayRef: null, createdAt: timeline[timeline.length - 1]?.at ?? iso(createdAt), type: 'REFUND' });
    customer.ordersCount += 1;
    if (status === 'DELIVERED') customer.totalSpent += total;
  }
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { orders, transactions };
}
