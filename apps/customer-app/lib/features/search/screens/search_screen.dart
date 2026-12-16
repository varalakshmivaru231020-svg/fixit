import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/repositories/catalogue_repository.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../home/providers/catalogue_providers.dart';

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key, this.initialQuery});

  final String? initialQuery;

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  late final TextEditingController _controller = TextEditingController(text: widget.initialQuery ?? '');
  Timer? _debounce;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _query = (widget.initialQuery ?? '').trim();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) setState(() => _query = v.trim());
    });
  }

  void _submit(String v) {
    final String q = v.trim();
    if (q.isEmpty) return;
    ref.read(appPrefsProvider).addRecentSearch(q);
    setState(() => _query = q);
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final List<String> recent = ref.watch(appPrefsProvider).recentSearches;
    final AsyncValue<List<ServiceCategory>> categories = ref.watch(categoriesProvider);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: TextField(
          controller: _controller,
          autofocus: true,
          textInputAction: TextInputAction.search,
          onChanged: _onChanged,
          onSubmitted: _submit,
          style: t.bodyLarge,
          decoration: InputDecoration(
            hintText: 'Search for AC repair, cleaning...',
            filled: false,
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            contentPadding: EdgeInsets.zero,
            suffixIcon: _controller.text.isEmpty
                ? null
                : FxIconButton(
                    icon: LucideIcons.x,
                    label: 'Clear search',
                    color: c.textMuted,
                    onPressed: () {
                      _controller.clear();
                      setState(() => _query = '');
                    },
                  ),
          ),
        ),
      ),
      body: _query.isEmpty
          ? ListView(
              padding: const EdgeInsets.all(FxSpacing.s4),
              children: <Widget>[
                if (recent.isNotEmpty) ...<Widget>[
                  Row(
                    children: <Widget>[
                      Expanded(child: Text('Recent searches', style: t.titleMedium)),
                      TextButton(
                        onPressed: () async {
                          await ref.read(appPrefsProvider).clearRecentSearches();
                          if (mounted) setState(() {});
                        },
                        child: const Text('Clear'),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: FxSpacing.s2,
                    runSpacing: FxSpacing.s2,
                    children: <Widget>[
                      for (final String r in recent)
                        FxChoiceChip(
                          label: r,
                          selected: false,
                          icon: LucideIcons.history,
                          onSelected: () {
                            _controller.text = r;
                            _submit(r);
                          },
                        ),
                    ],
                  ),
                  const SizedBox(height: FxSpacing.s6),
                ],
                Text('Browse by category', style: t.titleMedium),
                const SizedBox(height: FxSpacing.s3),
                categories.when(
                  loading: () => const FxSkeletonList(count: 4, padding: EdgeInsets.zero),
                  error: (Object e, StackTrace _) => FxErrorState(error: e, compact: true, onRetry: () => ref.invalidate(categoriesProvider)),
                  data: (List<ServiceCategory> list) => Wrap(
                    spacing: FxSpacing.s2,
                    runSpacing: FxSpacing.s2,
                    children: <Widget>[
                      for (final ServiceCategory cat in list)
                        FxChoiceChip(
                          label: cat.name,
                          selected: false,
                          onSelected: () => context.push(AppRoutes.services(categoryId: cat.id)),
                        ),
                    ],
                  ),
                ),
              ],
            )
          : _Results(query: _query),
    );
  }
}

class _Results extends ConsumerWidget {
  const _Results({required this.query});

  final String query;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ServiceQuery key = (categoryId: null, q: query, sort: ServiceSort.popular);
    final AsyncValue<Paginated<Service>> results = ref.watch(servicesProvider(key));
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;

    return FxAsyncView<Paginated<Service>>(
      value: results,
      loading: () => const FxSkeletonList(),
      onRetry: () => ref.invalidate(servicesProvider(key)),
      isEmpty: (Paginated<Service> p) => p.items.isEmpty,
      empty: () => FxEmptyState(
        icon: LucideIcons.searchX,
        title: 'No results for "$query"',
        message: 'Try a different word, or browse all services.',
        actionLabel: 'Browse all services',
        onAction: () => context.push(AppRoutes.categories),
      ),
      data: (Paginated<Service> p) => ListView.separated(
        padding: const EdgeInsets.all(FxSpacing.s4),
        itemCount: p.items.length + (p.hasMore ? 1 : 0),
        separatorBuilder: (_, __) => const SizedBox(height: FxSpacing.s2),
        itemBuilder: (BuildContext context, int i) {
          if (i == p.items.length) {
            return Center(
              child: FxButton(
                label: 'Load more',
                variant: FxButtonVariant.outline,
                onPressed: () => ref.read(servicesProvider(key).notifier).loadMore(),
              ),
            );
          }
          final Service s = p.items[i];
          return FxCard(
            padding: const EdgeInsets.all(FxSpacing.s3),
            onTap: () => context.push(AppRoutes.service(s.id)),
            child: Row(
              children: <Widget>[
                FxNetworkImage(url: s.imageUrl, width: 56, height: 56, fallbackIcon: LucideIcons.wrench),
                const SizedBox(width: FxSpacing.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(s.name, style: t.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                      Text(s.categoryName, style: t.bodySmall?.copyWith(color: c.textMuted)),
                      const SizedBox(height: 2),
                      Row(
                        children: <Widget>[
                          Text(formatMoney(s.price), style: t.labelMedium),
                          const SizedBox(width: FxSpacing.s2),
                          FxRating(rating: s.rating, count: s.ratingCount, size: 12),
                        ],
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
    );
  }
}
