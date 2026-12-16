import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/launch.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/widgets/address_tile.dart';
import '../providers/shop_providers.dart';
import '../widgets/product_widgets.dart';

const List<String> _cancelReasons = <String>[
  'Ordered by mistake',
  'Found a better price',
  'Delivery is taking too long',
  'No longer needed',
];

/// Order status, items, totals and the actions allowed in the current state.
class OrderDetailScreen extends ConsumerStatefulWidget {
  const OrderDetailScreen({super.key, required this.orderId});

  final String orderId;

  @override
  ConsumerState<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends ConsumerState<OrderDetailScreen> {
  String? _busy;

  String get _id => widget.orderId;

  Future<void> _cancel(Order o) async {
    final String? reason = await FxReasonDialog.show(
      context,
      title: 'Cancel order?',
      message: o.paymentStatus == PaymentStatus.paid
          ? 'Your payment will be refunded to the original method within 5 to 7 working days.'
          : 'This cannot be undone. You can always order again.',
      reasons: _cancelReasons,
      confirmLabel: 'Cancel order',
    );
    if (reason == null || reason.trim().isEmpty || _busy != null) return;
    setState(() => _busy = 'cancel');
    try {
      await ref.read(shopRepositoryProvider).cancelOrder(_id, reason.trim());
      ref.invalidate(orderProvider(_id));
      ref.invalidate(ordersProvider);
      if (mounted) FxToast.success(context, 'Order cancelled');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _invoice(Order o) async {
    final bool ok = await openExternal(o.invoiceUrl!);
    if (!ok && mounted) FxToast.error(context, 'Could not open the invoice on this device.');
  }

  String? _stepTime(Order o, OrderStatus s) {
    for (final OrderTimelineEvent e in o.timeline) {
      if (e.status == s && e.at != null) return formatDateTime(e.at!);
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final AsyncValue<Order> order = ref.watch(orderProvider(_id));
    return Scaffold(
      appBar: AppBar(
        title: Text(order.valueOrNull?.reference ?? 'Order'),
        actions: <Widget>[
          FxIconButton(
            icon: LucideIcons.lifeBuoy,
            label: 'Get help with this order',
            onPressed: () => context.push('${AppRoutes.supportNew}?orderId=$_id'),
          ),
        ],
      ),
      body: FxRefresh(
        onRefresh: () => ref.refresh(orderProvider(_id).future),
        child: FxAsyncView<Order>(
          value: order,
          loading: () => const FxSkeletonList(count: 4),
          onRetry: () => ref.invalidate(orderProvider(_id)),
          errorTitle: 'Could not load this order',
          data: _content,
        ),
      ),
    );
  }

  Widget _content(Order o) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    const SizedBox gap = SizedBox(height: FxSpacing.s4);
    final bool inProgress = o.status.stepIndex >= 0;
    final List<OrderTimelineEvent> notes =
        o.timeline.where((OrderTimelineEvent e) => e.note != null).toList().reversed.toList();

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(FxSpacing.s4),
      children: <Widget>[
        FxCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(child: Text(o.title, style: t.titleLarge)),
                  const SizedBox(width: FxSpacing.s2),
                  FxStatusBadge.order(o.status),
                ],
              ),
              if (o.createdAt != null) ...<Widget>[
                const SizedBox(height: FxSpacing.s2),
                Text('Placed ${formatDateTime(o.createdAt!)}', style: t.bodyMedium?.copyWith(color: c.textMuted)),
              ],
              if (o.trackingRef != null) ...<Widget>[
                const Divider(height: FxSpacing.s6),
                Row(
                  children: <Widget>[
                    Icon(LucideIcons.truck, size: 18, color: c.textMuted),
                    const SizedBox(width: FxSpacing.s2),
                    Expanded(child: Text('Tracking ${o.trackingRef}', style: t.bodyMedium)),
                    FxIconButton(
                      icon: LucideIcons.copy,
                      label: 'Copy tracking reference',
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: o.trackingRef!));
                        if (mounted) FxToast.success(context, 'Tracking reference copied');
                      },
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
        if (!inProgress) ...<Widget>[
          gap,
          FxInlineAlert(
            tone: o.status == OrderStatus.cancelled ? FxAlertTone.danger : FxAlertTone.info,
            title: o.status.label,
            message: o.paymentStatus == PaymentStatus.refunded
                ? 'Your refund has been processed.'
                : o.paymentStatus == PaymentStatus.refundPending
                    ? 'Your refund is being processed and takes 5 to 7 working days.'
                    : 'This order is no longer active.',
          ),
        ],
        if (inProgress) ...<Widget>[
          gap,
          FxCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Progress', style: t.titleMedium),
                const SizedBox(height: FxSpacing.s3),
                FxStepper(
                  currentIndex: o.status.stepIndex,
                  steps: <FxStep>[
                    for (final OrderStatus s in OrderStatus.progressSteps) FxStep(label: s.label, subtitle: _stepTime(o, s)),
                  ],
                ),
              ],
            ),
          ),
        ],
        gap,
        FxCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text('Items', style: t.titleMedium),
              const SizedBox(height: FxSpacing.s2),
              for (final ProductCartItem item in o.items)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: FxSpacing.s2),
                  child: Row(
                    children: <Widget>[
                      FxNetworkImage(url: item.imageUrl, width: 44, height: 44, fallbackIcon: LucideIcons.package),
                      const SizedBox(width: FxSpacing.s3),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(item.name, style: t.bodyLarge, maxLines: 2, overflow: TextOverflow.ellipsis),
                            Text(
                              '${item.quantity} × ${formatMoney(item.unitPrice)}',
                              style: t.bodySmall?.copyWith(color: c.textMuted),
                            ),
                          ],
                        ),
                      ),
                      Text(formatMoney(item.lineTotal), style: t.bodyLarge),
                    ],
                  ),
                ),
              const Divider(height: FxSpacing.s6),
              ShopTotals(
                subtotal: o.subtotal,
                delivery: o.delivery,
                discount: o.discount,
                total: o.total,
                totalLabel: o.paymentStatus == PaymentStatus.paid ? 'Paid' : 'Total',
              ),
              const SizedBox(height: FxSpacing.s3),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      o.paymentMethod.isOnline ? o.paymentMethod.label : 'Pay on delivery',
                      style: t.bodyMedium?.copyWith(color: c.textMuted),
                    ),
                  ),
                  FxStatusBadge.payment(o.paymentStatus, small: true),
                ],
              ),
            ],
          ),
        ),
        gap,
        FxCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text('Delivery address', style: t.titleMedium),
              const SizedBox(height: FxSpacing.s3),
              AddressSummary(address: o.address),
            ],
          ),
        ),
        if (notes.isNotEmpty) ...<Widget>[
          gap,
          FxCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Updates', style: t.titleMedium),
                for (final OrderTimelineEvent e in notes)
                  Padding(
                    padding: const EdgeInsets.only(top: FxSpacing.s3),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text('${e.status.label}: ${e.note}', style: t.bodyMedium),
                        if (e.at != null) Text(formatDateTime(e.at!), style: t.bodySmall?.copyWith(color: c.textSubtle)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
        gap,
        if (o.invoiceUrl != null) ...<Widget>[
          FxButton(
            label: 'Download invoice',
            icon: LucideIcons.download,
            variant: FxButtonVariant.outline,
            expand: true,
            onPressed: () => _invoice(o),
          ),
          const SizedBox(height: FxSpacing.s2),
        ],
        if (o.status.canCancel)
          FxButton(
            label: 'Cancel order',
            variant: FxButtonVariant.ghost,
            expand: true,
            loading: _busy == 'cancel',
            onPressed: _busy == null ? () => _cancel(o) : null,
          ),
        const SizedBox(height: FxSpacing.s6),
      ],
    );
  }
}
