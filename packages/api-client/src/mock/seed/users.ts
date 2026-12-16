import type { Address, AdminRole, AdminUser, Customer, KycDocument, Permission, PermissionAction, PermissionModule, RoleDefinition, ServiceArea, ServiceCategory, Technician } from '../../types';
import { addDays, addMinutes, iso, type Rng } from '../util';

/* ---------------- Roles ---------------- */
const MODULES: PermissionModule[] = ['dashboard', 'bookings', 'customers', 'technicians', 'services', 'pricing', 'coupons', 'banners', 'payments', 'payouts', 'products', 'orders', 'reviews', 'reports', 'roles', 'settings'];
const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'delete', 'approve', 'export'];
const p = (module: PermissionModule, ...actions: PermissionAction[]): Permission[] => actions.map((a) => `${module}:${a}` as Permission);
const all = (module: PermissionModule) => p(module, ...ACTIONS);

export const ALL_PERMISSIONS: Permission[] = MODULES.flatMap((m) => all(m));

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: ALL_PERMISSIONS.filter((x) => !['roles:edit', 'roles:delete', 'roles:create', 'settings:delete'].includes(x)),
  OPERATIONS_MANAGER: [
    ...p('dashboard', 'view'), ...p('bookings', 'view', 'create', 'edit', 'delete', 'export'), ...p('customers', 'view', 'edit'),
    ...p('technicians', 'view', 'edit', 'approve'), ...p('services', 'view'), ...p('reviews', 'view', 'edit'),
    ...p('orders', 'view', 'edit'), ...p('payments', 'view'), ...p('payouts', 'view'), ...p('reports', 'view', 'export'),
  ],
  BOOKING_MANAGER: [
    ...p('dashboard', 'view'), ...p('bookings', 'view', 'create', 'edit', 'export'), ...p('customers', 'view'),
    ...p('technicians', 'view'), ...p('services', 'view'), ...p('coupons', 'view'), ...p('reviews', 'view'),
  ],
  TECHNICIAN_MANAGER: [
    ...p('dashboard', 'view'), ...p('technicians', 'view', 'create', 'edit', 'approve', 'export'), ...p('bookings', 'view'),
    ...p('reviews', 'view', 'edit'), ...p('payouts', 'view'), ...p('reports', 'view'),
  ],
  FINANCE_MANAGER: [
    ...p('dashboard', 'view'), ...p('payments', 'view', 'edit', 'export'), ...p('payouts', 'view', 'edit', 'approve', 'export'),
    ...p('pricing', 'view', 'edit'), ...p('reports', 'view', 'export'), ...p('bookings', 'view'), ...p('orders', 'view'), ...p('technicians', 'view'),
  ],
  CUSTOMER_SUPPORT: [
    ...p('dashboard', 'view'), ...p('customers', 'view'), ...p('bookings', 'view'), ...p('reviews', 'view'), ...p('orders', 'view'), ...p('technicians', 'view'),
  ],
};

const ROLE_META: Record<AdminRole, { label: string; description: string; name: string }> = {
  SUPER_ADMIN: { label: 'Super admin', description: 'Full access to every module, including roles and system settings.', name: 'Varun Krishnan' },
  ADMIN: { label: 'Admin', description: 'Day-to-day administration across all modules except role management.', name: 'Priya Raghavan' },
  OPERATIONS_MANAGER: { label: 'Operations manager', description: 'Runs bookings, assignments, technicians and customer operations.', name: 'Kiran Hegde' },
  BOOKING_MANAGER: { label: 'Booking manager', description: 'Creates and manages bookings and schedules.', name: 'Meghana Rao' },
  TECHNICIAN_MANAGER: { label: 'Technician manager', description: 'Onboards technicians and reviews KYC and performance.', name: 'Sandeep Nair' },
  FINANCE_MANAGER: { label: 'Finance manager', description: 'Payments, payouts, commissions and financial reports.', name: 'Anitha Menon' },
  CUSTOMER_SUPPORT: { label: 'Customer support', description: 'View-only access to customers, bookings, orders and reviews.', name: 'Rohit Shetty' },
};

