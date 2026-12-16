import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/utils/format.dart';
import '../../cart/providers/cart_controller.dart';
import '../../home/providers/catalogue_providers.dart';

@immutable
class CheckoutState {
  const CheckoutState({
    this.address,
    required this.date,
    this.slot,
    this.paymentMethod = PaymentMethod.payAfterService,
    this.instructions = '',
  });

  final Address? address;
  final DateTime date;
  final TimeSlot? slot;
  final PaymentMethod paymentMethod;
  final String instructions;

  bool get isComplete => address != null && slot != null;

  CheckoutState copyWith({
    Address? address,
    DateTime? date,
    TimeSlot? slot,
    bool clearSlot = false,
    PaymentMethod? paymentMethod,
    String? instructions,
  }) =>
      CheckoutState(
        address: address ?? this.address,
        date: date ?? this.date,
        slot: clearSlot ? null : (slot ?? this.slot),
        paymentMethod: paymentMethod ?? this.paymentMethod,
        instructions: instructions ?? this.instructions,
      );
}

class CheckoutController extends Notifier<CheckoutState> {
  @override
  CheckoutState build() {
    final DateTime now = DateTime.now();
    return CheckoutState(date: DateTime(now.year, now.month, now.day));
  }

  void setAddress(Address a) => state = state.copyWith(address: a);
  void setDate(DateTime d) => state = state.copyWith(date: DateTime(d.year, d.month, d.day), clearSlot: true);
  void setSlot(TimeSlot s) => state = state.copyWith(slot: s);
  void setPaymentMethod(PaymentMethod m) => state = state.copyWith(paymentMethod: m);
  void setInstructions(String v) => state = state.copyWith(instructions: v);
  void reset() => state = build();

  /// Picks the default address once addresses load, if none selected.
  void ensureDefaultAddress(List<Address> addresses) {
    if (state.address != null || addresses.isEmpty) return;
    final Address def = addresses.firstWhere((Address a) => a.isDefault, orElse: () => addresses.first);
    state = state.copyWith(address: def);
  }
}

final NotifierProvider<CheckoutController, CheckoutState> checkoutProvider =
    NotifierProvider<CheckoutController, CheckoutState>(CheckoutController.new);

/// Slots for the selected date and the cart's services.
final FutureProvider<List<TimeSlot>> checkoutSlotsProvider = FutureProvider<List<TimeSlot>>((Ref ref) async {
  final Cart cart = await ref.watch(cartProvider.future);
  final CheckoutState s = ref.watch(checkoutProvider);
  if (cart.isEmpty) return <TimeSlot>[];
  final String ids = cart.items.map((CartItem i) => i.serviceId).join(',');
  return ref.watch(slotsProvider((date: toApiDate(s.date), serviceIds: ids)).future);
});

/// Server quote for the review step; null until address and slot are chosen.
final FutureProvider<PriceBreakdown?> checkoutQuoteProvider = FutureProvider<PriceBreakdown?>((Ref ref) async {
  final CheckoutState s = ref.watch(checkoutProvider);
  final Cart cart = await ref.watch(cartProvider.future);
  if (!s.isComplete || cart.isEmpty) return null;
  return ref.read(cartRepositoryProvider).quote(
        addressId: s.address!.id,
        slotId: s.slot!.id,
        couponCode: cart.couponCode,
        paymentMethod: s.paymentMethod,
      );
});
