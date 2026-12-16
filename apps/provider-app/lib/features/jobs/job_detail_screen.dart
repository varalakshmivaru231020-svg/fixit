import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/date_format.dart';
import '../../core/utils/money.dart';
import '../../core/widgets/widgets.dart';
import 'job_actions.dart';
import 'job_detail_controller.dart';
import 'job_sheets.dart';

class JobDetailScreen extends ConsumerStatefulWidget {
  const JobDetailScreen({super.key, required this.jobId});
  final String jobId;

  @override
  ConsumerState<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends ConsumerState<JobDetailScreen> {
  bool _busy = false;
  String? _uploadingPhase;

  JobDetailController get _ctrl => ref.read(jobDetailProvider(widget.jobId).notifier);

  Future<void> _guard(Future<void> Function() action, {String? success}) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
      if (mounted && success != null) FxToast.success(context, success);
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _primary(JobDetail job) async {
    final JobPrimaryAction action = primaryActionFor(job.booking);
    switch (action) {
      case JobPrimaryAction.startTravelling:
        await _guard(_ctrl.startTravelling, success: 'On the way. We will share your live location with the customer.');
      case JobPrimaryAction.markArrived:
        await _guard(_ctrl.markArrived, success: 'Marked as arrived. Ask the customer for the start OTP.');
      case JobPrimaryAction.enterStartOtp:
        final String? otp = await showStartOtpSheet(context);
        if (otp == null) return;
        await _guard(() => _ctrl.verifyStartOtp(otp), success: 'Job started.');
      case JobPrimaryAction.completeJob:
        final String? blocker = completionBlocker(job);
        if (blocker != null) {
          FxToast.error(context, blocker);
          return;
        }
        final bool ok = await showFxConfirm(context, title: 'Complete this job?', message: 'Make sure the work is finished and the customer has checked it. This cannot be undone.', confirmLabel: 'Complete job');
        if (!ok) return;
        await _guard(_ctrl.complete, success: 'Job completed.');
      case JobPrimaryAction.collectPayment:
        final CollectPaymentResult? r = await showCollectPaymentSheet(context, amountPaise: job.booking.breakdown.total);
        if (r == null) return;
        await _guard(() => _ctrl.collectPayment(r.method, reference: r.reference), success: 'Payment recorded.');
      case JobPrimaryAction.none:
        return;
    }
  }

  Future<void> _addPhoto(String phase) async {
    final XFile? file = await pickPhoto(context);
    if (file == null) return;
    setState(() => _uploadingPhase = phase);
    try {
      await _ctrl.uploadPhoto(phase, file.path, file.name);
      if (mounted) FxToast.success(context, 'Photo added.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _uploadingPhase = null);
    }
  }

  Future<void> _extraWork() async {
    final List<ExtraWorkItem>? items = await showExtraWorkSheet(context);
    if (items == null) return;
    await _guard(() => _ctrl.addExtraWork(items), success: 'Sent to the customer for approval.');
  }

  Future<void> _call(String phone) async {
    final Uri uri = Uri(scheme: 'tel', path: phone);
    if (!await launchUrl(uri)) {
      if (mounted) FxToast.error(context, 'Could not open the dialler.');
    }
  }

  Future<void> _navigate(Address a) async {
    final Uri uri = a.hasCoordinates
        ? Uri.parse('https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}')
        : Uri.parse('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(a.fullLine)}');
    final Uri geo = a.hasCoordinates ? Uri.parse('geo:${a.lat},${a.lng}?q=${a.lat},${a.lng}') : Uri.parse('geo:0,0?q=${Uri.encodeComponent(a.fullLine)}');
    final bool ok = await canLaunchUrl(geo) ? await launchUrl(geo) : await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) FxToast.error(context, 'Could not open maps.');
  }

  @override
  Widget build(BuildContext context) {
    final AsyncValue<JobDetail> value = ref.watch(jobDetailProvider(widget.jobId));
    final String title = value.valueOrNull == null ? 'Job' : 'Job #${value.valueOrNull!.booking.reference}';
    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.canPop() ? context.pop() : context.go(Routes.jobs)),
      ),
      body: SafeArea(
        child: FxAsyncView<JobDetail>(
          value: value,
          onRetry: () => ref.invalidate(jobDetailProvider(widget.jobId)),
          skeleton: const FxSkeletonList(count: 4, lines: 3),
          data: (JobDetail job) => _body(job),
        ),
      ),
    );
  }

  Widget _body(JobDetail job) {
    final Booking b = job.booking;
    final TextTheme t = Theme.of(context).textTheme;
    final JobPrimaryAction action = primaryActionFor(b);
    final bool inProgress = b.status == BookingStatus.inProgress;
    final bool terminal = b.status.isTerminal;
    final JobPhotos photos = b.photos ?? JobPhotos.empty;

    return RefreshIndicator(
      onRefresh: _ctrl.refresh,
      child: ListView(
        padding: const EdgeInsets.all(FxSpace.s5),
        children: <Widget>[
          _HeaderCard(b: b),
          const SizedBox(height: FxSpace.s4),
          _CustomerCard(b: b, onCall: () => _call(b.customer.phone), onNavigate: () => _navigate(b.address)),
          const SizedBox(height: FxSpace.s4),
          if (b.extraWork.isNotEmpty) ...<Widget>[_ExtraWorkCard(b: b), const SizedBox(height: FxSpace.s4)],
          FxCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              const FxSectionTitle('Job steps'),
              FxChecklistTile(label: 'Reach the customer location', done: stepReached(b.status, BookingStatus.arrived), locked: true),
              FxChecklistTile(label: 'Enter start OTP from the customer', done: stepReached(b.status, BookingStatus.inProgress), locked: true),
              for (final ChecklistItem c in job.checklist)
                FxChecklistTile(
                  label: c.label,
                  required: c.required,
                  done: c.done,
                  onChanged: inProgress && !_busy ? (bool v) => _guard(() => _ctrl.toggleChecklist(c, v)) : null,
                ),
              FxChecklistTile(label: 'Upload before and after photos', done: photos.before.isNotEmpty && photos.after.isNotEmpty, locked: true),
              if (b.isPayAfterService)
                FxChecklistTile(label: 'Collect payment of ${formatMoney(b.breakdown.total)}', done: b.isPaid, locked: true)
              else
                FxChecklistTile(label: 'Payment: ${b.paymentStatus.label} (${b.paymentMethod.label})', done: b.isPaid, locked: true),
            ]),
          ),
          if (inProgress || photos.before.isNotEmpty || photos.after.isNotEmpty) ...<Widget>[
            const SizedBox(height: FxSpace.s4),
            FxCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                const FxSectionTitle('Photos'),
                FxPhotoPicker(title: 'Before', urls: photos.before, enabled: inProgress, uploading: _uploadingPhase == 'before', onAdd: () => _addPhoto('before')),
                const SizedBox(height: FxSpace.s4),
                FxPhotoPicker(title: 'After', urls: photos.after, enabled: inProgress, uploading: _uploadingPhase == 'after', onAdd: () => _addPhoto('after')),
              ]),
            ),
          ],
          if (inProgress) ...<Widget>[
            const SizedBox(height: FxSpace.s3),
            FxButton(label: 'Add extra work', icon: LucideIcons.plusCircle, variant: FxButtonVariant.outline, onPressed: _busy ? null : _extraWork),
          ],
          const SizedBox(height: FxSpace.s4),
          _BillCard(b: b),
          const SizedBox(height: FxSpace.s4),
          _Timeline(events: b.timeline),
          const SizedBox(height: FxSpace.s6),
          if (action != JobPrimaryAction.none)
            FxButton(
              label: action.label,
              size: FxButtonSize.lg,
              fullWidth: true,
              variant: action == JobPrimaryAction.collectPayment ? FxButtonVariant.accent : FxButtonVariant.primary,
              loading: _busy,
              onPressed: () => _primary(job),
            )
          else if (b.status == BookingStatus.completed)
            const FxInlineAlert.success(message: 'This job is complete and paid.')
          else if (terminal)
            FxInlineAlert(message: 'This job is ${b.status.label.toLowerCase()}.${b.cancellationReason != null ? ' Reason: ${b.cancellationReason}' : ''}'),
          if (!terminal) ...<Widget>[
            const SizedBox(height: FxSpace.s3),
            Center(child: FxLinkButton(label: 'Report an issue with this job', color: FxColors.dangerText, onPressed: () => context.push(Routes.reportIssue(b.id)))),
          ],
          if (b.status == BookingStatus.onTheWay)
            Padding(padding: const EdgeInsets.only(top: FxSpace.s2), child: Text('Your location is shared every 30 seconds while on the way.', textAlign: TextAlign.center, style: t.bodySmall)),
        ],
      ),
    );
  }
}

