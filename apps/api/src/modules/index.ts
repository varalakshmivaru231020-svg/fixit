/** All API routes. Each module file owns one area of packages/api-client/src/endpoints.ts. */
import type { RouteDef } from '../http/route';
import { authRoutes } from './auth.routes';
import { catalogueRoutes } from './catalogue.routes';
import { customerRoutes } from './customer.routes';
import { bookingRoutes } from './booking.routes';
import { shopRoutes } from './shop.routes';
import { technicianRoutes } from './technician.routes';
import { adminOpsRoutes } from './admin-ops.routes';
import { adminCatalogueRoutes } from './admin-catalogue.routes';
import { adminFinanceRoutes } from './admin-finance.routes';
import { adminSystemRoutes } from './admin-system.routes';
import { adminShopRoutes } from './admin-shop.routes';
import { webhookRoutes } from './webhooks.routes';

export const routes: RouteDef[] = [
  ...webhookRoutes,
  ...authRoutes,
  ...catalogueRoutes,
  ...customerRoutes,
  ...bookingRoutes,
  ...shopRoutes,
  ...technicianRoutes,
  ...adminOpsRoutes,
  ...adminCatalogueRoutes,
  ...adminFinanceRoutes,
  ...adminSystemRoutes,
  ...adminShopRoutes,
];
