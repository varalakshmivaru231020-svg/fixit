/**
 * FixiT REST contract, v1. PROPOSED — pending backend approval.
 * Every frontend calls the backend only through these functions, so a path or shape change is made once.
 * Base path: /api/v1. Auth: Bearer access token; refresh via POST /auth/refresh.
 * List endpoints accept page, pageSize, sort (field:asc|desc), q, and typed filters; they return Paginated<T>.
 */
import type { Http } from './http';
import type * as T from './types';

export interface ListParams { page?: number; pageSize?: number; sort?: string; q?: string; [k: string]: string | number | boolean | undefined | null }

export function createApi(http: Http) {
  return {
    /* ---------------- Auth (shared by customer + technician apps) ---------------- */
    auth: {
      requestOtp: (phone: string, audience: 'CUSTOMER' | 'TECHNICIAN') => http.post<{ requestId: string; resendAfterSeconds: number; expiresInSeconds: number }>('/auth/otp/request', { phone, audience }),
      verifyOtp: (requestId: string, otp: string) => http.post<{ session: T.Session; isNewUser: boolean }>('/auth/otp/verify', { requestId, otp }),
      refresh: (refreshToken: string) => http.post<T.Session>('/auth/refresh', { refreshToken }),
      logout: () => http.post<void>('/auth/logout'),
      adminLogin: (email: string, password: string, mfaCode?: string) => http.post<{ session: T.Session; user: T.AdminUser; mfaRequired?: boolean }>('/auth/admin/login', { email, password, mfaCode }),
      adminForgotPassword: (email: string) => http.post<void>('/auth/admin/forgot-password', { email }),
      adminResetPassword: (token: string, password: string) => http.post<void>('/auth/admin/reset-password', { token, password }),
      me: () => http.get<T.Customer | T.AdminUser | T.Technician>('/auth/me'),
      registerDevice: (fcmToken: string, platform: 'ANDROID' | 'IOS' | 'WEB') => http.post<void>('/auth/devices', { fcmToken, platform }),
    },

    /* ---------------- Public catalogue ---------------- */
    catalogue: {
      categories: () => http.get<T.ServiceCategory[]>('/catalogue/categories'),
      category: (idOrSlug: string, areaId?: string) => http.get<T.CategoryDetail>(`/catalogue/categories/${idOrSlug}`, { query: { areaId } }),
      services: (params: ListParams & { categoryId?: string; areaId?: string; minPrice?: number; maxPrice?: number; sort?: 'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest' }) => http.get<T.Paginated<T.Service>>('/catalogue/services', { query: params }),
      service: (idOrSlug: string) => http.get<T.Service>(`/catalogue/services/${idOrSlug}`),
      featured: (areaId?: string) => http.get<{ popular: T.Service[]; recommended: T.Service[]; recent: T.Service[]; newest?: T.Service[]; categories?: T.FeaturedCategory[] }>('/catalogue/featured', { query: { areaId } }),
      banners: () => http.get<T.Banner[]>('/catalogue/banners'),
      areas: () => http.get<T.ServiceArea[]>('/catalogue/areas'),
      checkArea: (pincode: string) => http.get<{ serviceable: boolean; area?: T.ServiceArea }>('/catalogue/areas/check', { query: { pincode } }),
      slots: (serviceIds: string[], date: string, areaId?: string) => http.get<T.TimeSlot[]>('/catalogue/slots', { query: { serviceIds: serviceIds.join(','), date, areaId } }),
      reviews: (serviceId: string, params?: ListParams) => http.get<T.Paginated<T.Review>>(`/catalogue/services/${serviceId}/reviews`, { query: params }),
      faqs: () => http.get<{ q: string; a: string }[]>('/catalogue/faqs'),
    },

    /* ---------------- Customer (self) ---------------- */
    customer: {
      profile: () => http.get<T.Customer>('/me'),
      updateProfile: (data: Partial<Pick<T.Customer, 'name' | 'email'>>) => http.patch<T.Customer>('/me', data),
      requestDeletion: (reason: string) => http.post<void>('/me/deletion-request', { reason }),
      addresses: () => http.get<T.Address[]>('/me/addresses'),
      createAddress: (data: Omit<T.Address, 'id'>) => http.post<T.Address>('/me/addresses', data),
      updateAddress: (id: string, data: Partial<Omit<T.Address, 'id'>>) => http.patch<T.Address>(`/me/addresses/${id}`, data),
      deleteAddress: (id: string) => http.delete<void>(`/me/addresses/${id}`),
      notifications: (params?: ListParams) => http.get<T.Paginated<T.Notification>>('/me/notifications', { query: params }),
      markNotificationsRead: (ids?: string[]) => http.post<void>('/me/notifications/read', { ids }),
      coupons: () => http.get<T.Coupon[]>('/me/coupons'),
      transactions: (params?: ListParams) => http.get<T.Paginated<T.Transaction>>('/me/transactions', { query: params }),
      tickets: () => http.get<T.SupportTicket[]>('/me/support/tickets'),
      createTicket: (data: { subject: string; message: string; bookingId?: string; orderId?: string }) => http.post<T.SupportTicket>('/me/support/tickets', data),
      replyTicket: (id: string, message: string) => http.post<T.SupportTicket>(`/me/support/tickets/${id}/messages`, { message }),
    },

    /* ---------------- Service cart & booking ---------------- */
    cart: {
      get: () => http.get<T.Cart>('/me/cart'),
      addItem: (serviceId: string, optionIds: string[] = [], quantity = 1) => http.post<T.Cart>('/me/cart/items', { serviceId, optionIds, quantity }),
      updateItem: (serviceId: string, quantity: number, optionIds?: string[]) => http.patch<T.Cart>(`/me/cart/items/${serviceId}`, { quantity, optionIds }),
      removeItem: (serviceId: string) => http.delete<T.Cart>(`/me/cart/items/${serviceId}`),
      applyCoupon: (code: string) => http.post<T.Cart>('/me/cart/coupon', { code }),
      removeCoupon: () => http.delete<T.Cart>('/me/cart/coupon'),
      /** Server-calculated quote for the checkout review step. Never compute totals client-side. */
      quote: (data: { addressId: string; slotId: string; couponCode?: string | null; paymentMethod: T.PaymentMethod }) => http.post<T.PriceBreakdown>('/me/cart/quote', data),
    },
    bookings: {
      create: (data: { addressId: string; slotId: string; couponCode?: string | null; paymentMethod: T.PaymentMethod; instructions?: string }) =>
        http.post<{ booking: T.Booking; payment?: { gatewayOrderId: string; amount: number; key: string } }>('/me/bookings', data, { idempotent: true }),
      list: (params?: ListParams & { status?: 'upcoming' | 'past' | T.BookingStatus }) => http.get<T.Paginated<T.Booking>>('/me/bookings', { query: params }),
      get: (id: string) => http.get<T.Booking>(`/me/bookings/${id}`),
      cancel: (id: string, reason: string) => http.post<T.Booking>(`/me/bookings/${id}/cancel`, { reason }),
      reschedule: (id: string, slotId: string) => http.post<T.Booking>(`/me/bookings/${id}/reschedule`, { slotId }),
      review: (id: string, rating: number, comment?: string) => http.post<T.Review>(`/me/bookings/${id}/review`, { rating, comment }),
      approveExtraWork: (id: string, approve: boolean) => http.post<T.Booking>(`/me/bookings/${id}/extra-work`, { approve }),
      invoice: (id: string) => http.get<{ url: string }>(`/me/bookings/${id}/invoice`),
      technicianLocation: (id: string) => http.get<{ lat: number; lng: number; etaMinutes?: number; updatedAt: string }>(`/me/bookings/${id}/technician-location`),
    },
    payments: {
      /** Called after gateway checkout returns. Backend verifies with the gateway; frontend status is never trusted. */
      verify: (data: { bookingId?: string; orderId?: string; gatewayPaymentId: string; gatewayOrderId: string; signature: string }) => http.post<{ status: T.PaymentStatus }>('/me/payments/verify', data, { idempotent: true }),
      retry: (bookingId: string) => http.post<{ gatewayOrderId: string; amount: number; key: string }>(`/me/bookings/${bookingId}/payment/retry`),
    },

    /* ---------------- Shop ---------------- */
    shop: {
      categories: () => http.get<T.ProductCategory[]>('/shop/categories'),
      products: (params: ListParams & { categoryId?: string; inStock?: boolean }) => http.get<T.Paginated<T.Product>>('/shop/products', { query: params }),
      product: (idOrSlug: string) => http.get<T.Product>(`/shop/products/${idOrSlug}`),
      cart: () => http.get<T.ProductCart>('/me/shop/cart'),
      addToCart: (productId: string, quantity = 1) => http.post<T.ProductCart>('/me/shop/cart/items', { productId, quantity }),
      updateCart: (productId: string, quantity: number) => http.patch<T.ProductCart>(`/me/shop/cart/items/${productId}`, { quantity }),
      removeFromCart: (productId: string) => http.delete<T.ProductCart>(`/me/shop/cart/items/${productId}`),
      checkout: (data: { addressId: string; paymentMethod: T.PaymentMethod; couponCode?: string | null }) => http.post<{ order: T.Order; payment?: { gatewayOrderId: string; amount: number; key: string } }>('/me/shop/orders', data, { idempotent: true }),
      orders: (params?: ListParams) => http.get<T.Paginated<T.Order>>('/me/shop/orders', { query: params }),
      order: (id: string) => http.get<T.Order>(`/me/shop/orders/${id}`),
      cancelOrder: (id: string, reason: string) => http.post<T.Order>(`/me/shop/orders/${id}/cancel`, { reason }),
    },

    /* ---------------- Technician (self) ---------------- */
    technician: {
      profile: () => http.get<T.Technician>('/tech/me'),
      register: (data: { name: string; email?: string; experienceYears: number; skills: string[]; categoryIds: string[]; serviceAreaIds: string[]; address: Omit<T.Address, 'id' | 'isDefault' | 'label'>; emergencyContact?: { name: string; phone: string } }) => http.post<T.Technician>('/tech/me/register', data),
      updateProfile: (data: Partial<Pick<T.Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds'>>) => http.patch<T.Technician>('/tech/me', data),
      uploadKyc: (type: T.KycDocument['type'], file: File | Blob) => { const fd = new FormData(); fd.append('type', type); fd.append('file', file); return http.upload<T.KycDocument>('/tech/me/kyc', fd); },
      submitKyc: () => http.post<T.Technician>('/tech/me/kyc/submit'),
      updateBank: (data: { accountHolder: string; accountNumber: string; ifsc: string }) => http.put<T.Technician['bank']>('/tech/me/bank', data),
      setOnline: (online: boolean) => http.post<{ online: boolean }>('/tech/me/availability', { online }),
      dashboard: () => http.get<{ earnings: T.EarningsSummary; jobsToday: T.Booking[]; newRequests: T.JobRequest[]; rating: number; completed: number; pending: number; upcoming: number }>('/tech/me/dashboard'),
      requests: () => http.get<T.JobRequest[]>('/tech/me/requests'),
      respondRequest: (id: string, accept: boolean, reason?: string) => http.post<T.Booking | null>(`/tech/me/requests/${id}/respond`, { accept, reason }, { idempotent: true }),
      jobs: (params?: ListParams & { status?: 'today' | 'upcoming' | 'completed' | 'all' }) => http.get<T.Paginated<T.Booking>>('/tech/me/jobs', { query: params }),
      job: (id: string) => http.get<T.Booking & { checklist: T.ChecklistItem[] }>(`/tech/me/jobs/${id}`),
      /** Status machine: ON_THE_WAY -> ARRIVED -> (otp) IN_PROGRESS -> COMPLETED. Server rejects out-of-order transitions. */
      updateStatus: (id: string, status: 'ON_THE_WAY' | 'ARRIVED' | 'COMPLETED', extra?: { lat?: number; lng?: number }) => http.post<T.Booking>(`/tech/me/jobs/${id}/status`, { status, ...extra }, { idempotent: true }),
      verifyStartOtp: (id: string, otp: string) => http.post<T.Booking>(`/tech/me/jobs/${id}/start`, { otp }),
      checklist: (id: string, items: { id: string; done: boolean }[]) => http.put<T.ChecklistItem[]>(`/tech/me/jobs/${id}/checklist`, { items }),
      uploadPhoto: (id: string, phase: 'before' | 'after', file: File | Blob) => { const fd = new FormData(); fd.append('phase', phase); fd.append('file', file); return http.upload<{ url: string }>(`/tech/me/jobs/${id}/photos`, fd); },
      addExtraWork: (id: string, items: { label: string; amount: number }[]) => http.post<T.Booking>(`/tech/me/jobs/${id}/extra-work`, { items }),
      collectPayment: (id: string, method: 'CASH' | 'UPI', reference?: string) => http.post<T.Booking>(`/tech/me/jobs/${id}/collect-payment`, { method, reference }, { idempotent: true }),
      reportIssue: (id: string, reason: string, description: string) => http.post<void>(`/tech/me/jobs/${id}/issues`, { reason, description }),
      earnings: (range: 'day' | 'week' | 'month') => http.get<{ summary: T.EarningsSummary; series: T.SeriesPoint[] }>('/tech/me/earnings', { query: { range } }),
      ledger: (params?: ListParams) => http.get<T.Paginated<T.LedgerEntry>>('/tech/me/ledger', { query: params }),
      payouts: (params?: ListParams) => http.get<T.Paginated<T.Payout>>('/tech/me/payouts', { query: params }),
      requestPayout: (amount: number) => http.post<T.Payout>('/tech/me/payouts', { amount }, { idempotent: true }),
      statement: (month: string) => http.get<{ url: string }>('/tech/me/earnings/statement', { query: { month } }),
      reviews: (params?: ListParams) => http.get<T.Paginated<T.Review>>('/tech/me/reviews', { query: params }),
      updateLocation: (lat: number, lng: number) => http.post<void>('/tech/me/location', { lat, lng }),
      notifications: (params?: ListParams) => http.get<T.Paginated<T.Notification>>('/tech/me/notifications', { query: params }),
    },

    /* ---------------- Admin ---------------- */
    admin: {
      dashboard: {
        metrics: () => http.get<T.DashboardMetrics>('/admin/dashboard/metrics'),
        bookingsSeries: (range: 'daily' | 'weekly' | 'monthly', from?: string, to?: string) => http.get<T.SeriesPoint[]>('/admin/dashboard/series/bookings', { query: { range, from, to } }),
        revenueSeries: (range: 'daily' | 'weekly' | 'monthly', from?: string, to?: string) => http.get<T.SeriesPoint[]>('/admin/dashboard/series/revenue', { query: { range, from, to } }),
        categoryPerformance: (from?: string, to?: string) => http.get<T.CategoryPerformance[]>('/admin/dashboard/categories', { query: { from, to } }),
        recentBookings: () => http.get<T.Booking[]>('/admin/dashboard/recent-bookings'),
        pendingApprovals: () => http.get<T.Technician[]>('/admin/dashboard/pending-approvals'),
        paymentStats: (from?: string, to?: string) => http.get<{ method: T.PaymentMethod; count: number; amount: number }[]>('/admin/dashboard/payments', { query: { from, to } }),
      },
      bookings: {
        list: (params?: ListParams & { status?: T.BookingStatus | 'unassigned'; paymentStatus?: T.PaymentStatus; technicianId?: string; categoryId?: string; from?: string; to?: string }) => http.get<T.Paginated<T.Booking>>('/admin/bookings', { query: params }),
        get: (id: string) => http.get<T.Booking>(`/admin/bookings/${id}`),
        create: (data: { customerId: string; items: { serviceId: string; optionIds: string[]; quantity: number }[]; addressId: string; slotId: string; paymentMethod: T.PaymentMethod; instructions?: string; couponCode?: string }) => http.post<T.Booking>('/admin/bookings', data, { idempotent: true }),
        suggestions: (id: string) => http.get<T.TechnicianSuggestion[]>(`/admin/bookings/${id}/assignment/suggestions`),
        assign: (id: string, technicianId: string, note?: string) => http.post<T.Booking>(`/admin/bookings/${id}/assignment`, { technicianId, note }, { idempotent: true }),
        unassign: (id: string, reason: string) => http.delete<T.Booking>(`/admin/bookings/${id}/assignment`, { body: { reason } }),
        reschedule: (id: string, slotId: string, reason?: string) => http.post<T.Booking>(`/admin/bookings/${id}/reschedule`, { slotId, reason }),
        updateStatus: (id: string, status: T.BookingStatus, note?: string) => http.post<T.Booking>(`/admin/bookings/${id}/status`, { status, note }),
        cancel: (id: string, reason: string, refund: boolean) => http.post<T.Booking>(`/admin/bookings/${id}/cancel`, { reason, refund }),
        refund: (id: string, amount: number, reason: string, mode: 'GATEWAY' | 'MANUAL', reference?: string) => http.post<T.Transaction>(`/admin/bookings/${id}/refund`, { amount, reason, mode, reference }, { idempotent: true }),
        addNote: (id: string, note: string) => http.post<T.Booking>(`/admin/bookings/${id}/notes`, { note }),
        invoice: (id: string) => http.get<{ url: string }>(`/admin/bookings/${id}/invoice`),
        export: (params: Record<string, string | undefined>) => http.get<{ url: string }>('/admin/bookings/export', { query: params }),
      },
      customers: {
        list: (params?: ListParams & { status?: 'ACTIVE' | 'INACTIVE' }) => http.get<T.Paginated<T.Customer>>('/admin/customers', { query: params }),
        get: (id: string) => http.get<T.Customer & { addresses: T.Address[] }>(`/admin/customers/${id}`),
        bookings: (id: string, params?: ListParams) => http.get<T.Paginated<T.Booking>>(`/admin/customers/${id}/bookings`, { query: params }),
        orders: (id: string, params?: ListParams) => http.get<T.Paginated<T.Order>>(`/admin/customers/${id}/orders`, { query: params }),
        transactions: (id: string, params?: ListParams) => http.get<T.Paginated<T.Transaction>>(`/admin/customers/${id}/transactions`, { query: params }),
        tickets: (id: string) => http.get<T.SupportTicket[]>(`/admin/customers/${id}/tickets`),
        setStatus: (id: string, status: 'ACTIVE' | 'INACTIVE', reason: string) => http.post<T.Customer>(`/admin/customers/${id}/status`, { status, reason }),
      },
      technicians: {
        list: (params?: ListParams & { kycStatus?: T.KycStatus; online?: boolean; categoryId?: string; areaId?: string }) => http.get<T.Paginated<T.Technician>>('/admin/technicians', { query: params }),
        get: (id: string) => http.get<T.Technician>(`/admin/technicians/${id}`),
        create: (data: { name: string; phone: string; email?: string; categoryIds: string[]; serviceAreaIds: string[]; skills: string[]; experienceYears: number }) => http.post<T.Technician>('/admin/technicians', data),
        update: (id: string, data: Partial<Pick<T.Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds' | 'experienceYears'>>) => http.patch<T.Technician>(`/admin/technicians/${id}`, data),
        kycDocumentUrl: (id: string, docId: string) => http.get<{ url: string; expiresAt: string }>(`/admin/technicians/${id}/kyc/${docId}/url`),
        reviewKyc: (id: string, decision: 'APPROVED' | 'REJECTED', reason?: string, documents?: { id: string; status: 'VERIFIED' | 'REJECTED'; note?: string }[]) => http.post<T.Technician>(`/admin/technicians/${id}/kyc/review`, { decision, reason, documents }),
        setStatus: (id: string, action: 'SUSPEND' | 'REACTIVATE', reason: string) => http.post<T.Technician>(`/admin/technicians/${id}/status`, { action, reason }),
        jobs: (id: string, params?: ListParams) => http.get<T.Paginated<T.Booking>>(`/admin/technicians/${id}/jobs`, { query: params }),
        reviews: (id: string, params?: ListParams) => http.get<T.Paginated<T.Review>>(`/admin/technicians/${id}/reviews`, { query: params }),
        earnings: (id: string) => http.get<{ summary: T.EarningsSummary; ledger: T.LedgerEntry[] }>(`/admin/technicians/${id}/earnings`),
        payouts: (id: string) => http.get<T.Payout[]>(`/admin/technicians/${id}/payouts`),
        schedule: (id: string, date: string) => http.get<T.Booking[]>(`/admin/technicians/${id}/schedule`, { query: { date } }),
      },
      scheduling: {
        board: (date: string, params?: { categoryId?: string; areaId?: string }) => http.get<{ technicians: (Pick<T.Technician, 'id' | 'name' | 'avatarUrl' | 'online'> & { jobs: T.Booking[] })[]; unassigned: T.Booking[] }>('/admin/scheduling/board', { query: { date, ...params } }),
      },
      catalogue: {
        categories: () => http.get<T.ServiceCategory[]>('/admin/catalogue/categories'),
        createCategory: (data: Omit<T.ServiceCategory, 'id' | 'servicesCount' | 'slug'>) => http.post<T.ServiceCategory>('/admin/catalogue/categories', data),
        updateCategory: (id: string, data: Partial<Omit<T.ServiceCategory, 'id' | 'servicesCount'>>) => http.patch<T.ServiceCategory>(`/admin/catalogue/categories/${id}`, data),
        reorderCategories: (ids: string[]) => http.put<void>('/admin/catalogue/categories/order', { ids }),
        services: (params?: ListParams & { categoryId?: string; active?: boolean }) => http.get<T.Paginated<T.Service>>('/admin/catalogue/services', { query: params }),
        service: (id: string) => http.get<T.Service>(`/admin/catalogue/services/${id}`),
        createService: (data: Omit<T.Service, 'id' | 'slug' | 'categoryName' | 'rating' | 'ratingCount' | 'completedCount'>) => http.post<T.Service>('/admin/catalogue/services', data),
        updateService: (id: string, data: Partial<Omit<T.Service, 'id' | 'categoryName' | 'rating' | 'ratingCount' | 'completedCount'>>) => http.patch<T.Service>(`/admin/catalogue/services/${id}`, data),
        uploadImage: (file: File) => { const fd = new FormData(); fd.append('file', file); return http.upload<{ url: string }>('/admin/uploads/images', fd); },
        areas: () => http.get<T.ServiceArea[]>('/admin/catalogue/areas'),
        createArea: (data: Omit<T.ServiceArea, 'id'>) => http.post<T.ServiceArea>('/admin/catalogue/areas', data),
        updateArea: (id: string, data: Partial<Omit<T.ServiceArea, 'id'>>) => http.patch<T.ServiceArea>(`/admin/catalogue/areas/${id}`, data),
      },
      pricing: {
        commissionRules: () => http.get<T.CommissionRule[]>('/admin/pricing/commission-rules'),
        createCommissionRule: (data: Omit<T.CommissionRule, 'id' | 'scopeName'>) => http.post<T.CommissionRule>('/admin/pricing/commission-rules', data),
        updateCommissionRule: (id: string, data: Partial<Omit<T.CommissionRule, 'id' | 'scopeName'>>) => http.patch<T.CommissionRule>(`/admin/pricing/commission-rules/${id}`, data),
        /** Server-side preview of how a rule splits a given amount. */
        preview: (amount: number, serviceId?: string) => http.get<{ platform: number; technician: number; ratePercent: number; tax: number }>('/admin/pricing/preview', { query: { amount, serviceId } }),
      },
      coupons: {
        list: (params?: ListParams & { active?: boolean }) => http.get<T.Paginated<T.Coupon>>('/admin/coupons', { query: params }),
        create: (data: Omit<T.Coupon, 'id' | 'usedCount'>) => http.post<T.Coupon>('/admin/coupons', data),
        update: (id: string, data: Partial<Omit<T.Coupon, 'id' | 'usedCount'>>) => http.patch<T.Coupon>(`/admin/coupons/${id}`, data),
        delete: (id: string) => http.delete<void>(`/admin/coupons/${id}`),
      },
      banners: {
        list: () => http.get<T.Banner[]>('/admin/banners'),
        create: (data: Omit<T.Banner, 'id'>) => http.post<T.Banner>('/admin/banners', data),
        update: (id: string, data: Partial<Omit<T.Banner, 'id'>>) => http.patch<T.Banner>(`/admin/banners/${id}`, data),
        delete: (id: string) => http.delete<void>(`/admin/banners/${id}`),
      },
      payments: {
        list: (params?: ListParams & { status?: T.Transaction['status']; method?: T.PaymentMethod; type?: T.Transaction['type']; from?: string; to?: string }) => http.get<T.Paginated<T.Transaction>>('/admin/payments', { query: params }),
        get: (id: string) => http.get<T.Transaction & { webhookEvents: { id: string; event: string; at: string; verified: boolean }[] }>(`/admin/payments/${id}`),
        reconcile: (from: string, to: string) => http.post<{ matched: number; mismatched: { transactionId: string; reason: string }[] }>('/admin/payments/reconcile', { from, to }),
        export: (params: Record<string, string | undefined>) => http.get<{ url: string }>('/admin/payments/export', { query: params }),
      },
      payouts: {
        list: (params?: ListParams & { status?: T.PayoutStatus; technicianId?: string }) => http.get<T.Paginated<T.Payout>>('/admin/payouts', { query: params }),
        summary: () => http.get<{ pendingAmount: number; pendingCount: number; paidThisMonth: number; totalEarnings: number; totalDeductions: number }>('/admin/payouts/summary'),
        get: (id: string) => http.get<T.Payout & { ledger: T.LedgerEntry[] }>(`/admin/payouts/${id}`),
        approve: (id: string) => http.post<T.Payout>(`/admin/payouts/${id}/approve`, undefined, { idempotent: true }),
        reject: (id: string, reason: string) => http.post<T.Payout>(`/admin/payouts/${id}/reject`, { reason }),
        markPaid: (id: string, reference: string, paidAt: string) => http.post<T.Payout>(`/admin/payouts/${id}/paid`, { reference, paidAt }, { idempotent: true }),
        ledger: (technicianId: string, params?: ListParams) => http.get<T.Paginated<T.LedgerEntry>>(`/admin/payouts/ledger/${technicianId}`, { query: params }),
        adjust: (technicianId: string, amount: number, reason: string) => http.post<T.LedgerEntry>(`/admin/payouts/ledger/${technicianId}/adjustments`, { amount, reason }, { idempotent: true }),
      },
      shop: {
        categories: () => http.get<T.ProductCategory[]>('/admin/shop/categories'),
        createCategory: (data: Omit<T.ProductCategory, 'id' | 'slug' | 'productsCount'>) => http.post<T.ProductCategory>('/admin/shop/categories', data),
        updateCategory: (id: string, data: Partial<Omit<T.ProductCategory, 'id' | 'productsCount'>>) => http.patch<T.ProductCategory>(`/admin/shop/categories/${id}`, data),
        products: (params?: ListParams & { categoryId?: string; lowStock?: boolean; active?: boolean }) => http.get<T.Paginated<T.Product>>('/admin/shop/products', { query: params }),
        product: (id: string) => http.get<T.Product>(`/admin/shop/products/${id}`),
        createProduct: (data: Omit<T.Product, 'id' | 'slug' | 'categoryName' | 'rating' | 'ratingCount'>) => http.post<T.Product>('/admin/shop/products', data),
        updateProduct: (id: string, data: Partial<Omit<T.Product, 'id' | 'categoryName' | 'rating' | 'ratingCount'>>) => http.patch<T.Product>(`/admin/shop/products/${id}`, data),
        adjustStock: (id: string, delta: number, reason: string) => http.post<T.Product>(`/admin/shop/products/${id}/stock`, { delta, reason }, { idempotent: true }),
        stockHistory: (id: string) => http.get<{ at: string; delta: number; reason: string; by: string; balance: number }[]>(`/admin/shop/products/${id}/stock-history`),
        orders: (params?: ListParams & { status?: T.OrderStatus; from?: string; to?: string }) => http.get<T.Paginated<T.Order>>('/admin/shop/orders', { query: params }),
        order: (id: string) => http.get<T.Order>(`/admin/shop/orders/${id}`),
        updateOrderStatus: (id: string, status: T.OrderStatus, note?: string, trackingRef?: string) => http.post<T.Order>(`/admin/shop/orders/${id}/status`, { status, note, trackingRef }),
        cancelOrder: (id: string, reason: string, refund: boolean) => http.post<T.Order>(`/admin/shop/orders/${id}/cancel`, { reason, refund }),
        orderInvoice: (id: string) => http.get<{ url: string }>(`/admin/shop/orders/${id}/invoice`),
      },
      reviews: {
        list: (params?: ListParams & { rating?: number; flagged?: boolean; technicianId?: string }) => http.get<T.Paginated<T.Review>>('/admin/reviews', { query: params }),
        reply: (id: string, reply: string) => http.post<T.Review>(`/admin/reviews/${id}/reply`, { reply }),
        flag: (id: string, flagged: boolean) => http.post<T.Review>(`/admin/reviews/${id}/flag`, { flagged }),
        complaints: (params?: ListParams & { status?: T.Complaint['status'] }) => http.get<T.Paginated<T.Complaint>>('/admin/complaints', { query: params }),
        updateComplaint: (id: string, status: T.Complaint['status'], resolution?: string) => http.post<T.Complaint>(`/admin/complaints/${id}`, { status, resolution }),
        tickets: (params?: ListParams & { status?: T.SupportTicket['status'] }) => http.get<T.Paginated<T.SupportTicket>>('/admin/support/tickets', { query: params }),
        replyTicket: (id: string, message: string, status?: T.SupportTicket['status']) => http.post<T.SupportTicket>(`/admin/support/tickets/${id}/messages`, { message, status }),
      },
      reports: {
        /** type: bookings|customers|technicians|revenue|commissions|payments|payouts|services|products|inventory|cancellations */
        run: (type: string, params: { from: string; to: string; groupBy?: 'day' | 'week' | 'month'; [k: string]: string | undefined }) => http.get<{ columns: { key: string; label: string; type: 'text' | 'number' | 'money' | 'date' | 'percent' }[]; rows: Record<string, string | number>[]; totals?: Record<string, number>; series?: T.SeriesPoint[] }>(`/admin/reports/${type}`, { query: params }),
        export: (type: string, format: 'csv' | 'xlsx' | 'pdf', params: Record<string, string | undefined>) => http.get<{ url: string }>(`/admin/reports/${type}/export`, { query: { format, ...params } }),
        technicianPerformance: (from: string, to: string) => http.get<T.TechnicianPerformance[]>('/admin/reports/technician-performance', { query: { from, to } }),
      },
      roles: {
        list: () => http.get<T.RoleDefinition[]>('/admin/roles'),
        update: (role: T.AdminRole, permissions: T.Permission[]) => http.put<T.RoleDefinition>(`/admin/roles/${role}`, { permissions }),
        users: (params?: ListParams) => http.get<T.Paginated<T.AdminUser>>('/admin/users', { query: params }),
        inviteUser: (data: { name: string; email: string; role: T.AdminRole }) => http.post<T.AdminUser>('/admin/users', data),
        updateUser: (id: string, data: Partial<Pick<T.AdminUser, 'name' | 'role' | 'status'>>) => http.patch<T.AdminUser>(`/admin/users/${id}`, data),
        auditLogs: (params?: ListParams & { actorId?: string; entityType?: string; from?: string; to?: string }) => http.get<T.Paginated<T.AuditLog>>('/admin/audit-logs', { query: params }),
      },
      settings: {
        get: () => http.get<T.AppSettings>('/admin/settings'),
        update: (section: keyof T.AppSettings, data: unknown) => http.patch<T.AppSettings>(`/admin/settings/${section}`, data),
        /** Secrets are write-only: the response only ever reports whether a key is configured. */
        integrationStatus: () => http.get<{ key: string; label: string; configured: boolean; lastTestedAt?: string }[]>('/admin/settings/integrations/status'),
        setSecret: (key: string, value: string) => http.put<void>(`/admin/settings/integrations/${key}`, { value }),
        testIntegration: (key: string) => http.post<{ ok: boolean; message: string }>(`/admin/settings/integrations/${key}/test`),
      },
    },
  };
}
export type Api = ReturnType<typeof createApi>;
