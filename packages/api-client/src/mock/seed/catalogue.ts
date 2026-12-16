import type { Banner, CommissionRule, Coupon, Service, ServiceArea, ServiceCategory, ServiceOption } from '../../types';
import { addDays, iso, slugify, type Rng } from '../util';

const img = (seed: string, w = 640, h = 480) => `https://picsum.photos/seed/${seed}/${w}/${h}`;

export function seedAreas(): ServiceArea[] {
  return [
    { id: 'area_sudhama_nagar', name: 'Sudhama Nagar', city: 'Bengaluru', pincodes: ['560027'], active: true },
    { id: 'area_jayanagar', name: 'Jayanagar', city: 'Bengaluru', pincodes: ['560011', '560041', '560069', '560070'], active: true },
    { id: 'area_btm_layout', name: 'BTM Layout', city: 'Bengaluru', pincodes: ['560029', '560068', '560076'], active: true },
    { id: 'area_koramangala', name: 'Koramangala', city: 'Bengaluru', pincodes: ['560034', '560047', '560095'], active: true },
  ];
}

export function seedCategories(): ServiceCategory[] {
  const defs: [string, string, string, string][] = [
    ['cat_ac', 'AC Repair', 'air-vent', 'Servicing, gas refill, installation and repair for split and window ACs.'],
    ['cat_cleaning', 'Cleaning', 'sparkles', 'Deep cleaning for homes, kitchens, bathrooms, sofas and carpets.'],
    ['cat_electrician', 'Electrician', 'zap', 'Switches, wiring, fans, inverters and electrical repairs.'],
    ['cat_plumber', 'Plumber', 'droplets', 'Leaks, taps, basins, geysers and drain unblocking.'],
    ['cat_appliances', 'Appliances', 'washing-machine', 'Washing machine, fridge, microwave, chimney and RO repairs.'],
    ['cat_painting', 'Painting', 'paint-roller', 'Interior painting, touch-ups and waterproofing.'],
    ['cat_carpenter', 'Carpenter', 'hammer', 'Furniture assembly, locks, drawers and modular repairs.'],
    ['cat_pest', 'Pest Control', 'bug', 'Cockroach, termite, bed bug and mosquito treatments.'],
  ];
  return defs.map(([id, name, iconKey, description], i) => ({
    id, name, slug: slugify(name), iconKey, imageUrl: img(id, 480, 320), description, displayOrder: i + 1, active: true, servicesCount: 0,
    ...(CATEGORY_CONTENT[id] ?? {}),
  }));
}

/** Category-page content for the categories that need more than the defaults (see content.ts). */
const CATEGORY_CONTENT: Record<string, Pick<ServiceCategory, 'highlights' | 'process' | 'faqs' | 'warrantyNote'>> = {
  cat_ac: {
    highlights: ['AC-certified technicians', 'Free gas-level check with every service', '30-day warranty on repaired parts', 'Fixed rate card, no haggling'],
    process: [
      { title: 'Pre-service check', body: 'The technician measures cooling and checks the gas level before touching anything.' },
      { title: 'Diagnosis', body: 'You get a clear explanation of the fault and a quote for any part or gas needed.' },
      { title: 'Repair or service', body: 'Work starts only after you approve the quote in the app.' },
      { title: 'Test and clean-up', body: 'Cooling is tested again and the work area is left clean.' },
    ],
    faqs: [
      { q: 'Does the technician bring a ladder?', a: 'Technicians carry their tools but not a ladder. If your outdoor unit is above reach, please arrange one.' },
      { q: 'Is gas refill included in a service?', a: 'No. A service covers cleaning and checks. If gas is low, the technician quotes the refill separately before doing it.' },
      { q: 'What does the warranty cover?', a: 'Repaired components are covered for 30 days. If the same fault returns, the revisit is free.' },
    ],
    warrantyNote: '30-day warranty on repaired components',
  },
  cat_cleaning: {
    highlights: ['Trained, uniformed cleaners', 'Professional machines and eco-friendly chemicals', 'Checklist-based cleaning you can review', 'Re-clean within 24 hours if you are not happy'],
    process: [
      { title: 'Walk-through', body: 'The team inspects the space with you and confirms what is included.' },
      { title: 'Dry cleaning', body: 'Dusting, cobweb removal and vacuuming of every surface.' },
      { title: 'Wet cleaning', body: 'Machine scrubbing of floors, bathrooms and kitchen surfaces.' },
      { title: 'Final check', body: 'You walk through the checklist with the team before they leave.' },
    ],
    faqs: [
      { q: 'Do I need to provide anything?', a: 'Only water and electricity. The team brings machines, chemicals and consumables.' },
      { q: 'How long does a deep clean take?', a: 'Two to six hours depending on the size of the home and how many people are on the team.' },
      { q: 'What if I am not satisfied?', a: 'Tell us within 24 hours and we re-clean the areas you flag at no charge.' },
    ],
    warrantyNote: 'Free re-clean within 24 hours',
  },
};