class _HeaderCard extends StatelessWidget {
  const _HeaderCard({required this.b});
  final Booking b;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      inverse: true,
      padding: const EdgeInsets.all(FxSpace.s5),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          Expanded(child: Text(b.serviceLabel, style: t.headlineSmall?.copyWith(color: FxColors.onInverse))),
          FxStatusBadge.booking(b.status),
        ]),
        const SizedBox(height: FxSpace.s3),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: <Widget>[
          FxMoney(b.technicianPayout, style: t.displaySmall?.copyWith(color: FxColors.onInverse)),
          const SizedBox(width: FxSpace.s2),
          Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('Your payout', style: t.bodySmall?.copyWith(color: FxColors.onInverseMuted))),
        ]),
        const SizedBox(height: FxSpace.s3),
        Row(children: <Widget>[
          const Icon(LucideIcons.clock, size: 16, color: FxColors.onInverseMuted),
          const SizedBox(width: FxSpace.s2),
          Text('${FxDates.dayMonth(b.scheduledStart)}, ${FxDates.range(b.scheduledStart, b.scheduledEnd)}', style: t.bodyMedium?.copyWith(color: FxColors.onInverse)),
        ]),
        if (b.instructions != null && b.instructions!.isNotEmpty) ...<Widget>[
          const SizedBox(height: FxSpace.s3),
          Container(
            padding: const EdgeInsets.all(FxSpace.s3),
            decoration: BoxDecoration(color: FxPalette.navy800, borderRadius: FxRadius.input),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              const Icon(LucideIcons.messageSquare, size: 16, color: FxColors.accent),
              const SizedBox(width: FxSpace.s2),
              Expanded(child: Text(b.instructions!, style: t.bodyMedium?.copyWith(color: FxColors.onInverse))),
            ]),
          ),
        ],
      ]),
    );
  }
}

