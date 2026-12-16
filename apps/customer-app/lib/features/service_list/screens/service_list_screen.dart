import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/repositories/catalogue_repository.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../cart/providers/cart_controller.dart';
import '../../cart/widgets/cart_bar.dart';
import '../../home/providers/catalogue_providers.dart';
import '../widgets/service_row.dart';

/// "AC Repair & Service" list with verified-technicians banner and Add/Added buttons.
class ServiceListScreen extends ConsumerStatefulWidget {
  const ServiceListScreen({super.key, this.categoryId, this.query});

  final String? categoryId;
  final String? query;

  @override
  ConsumerState<ServiceListScreen> createState() => _ServiceListScreenState();
}

class _ServiceListScreenState extends ConsumerState<ServiceListScreen> {
  ServiceSort _sort = ServiceSort.popular;
  final ScrollController _scroll = ScrollController();

  ServiceQuery get _key => (categoryId: widget.categoryId, q: widget.query, sort: _sort);

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) {
        ref.read(servicesProvider(_key).notifier).loadMore();
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _pickSort() async {
    final ServiceSort? s = await FxBottomSheet.show<ServiceSort>(
      context,
      title: 'Sort by',
      builder: (BuildContext ctx) => Column(
        children: <Widget>[
          for (final ServiceSort o in ServiceSort.values)
            RadioListTile<ServiceSort>(
              value: o,
              groupValue: _sort,
              title: Text(o.label),
              onChanged: (ServiceSort? v) => Navigator.of(ctx).pop(v),
            ),
        ],
      ),
    );
    if (s != null && mounted) setState(() => _sort = s);
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<Paginated<Service>> services = ref.watch(servicesProvider(_key));
    final AsyncValue<List<ServiceCategory>> categories = ref.watch(categoriesProvider);
    final Cart? cart = ref.watch(cartProvider).valueOrNull;

    String title = 'Services';
    if (widget.query != null && widget.query!.isNotEmpty) {
      title = 'Results for "${widget.query}"';
    } else if (widget.categoryId != null) {
      final List<ServiceCategory>? cats = categories.valueOrNull;
      if (cats != null) {
        for (final ServiceCategory cat in cats) {
          if (cat.id == widget.categoryId) {
            title = cat.name;
            break;
          }
        }
      }
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: <Widget>[
          FxIconButton(icon: LucideIcons.search, label: 'Search', onPressed: () => context.push(AppRoutes.search)),
          FxIconButton(icon: LucideIcons.arrowUpDown, label: 'Sort: ${_sort.label}', onPressed: _pickSort),
        ],
      ),
      body: FxRefresh(
        onRefresh: () => ref.read(servicesProvider(_key).notifier).refresh(),
        child: FxAsyncView<Paginated<Service>>(
          value: services,
          loading: () => const FxSkeletonList(count: 5),
          onRetry: () => ref.invalidate(servicesProvider(_key)),
          isEmpty: (Paginated<Service> p) => p.items.isEmpty,
          empty: () => FxEmptyState(
            icon: LucideIcons.wrench,
            title: 'No services here yet',
            message: 'Try another category or search for what you need.',
            actionLabel: 'Browse all services',
            onAction: () => context.push(AppRoutes.categories),
          ),
          data: (Paginated<Service> p) => ListView.builder(
            controller: _scroll,
            padding: const EdgeInsets.fromLTRB(FxSpacing.s4, FxSpacing.s4, FxSpacing.s4, FxSpacing.s24),
            itemCount: p.items.length + 2,
            itemBuilder: (BuildContext context, int i) {
              if (i == 0) {
                return Padding(
                  padding: const EdgeInsets.only(bottom: FxSpacing.s4),
                  child: Container(
                    padding: const EdgeInsets.all(FxSpacing.s3),
                    decoration: BoxDecoration(color: c.successSoft, borderRadius: FxRadius.input),
                    child: Row(
                      children: <Widget>[
                        Icon(LucideIcons.badgeCheck, size: 20, color: c.successText),
                        const SizedBox(width: FxSpacing.s3),
                        Expanded(
                          child: Text(
                            'Verified technicians · Background checked · 30-day service warranty',
                            style: t.bodyMedium?.copyWith(color: c.successText, fontWeight: FxTextStyles.medium),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              }
              if (i == p.items.length + 1) {
                if (!p.hasMore) return const SizedBox.shrink();
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: FxSpacing.s4),
                  child: Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))),
                );
              }
              final Service s = p.items[i - 1];
              return Padding(
                padding: const EdgeInsets.only(bottom: FxSpacing.s3),
                child: ServiceRow(service: s, inCart: cart?.contains(s.id) ?? false),
              );
            },
          ),
        ),
      ),
      bottomSheet: CartBar(onPressed: () => context.push(AppRoutes.checkout)),
    );
  }
}

/// Price line used in several places.
String priceLine(Service s) => '${formatMoney(s.price)} · ${formatDuration(s.durationMinutes)}';