interface SvcDef { id: string; cat: string; name: string; desc: string; price: number; visit: number; duration: number; warranty?: number | null; options?: [string, number, string?][]; extra?: [string, number, boolean][]; tags?: string[] }

const SERVICE_DEFS: SvcDef[] = [
  // AC Repair
  { id: 'svc_split_ac_service', cat: 'cat_ac', name: 'Split AC service', desc: 'Complete wet service of indoor and outdoor unit: filter wash, coil cleaning, drain flush and a 10-point performance check.', price: 49900, visit: 4900, duration: 60, warranty: 30, options: [['Anti-rust coating', 29900, 'Protective coating on the outdoor coil'], ['Jet pump deep clean', 19900, 'High-pressure foam cleaning of indoor coil']], tags: ['popular', 'summer'] },
  { id: 'svc_window_ac_service', cat: 'cat_ac', name: 'Window AC service', desc: 'Full service of your window AC including filter, coil and blower cleaning with a cooling check.', price: 44900, visit: 4900, duration: 60, warranty: 30 },
  { id: 'svc_ac_gas_refill', cat: 'cat_ac', name: 'AC gas refill (top-up)', desc: 'Leak test, vacuuming and refrigerant top-up for R22 / R32 / R410A units. Price covers gas up to 1.5 ton.', price: 249900, visit: 4900, duration: 90, warranty: 90, extra: [['Gas for 2 ton unit', 50000, true]] },
  { id: 'svc_ac_install', cat: 'cat_ac', name: 'Split AC installation', desc: 'Mounting of indoor and outdoor units, copper piping up to 3 m, drain pipe, wiring and test run.', price: 149900, visit: 0, duration: 120, warranty: 180, extra: [['Core-cutting through wall', 30000, true], ['Outdoor stand', 69900, true]] },
  { id: 'svc_ac_uninstall', cat: 'cat_ac', name: 'AC uninstallation', desc: 'Safe gas pump-down, removal of indoor and outdoor units and packing for transport.', price: 69900, visit: 0, duration: 60 },
  { id: 'svc_ac_repair', cat: 'cat_ac', name: 'AC repair & diagnosis', desc: 'Technician visit to diagnose cooling, noise, water leakage or electrical issues. Spare parts quoted separately.', price: 29900, visit: 0, duration: 45, warranty: 30, tags: ['repair'] },
  // Cleaning
  { id: 'svc_home_deep_clean_2bhk', cat: 'cat_cleaning', name: 'Full home deep cleaning (2 BHK)', desc: 'Kitchen, 2 bathrooms, bedrooms, hall and balcony. Includes machine scrubbing of floors, fan and window cleaning.', price: 399900, visit: 0, duration: 240, options: [['Fridge interior cleaning', 39900], ['Balcony pressure wash', 29900]], tags: ['popular'] },
  { id: 'svc_home_deep_clean_3bhk', cat: 'cat_cleaning', name: 'Full home deep cleaning (3 BHK)', desc: 'Kitchen, 3 bathrooms, bedrooms, hall and balconies with professional equipment and eco-friendly chemicals.', price: 549900, visit: 0, duration: 300, options: [['Fridge interior cleaning', 39900], ['Balcony pressure wash', 29900]] },
  { id: 'svc_bathroom_deep_clean', cat: 'cat_cleaning', name: 'Bathroom deep cleaning', desc: 'Descaling of tiles, taps and WC, mirror and exhaust cleaning, drain sanitisation. Per bathroom.', price: 79900, visit: 0, duration: 60, tags: ['popular'] },
  { id: 'svc_kitchen_deep_clean', cat: 'cat_cleaning', name: 'Kitchen deep cleaning', desc: 'Degreasing of chimney exterior, hob, cabinets (outside), tiles, sink and floor. Appliance exteriors included.', price: 189900, visit: 0, duration: 120, options: [['Cabinet interiors (empty)', 59900]] },
  { id: 'svc_sofa_cleaning', cat: 'cat_cleaning', name: 'Sofa shampooing (per seat)', desc: 'Vacuuming, foam shampooing and dry extraction of fabric sofas. Removes dust mites and stains.', price: 19900, visit: 9900, duration: 60 },
  { id: 'svc_carpet_cleaning', cat: 'cat_cleaning', name: 'Carpet shampooing', desc: 'Machine shampooing and extraction for carpets up to 8x10 ft.', price: 99900, visit: 0, duration: 90 },
  // Electrician
  { id: 'svc_switch_socket', cat: 'cat_electrician', name: 'Switch / socket replacement', desc: 'Replacement of faulty switch, socket or regulator. Up to 2 points. Modular fittings quoted separately.', price: 14900, visit: 4900, duration: 30, warranty: 30 },
  { id: 'svc_fan_install', cat: 'cat_electrician', name: 'Ceiling fan installation', desc: 'Installation or replacement of a ceiling fan including hook check and balancing.', price: 29900, visit: 0, duration: 45, warranty: 30, options: [['Fan uninstallation', 9900]] },
  { id: 'svc_wiring_repair', cat: 'cat_electrician', name: 'Wiring fault repair', desc: 'Tracing and repair of short circuits, loose connections and burnt wiring for one circuit.', price: 39900, visit: 4900, duration: 60, warranty: 30, tags: ['repair'] },
  { id: 'svc_inverter_install', cat: 'cat_electrician', name: 'Inverter & battery installation', desc: 'Installation of inverter with battery, changeover wiring to selected points.', price: 79900, visit: 0, duration: 90, warranty: 90 },
  { id: 'svc_mcb_repair', cat: 'cat_electrician', name: 'MCB / fuse box repair', desc: 'Diagnosis and replacement of tripping MCBs, loose busbar connections and distribution board tidy-up.', price: 24900, visit: 4900, duration: 45, warranty: 30 },
  // Plumber
  { id: 'svc_tap_repair', cat: 'cat_plumber', name: 'Tap repair / replacement', desc: 'Fix dripping or jammed taps, replace cartridge or washer. Up to 2 taps.', price: 19900, visit: 4900, duration: 30, warranty: 30, tags: ['popular'] },
  { id: 'svc_leak_fix', cat: 'cat_plumber', name: 'Pipe leakage fix', desc: 'Locate and fix visible pipe leaks under sinks, behind WCs and on exposed lines.', price: 29900, visit: 4900, duration: 45, warranty: 30, tags: ['repair'] },
  { id: 'svc_basin_install', cat: 'cat_plumber', name: 'Wash basin installation', desc: 'Install wash basin with waste coupling, bottle trap and angle valves.', price: 69900, visit: 0, duration: 90, warranty: 90 },
  { id: 'svc_geyser_install', cat: 'cat_plumber', name: 'Geyser installation', desc: 'Mounting, inlet/outlet connections and electrical hook-up for storage geysers up to 25 L.', price: 59900, visit: 0, duration: 60, warranty: 90, extra: [['Wall anchor bolts', 9900, false]] },
  { id: 'svc_drain_unblock', cat: 'cat_plumber', name: 'Drain unblocking', desc: 'Clearing of blocked kitchen or bathroom drains with drain machine and enzyme treatment.', price: 49900, visit: 0, duration: 60, warranty: 15 },
  // Appliances
  { id: 'svc_washing_machine_repair', cat: 'cat_appliances', name: 'Washing machine repair', desc: 'Diagnosis and repair of drainage, spin, noise and power faults. Parts quoted separately.', price: 39900, visit: 0, duration: 60, warranty: 30, tags: ['repair'] },
  { id: 'svc_fridge_repair', cat: 'cat_appliances', name: 'Refrigerator repair', desc: 'Cooling, compressor, thermostat and door seal issues for single and double door fridges.', price: 44900, visit: 0, duration: 60, warranty: 30, tags: ['repair'] },
  { id: 'svc_microwave_repair', cat: 'cat_appliances', name: 'Microwave repair', desc: 'Heating, turntable, panel and door issues for solo, grill and convection microwaves.', price: 34900, visit: 0, duration: 45, warranty: 30 },
  { id: 'svc_chimney_cleaning', cat: 'cat_appliances', name: 'Chimney deep cleaning', desc: 'Dismantling and degreasing of filters, motor housing and hood with suction test.', price: 99900, visit: 0, duration: 90, warranty: 30 },
  { id: 'svc_ro_service', cat: 'cat_appliances', name: 'RO water purifier service', desc: 'Filter and membrane check, sediment and carbon filter replacement, TDS check.', price: 49900, visit: 0, duration: 60, warranty: 90, options: [['Membrane replacement', 199900], ['UV lamp replacement', 89900]] },
  // Painting
  { id: 'svc_paint_1bhk', cat: 'cat_painting', name: '1 BHK interior painting', desc: 'Two coats of premium emulsion on walls and ceilings with putty touch-up and masking. Up to 500 sq ft carpet area.', price: 1499900, visit: 0, duration: 480, warranty: 365, options: [['Textured accent wall', 499900]] },
  { id: 'svc_wall_touchup', cat: 'cat_painting', name: 'Wall touch-up & patch repair', desc: 'Crack filling, patching and colour-matched touch-up for up to 2 walls.', price: 99900, visit: 4900, duration: 180, warranty: 90 },
  { id: 'svc_waterproofing', cat: 'cat_painting', name: 'Bathroom / terrace waterproofing', desc: 'Surface prep and two coats of acrylic waterproofing for up to 100 sq ft.', price: 249900, visit: 0, duration: 240, warranty: 365 },
  // Carpenter
  { id: 'svc_furniture_assembly', cat: 'cat_carpenter', name: 'Furniture assembly', desc: 'Assembly of flat-pack beds, wardrobes, tables and shelves. Up to 2 items.', price: 49900, visit: 0, duration: 90 },
  { id: 'svc_door_lock_repair', cat: 'cat_carpenter', name: 'Door lock repair / replacement', desc: 'Repair of jammed locks, latch alignment or replacement of lock set. Lock cost extra.', price: 29900, visit: 4900, duration: 45, warranty: 30 },
  { id: 'svc_drawer_channel', cat: 'cat_carpenter', name: 'Drawer channel & hinge repair', desc: 'Replacement of telescopic channels and soft-close hinges. Up to 4 units.', price: 34900, visit: 4900, duration: 60, warranty: 30 },
  { id: 'svc_modular_kitchen_repair', cat: 'cat_carpenter', name: 'Modular kitchen repair', desc: 'Shutter alignment, laminate peeling fix, hardware replacement and skirting repair.', price: 79900, visit: 4900, duration: 120, warranty: 90 },
  // Pest control
  { id: 'svc_cockroach_control', cat: 'cat_pest', name: 'Cockroach & ant control', desc: 'Gel baiting in kitchen and bathrooms plus spray treatment. Safe for kids and pets after 2 hours.', price: 89900, visit: 0, duration: 60, warranty: 90, tags: ['popular'] },
  { id: 'svc_termite_treatment', cat: 'cat_pest', name: 'Termite treatment', desc: 'Drill-fill-seal treatment along skirting and woodwork with 1-year warranty. Up to 1000 sq ft.', price: 349900, visit: 0, duration: 180, warranty: 365 },
  { id: 'svc_bedbug_treatment', cat: 'cat_pest', name: 'Bed bug treatment (2 visits)', desc: 'Two-stage spray treatment of mattresses, bed frames and upholstery, 15 days apart.', price: 199900, visit: 0, duration: 120, warranty: 90 },
  { id: 'svc_mosquito_fogging', cat: 'cat_pest', name: 'Mosquito fogging', desc: 'Indoor and balcony fogging with WHO-approved chemicals for apartments up to 3 BHK.', price: 99900, visit: 0, duration: 60, warranty: 30 },
];

