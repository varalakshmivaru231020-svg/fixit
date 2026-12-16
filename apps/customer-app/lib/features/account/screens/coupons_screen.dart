import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../home/providers/catalogue_providers.dart';

String couponHeadline(Coupon c) {
  if (c.type == CouponType.percent) {
    final String pct = c.value == c.value.roundToDouble() ? c.value.round().toString() : c.value.toString();
    return '$pct% off';
  }
  return '${formatMoney(c.value.round())} off';
}

/// Coupons the customer can use. Eligibility is decided by the server when applied.
class CouponsScreen extends ConsumerWidget {
  const CouponsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<List<Coupon>> coupons = ref.watch(couponsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Coupons')),
      body: FxRefresh(
        onRefresh: () => ref.refresh(couponsProvider.future),
        child: FxAsyncView<List<Coupon>>(
          value: coupons,
          loading: () => const FxSkeletonList(count: 3),
          onRetry: () => ref.invalidate(couponsProvider),
          isEmpty: (List<Coupon> l) => l.isEmpty,
          empty: () => FxEmptyState(
            icon: LucideIcons.ticket,
            title: 'No coupons right now',
            message: 'New offers show up here. Check back before your next booking.',
            actionLabel: 'Browse services',
            onAction: () => context.go(AppRoutes.home),
          ),
          data: (List<Coupon> list) => ListView.separated(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(FxSpacing.s4),
            itemCount: list.length,
            separatorBuilder: (_, __) => const SizedBox(height: FxSpacing.s3),
            itemBuilder: (BuildContext context, int i) => _CouponCard(coupon: list[i]),
          ),
        ),
      ),
    );
  }
}

class _CouponCard extends StatelessWidget {
  const _CouponCard({required this.coupon});

  final Coupon coupon;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final Coupon k = coupon;

    final List<String> terms = <String>[
      if (k.minAmount > 0) 'Min. order ${formatMoney(k.minAmount)}',
      if (k.maxDiscount != null) 'Up to ${formatMoney(k.maxDiscount!)}',
      if (k.validTo != null) 'Valid till ${formatDate(k.validTo!)}',
    ];

    return FxCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(child: Text(couponHeadline(k), style: t.headlineSmall?.copyWith(color: c.primary))),
              if (k.firstBookingOnly) const FxStatusBadge(label: 'First booking', tone: FxTone.accent, small: true),
            ],
          ),
          if (k.description != null) ...<Widget>[
            const SizedBox(height: FxSpacing.s1),
            Text(k.description!, style: t.bodyMedium?.copyWith(color: c.textMuted)),
          ],
          if (terms.isNotEmpty) ...<Widget>[
            const SizedBox(height: FxSpacing.s1),
            Text(terms.join(' · '), style: t.bodySmall?.copyWith(color: c.textSubtle)),
          ],
          const SizedBox(height: FxSpacing.s3),
          Container(
            padding: const EdgeInsets.only(left: FxSpacing.s3),
            decoration: BoxDecoration(
              color: c.surfaceSunken,
              borderRadius: FxRadius.input,
              border: Border.all(color: c.borderStrong),
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    k.code,
                    style: t.titleMedium?.copyWith(letterSpacing: 1.5),
                    semanticsLabel: 'Coupon code ${k.code}',
                  ),
                ),
                FxButton(
                  label: 'Copy',
                  icon: LucideIcons.copy,
                  variant: FxButtonVariant.ghost,
                  size: FxButtonSize.sm,
                  semanticLabel: 'Copy code ${k.code}',
                  onPressed: () async {
                    await Clipboard.setData(ClipboardData(text: k.code));
                    if (context.mounted) FxToast.success(context, 'Code copied. Apply it in your cart.');
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
