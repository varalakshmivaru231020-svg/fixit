import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../providers/cart_controller.dart';

/// Sticky bar: "1 service ₹499 / Choose slot". Hidden when the cart is empty.
class CartBar extends ConsumerWidget {
  const CartBar({super.key, this.ctaLabel = 'Choose slot', this.onPressed});

  final String ctaLabel;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final Cart? cart = ref.watch(cartProvider).valueOrNull;
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool visible = cart != null && !cart.isEmpty;

    return AnimatedSwitcher(
      duration: FxMotion.of(context, FxMotion.base),
      switchInCurve: FxMotion.easeStandard,
      transitionBuilder: (Widget child, Animation<double> a) => FadeTransition(
        opacity: a,
        child: SlideTransition(position: Tween<Offset>(begin: const Offset(0, 0.3), end: Offset.zero).animate(a), child: child),
      ),
      child: !visible
          ? const SizedBox.shrink(key: ValueKey<String>('empty'))
          : Padding(
              key: const ValueKey<String>('bar'),
              padding: const EdgeInsets.fromLTRB(FxSpacing.s4, 0, FxSpacing.s4, FxSpacing.s3),
              child: Semantics(
                button: true,
                label: '${pluralize(cart.itemCount, 'service')}, ${formatMoney(cart.breakdown.total)}. $ctaLabel',
                child: Material(
                  color: c.primary,
                  shape: RoundedRectangleBorder(borderRadius: FxRadius.card),
                  elevation: 0,
                  shadowColor: Colors.transparent,
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: onPressed ?? () => context.push(AppRoutes.cart),
                    child: Container(
                      height: 56,
                      padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4),
                      decoration: BoxDecoration(boxShadow: FxShadows.lg),
                      child: Row(
                        children: <Widget>[
                          Expanded(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(pluralize(cart.itemCount, 'service'), style: t.labelSmall?.copyWith(color: FxPalette.blue100)),
                                Text(formatMoney(cart.breakdown.total), style: t.titleMedium?.copyWith(color: FxPalette.white)),
                              ],
                            ),
                          ),
                          Text(ctaLabel, style: t.labelLarge?.copyWith(color: FxPalette.white)),
                          const SizedBox(width: FxSpacing.s1),
                          const Icon(LucideIcons.chevronRight, size: 18, color: FxPalette.white),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