export const ADMIN_PASSWORD = 'Admin@123';
export const adminEmailFor = (role: AdminRole) => `${role.toLowerCase()}@fixit.in`;

export function seedAdminUsers(now: Date): AdminUser[] {
  return (Object.keys(ROLE_META) as AdminRole[]).map((role, i) => ({
    id: `adm_${role.toLowerCase()}`, name: ROLE_META[role].name, email: adminEmailFor(role), role,
    permissions: [...ROLE_PERMISSIONS[role]], avatarUrl: `https://i.pravatar.cc/150?u=${role.toLowerCase()}`,
    lastLoginAt: iso(addMinutes(now, -(i + 1) * 97)), status: 'ACTIVE', mfaEnabled: role === 'SUPER_ADMIN',
  }));
}

export function seedRoles(users: AdminUser[]): RoleDefinition[] {
  return (Object.keys(ROLE_META) as AdminRole[]).map((role) => ({
    role, label: ROLE_META[role].label, description: ROLE_META[role].description,
    permissions: [...ROLE_PERMISSIONS[role]], usersCount: users.filter((u) => u.role === role).length, system: role === 'SUPER_ADMIN',
  }));
}

/* ---------------- Customers ---------------- */
const FIRST = ['Aarav', 'Priya', 'Rohan', 'Sneha', 'Vikram', 'Ananya', 'Karthik', 'Divya', 'Arjun', 'Meera', 'Suresh', 'Lakshmi', 'Rahul', 'Pooja', 'Nikhil', 'Kavya', 'Manoj', 'Shruti', 'Aditya', 'Deepa', 'Sanjay', 'Nandini', 'Varun', 'Ramya', 'Harish', 'Swati', 'Prakash', 'Anjali', 'Rajesh', 'Bhavana', 'Sandeep', 'Keerthi', 'Ganesh', 'Pallavi', 'Mohan', 'Ishita', 'Naveen', 'Rekha', 'Vivek', 'Shalini'];
const LAST = ['Sharma', 'Reddy', 'Rao', 'Nair', 'Iyer', 'Kumar', 'Patel', 'Gowda', 'Hegde', 'Menon', 'Shetty', 'Pillai', 'Bhat', 'Krishnan', 'Joshi', 'Verma', 'Naidu', 'Kulkarni', 'Desai', 'Murthy'];

const STREETS: Record<string, string[]> = {
  area_sudhama_nagar: ['4th Cross, Sudhama Nagar', 'Lalbagh Fort Road, Sudhama Nagar', '2nd Main, Sudhama Nagar', 'Sri Krishna Temple Street, Sudhama Nagar'],
  area_jayanagar: ['9th Block, Jayanagar', '4th T Block, Jayanagar', '30th Cross, Jayanagar 4th Block', 'Kanakapura Road, Jayanagar 7th Block'],
  area_btm_layout: ['16th Main, BTM 2nd Stage', '7th Cross, BTM 1st Stage', 'Mico Layout, BTM 2nd Stage', '29th Main, BTM Layout'],
  area_koramangala: ['80 Feet Road, Koramangala 4th Block', '5th Block, Koramangala', '1st A Cross, Koramangala 1st Block', 'Jyoti Nivas College Road, Koramangala 5th Block'],
};
const BUILDINGS = ['Prestige Residency', 'Sobha Elite', 'Brigade Gardenia', 'Mantri Elegance', 'Purva Heights', 'Shriram Spurthi', 'Nitesh Caesars Palace', 'Salarpuria Greenage', 'Adarsh Palm Retreat', 'Vaswani Reserve'];

