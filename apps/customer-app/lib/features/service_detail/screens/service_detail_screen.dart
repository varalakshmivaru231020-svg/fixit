import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../cart/providers/cart_controller.dart';
import '../../home/providers/catalogue_providers.dart';

class ServiceDetailScreen extends ConsumerStatefulWidget {
  const ServiceDetailScreen({super.key, required this.idOrSlug});

  final String idOrSlug;

  @override
  ConsumerState<ServiceDetailScreen> createState() => _ServiceDetailScreenState();
}

class _ServiceDetailScreenState extends ConsumerState<ServiceDetailScreen> {
  final Set<String> _options = <String>{};
  bool _adding = false;
  int _page = 0;

  Future<void> _add(Service s) async {
    if (_adding) return;
    setState(() => _adding = true);
    try {
      await ref.read(cartProvider.notifier).add(s.id, optionIds: _options.toList());
      if (!mounted) return;
      FxToast.success(context, 'Added ${s.name} to your cart');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _adding = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final AsyncValue<Service> service = ref.watch(serviceProvider(widget.idOrSlug));
    final Cart? cart = ref.watch(cartProvider).valueOrNull;
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(service.valueOrNull?.name ?? 'Service'),
        actions: <Widget>[
          FxIconButton(
            icon: LucideIcons.shoppingCart,
            label: 'Cart',
            badgeCount: cart?.itemCount,
            onPressed: () => context.push(AppRoutes.cart),
          ),
        ],
      ),
      body: FxAsyncView<Service>(
        value: service,
        loading: () => ListView(
          padding: const EdgeInsets.all(FxSpacing.s4),
          children: const <Widget>[
            FxSkeleton(height: 200, radius: FxRadius.lg),
            SizedBox(height: FxSpacing.s4),
            FxSkeleton.text(width: 220, height: 20),
            SizedBox(height: FxSpacing.s2),
            FxSkeleton.text(width: 140),
            SizedBox(height: FxSpacing.s4),
            FxSkeleton.text(),
            SizedBox(height: FxSpacing.s2),
            FxSkeleton.text(),
          ],
        ),
        onRetry: () => ref.invalidate(serviceProvider(widget.idOrSlug)),
        data: (Service s) {
          final bool inCart = cart?.contains(s.id) ?? false;
          final CartItem? item = cart?.itemFor(s.id);
          return Column(
            children: <Widget>[
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.only(bottom: FxSpacing.s6),
                  children: <Widget>[
                    _Gallery(images: s.images, page: _page, onPage: (int p) => setState(() => _page = p)),
                    Padding(
                      padding: const EdgeInsets.all(FxSpacing.s4),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(s.categoryName, style: t.labelSmall?.copyWith(color: c.textMuted)),
                          const SizedBox(height: FxSpacing.s1),
                          Text(s.name, style: t.headlineSmall),
                          const SizedBox(height: FxSpacing.s2),
                          Row(
                            children: <Widget>[
                              FxRating(rating: s.rating, count: s.ratingCount),
                              const SizedBox(width: FxSpacing.s3),
                              Text('·  ${FxRating.formatCount(s.completedCount)} booked', style: t.bodySmall?.copyWith(color: c.textMuted)),
                            ],
                          ),
                          const SizedBox(height: FxSpacing.s4),
                          Wrap(
                            spacing: FxSpacing.s2,
                            runSpacing: FxSpacing.s2,
                            children: <Widget>[
                              _Pill(icon: LucideIcons.clock, label: formatDuration(s.durationMinutes)),
                              if (s.warrantyDays != null) _Pill(icon: LucideIcons.shieldCheck, label: '${s.warrantyDays}-day warranty'),
                              const _Pill(icon: LucideIcons.badgeCheck, label: 'Verified technicians'),
                              for (final String tag in s.tags.take(3)) _Pill(icon: LucideIcons.tag, label: tag),
                            ],
                          ),
                          const SizedBox(height: FxSpacing.s6),
                          Text('About this service', style: t.titleMedium),
                          const SizedBox(height: FxSpacing.s2),
                          Text(s.description, style: t.bodyLarge?.copyWith(color: c.textMuted, height: FxTextStyles.leadingRelaxed)),
                          if (s.options.isNotEmpty) ...<Widget>[
                            const SizedBox(height: FxSpacing.s6),
                            Text('Add-ons', style: t.titleMedium),
                            const SizedBox(height: FxSpacing.s2),
                            for (final ServiceOption o in s.options)
                              Padding(
                                padding: const EdgeInsets.only(bottom: FxSpacing.s2),
                                child: FxCard(
                                  padding: EdgeInsets.zero,
                                  borderColor: _options.contains(o.id) ? c.primary : null,
                                  child: CheckboxListTile(
                                    value: _options.contains(o.id),
                                    onChanged: inCart
                                        ? null
                                        : (bool? v) => setState(() {
                                              if (v ?? false) {
                                                _options.add(o.id);
                                              } else {
                                                _options.remove(o.id);
                                              }
                                            }),
                                    title: Text(o.name, style: t.bodyLarge?.copyWith(fontWeight: FxTextStyles.medium)),
                                    subtitle: o.description == null ? null : Text(o.description!),
                                    secondary: Text('+${formatMoney(o.price)}', style: t.labelLarge),
                                    controlAffinity: ListTileControlAffinity.leading,
                                  ),
                                ),
                              ),
                          ],
                          const SizedBox(height: FxSpacing.s6),
                          Text('Pricing', style: t.titleMedium),
                          const SizedBox(height: FxSpacing.s2),
                          FxCard(
                            child: Column(
                              children: <Widget>[
                                FxKeyValue(label: 'Service price', value: formatMoney(s.price)),
                                FxKeyValue(label: 'Visit and safety fee', value: formatMoney(s.visitFee)),
                                for (final AdditionalCharge ch in s.additionalCharges)
                                  FxKeyValue(label: '${ch.label}${ch.optional ? ' (if needed)' : ''}', value: formatMoney(ch.amount)),
                                if (s.taxRatePercent > 0)
                                  FxKeyValue(label: 'Taxes', value: '${s.taxRatePercent.toStringAsFixed(s.taxRatePercent % 1 == 0 ? 0 : 1)}% at checkout'),
                              ],
                            ),
                          ),
                          const SizedBox(height: FxSpacing.s6),
                          _Reviews(serviceId: s.id),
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
                          Text(formatMoney(s.price), style: t.headlineSmall),
                          Text('+ ${formatMoney(s.visitFee)} visit fee', style: t.bodySmall?.copyWith(color: c.textMuted)),
                        ],
                      ),
                    ),
                    if (inCart && item != null)
                      FxQuantityStepper(
                        value: item.quantity,
                        onChanged: (int q) => ref.read(cartProvider.notifier).setQuantity(s.id, q).catchError((Object e) {
                              if (context.mounted) FxToast.error(context, e);
                            }),
                      )
                    else
                      FxButton(
                        label: 'Add to cart',
                        icon: LucideIcons.plus,
                        loading: _adding,
                        onPressed: () => _add(s),
                      ),
                    if (inCart) ...<Widget>[
                      const SizedBox(width: FxSpacing.s2),
                      FxButton(label: 'Checkout', variant: FxButtonVariant.accent, onPressed: () => context.push(AppRoutes.checkout)),
                    ],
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

class _Pill extends StatelessWidget {
  const _Pill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s3, vertical: FxSpacing.s1 + 2),
      decoration: BoxDecoration(color: c.surfaceSunken, borderRadius: FxRadius.pill),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 14, color: c.textMuted),
          const SizedBox(width: FxSpacing.s1),
          Text(label, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: c.text)),
        ],
      ),
    );
  }
}

