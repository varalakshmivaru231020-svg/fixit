import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';

class UpperCaseTextFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) =>
      newValue.copyWith(text: newValue.text.toUpperCase(), selection: newValue.selection);
}

/// Removable chips.
class FxChipGroup extends StatelessWidget {
  const FxChipGroup({super.key, required this.labels, this.onRemove, this.emptyText});
  final List<String> labels;
  final ValueChanged<String>? onRemove;
  final String? emptyText;

  @override
  Widget build(BuildContext context) {
    if (labels.isEmpty && emptyText != null) {
      return Text(emptyText!, style: Theme.of(context).textTheme.bodySmall);
    }
    return Wrap(
      spacing: FxSpace.s2,
      runSpacing: FxSpace.s2,
      children: labels
          .map((String s) => InputChip(
                label: Text(s),
                onDeleted: onRemove == null ? null : () => onRemove!(s),
                deleteIcon: const Icon(LucideIcons.x, size: 16),
                deleteButtonTooltipMessage: 'Remove $s',
              ))
          .toList(),
    );
  }
}

/// Multi-select list of catalogue categories with loading / error / empty states.
class CategoryMultiSelect extends ConsumerWidget {
  const CategoryMultiSelect({super.key, required this.selected, required this.onChanged});
  final Set<String> selected;
  final ValueChanged<Set<String>> onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<List<ServiceCategory>> cats = ref.watch(categoriesProvider);
    return FxAsyncView<List<ServiceCategory>>(
      value: cats,
      onRetry: () => ref.invalidate(categoriesProvider),
      skeleton: const FxSkeletonList(count: 5, lines: 1, padding: EdgeInsets.zero),
      isEmpty: (List<ServiceCategory> l) => l.isEmpty,
      empty: const FxEmptyState(icon: LucideIcons.layers, title: 'No categories available', message: 'Please try again later or contact support.', compact: true),
      data: (List<ServiceCategory> list) => Column(
        children: list
            .where((ServiceCategory c) => c.active)
            .map((ServiceCategory c) => _SelectTile(
                  title: c.name,
                  subtitle: c.description,
                  selected: selected.contains(c.id),
                  onTap: () {
                    final Set<String> next = Set<String>.from(selected);
                    if (!next.remove(c.id)) next.add(c.id);
                    onChanged(next);
                  },
                ))
            .toList(),
      ),
    );
  }
}

/// Multi-select of service areas grouped by city.
class AreaMultiSelect extends ConsumerWidget {
  const AreaMultiSelect({super.key, required this.selected, required this.onChanged});
  final Set<String> selected;
  final ValueChanged<Set<String>> onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<List<ServiceArea>> areas = ref.watch(areasProvider);
    return FxAsyncView<List<ServiceArea>>(
      value: areas,
      onRetry: () => ref.invalidate(areasProvider),
      skeleton: const FxSkeletonList(count: 5, lines: 1, padding: EdgeInsets.zero),
      isEmpty: (List<ServiceArea> l) => l.isEmpty,
      empty: const FxEmptyState(icon: LucideIcons.map, title: 'No areas available', message: 'FixiT is not live in any area yet.', compact: true),
      data: (List<ServiceArea> list) {
        final Map<String, List<ServiceArea>> byCity = <String, List<ServiceArea>>{};
        for (final ServiceArea a in list.where((ServiceArea a) => a.active)) {
          byCity.putIfAbsent(a.city, () => <ServiceArea>[]).add(a);
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: byCity.entries.expand<Widget>((MapEntry<String, List<ServiceArea>> e) sync* {
            yield Padding(padding: const EdgeInsets.only(top: FxSpace.s2, bottom: FxSpace.s2), child: Text(e.key, style: Theme.of(context).textTheme.labelSmall));
            for (final ServiceArea a in e.value) {
              yield _SelectTile(
                title: a.name,
                subtitle: a.pincodes.isEmpty ? null : a.pincodes.take(4).join(', '),
                selected: selected.contains(a.id),
                onTap: () {
                  final Set<String> next = Set<String>.from(selected);
                  if (!next.remove(a.id)) next.add(a.id);
                  onChanged(next);
                },
              );
            }
          }).toList(),
        );
      },
    );
  }
}

class _SelectTile extends StatelessWidget {
  const _SelectTile({required this.title, this.subtitle, required this.selected, required this.onTap});
  final String title;
  final String? subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: FxSpace.s2),
      child: Semantics(
        selected: selected,
        button: true,
        child: FxCard(
          onTap: onTap,
          padding: const EdgeInsets.symmetric(horizontal: FxSpace.s4, vertical: FxSpace.s3),
          borderColor: selected ? FxColors.secondary : null,
          borderWidth: selected ? 2 : 1,
          child: Row(children: <Widget>[
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                Text(title, style: t.titleMedium),
                if (subtitle != null && subtitle!.isNotEmpty) Text(subtitle!, style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
            Icon(selected ? LucideIcons.checkCircle2 : LucideIcons.circle, color: selected ? FxColors.secondary : FxColors.borderStrong),
          ]),
        ),
      ),
    );
  }
}