export function seedCustomers(rng: Rng, now: Date): Customer[] {
  const customers: Customer[] = [];
  for (let i = 0; i < 40; i++) {
    const first = FIRST[i % FIRST.length] as string;
    const last = rng.pick(LAST);
    const name = `${first} ${last}`;
    const phone = i === 0 ? '9876543210' : `9${rng.int(100000000, 999999999)}`;
    customers.push({
      id: `cust_${String(i + 1).padStart(3, '0')}`, name, phone,
      email: rng.chance(0.8) ? `${first.toLowerCase()}.${last.toLowerCase()}${rng.int(1, 99)}@gmail.com` : null,
      avatarUrl: rng.chance(0.6) ? `https://i.pravatar.cc/150?u=cust${i + 1}` : null,
      status: i === 37 || i === 38 ? 'INACTIVE' : 'ACTIVE',
      createdAt: iso(addDays(now, -rng.int(5, 400))),
      bookingsCount: 0, ordersCount: 0, totalSpent: 0, rating: null,
    });
  }
  return customers;
}

export function seedAddresses(rng: Rng, customers: Customer[], areas: ServiceArea[]): Record<string, Address[]> {
  const out: Record<string, Address[]> = {};
  customers.forEach((c, ci) => {
    const n = rng.chance(0.4) ? 2 : 1;
    const list: Address[] = [];
    for (let j = 0; j < n; j++) {
      const area = ci === 0 && j === 0 ? (areas[0] as ServiceArea) : rng.pick(areas);
      const streets = STREETS[area.id] ?? ['Main Road'];
      list.push({
        id: `addr_${c.id}_${j + 1}`, label: j === 0 ? 'Home' : rng.pick(['Work', 'Other'] as const), contactName: c.name, contactPhone: c.phone,
        line1: `${rng.chance(0.5) ? `Flat ${rng.int(101, 1204)}, ${rng.pick(BUILDINGS)}` : `#${rng.int(1, 240)}, ${rng.int(1, 12)}th Main`}`,
        line2: rng.pick(streets), area: area.name, city: 'Bengaluru', state: 'Karnataka', pincode: rng.pick(area.pincodes),
        instructions: rng.chance(0.3) ? rng.pick(['Ring the bell twice', 'Call on arrival, lift on the left', 'Park near gate 2', 'Ask security for tower B']) : undefined,
        lat: 12.93 + rng.next() * 0.06, lng: 77.58 + rng.next() * 0.06, isDefault: j === 0,
      });
    }
    out[c.id] = list;
  });
  return out;
}

/* ---------------- Technicians ---------------- */
const TECH_NAMES = ['Ravi Kumar', 'Manjunath Gowda', 'Suresh Babu', 'Mohammed Irfan', 'Prakash Shetty', 'Venkatesh Rao', 'Shankar Naik', 'Anil Yadav', 'Rajesh Pillai', 'Santosh Hegde', 'Nagaraj M', 'Imran Khan', 'Lokesh Reddy', 'Kiran Kumar', 'Basavaraj Patil', 'Harish Nair', 'Dinesh Verma', 'Mahesh Iyer', 'Girish Bhat', 'Sunil Joshi', 'Arun Murthy', 'Raghu Naidu', 'Vijay Kulkarni', 'Srinivas Desai', 'Umesh Shetty'];
const SKILLS: Record<string, string[]> = {
  cat_ac: ['Split AC servicing', 'Gas charging', 'AC installation', 'Compressor diagnosis'],
  cat_cleaning: ['Deep cleaning', 'Sofa shampooing', 'Kitchen degreasing', 'Bathroom descaling'],
  cat_electrician: ['House wiring', 'Fan installation', 'Inverter setup', 'MCB repair'],
  cat_plumber: ['Leak repair', 'Sanitary fitting', 'Geyser installation', 'Drain cleaning'],
  cat_appliances: ['Washing machine repair', 'Refrigerator repair', 'Microwave repair', 'RO servicing'],
  cat_painting: ['Interior painting', 'Putty & primer', 'Waterproofing', 'Texture finishes'],
  cat_carpenter: ['Furniture assembly', 'Lock fitting', 'Modular repairs', 'Laminate work'],
  cat_pest: ['Gel baiting', 'Termite drilling', 'Fogging', 'Bed bug treatment'],
};
const KYC_STATUS_PLAN: Technician['kycStatus'][] = [
  ...Array<Technician['kycStatus']>(19).fill('APPROVED'), 'SUBMITTED', 'UNDER_REVIEW', 'SUBMITTED', 'SUSPENDED', 'SUSPENDED', 'REJECTED',
];

