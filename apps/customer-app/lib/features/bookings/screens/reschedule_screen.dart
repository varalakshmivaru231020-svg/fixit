import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../checkout/widgets/slot_picker.dart';
import '../../home/providers/catalogue_providers.dart';
import '../providers/booking_providers.dart';

/// Picks a new slot for an existing booking.
class RescheduleScreen extends ConsumerStatefulWidget {
  const RescheduleScreen({super.key, required this.bookingId});

  final String bookingId;

  @override
  ConsumerState<RescheduleScreen> createState() => _RescheduleScreenState();
}

class _RescheduleScreenState extends ConsumerState<RescheduleScreen> {
  late DateTime _date;
  TimeSlot? _slot;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final DateTime now = DateTime.now();
    _date = DateTime(now.year, now.month, now.day);
  }

  SlotQuery _query(Booking b) =>
      (date: toApiDate(_date), serviceIds: b.items.map((BookingItem i) => i.serviceId).join(','));

  Future<void> _save(Booking b) async {
    final TimeSlot? slot = _slot;
    if (slot == null || _saving) return;
    setState(() => _saving = true);
    try {
      await ref.read(bookingRepositoryProvider).reschedule(b.id, slot.id);
      ref.invalidate(bookingProvider(b.id));
      ref.invalidate(bookingsProvider);
      if (!mounted) return;
      FxToast.success(context, 'Rescheduled to ${formatDateTime(slot.start)}');
      context.pop();
    } catch (e) {
      if (!mounted) return;
      FxToast.error(context, e);
      // The slot may have just filled up.
      ref.invalidate(slotsProvider(_query(b)));
      setState(() => _slot = null);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<Booking> booking = ref.watch(bookingProvider(widget.bookingId));

    return Scaffold(
      appBar: AppBar(title: const Text('Reschedule')),
      body: FxAsyncView<Booking>(
        value: booking,
        loading: () => const FxSkeletonList(count: 3),
        onRetry: () => ref.invalidate(bookingProvider(widget.bookingId)),
        data: (Booking b) {
          if (!b.rescheduleAllowed) {
            return FxEmptyState(
              title: 'This booking can no longer be rescheduled',
              message: 'Contact support if you need to change the time.',
              actionLabel: 'Back to booking',
              onAction: () => context.pop(),
            );
          }
          final AsyncValue<List<TimeSlot>> slots = ref.watch(slotsProvider(_query(b)));
          return Column(
            children: <Widget>[
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(FxSpacing.s4),
                  children: <Widget>[
                    FxCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(b.title, style: t.titleMedium),
                          const SizedBox(height: 2),
                          Text(
                            'Currently ${formatDateShort(b.scheduledStart)} · ${formatTimeRange(b.scheduledStart, b.scheduledEnd)}',
                            style: t.bodyMedium?.copyWith(color: c.textMuted),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: FxSpacing.s6),
                    const FxSectionHeading(title: 'Choose a new time'),
                    const SizedBox(height: FxSpacing.s2),
                    SlotPicker(
                      date: _date,
                      onDateChanged: (DateTime d) => setState(() {
                        _date = d;
                        _slot = null;
                      }),
                      slots: slots,
                      selectedSlotId: _slot?.id,
                      onSlotSelected: (TimeSlot s) => setState(() => _slot = s),
                      onRetry: () => ref.invalidate(slotsProvider(_query(b))),
                    ),
                  ],
                ),
              ),
              FxBottomBar(
                child: FxButton(
                  label: _slot == null ? 'Choose a slot' : 'Confirm ${formatDateShort(_slot!.start)}, ${formatTime(_slot!.start)}',
                  expand: true,
                  size: FxButtonSize.lg,
                  loading: _saving,
                  onPressed: _slot == null ? null : () => _save(b),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
