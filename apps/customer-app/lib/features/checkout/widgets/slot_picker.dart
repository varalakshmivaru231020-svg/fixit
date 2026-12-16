import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';

/// Date strip (next [days] days) plus the slot grid for the chosen date.
/// Availability comes from the server; unavailable slots are shown disabled.
class SlotPicker extends StatelessWidget {
  const SlotPicker({
    super.key,
    required this.date,
    required this.onDateChanged,
    required this.slots,
    required this.selectedSlotId,
    required this.onSlotSelected,
    this.onRetry,
    this.days = 7,
  });

  final DateTime date;
  final ValueChanged<DateTime> onDateChanged;
  final AsyncValue<List<TimeSlot>> slots;
  final String? selectedSlotId;
  final ValueChanged<TimeSlot> onSlotSelected;
  final VoidCallback? onRetry;
  final int days;

  static bool _sameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final DateTime now = DateTime.now();
    final DateTime today = DateTime(now.year, now.month, now.day);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(
          height: 72,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: days,
            separatorBuilder: (_, __) => const SizedBox(width: FxSpacing.s2),
            itemBuilder: (BuildContext context, int i) {
              final DateTime d = today.add(Duration(days: i));
              final bool selected = _sameDay(d, date);
              final String top = i == 0 ? 'Today' : (i == 1 ? 'Tmrw' : DateFormat('EEE').format(d));
              return Semantics(
                button: true,
                selected: selected,
                label: DateFormat('EEEE d MMMM').format(d),
                excludeSemantics: true,
                child: Material(
                  color: selected ? c.primary : c.surface,
                  shape: RoundedRectangleBorder(
                    borderRadius: FxRadius.input,
                    side: BorderSide(color: selected ? c.primary : c.border),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => onDateChanged(d),
                    child: SizedBox(
                      width: 64,
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: <Widget>[
                          Text(top, style: t.bodySmall?.copyWith(color: selected ? c.onPrimary : c.textMuted)),
                          const SizedBox(height: 2),
                          Text(
                            DateFormat('d MMM').format(d),
                            style: t.titleSmall?.copyWith(color: selected ? c.onPrimary : c.text),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: FxSpacing.s4),
        slots.when(
          skipLoadingOnReload: false,
          loading: () => Wrap(
            spacing: FxSpacing.s2,
            runSpacing: FxSpacing.s2,
            children: List<Widget>.generate(6, (_) => const FxSkeleton(width: 148, height: 44, radius: FxRadius.md)),
          ),
          error: (Object e, StackTrace _) => FxErrorState(error: e, title: 'Could not load slots', onRetry: onRetry, compact: true),
          data: (List<TimeSlot> list) {
            if (list.isEmpty) {
              return const FxEmptyState(
                icon: LucideIcons.calendar,
                title: 'No slots on this day',
                message: 'Pick another date to see available times.',
                compact: true,
              );
            }
            return Wrap(
              spacing: FxSpacing.s2,
              runSpacing: FxSpacing.s2,
              children: <Widget>[
                for (final TimeSlot s in list)
                  _SlotChip(slot: s, selected: s.id == selectedSlotId, onTap: () => onSlotSelected(s)),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _SlotChip extends StatelessWidget {
  const _SlotChip({required this.slot, required this.selected, required this.onTap});

  final TimeSlot slot;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool enabled = slot.available;
    final String label = formatTimeRange(slot.start, slot.end);
    final bool few = enabled && slot.capacityLeft != null && slot.capacityLeft! <= 2;
    final Color fg = !enabled ? c.textDisabled : (selected ? c.secondary : c.text);

    return Semantics(
      button: true,
      selected: selected,
      enabled: enabled,
      label: enabled ? label : '$label, unavailable',
      excludeSemantics: true,
      child: Material(
        color: !enabled ? c.surfaceSunken : (selected ? c.secondarySoft : c.surface),
        shape: RoundedRectangleBorder(
          borderRadius: FxRadius.input,
          side: BorderSide(color: selected ? c.secondary : c.border, width: selected ? 1.5 : 1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: FxSpacing.touchTarget, minWidth: 148),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s3, vertical: FxSpacing.s2),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: <Widget>[
                  Text(
                    label,
                    style: t.bodyMedium?.copyWith(
                      color: fg,
                      fontWeight: selected ? FxTextStyles.semibold : FxTextStyles.medium,
                      decoration: enabled ? null : TextDecoration.lineThrough,
                    ),
                  ),
                  if (few) Text('Only ${slot.capacityLeft} left', style: t.labelSmall?.copyWith(color: c.warningText)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