export function seedServices(rng: Rng, categories: ServiceCategory[], areas: ServiceArea[]): Service[] {
  const areaIds = areas.map((a) => a.id);
  const services = SERVICE_DEFS.map((d, i): Service => {
    const cat = categories.find((c) => c.id === d.cat);
    if (!cat) throw new Error(`Unknown category ${d.cat}`);
    const options: ServiceOption[] = (d.options ?? []).map(([name, price, description], j) => ({ id: `${d.id}_opt${j + 1}`, name, price, description }));
    const ratingCount = rng.int(40, 900);
    const rating = Math.round((3.9 + rng.next() * 1.0) * 10) / 10;
    return {
      id: d.id, categoryId: cat.id, categoryName: cat.name, name: d.name, slug: slugify(d.name), description: d.desc,
      images: [img(d.id), img(`${d.id}-2`), img(`${d.id}-3`)],
      price: d.price, visitFee: d.visit, durationMinutes: d.duration, taxRatePercent: 18, warrantyDays: d.warranty ?? null,
      additionalCharges: (d.extra ?? []).map(([label, amount, optional]) => ({ label, amount, optional })),
      options, serviceAreaIds: rng.chance(0.85) ? areaIds : rng.sample(areaIds, 3),
      active: i !== SERVICE_DEFS.length - 1 || rng.chance(0.5) ? true : false,
      rating, ratingCount, completedCount: Math.round(ratingCount * (1.6 + rng.next())), tags: d.tags ?? [],
    };
  });
  for (const c of categories) c.servicesCount = services.filter((s) => s.categoryId === c.id && s.active).length;
  return services;
}

