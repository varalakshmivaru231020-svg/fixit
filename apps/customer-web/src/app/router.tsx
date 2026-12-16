import * as React from 'react';
import { Route, Routes } from 'react-router';
import { PublicLayout } from './PublicLayout';
import { AccountLayout } from './AccountLayout';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { ScrollToTop } from './ScrollToTop';

const HomePage = React.lazy(() => import('@/features/home/HomePage'));
const PartnerPage = React.lazy(() => import('@/features/home/PartnerPage'));
const LoginPage = React.lazy(() => import('@/features/auth/LoginPage'));
const ServicesPage = React.lazy(() => import('@/features/services/ServicesPage'));
const ServiceDetailPage = React.lazy(() => import('@/features/services/ServiceDetailPage'));
const CategoryPage = React.lazy(() => import('@/features/services/CategoryPage'));
const CartPage = React.lazy(() => import('@/features/cart/CartPage'));
const CheckoutPage = React.lazy(() => import('@/features/cart/CheckoutPage'));
const BookingConfirmedPage = React.lazy(() => import('@/features/cart/BookingConfirmedPage'));
const BookingsPage = React.lazy(() => import('@/features/bookings/BookingsPage'));
const BookingDetailPage = React.lazy(() => import('@/features/bookings/BookingDetailPage'));
const ShopPage = React.lazy(() => import('@/features/shop/ShopPage'));
const ProductDetailPage = React.lazy(() => import('@/features/shop/ProductDetailPage'));
const ShopCheckoutPage = React.lazy(() => import('@/features/shop/ShopCheckoutPage'));
const OrdersPage = React.lazy(() => import('@/features/shop/OrdersPage'));
const OrderDetailPage = React.lazy(() => import('@/features/shop/OrderDetailPage'));
const ProfilePage = React.lazy(() => import('@/features/account/ProfilePage'));
const AddressesPage = React.lazy(() => import('@/features/account/AddressesPage'));
const PaymentsPage = React.lazy(() => import('@/features/account/PaymentsPage'));
const CouponsPage = React.lazy(() => import('@/features/account/CouponsPage'));
const NotificationsPage = React.lazy(() => import('@/features/account/NotificationsPage'));
const SupportPage = React.lazy(() => import('@/features/account/SupportPage'));
const DeleteAccountPage = React.lazy(() => import('@/features/account/DeleteAccountPage'));
const TermsPage = React.lazy(() => import('@/features/static/TermsPage'));
const PrivacyPage = React.lazy(() => import('@/features/static/PrivacyPage'));
const HelpPage = React.lazy(() => import('@/features/static/HelpPage'));
const NotFound = React.lazy(() => import('./NotFound'));

export function AppRouter() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="partner" element={<PartnerPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="services/c/:slug" element={<CategoryPage />} />
          <Route path="services/:slug" element={<ServiceDetailPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="shop/:slug" element={<ProductDetailPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="help" element={<HelpPage />} />
          <Route element={<RequireAuth />}>
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="shop/checkout" element={<ShopCheckoutPage />} />
            <Route path="bookings" element={<BookingsPage />} />
            <Route path="bookings/:id" element={<BookingDetailPage />} />
            <Route path="bookings/:id/confirmed" element={<BookingConfirmedPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="account" element={<AccountLayout />}>
              <Route index element={<ProfilePage />} />
              <Route path="addresses" element={<AddressesPage />} />
              <Route path="payments" element={<PaymentsPage />} />
              <Route path="coupons" element={<CouponsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="delete" element={<DeleteAccountPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
