import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/providers/account_providers.dart';
import '../../cart/widgets/cart_bar.dart';
import '../providers/catalogue_providers.dart';
import '../widgets/home_widgets.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    ref.invalidate(categoriesProvider);
    ref.invalidate(featuredProvider);
    ref.invalidate(bannersProvider);
    ref.invalidate(couponsProvider);
    ref.invalidate(notificationsProvider(0));
    await Future.wait<void>(<Future<void>>[
      ref.read(categoriesProvider.future).then((_) {}, onError: (_) {}),
      ref.read(featuredProvider.future).then((_) {}, onError: (_) {}),
    ]);
  }

  Future<void> _pickArea(BuildContext context, WidgetRef ref) async {
    final ServiceArea? picked = await FxBottomSheet.show<ServiceArea>(
      context,
      title: 'Choose your area',
      builder: (BuildContext ctx) => Consumer(
        builder: (BuildContext ctx, WidgetRef r, Widget? _) {
          final AsyncValue<List<ServiceArea>> areas = r.watch(areasProvider);
          return FxAsyncView<List<ServiceArea>>(
            value: areas,
            loading: () => const Column(children: <Widget>[FxSkeletonCard(leading: false), SizedBox(height: 8), FxSkeletonCard(leading: false)]),
            onRetry: () => r.invalidate(areasProvider),
            isEmpty: (List<ServiceArea> l) => l.isEmpty,
            empty: () => const FxEmptyState(title: 'No service areas yet', message: 'We are expanding. Check back soon.', compact: true),
            data: (List<ServiceArea> list) => Column(
              children: <Widget>[
                for (final ServiceArea a in list.where((ServiceArea a) => a.active))
                  ListTile(
                    leading: const Icon(LucideIcons.mapPin),
                    title: Text(a.name),
                    subtitle: Text(a.city),
                    onTap: () => Navigator.of(ctx).pop(a),
                  ),
              ],
            ),
          );
        },
      ),
    );
    if (picked != null) await ref.read(areaProvider.notifier).select(picked);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final ({String? id, String name}) area = ref.watch(areaProvider);
    final AsyncValue<List<ServiceCategory>> categories = ref.watch(categoriesProvider);
    final AsyncValue<FeaturedServices> featured = ref.watch(featuredProvider);
    final AsyncValue<List<Coupon>> coupons = ref.watch(couponsProvider);
    final AsyncValue<List<PromoBanner>> banners = ref.watch(bannersProvider);
    final int unread = ref.watch(unreadNotificationsProvider);

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: FxRefresh(
          onRefresh: () => _refresh(ref),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(FxSpacing.s4, FxSpacing.s2, FxSpacing.s4, FxSpacing.s24),
            children: <Widget>[
              LocationHeader(
                areaName: area.name,
                onChangeArea: () => _pickArea(context, ref),
                onBell: () => context.push(AppRoutes.notifications),
                unread: unread,
              ),
              const SizedBox(height: FxSpacing.s4),
              HomeSearchBar(onTap: () => context.push(AppRoutes.search)),
              const SizedBox(height: FxSpacing.s5),
              _Promo(coupons: coupons, banners: banners),
              const SizedBox(height: FxSpacing.s6),
              Text('What do you need fixed?', style: t.titleLarge),
              const SizedBox(height: FxSpacing.s3),
              FxAsyncView<List<ServiceCategory>>(
                value: categories,
                loading: () => GridView.count(
                  crossAxisCount: 4,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: FxSpacing.s2,
                  childAspectRatio: 0.85,
                  children: List<Widget>.generate(8, (_) => const Center(child: FxSkeleton(width: 56, height: 56, radius: FxRadius.lg))),
                ),
                onRetry: () => ref.invalidate(categoriesProvider),
                isEmpty: (List<ServiceCategory> l) => l.isEmpty,
                empty: () => const FxEmptyState(title: 'No services yet', message: 'Services will appear here once the catalogue is live.', compact: true),
                data: (List<ServiceCategory> list) {
                  final List<ServiceCategory> shown = list.take(7).toList();
                  final bool more = list.length > 7;
                  return GridView.count(
                    crossAxisCount: 4,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: FxSpacing.s2,
                    crossAxisSpacing: FxSpacing.s2,
                    childAspectRatio: 0.85,
                    children: <Widget>[
                      for (final ServiceCategory cat in shown)
                        CategoryTile(
                          label: cat.name,
                          iconKey: cat.iconKey,
                          onTap: () => context.push(AppRoutes.services(categoryId: cat.id)),
                        ),
                      if (more || shown.length < 8)
                        CategoryTile(label: 'All services', iconKey: 'grid', onTap: () => context.push(AppRoutes.categories)),
                    ],
                  );
                },
              ),
              const SizedBox(height: FxSpacing.s6),
              FxSectionHeading(
                title: 'Most booked',
                subtitle: 'Popular in ${area.id == null ? 'your city' : area.name}',
                actionLabel: 'See all',
                onAction: () => context.push(AppRoutes.services()),
              ),
              const SizedBox(height: FxSpacing.s3),
              FxAsyncView<FeaturedServices>(
                value: featured,
                loading: () => SizedBox(
                  height: 220,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: 3,
                    separatorBuilder: (_, __) => const SizedBox(width: FxSpacing.s3),
                    itemBuilder: (_, __) => const SizedBox(width: 168, child: FxSkeletonCard(leading: false, lines: 3)),
                  ),
                ),
                onRetry: () => ref.invalidate(featuredProvider),
                isEmpty: (FeaturedServices f) => f.popular.isEmpty && f.recommended.isEmpty,
                empty: () => const FxEmptyState(
                  title: 'Nothing to show yet',
                  message: 'Pick a category above to browse services.',
                  compact: true,
                ),
                data: (FeaturedServices f) {
                  final List<Service> list = f.popular.isNotEmpty ? f.popular : f.recommended;
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      SizedBox(
                        height: 236,
                        child: ListView.separated(
                          scrollDirection: Axis.horizontal,
                          itemCount: list.length,
                          separatorBuilder: (_, __) => const SizedBox(width: FxSpacing.s3),
                          itemBuilder: (BuildContext _, int i) => ServiceCard(service: list[i]),
                        ),
                      ),
                      if (f.recent.isNotEmpty) ...<Widget>[
                        const SizedBox(height: FxSpacing.s6),
                        Text('Book again', style: t.titleLarge),
                        const SizedBox(height: FxSpacing.s3),
                        for (final Service s in f.recent.take(3))
                          Padding(
                            padding: const EdgeInsets.only(bottom: FxSpacing.s2),
                            child: FxCard(
                              padding: const EdgeInsets.all(FxSpacing.s3),
                              onTap: () => context.push(AppRoutes.service(s.id)),
                              child: Row(
                                children: <Widget>[
                                  FxNetworkImage(url: s.imageUrl, width: 48, height: 48, fallbackIcon: LucideIcons.wrench),
                                  const SizedBox(width: FxSpacing.s3),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: <Widget>[
                                        Text(s.name, style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                                        Text('${formatMoney(s.price)} · ${formatDuration(s.durationMinutes)}', style: t.bodySmall?.copyWith(color: c.textMuted)),
                                      ],
                                    ),
                                  ),
                                  Icon(LucideIcons.chevronRight, size: 18, color: c.textSubtle),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
      bottomSheet: const CartBar(),
    );
  }
}

class _Promo extends StatelessWidget {
  const _Promo({required this.coupons, required this.banners});

  final AsyncValue<List<Coupon>> coupons;
  final AsyncValue<List<PromoBanner>> banners;

  @override
  Widget build(BuildContext context) {
    final List<Coupon>? cs = coupons.valueOrNull;
    final List<PromoBanner>? bs = banners.valueOrNull;

    Coupon? first;
    if (cs != null) {
      for (final Coupon c in cs) {
        if (c.active && c.firstBookingOnly) {
          first = c;
          break;
        }
      }
      first ??= cs.isEmpty ? null : cs.first;
    }

    if (first != null) {
      final String value = first.type == CouponType.percent
          ? '${first.value.toStringAsFixed(first.value == first.value.roundToDouble() ? 0 : 1)}% off'
          : '${formatMoney(first.value.round())} off';
      return PromoCard(
        tag: first.firstBookingOnly ? 'First booking' : 'Offer',
        headline: first.description ?? '$value any home service',
        description: first.description == null ? null : value,
        code: first.code,
        onBook: () => context.push(AppRoutes.services()),
      );
    }
    if (bs != null && bs.isNotEmpty) {
      final PromoBanner b = bs.first;
      return PromoCard(
        tag: 'Offer',
        headline: b.title,
        description: b.description,
        code: b.actionType == BannerActionType.coupon ? b.actionValue : null,
        onBook: () {
          switch (b.actionType) {
            case BannerActionType.service:
              context.push(AppRoutes.service(b.actionValue ?? ''));
            case BannerActionType.category:
              context.push(AppRoutes.services(categoryId: b.actionValue));
            case BannerActionType.coupon:
            case BannerActionType.url:
            case BannerActionType.none:
              context.push(AppRoutes.services());
          }
        },
      );
    }
    if (coupons.isLoading || banners.isLoading) {
      return const FxSkeleton(height: 172, radius: FxRadius.lg);
    }
    return const SizedBox.shrink();
  }
}