class _CustomerCard extends StatelessWidget {
  const _CustomerCard({required this.b, required this.onCall, required this.onNavigate});
  final Booking b;
  final VoidCallback onCall;
  final VoidCallback onNavigate;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return FxCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          FxAvatar(initials: b.customer.initials, imageUrl: b.customer.avatarUrl, size: 40),
          const SizedBox(width: FxSpace.s3),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              Text(b.customer.name, style: t.titleMedium),
              Text(b.address.fullLine, style: t.bodySmall, maxLines: 2, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ]),
        const SizedBox(height: FxSpace.s4),
        Row(children: <Widget>[
          Expanded(child: FxButton(label: 'Call', icon: LucideIcons.phone, variant: FxButtonVariant.outline, onPressed: onCall, semanticsLabel: 'Call ${b.customer.name}')),
          const SizedBox(width: FxSpace.s3),
          Expanded(child: FxButton(label: 'Navigate', icon: LucideIcons.navigation, variant: FxButtonVariant.secondary, onPressed: onNavigate)),
        ]),
      ]),
    );
  }
}

class _ExtraWorkCard extends StatelessWidget {
  const _ExtraWorkCard({required this.b});
  final Booking b;

  @override
  Widget build(BuildContext context) {
    return FxCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        const FxSectionTitle('Extra work'),
        for (final ExtraWorkItem e in b.extraWork)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: FxSpace.s1),
            child: Row(children: <Widget>[
              Expanded(child: Text(e.label, style: Theme.of(context).textTheme.bodyLarge)),
              FxMoney(e.amount, style: Theme.of(context).textTheme.labelLarge),
              const SizedBox(width: FxSpace.s2),
              FxStatusBadge(label: e.approvedByCustomer ? 'Approved' : 'Awaiting approval', tone: e.approvedByCustomer ? FxStatusTone.success : FxStatusTone.warning),
            ]),
          ),
      ]),
    );
  }
}