export function seedTechnicians(rng: Rng, now: Date, categories: ServiceCategory[], areas: ServiceArea[]): Technician[] {
  const catIds = categories.map((c) => c.id);
  return TECH_NAMES.map((name, i): Technician => {
    const kycStatus = KYC_STATUS_PLAN[i] ?? 'APPROVED';
    // Guarantee category coverage: the first 8 approved techs each take one category, then extras.
    const primary = i < catIds.length ? (catIds[i] as string) : rng.pick(catIds);
    const categoryIds = rng.chance(0.4) ? [primary, rng.pick(catIds.filter((c) => c !== primary))] : [primary];
    const skills = categoryIds.flatMap((c) => rng.sample(SKILLS[c] ?? [], rng.int(2, 3)));
    const joinedAt = addDays(now, -rng.int(20, 700));
    const approved = kycStatus === 'APPROVED';
    const ratingCount = approved ? rng.int(15, 400) : 0;
    const docTypes: KycDocument['type'][] = ['AADHAAR', 'PAN', 'PHOTO', 'ADDRESS_PROOF', 'CERTIFICATE'];
    const kycDocuments: KycDocument[] = docTypes.slice(0, kycStatus === 'SUBMITTED' ? 3 : 5).map((type, j) => ({
      id: `kyc_${i + 1}_${j + 1}`, type, fileName: `${type.toLowerCase()}_${name.split(' ')[0]?.toLowerCase()}.${type === 'PHOTO' ? 'jpg' : 'pdf'}`,
      uploadedAt: iso(addDays(joinedAt, rng.int(0, 3))),
      status: kycStatus === 'APPROVED' || kycStatus === 'SUSPENDED' ? 'VERIFIED' : kycStatus === 'REJECTED' && type === 'PAN' ? 'REJECTED' : kycStatus === 'REJECTED' ? 'VERIFIED' : 'PENDING',
      note: kycStatus === 'REJECTED' && type === 'PAN' ? 'Name on PAN does not match Aadhaar' : undefined,
    }));
    const phone = i === 0 ? '9876501234' : `9${rng.int(100000000, 999999999)}`;
    const firstName = name.split(' ')[0] ?? name;
    return {
      id: `tech_${String(i + 1).padStart(3, '0')}`, name, phone,
      email: rng.chance(0.6) ? `${firstName.toLowerCase()}.tech${i + 1}@gmail.com` : null,
      avatarUrl: `https://i.pravatar.cc/150?u=tech${i + 1}`,
      kycStatus, online: approved && (i === 0 || rng.chance(0.55)), active: approved,
      skills, categoryIds, serviceAreaIds: rng.chance(0.5) ? areas.map((a) => a.id) : rng.sample(areas.map((a) => a.id), rng.int(2, 3)),
      rating: approved ? Math.round((3.8 + rng.next() * 1.2) * 10) / 10 : 0, ratingCount,
      jobsCompleted: approved ? Math.round(ratingCount * (1.3 + rng.next())) : 0, jobsThisMonth: 0,
      experienceYears: rng.int(1, 14), joinedAt: iso(joinedAt),
      lastActiveAt: approved ? iso(addMinutes(now, -rng.int(2, 2000))) : null, currentLoad: 0,
      bank: kycStatus === 'SUBMITTED' ? null : { accountHolder: name, accountNumberMasked: `XXXX${rng.int(1000, 9999)}`, ifsc: rng.pick(['HDFC0001234', 'SBIN0004567', 'ICIC0000891', 'KARB0000321', 'CNRB0002211']), verified: approved },
      kycDocuments, rejectionReason: kycStatus === 'REJECTED' ? 'PAN details could not be verified. Please re-upload a clear copy.' : null,
    };
  });
}
