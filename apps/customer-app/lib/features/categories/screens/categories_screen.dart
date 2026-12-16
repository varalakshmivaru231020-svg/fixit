import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../../home/providers/catalogue_providers.dart';
import '../../home/widgets/category_icon.dart';

class CategoriesScreen extends ConsumerWidget {
  const CategoriesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<List<ServiceCategory>> categories = ref.watch(categoriesProvider);
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('All services')),
      body: FxRefresh(
        onRefresh: () async {
          ref.invalidate(categoriesProvider);
          await ref.read(categoriesProvider.future).then((_) {}, onError: (_) {});
        },
        child: FxAsyncView<List<ServiceCategory>>(
          value: categories,
          loading: () => const FxSkeletonList(count: 6),
          onRetry: () => ref.invalidate(categoriesProvider),
          isEmpty: (List<ServiceCategory> l) => l.isEmpty,
          empty: () => FxEmptyState(
            title: 'No services yet',
            message: 'Our catalogue is being set up. Check back soon.',
            actionLabel: 'Back to home',
            onAction: () => context.go(AppRoutes.home),
          ),
          data: (List<ServiceCategory> list) => ListView.separated(
            padding: const EdgeInsets.all(FxSpacing.s4),
            itemCount: list.length,
            separatorBuilder: (_, __) => const SizedBox(height: FxSpacing.s2),
            itemBuilder: (BuildContext context, int i) {
              final ServiceCategory cat = list[i];
              return FxCard(
                padding: const EdgeInsets.all(FxSpacing.s3),
                onTap: () => context.push(AppRoutes.services(categoryId: cat.id)),
                semanticLabel: '${cat.name}, ${cat.servicesCount} services',
                child: Row(
                  children: <Widget>[
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(color: c.secondarySoft, borderRadius: BorderRadius.circular(FxRadius.md)),
                      child: Icon(categoryIcon(cat.iconKey), color: c.primary),
                    ),
                    const SizedBox(width: FxSpacing.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(cat.name, style: t.titleMedium),
                          Text(
                            cat.description ?? '${cat.servicesCount} services',
                            style: t.bodySmall?.copyWith(color: c.textMuted),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    Icon(LucideIcons.chevronRight, size: 18, color: c.textSubtle),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