class _BillCard extends StatelessWidget {
  const _BillCard({required this.b});
  final Booking b;

  @override
  Widget build(BuildContext context) {
    final PriceBreakdown p = b.breakdown;
    return FxCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        FxSectionTitle('Bill', trailing: FxStatusBadge.payment(b.paymentStatus)),
        for (final BookingItem i in b.items) FxKeyValue(label: '${i.serviceName}${i.quantity > 1 ? ' × ${i.quantity}' : ''}', value: formatMoney(i.unitPrice * i.quantity)),
        if (p.additionalCharges != 0) FxKeyValue(label: 'Additional charges', value: formatMoney(p.additionalCharges)),
        if (p.visitFee != 0) FxKeyValue(label: 'Visit fee', value: formatMoney(p.visitFee)),
        if (p.discount != 0) FxKeyValue(label: 'Discount', value: '-${formatMoney(p.discount)}'),
        FxKeyValue(label: 'Tax', value: formatMoney(p.tax)),
        const Divider(),
        FxKeyValue(label: 'Customer pays', value: formatMoney(p.total), valueStyle: Theme.of(context).textTheme.titleMedium),
        if (b.commission != null) FxKeyValue(label: 'Platform fee (${b.commission!.ratePercent.toStringAsFixed(0)}%)', value: '-${formatMoney(b.commission!.platform)}'),
        FxKeyValue(label: 'Your payout', value: formatMoney(b.technicianPayout), valueStyle: Theme.of(context).textTheme.titleMedium?.copyWith(color: FxColors.successText)),
      ]),
    );
  }
}

class _Timeline extends StatelessWidget {
  const _Timeline({required this.events});
  final List<BookingTimelineEvent> events;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    if (events.isEmpty) return const SizedBox.shrink();
    final List<BookingTimelineEvent> sorted = List<BookingTimelineEvent>.from(events)..sort((BookingTimelineEvent a, BookingTimelineEvent b) => b.at.compareTo(a.at));
    return FxCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        const FxSectionTitle('Timeline'),
        for (int i = 0; i < sorted.length; i++)
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Column(children: <Widget>[
              Container(width: 10, height: 10, margin: const EdgeInsets.only(top: 5), decoration: BoxDecoration(color: i == 0 ? FxColors.secondary : FxColors.borderStrong, shape: BoxShape.circle)),
              if (i < sorted.length - 1) Container(width: 2, height: 36, color: FxColors.border),
            ]),
            const SizedBox(width: FxSpace.s3),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(bottom: FxSpace.s2),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                  Text(sorted[i].title, style: t.titleSmall),
                  Text('${FxDates.full(sorted[i].at)} · ${sorted[i].actor.name}', style: t.bodySmall),
                  if (sorted[i].note != null && sorted[i].note!.isNotEmpty) Text(sorted[i].note!, style: t.bodyMedium?.copyWith(color: FxColors.textMuted)),
                ]),
              ),
            ),
          ]),
      ]),
    );
  }
}
