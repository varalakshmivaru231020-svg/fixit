import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/providers/account_providers.dart';
import '../../account/widgets/address_tile.dart';
import '../../bookings/providers/booking_providers.dart';
import '../../cart/providers/cart_controller.dart';
import '../providers/checkout_controller.dart';
import '../providers/payment_flow.dart';
import '../widgets/payment_method_picker.dart';
import '../widgets/slot_picker.dart';

/// Address, slot, payment method and server quote on one scrollable page.
class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  final TextEditingController _instructions = TextEditingController();
  bool _placing = false;

  @override
  void initState() {
    super.initState();
    _instructions.text = ref.read(checkoutProvider).instructions;
    // Addresses may already be cached, in which case ref.listen never fires.
    Future<void>.microtask(() {
      if (!mounted) return;
      _syncAddress(ref.read(addressesProvider).valueOrNull);
    });
  }

  @override
  void dispose() {
    _instructions.dispose();
    super.dispose();
  }

  /// Picks the default address, and drops a selected address that was deleted.
  void _syncAddress(List<Address>? addresses) {
    if (addresses == null) return;
    final CheckoutController ctrl = ref.read(checkoutProvider.notifier);
    final Address? current = ref.read(checkoutProvider).address;
    if (current != null) {
      for (final Address a in addresses) {
        if (a.id == current.id) {
          ctrl.setAddress(a);
          return;
        }
      }
      ctrl.reset();
    }
    ctrl.ensureDefaultAddress(addresses);
  }

  Future<void> _place() async {
    final CheckoutState s = ref.read(checkoutProvider);
    final Cart? cart = ref.read(cartProvider).valueOrNull;
    if (!s.isComplete || cart == null || cart.isEmpty || _placing) return;

    setState(() => _placing = true);
    try {
      final CreateBookingResult result = await ref.read(bookingRepositoryProvider).create(
            addressId: s.address!.id,
            slotId: s.slot!.id,
            couponCode: cart.couponCode,
            paymentMethod: s.paymentMethod,
            instructions: _instructions.text.trim().isEmpty ? null : _instructions.text.trim(),
          );
      final Booking booking = result.booking;

      PaymentFlowResult? payment;
      if (result.payment != null) {
        payment = await runGatewayPayment(ref, result.payment!, bookingId: booking.id);
      }

      // The booking exists either way: clear the cart and refresh lists.
      ref.read(checkoutProvider.notifier).reset();
      ref.invalidate(bookingsProvider);
      ref.invalidate(bookingProvider(booking.id));
      await ref.read(cartProvider.notifier).reload();
      if (!mounted) return;

      if (payment != null && !payment.isPaid) {
        FxToast.info(context, payment.userMessage);
        context.go(AppRoutes.bookings);
        context.push(AppRoutes.booking(booking.id));
        return;
      }
      context.go(AppRoutes.bookingSuccess(booking.id));
    } catch (e) {
      if (!mounted) return;
      FxToast.error(context, e);
      // A slot may have just filled up or the price changed: refresh both.
      ref.invalidate(checkoutSlotsProvider);
      ref.invalidate(checkoutQuoteProvider);
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    ref.listen<AsyncValue<List<Address>>>(addressesProvider, (_, AsyncValue<List<Address>> next) {
      _syncAddress(next.valueOrNull);
    });

    final AsyncValue<Cart> cart = ref.watch(cartProvider);
    final AsyncValue<List<Address>> addresses = ref.watch(addressesProvider);
    final CheckoutState state = ref.watch(checkoutProvider);
    final AsyncValue<List<TimeSlot>> slots = ref.watch(checkoutSlotsProvider);
    final AsyncValue<PriceBreakdown?> quote = ref.watch(checkoutQuoteProvider);
    final bool onlineAvailable = ref.watch(paymentGatewayProvider).isAvailable;

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: FxAsyncView<Cart>(
        value: cart,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.read(cartProvider.notifier).reload(),
        isEmpty: (Cart c) => c.isEmpty,
        empty: () => FxEmptyState(
          icon: LucideIcons.shoppingCart,
          title: 'Nothing to check out',
          message: 'Add a service to your cart first.',
          actionLabel: 'Browse services',
          onAction: () => context.go(AppRoutes.home),
        ),
        data: (Cart data) {
          final PriceBreakdown? quoted = quote.valueOrNull;
          final PriceBreakdown shown = quoted ?? data.breakdown;
          final bool canPlace = state.isComplete && quoted != null && !quote.isLoading && !_placing;

          return Column(
            children: <Widget>[
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(FxSpacing.s4),
                  children: <Widget>[
                    const FxSectionHeading(title: 'Service address'),
                    const SizedBox(height: FxSpacing.s2),
                    addresses.when(
                      loading: () => const FxSkeletonCard(height: 88, leading: true),
                      error: (Object e, StackTrace _) => FxErrorState(
                        error: e,
                        title: 'Could not load your addresses',
                        compact: true,
                        onRetry: () => ref.invalidate(addressesProvider),
                      ),
                      data: (List<Address> list) {
                        final Address? a = state.address;
                        if (a == null) {
                          return FxCard(
                            child: FxEmptyState(
                              icon: LucideIcons.mapPin,
                              title: list.isEmpty ? 'Add an address' : 'Choose an address',
                              message: 'We need to know where the technician should come.',
                              actionLabel: list.isEmpty ? 'Add address' : 'Choose address',
                              onAction: () => context.push(list.isEmpty ? AppRoutes.addressNew : AppRoutes.checkoutAddress),
                              compact: true,
                            ),
                          );
                        }
                        return FxCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              AddressSummary(address: a),
                              const SizedBox(height: FxSpacing.s2),
                              Align(
                                alignment: Alignment.centerRight,
                                child: FxButton(
                                  label: 'Change',
                                  variant: FxButtonVariant.ghost,
                                  size: FxButtonSize.sm,
                                  onPressed: () => context.push(AppRoutes.checkoutAddress),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: FxSpacing.s6),
                    const FxSectionHeading(title: 'Date and time'),
                    const SizedBox(height: FxSpacing.s2),
                    SlotPicker(
                      date: state.date,
                      onDateChanged: ref.read(checkoutProvider.notifier).setDate,
                      slots: slots,
                      selectedSlotId: state.slot?.id,
                      onSlotSelected: ref.read(checkoutProvider.notifier).setSlot,
                      onRetry: () => ref.invalidate(checkoutSlotsProvider),
                    ),
                    const SizedBox(height: FxSpacing.s6),
                    const FxSectionHeading(title: 'Payment method'),
                    const SizedBox(height: FxSpacing.s2),
                    PaymentMethodPicker(
                      value: state.paymentMethod,
                      onChanged: ref.read(checkoutProvider.notifier).setPaymentMethod,
                      onlineAvailable: onlineAvailable,
                    ),
                    const SizedBox(height: FxSpacing.s4),
                    FxTextField(
                      controller: _instructions,
                      label: 'Instructions for the technician (optional)',
                      hint: 'Gate code, landmark, parking...',
                      maxLines: 3,
                      minLines: 2,
                      maxLength: 300,
                      textCapitalization: TextCapitalization.sentences,
                      onChanged: ref.read(checkoutProvider.notifier).setInstructions,
                    ),
                    const SizedBox(height: FxSpacing.s4),
                    FxCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text('Your services', style: t.titleMedium),
                          const SizedBox(height: FxSpacing.s2),
                          for (final CartItem item in data.items)
                            FxKeyValue(
                              label: '${item.serviceName} × ${item.quantity}',
                              value: formatMoney(item.unitPrice * item.quantity),
                            ),
                          const Divider(height: FxSpacing.s6),
                          FxPriceBreakdown(breakdown: shown, totalLabel: quoted == null ? 'Estimated total' : 'To pay'),
                        ],
                      ),
                    ),
                    if (quote.hasError && state.isComplete) ...<Widget>[
                      const SizedBox(height: FxSpacing.s3),
                      FxErrorState(
                        error: quote.error,
                        title: 'Could not confirm the price',
                        compact: true,
                        onRetry: () => ref.invalidate(checkoutQuoteProvider),
                      ),
                    ],
                    const SizedBox(height: FxSpacing.s2),
                    Text(
                      state.isComplete
                          ? 'Free cancellation until the technician is on the way.'
                          : 'Choose an address and a time slot to confirm the final price.',
                      style: t.bodySmall?.copyWith(color: c.textMuted),
                    ),
                  ],
                ),
              ),
              FxBottomBar(
                child: Row(
                  children: <Widget>[
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(quoted == null ? 'Estimated total' : 'To pay', style: t.bodySmall?.copyWith(color: c.textMuted)),
                          Text(formatMoney(shown.total), style: t.headlineSmall),
                        ],
                      ),
                    ),
                    FxButton(
                      label: state.paymentMethod.isOnline ? 'Pay and book' : 'Confirm booking',
                      size: FxButtonSize.lg,
                      loading: _placing || (state.isComplete && quote.isLoading),
                      onPressed: canPlace ? _place : null,
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
