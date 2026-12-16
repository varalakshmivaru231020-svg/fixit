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
import '../../checkout/providers/checkout_controller.dart';
import '../../checkout/providers/payment_flow.dart';
import '../../checkout/widgets/payment_method_picker.dart';
import '../providers/shop_providers.dart';
import '../widgets/product_widgets.dart';

/// Delivery address, payment method and order summary for the shop cart.
/// The delivery address is shared with the service checkout selection.
class ShopCheckoutScreen extends ConsumerStatefulWidget {
  const ShopCheckoutScreen({super.key});

  @override
  ConsumerState<ShopCheckoutScreen> createState() => _ShopCheckoutScreenState();
}

class _ShopCheckoutScreenState extends ConsumerState<ShopCheckoutScreen> {
  PaymentMethod _method = PaymentMethod.payAfterService;
  bool _placing = false;

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(() {
      if (!mounted) return;
      _syncAddress(ref.read(addressesProvider).valueOrNull);
    });
  }

  void _syncAddress(List<Address>? addresses) {
    if (addresses == null) return;
    ref.read(checkoutProvider.notifier).ensureDefaultAddress(addresses);
  }

  Future<void> _place(ProductCart cart, Address address) async {
    if (_placing) return;
    setState(() => _placing = true);
    try {
      final CheckoutOrderResult result = await ref
          .read(shopRepositoryProvider)
          .checkout(addressId: address.id, paymentMethod: _method, couponCode: cart.couponCode);
      final Order order = result.order;

      PaymentFlowResult? payment;
      if (result.payment != null) {
        payment = await runGatewayPayment(ref, result.payment!, orderId: order.id);
      }

      // The order exists either way: refresh the cart and lists.
      ref.invalidate(ordersProvider);
      ref.invalidate(orderProvider(order.id));
      await ref.read(shopCartProvider.notifier).reload();
      if (!mounted) return;

      if (payment != null && !payment.isPaid) {
        FxToast.info(context, payment.userMessage);
      } else {
        FxToast.success(context, 'Order placed. Reference ${order.reference}');
      }
      context.go(AppRoutes.shop);
      context.push(AppRoutes.order(order.id));
    } catch (e) {
      if (!mounted) return;
      FxToast.error(context, e);
      // Stock or price may have changed.
      ref.read(shopCartProvider.notifier).reload();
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

    final AsyncValue<ProductCart> cart = ref.watch(shopCartProvider);
    final AsyncValue<List<Address>> addresses = ref.watch(addressesProvider);
    final Address? address = ref.watch(checkoutProvider.select((CheckoutState s) => s.address));
    final bool onlineAvailable = ref.watch(paymentGatewayProvider).isAvailable;

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: FxAsyncView<ProductCart>(
        value: cart,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.read(shopCartProvider.notifier).reload(),
        isEmpty: (ProductCart p) => p.isEmpty,
        empty: () => FxEmptyState(
          icon: LucideIcons.shoppingCart,
          title: 'Nothing to check out',
          message: 'Add a product to your cart first.',
          actionLabel: 'Browse products',
          onAction: () => context.go(AppRoutes.shop),
        ),
        data: (ProductCart data) => Column(
          children: <Widget>[
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(FxSpacing.s4),
                children: <Widget>[
                  const FxSectionHeading(title: 'Delivery address'),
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
                      if (address == null) {
                        return FxCard(
                          child: FxEmptyState(
                            icon: LucideIcons.mapPin,
                            title: list.isEmpty ? 'Add an address' : 'Choose an address',
                            message: 'We need to know where to deliver your order.',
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
                            AddressSummary(address: address),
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
                  const FxSectionHeading(title: 'Payment method'),
                  const SizedBox(height: FxSpacing.s2),
                  PaymentMethodPicker(
                    value: _method,
                    onChanged: (PaymentMethod m) => setState(() => _method = m),
                    onlineAvailable: onlineAvailable,
                    offlineLabel: 'Pay on delivery',
                    offlineDescription: 'Cash or UPI to the delivery partner',
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  FxCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text('Order summary', style: t.titleMedium),
                        const SizedBox(height: FxSpacing.s2),
                        for (final ProductCartItem item in data.items)
                          FxKeyValue(label: '${item.name} × ${item.quantity}', value: formatMoney(item.lineTotal)),
                        const Divider(height: FxSpacing.s6),
                        ShopTotals(
                          subtotal: data.subtotal,
                          delivery: data.delivery,
                          discount: data.discount,
                          total: data.total,
                          totalLabel: 'To pay',
                          couponCode: data.couponCode,
                        ),
                      ],
                    ),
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
                        Text('To pay', style: t.bodySmall?.copyWith(color: c.textMuted)),
                        Text(formatMoney(data.total), style: t.headlineSmall),
                      ],
                    ),
                  ),
                  FxButton(
                    label: _method.isOnline ? 'Pay and order' : 'Place order',
                    size: FxButtonSize.lg,
                    loading: _placing,
                    onPressed: address == null ? null : () => _place(data, address),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
