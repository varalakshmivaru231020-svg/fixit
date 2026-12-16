import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/launch.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/widgets/address_tile.dart';
import '../../checkout/providers/payment_flow.dart';
import '../providers/booking_providers.dart';

const List<String> _cancelReasons = <String>[
  'Booked by mistake',
  'Need a different date or time',
  'Found another provider',
  'Issue is already resolved',
];

/// Booking status, technician, price and the actions allowed in the current state.
class BookingDetailScreen extends ConsumerStatefulWidget {
  const BookingDetailScreen({super.key, required this.bookingId});

  final String bookingId;

  @override
  ConsumerState<BookingDetailScreen> createState() => _BookingDetailScreenState();
}

class _BookingDetailScreenState extends ConsumerState<BookingDetailScreen> {
  /// Name of the action currently running; null when idle.
  String? _busy;

  String get _id => widget.bookingId;

  void _refresh() {
    ref.invalidate(bookingProvider(_id));
    ref.invalidate(bookingsProvider);
  }

  Future<void> _run(String action, Future<String?> Function() op) async {
    if (_busy != null) return;
    setState(() => _busy = action);
    try {
      final String? message = await op();
      _refresh();
      if (mounted && message != null) FxToast.success(context, message);
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _cancel(Booking b) async {
    final String? reason = await FxReasonDialog.show(
      context,
      title: 'Cancel booking?',
      message: b.paymentStatus == PaymentStatus.paid
          ? 'Your payment will be refunded to the original method as per the cancellation policy.'
          : 'This cannot be undone. You can always book again.',
      reasons: _cancelReasons,
      confirmLabel: 'Cancel booking',
    );
    if (reason == null || reason.trim().isEmpty) return;
    await _run('cancel', () async {
      await ref.read(bookingRepositoryProvider).cancel(_id, reason.trim());
      return 'Booking cancelled';
    });
  }

  Future<void> _extraWork(bool approve) async {
    if (!approve) {
      final bool ok = await FxConfirmDialog.show(
        context,
        title: 'Decline extra work?',
        message: 'The technician will complete only the work you originally booked.',
        confirmLabel: 'Decline',
        destructive: true,
      );
      if (!ok) return;
    }
    await _run(approve ? 'approve' : 'decline', () async {
      await ref.read(bookingRepositoryProvider).approveExtraWork(_id, approve: approve);
      return approve ? 'Extra work approved' : 'Extra work declined';
    });
  }

  Future<void> _invoice(Booking b) async {
    if (_busy != null) return;
    setState(() => _busy = 'invoice');
    try {
      final String url = b.invoiceUrl ?? await ref.read(bookingRepositoryProvider).invoiceUrl(_id);
      final bool opened = url.isNotEmpty && await openExternal(url);
      if (!opened && mounted) FxToast.error(context, 'Could not open the invoice on this device.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _retryPayment() async {
    if (_busy != null) return;
    setState(() => _busy = 'pay');
    try {
      final GatewayPayment payment = await ref.read(paymentRepositoryProvider).retry(_id);
      final PaymentFlowResult result = await runGatewayPayment(ref, payment, bookingId: _id);
      _refresh();
      if (!mounted) return;
      if (result.isPaid) {
        FxToast.success(context, 'Payment successful');
      } else {
        FxToast.info(context, result.userMessage);
      }
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final AsyncValue<Booking> booking = ref.watch(bookingProvider(_id));
    return Scaffold(
      appBar: AppBar(
        title: Text(booking.valueOrNull?.reference ?? 'Booking'),
        actions: <Widget>[
          FxIconButton(
            icon: LucideIcons.lifeBuoy,
            label: 'Get help with this booking',
            onPressed: () => context.push('${AppRoutes.supportNew}?bookingId=$_id'),
          ),
        ],
      ),
      body: FxRefresh(
        onRefresh: () => ref.refresh(bookingProvider(_id).future),
        child: FxAsyncView<Booking>(
          value: booking,
          loading: () => const FxSkeletonList(count: 4),
          onRetry: () => ref.invalidate(bookingProvider(_id)),
          errorTitle: 'Could not load this booking',
          data: _content,
        ),
      ),
    );
  }

  Widget _content(Booking b) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool gatewayAvailable = ref.watch(paymentGatewayProvider).isAvailable;
    final bool paymentDue = b.paymentMethod.isOnline &&
        b.status.isActive &&
        (b.paymentStatus == PaymentStatus.pending || b.paymentStatus == PaymentStatus.failed);
    final bool closed =
        b.status == BookingStatus.cancelled || b.status == BookingStatus.refundPending || b.status == BookingStatus.refunded;
    const SizedBox gap = SizedBox(height: FxSpacing.s4);

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(FxSpacing.s4),
      children: <Widget>[
        FxCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(child: Text(b.title, style: t.titleLarge)),
                  const SizedBox(width: FxSpacing.s2),
                  FxStatusBadge.booking(b.status),
                ],
              ),
              const SizedBox(height: FxSpacing.s2),
              Text(
                '${formatDateShort(b.scheduledStart)} · ${formatTimeRange(b.scheduledStart, b.scheduledEnd)}',
                style: t.bodyLarge?.copyWith(color: c.textMuted),
              ),
            ],
          ),
        ),
        if (closed) ...<Widget>[
          gap,
          FxInlineAlert(
            tone: b.status == BookingStatus.cancelled ? FxAlertTone.danger : FxAlertTone.info,
            title: b.status.label,
            message: b.cancellationReason == null ? 'This booking is no longer active.' : 'Reason: ${b.cancellationReason}',
          ),
        ],
        if (paymentDue) ...<Widget>[
          gap,
          FxInlineAlert(
            tone: FxAlertTone.warning,
            title: b.paymentStatus == PaymentStatus.failed ? 'Payment failed' : 'Payment pending',
            message: gatewayAvailable
                ? 'Complete the payment to keep this booking confirmed.'
                : 'Online payment is not available in this build yet. You can pay the technician after the service.',
            action: gatewayAvailable
                ? FxButton(label: 'Pay now', size: FxButtonSize.sm, loading: _busy == 'pay', onPressed: _retryPayment)
                : null,
          ),
        ],
        if (b.hasPendingExtraWork) ...<Widget>[gap, _extraWorkCard(b)],
        if (b.startOtp != null && b.status.isActive && b.status != BookingStatus.inProgress) ...<Widget>[
          gap,
          _startCodeCard(b.startOtp!),
        ],
        if (b.technician != null) ...<Widget>[gap, _technicianCard(b)],
        if (b.status.stepIndex >= 0) ...<Widget>[
          gap,
          FxCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Progress', style: t.titleMedium),
                const SizedBox(height: FxSpacing.s3),
                FxStepper(
                  currentIndex: b.status.stepIndex,
                  steps: <FxStep>[
                    for (final BookingStatus s in BookingStatus.progressSteps) FxStep(label: s.label, subtitle: _stepTime(b, s)),
                  ],
                ),
              ],
            ),
          ),
        ],
        gap,
        _servicesCard(b),
        gap,
        FxCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text('Service address', style: t.titleMedium),
              const SizedBox(height: FxSpacing.s3),
              AddressSummary(address: b.address),
              if (b.instructions != null) ...<Widget>[
                const Divider(height: FxSpacing.s6),
                Text('Your instructions', style: t.titleSmall),
                const SizedBox(height: 2),
                Text(b.instructions!, style: t.bodyMedium?.copyWith(color: c.textMuted)),
              ],
            ],
          ),
        ),
        if (b.photos != null && (b.photos!.before.isNotEmpty || b.photos!.after.isNotEmpty)) ...<Widget>[
          gap,
          _photosCard(b.photos!),
        ],
        if (b.review != null) ...<Widget>[
          gap,
          FxCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Your rating', style: t.titleMedium),
                const SizedBox(height: FxSpacing.s2),
                FxRating(rating: b.review!.rating.toDouble(), size: 18, compact: false),
                if (b.review!.comment != null) ...<Widget>[
                  const SizedBox(height: FxSpacing.s2),
                  Text(b.review!.comment!, style: t.bodyMedium?.copyWith(color: c.textMuted)),
                ],
              ],
            ),
          ),
        ],
        if (b.timeline.isNotEmpty) ...<Widget>[gap, _timelineCard(b)],
        gap,
        ..._actions(b),
        const SizedBox(height: FxSpacing.s6),
      ],
    );
  }

  /// Time a status was reached, from the timeline, for the stepper subtitle.
  String? _stepTime(Booking b, BookingStatus s) {
    for (final BookingTimelineEvent e in b.timeline) {
      if (e.status == s.value && e.at != null) return formatDateTime(e.at!);
    }
    return null;
  }

  Widget _startCodeCard(String code) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      color: c.accentSoft,
      borderColor: c.accent,
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Start code', style: t.titleSmall),
                const SizedBox(height: 2),
                Text(
                  'Share this code with the technician only when they arrive.',
                  style: t.bodySmall?.copyWith(color: c.textMuted),
                ),
              ],
            ),
          ),
          const SizedBox(width: FxSpacing.s3),
          Semantics(
            label: 'Start code ${code.split('').join(' ')}',
            excludeSemantics: true,
            child: Text(code, style: t.headlineMedium?.copyWith(letterSpacing: 4)),
          ),
          FxIconButton(
            icon: LucideIcons.copy,
            label: 'Copy start code',
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: code));
              if (mounted) FxToast.success(context, 'Code copied');
            },
          ),
        ],
      ),
    );
  }

  Widget _servicesCard(Booking b) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text('Services', style: t.titleMedium),
          const SizedBox(height: FxSpacing.s2),
          for (final BookingItem item in b.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: FxSpacing.s1),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text('${item.serviceName} × ${item.quantity}', style: t.bodyLarge),
                        if (item.optionNames.isNotEmpty)
                          Text(item.optionNames.join(', '), style: t.bodySmall?.copyWith(color: c.textMuted)),
                      ],
                    ),
                  ),
                  Text(formatMoney(item.unitPrice * item.quantity), style: t.bodyLarge),
                ],
              ),
            ),
          if (b.extraWork.isNotEmpty) ...<Widget>[
            const Divider(height: FxSpacing.s6),
            Text('Extra work', style: t.titleSmall),
            for (final ExtraWorkItem e in b.extraWork)
              FxKeyValue(
                label: '${e.label}${e.approvedByCustomer ? '' : ' (awaiting approval)'}',
                value: formatMoney(e.amount),
              ),
          ],
          const Divider(height: FxSpacing.s6),
          FxPriceBreakdown(breakdown: b.breakdown, totalLabel: b.paymentStatus == PaymentStatus.paid ? 'Paid' : 'Total'),
          const SizedBox(height: FxSpacing.s3),
          Row(
            children: <Widget>[
              Expanded(child: Text(b.paymentMethod.label, style: t.bodyMedium?.copyWith(color: c.textMuted))),
              FxStatusBadge.payment(b.paymentStatus, small: true),
            ],
          ),
        ],
      ),
    );
  }

  Widget _extraWorkCard(Booking b) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final List<ExtraWorkItem> pending = b.extraWork.where((ExtraWorkItem e) => !e.approvedByCustomer).toList();
    return FxCard(
      borderColor: c.warning,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(LucideIcons.alertTriangle, size: 20, color: c.warningText),
              const SizedBox(width: FxSpacing.s2),
              Expanded(child: Text('Extra work needs your approval', style: t.titleMedium)),
            ],
          ),
          const SizedBox(height: FxSpacing.s2),
          Text(
            'The technician found additional work. Nothing is added to your bill unless you approve.',
            style: t.bodyMedium?.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: FxSpacing.s2),
          for (final ExtraWorkItem e in pending) FxKeyValue(label: e.label, value: formatMoney(e.amount), bold: true),
          const SizedBox(height: FxSpacing.s3),
          Row(
            children: <Widget>[
              Expanded(
                child: FxButton(
                  label: 'Decline',
                  variant: FxButtonVariant.outline,
                  loading: _busy == 'decline',
                  onPressed: _busy == null ? () => _extraWork(false) : null,
                ),
              ),
              const SizedBox(width: FxSpacing.s3),
              Expanded(
                child: FxButton(
                  label: 'Approve',
                  loading: _busy == 'approve',
                  onPressed: _busy == null ? () => _extraWork(true) : null,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _technicianCard(Booking b) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final TechnicianSummary tech = b.technician!;
    return FxCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              FxAvatar(name: tech.name, url: tech.avatarUrl, size: 48),
              const SizedBox(width: FxSpacing.s3),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(tech.name, style: t.titleMedium),
                    const SizedBox(height: 2),
                    Row(
                      children: <Widget>[
                        if (tech.rating > 0) ...<Widget>[FxRating(rating: tech.rating), const SizedBox(width: FxSpacing.s2)],
                        Flexible(child: Text('Verified technician', style: t.bodySmall?.copyWith(color: c.textMuted))),
                      ],
                    ),
                  ],
                ),
              ),
              if (b.status.isTrackable && tech.phone.isNotEmpty)
                FxIconButton(
                  icon: LucideIcons.phone,
                  label: 'Call ${tech.name}',
                  color: c.onPrimary,
                  background: c.primary,
                  onPressed: () async {
                    final bool ok = await dialPhone(tech.phone);
                    if (!ok && mounted) FxToast.error(context, 'Could not open the dialler on this device.');
                  },
                ),
            ],
          ),
          if (b.status.isLive) ...<Widget>[
            const SizedBox(height: FxSpacing.s3),
            _LiveEta(bookingId: b.id, arrived: b.status == BookingStatus.arrived),
          ],
        ],
      ),
    );
  }

  Widget _photosCard(BookingPhotos photos) {
    final TextTheme t = Theme.of(context).textTheme;
    Widget strip(String label, List<String> urls) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(label, style: t.titleSmall),
            const SizedBox(height: FxSpacing.s2),
            SizedBox(
              height: 88,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: urls.length,
                separatorBuilder: (_, __) => const SizedBox(width: FxSpacing.s2),
                itemBuilder: (_, int i) => FxNetworkImage(url: urls[i], width: 88, height: 88),
              ),
            ),
          ],
        );
    return FxCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text('Job photos', style: t.titleMedium),
          const SizedBox(height: FxSpacing.s3),
          if (photos.before.isNotEmpty) strip('Before', photos.before),
          if (photos.before.isNotEmpty && photos.after.isNotEmpty) const SizedBox(height: FxSpacing.s3),
          if (photos.after.isNotEmpty) strip('After', photos.after),
        ],
      ),
    );
  }

  Widget _timelineCard(Booking b) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final List<BookingTimelineEvent> events = b.timeline.reversed.toList();
    return FxCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text('Activity', style: t.titleMedium),
          const SizedBox(height: FxSpacing.s2),
          for (final BookingTimelineEvent e in events)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: FxSpacing.s2),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(color: c.borderStrong, shape: BoxShape.circle),
                    ),
                  ),
                  const SizedBox(width: FxSpacing.s3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(e.title, style: t.bodyLarge),
                        if (e.note != null) Text(e.note!, style: t.bodySmall?.copyWith(color: c.textMuted)),
                        if (e.at != null) Text(formatDateTime(e.at!), style: t.bodySmall?.copyWith(color: c.textSubtle)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  List<Widget> _actions(Booking b) {
    final List<Widget> out = <Widget>[];
    void add(Widget w) {
      if (out.isNotEmpty) out.add(const SizedBox(height: FxSpacing.s2));
      out.add(w);
    }

    if (b.status.canRate && b.review == null) {
      add(
        FxButton(
          label: 'Rate this service',
          icon: LucideIcons.star,
          variant: FxButtonVariant.accent,
          expand: true,
          size: FxButtonSize.lg,
          onPressed: () => context.push(AppRoutes.bookingRate(b.id)),
        ),
      );
    }
    if (b.status.canInvoice) {
      add(
        FxButton(
          label: 'Download invoice',
          icon: LucideIcons.download,
          variant: FxButtonVariant.outline,
          expand: true,
          loading: _busy == 'invoice',
          onPressed: _busy == null ? () => _invoice(b) : null,
        ),
      );
    }
    if (b.rescheduleAllowed) {
      add(
        FxButton(
          label: 'Reschedule',
          icon: LucideIcons.calendar,
          variant: FxButtonVariant.outline,
          expand: true,
          onPressed: _busy == null ? () => context.push(AppRoutes.bookingReschedule(b.id)) : null,
        ),
      );
    }
    if (b.cancelAllowed) {
      add(
        FxButton(
          label: 'Cancel booking',
          variant: FxButtonVariant.ghost,
          expand: true,
          loading: _busy == 'cancel',
          onPressed: _busy == null ? () => _cancel(b) : null,
        ),
      );
    }
    return out;
  }
}

/// ETA line fed by the 15-second technician location poll. No map SDK is wired yet.
class _LiveEta extends ConsumerWidget {
  const _LiveEta({required this.bookingId, required this.arrived});

  final String bookingId;
  final bool arrived;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<TechnicianLocation> loc = ref.watch(technicianLocationProvider(bookingId));
    final TechnicianLocation? l = loc.valueOrNull;

    String text;
    if (arrived) {
      text = 'Your technician has arrived.';
    } else if (l?.etaMinutes != null) {
      text = 'Arriving in about ${formatDuration(l!.etaMinutes!)}';
    } else if (loc.hasError && l == null) {
      text = 'Your technician is on the way. Live location is unavailable right now.';
    } else {
      text = 'Your technician is on the way.';
    }

    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(FxSpacing.s3),
        decoration: BoxDecoration(color: c.purpleSoft, borderRadius: FxRadius.input),
        child: Row(
          children: <Widget>[
            Icon(LucideIcons.navigation, size: 18, color: c.purpleText),
            const SizedBox(width: FxSpacing.s3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(text, style: t.bodyMedium?.copyWith(color: c.purpleText, fontWeight: FxTextStyles.semibold)),
                  if (l?.updatedAt != null)
                    Text(
                      'Updated ${formatRelative(l!.updatedAt!).toLowerCase()}',
                      style: t.bodySmall?.copyWith(color: c.purpleText),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