class _Gallery extends StatelessWidget {
  const _Gallery({required this.images, required this.page, required this.onPage});

  final List<String> images;
  final int page;
  final ValueChanged<int> onPage;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    if (images.isEmpty) {
      return const FxNetworkImage(url: null, aspectRatio: 16 / 9, radius: 0, fallbackIcon: LucideIcons.wrench);
    }
    return Stack(
      alignment: Alignment.bottomCenter,
      children: <Widget>[
        AspectRatio(
          aspectRatio: 16 / 9,
          child: PageView.builder(
            itemCount: images.length,
            onPageChanged: onPage,
            itemBuilder: (BuildContext _, int i) => Semantics(
              image: true,
              label: 'Service photo ${i + 1} of ${images.length}',
              child: FxNetworkImage(url: images[i], radius: 0),
            ),
          ),
        ),
        if (images.length > 1)
          Padding(
            padding: const EdgeInsets.only(bottom: FxSpacing.s2),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: List<Widget>.generate(
                images.length,
                (int i) => Container(
                  width: i == page ? 16 : 6,
                  height: 6,
                  margin: const EdgeInsets.symmetric(horizontal: 2),
                  decoration: BoxDecoration(color: i == page ? FxPalette.white : c.border, borderRadius: FxRadius.pill),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _Reviews extends ConsumerWidget {
  const _Reviews({required this.serviceId});

  final String serviceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Review>> reviews = ref.watch(serviceReviewsProvider(serviceId));
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text('Customer reviews', style: t.titleMedium),
        const SizedBox(height: FxSpacing.s2),
        FxAsyncView<Paginated<Review>>(
          value: reviews,
          loading: () => const FxSkeletonList(count: 2, padding: EdgeInsets.zero),
          onRetry: () => ref.invalidate(serviceReviewsProvider(serviceId)),
          isEmpty: (Paginated<Review> p) => p.items.isEmpty,
          empty: () => const FxEmptyState(icon: LucideIcons.messageSquare, title: 'No reviews yet', message: 'Be the first to review after your booking.', compact: true),
          data: (Paginated<Review> p) => Column(
            children: <Widget>[
              for (final Review r in p.items)
                Padding(
                  padding: const EdgeInsets.only(bottom: FxSpacing.s2),
                  child: FxCard(
                    padding: const EdgeInsets.all(FxSpacing.s3),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Row(
                          children: <Widget>[
                            FxAvatar(name: r.customerName, size: 32),
                            const SizedBox(width: FxSpacing.s2),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(r.customerName, style: t.titleSmall),
                                  if (r.createdAt != null) Text(formatRelative(r.createdAt!), style: t.bodySmall?.copyWith(color: c.textMuted)),
                                ],
                              ),
                            ),
                            FxRating(rating: r.rating.toDouble(), compact: false, showValue: false, size: 12),
                          ],
                        ),
                        if (r.comment != null && r.comment!.isNotEmpty) ...<Widget>[
                          const SizedBox(height: FxSpacing.s2),
                          Text(r.comment!, style: t.bodyMedium),
                        ],
                        if (r.reply != null && r.reply!.isNotEmpty) ...<Widget>[
                          const SizedBox(height: FxSpacing.s2),
                          Container(
                            padding: const EdgeInsets.all(FxSpacing.s2),
                            decoration: BoxDecoration(color: c.surfaceSunken, borderRadius: BorderRadius.circular(FxRadius.sm)),
                            child: Text('FixiT: ${r.reply}', style: t.bodySmall),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              if (p.hasMore)
                FxButton(
                  label: 'More reviews',
                  variant: FxButtonVariant.ghost,
                  onPressed: () => ref.read(serviceReviewsProvider(serviceId).notifier).loadMore(),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