export const FAQS = [
  { q: 'How do I book a service?', a: 'Pick a service, choose a date and time slot, add your address and pay online or after the service. You will get a confirmation with the technician details.' },
  { q: 'Can I cancel or reschedule?', a: 'Yes. Cancellation is free up to 2 hours before the slot. After that a 20% cancellation fee applies. You can reschedule once for free from the booking page.' },
  { q: 'Are spare parts included?', a: 'Service charges cover labour and consumables listed on the service page. Spare parts are quoted on site and added only after you approve them in the app.' },
  { q: 'Is there a warranty?', a: 'Most repairs carry a 30-day service warranty. If the same issue recurs within the warranty period, we fix it free of charge.' },
  { q: 'How are technicians verified?', a: 'Every FixiT technician goes through Aadhaar and PAN verification, a skills assessment and a background check before activation.' },
  { q: 'Which areas do you serve?', a: 'We currently serve Sudhama Nagar, Jayanagar, BTM Layout and Koramangala in Bengaluru. Enter your pincode to check availability.' },
];

export function seedBanners(now: Date): Banner[] {
  return [
    { id: 'bnr_summer_ac', title: 'Beat the heat: AC service at ₹499', description: 'Flat pricing on split AC servicing this month. Includes free gas check.', imageUrl: img('banner-ac', 1200, 500), actionType: 'SERVICE', actionValue: 'svc_split_ac_service', startsAt: iso(addDays(now, -20)), endsAt: iso(addDays(now, 40)), active: true, displayOrder: 1 },
    { id: 'bnr_first_booking', title: '₹100 off your first booking', description: 'Use code FIXIT100 at checkout.', imageUrl: img('banner-coupon', 1200, 500), actionType: 'COUPON', actionValue: 'FIXIT100', startsAt: iso(addDays(now, -60)), endsAt: iso(addDays(now, 120)), active: true, displayOrder: 2 },
    { id: 'bnr_deep_clean', title: 'Festive deep cleaning', description: 'Book full home deep cleaning and get fridge cleaning free.', imageUrl: img('banner-cleaning', 1200, 500), actionType: 'CATEGORY', actionValue: 'cat_cleaning', startsAt: iso(addDays(now, -5)), endsAt: iso(addDays(now, 25)), active: true, displayOrder: 3 },
  ];
}

export function seedCoupons(now: Date): Coupon[] {
  return [
    { id: 'cpn_fixit100', code: 'FIXIT100', type: 'FLAT', value: 10000, maxDiscount: null, minAmount: 49900, validFrom: iso(addDays(now, -90)), validTo: iso(addDays(now, 120)), usageLimit: 5000, perUserLimit: 1, usedCount: 812, eligibleServiceIds: [], firstBookingOnly: true, active: true, description: 'Flat ₹100 off your first booking' },
    { id: 'cpn_welcome20', code: 'WELCOME20', type: 'PERCENT', value: 20, maxDiscount: 20000, minAmount: 29900, validFrom: iso(addDays(now, -30)), validTo: iso(addDays(now, 60)), usageLimit: 2000, perUserLimit: 2, usedCount: 433, eligibleServiceIds: [], firstBookingOnly: false, active: true, description: '20% off up to ₹200' },
    { id: 'cpn_accare15', code: 'ACCARE15', type: 'PERCENT', value: 15, maxDiscount: 50000, minAmount: 49900, validFrom: iso(addDays(now, -10)), validTo: iso(addDays(now, 45)), usageLimit: null, perUserLimit: null, usedCount: 128, eligibleServiceIds: ['svc_split_ac_service', 'svc_window_ac_service', 'svc_ac_gas_refill', 'svc_ac_repair'], firstBookingOnly: false, active: true, description: '15% off AC services' },
    { id: 'cpn_clean200', code: 'CLEAN200', type: 'FLAT', value: 20000, maxDiscount: null, minAmount: 199900, validFrom: iso(addDays(now, -5)), validTo: iso(addDays(now, 25)), usageLimit: 500, perUserLimit: 1, usedCount: 61, eligibleServiceIds: ['svc_home_deep_clean_2bhk', 'svc_home_deep_clean_3bhk', 'svc_kitchen_deep_clean'], firstBookingOnly: false, active: true, description: '₹200 off deep cleaning above ₹1,999' },
    { id: 'cpn_monsoon50', code: 'MONSOON50', type: 'FLAT', value: 5000, maxDiscount: null, minAmount: 19900, validFrom: iso(addDays(now, -120)), validTo: iso(addDays(now, -30)), usageLimit: 1000, perUserLimit: 1, usedCount: 1000, eligibleServiceIds: [], firstBookingOnly: false, active: true, description: 'Monsoon special ₹50 off (expired)' },
    { id: 'cpn_fixit500', code: 'FIXIT500', type: 'FLAT', value: 50000, maxDiscount: null, minAmount: 999900, validFrom: iso(addDays(now, -2)), validTo: iso(addDays(now, 90)), usageLimit: 100, perUserLimit: 1, usedCount: 0, eligibleServiceIds: [], firstBookingOnly: false, active: false, description: '₹500 off painting & big jobs (draft)' },
  ];
}

export function seedCommissionRules(now: Date): CommissionRule[] {
  return [
    { id: 'cr_global', scope: 'GLOBAL', scopeId: null, scopeName: 'All services', ratePercent: 20, minPlatformFee: 4900, effectiveFrom: iso(addDays(now, -180)), active: true },
    { id: 'cr_painting', scope: 'CATEGORY', scopeId: 'cat_painting', scopeName: 'Painting', ratePercent: 15, minPlatformFee: 9900, effectiveFrom: iso(addDays(now, -90)), active: true },
    { id: 'cr_ac_install', scope: 'SERVICE', scopeId: 'svc_ac_install', scopeName: 'Split AC installation', ratePercent: 18, minPlatformFee: 9900, effectiveFrom: iso(addDays(now, -45)), active: true },
    { id: 'cr_pest_old', scope: 'CATEGORY', scopeId: 'cat_pest', scopeName: 'Pest Control', ratePercent: 25, minPlatformFee: 4900, effectiveFrom: iso(addDays(now, -300)), active: false },
  ];
}
