import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/account_providers.dart';

/// Support ticket list.
class SupportScreen extends ConsumerWidget {
  const SupportScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<List<SupportTicket>> tickets = ref.watch(ticketsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Support')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push(AppRoutes.supportNew),
        icon: const Icon(LucideIcons.plus),
        label: const Text('New ticket'),
      ),
      body: FxRefresh(
        onRefresh: () => ref.refresh(ticketsProvider.future),
        child: FxAsyncView<List<SupportTicket>>(
          value: tickets,
          loading: () => const FxSkeletonList(count: 4),
          onRetry: () => ref.invalidate(ticketsProvider),
          isEmpty: (List<SupportTicket> l) => l.isEmpty,
          empty: () => FxEmptyState(
            icon: LucideIcons.lifeBuoy,
            title: 'No support tickets',
            message: 'Have an issue with a booking or an order? Raise a ticket and we will reply within 4 working hours.',
            actionLabel: 'Raise a ticket',
            onAction: () => context.push(AppRoutes.supportNew),
          ),
          data: (List<SupportTicket> list) => ListView.separated(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(FxSpacing.s4, FxSpacing.s4, FxSpacing.s4, FxSpacing.s24),
            itemCount: list.length,
            separatorBuilder: (_, __) => const SizedBox(height: FxSpacing.s3),
            itemBuilder: (BuildContext context, int i) {
              final SupportTicket k = list[i];
              final TicketMessage? last = k.messages.isEmpty ? null : k.messages.last;
              final DateTime? when = k.updatedAt ?? k.createdAt;
              return FxCard(
                onTap: () => context.push(AppRoutes.ticket(k.id)),
                semanticLabel: '${k.subject}, ${k.status.label}',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(child: Text(k.subject, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis)),
                        const SizedBox(width: FxSpacing.s2),
                        FxStatusBadge(label: k.status.label, tone: k.status.tone, small: true),
                      ],
                    ),
                    if (last != null) ...<Widget>[
                      const SizedBox(height: FxSpacing.s1),
                      Text(
                        '${last.fromCustomer ? 'You' : 'Support'}: ${last.body}',
                        style: t.bodyMedium?.copyWith(color: c.textMuted),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                    if (when != null) ...<Widget>[
                      const SizedBox(height: FxSpacing.s1),
                      Text('Updated ${formatRelative(when).toLowerCase()}', style: t.bodySmall?.copyWith(color: c.textSubtle)),
                    ],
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

/// New ticket form, optionally linked to a booking or an order.
class NewTicketScreen extends ConsumerStatefulWidget {
  const NewTicketScreen({super.key, this.bookingId, this.orderId});

  final String? bookingId;
  final String? orderId;

  @override
  ConsumerState<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends ConsumerState<NewTicketScreen> {
  static const List<String> _topics = <String>[
    'Technician did not arrive',
    'Issue with service quality',
    'Payment or refund',
    'Warranty claim',
    'Order delivery',
  ];

  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _subject = TextEditingController();
  final TextEditingController _message = TextEditingController();
  bool _saving = false;
  String? _subjectError;
  String? _messageError;

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _subjectError = null;
      _messageError = null;
    });
    if (!(_form.currentState?.validate() ?? false) || _saving) return;
    setState(() => _saving = true);
    try {
      final SupportTicket ticket = await ref.read(customerRepositoryProvider).createTicket(
            subject: _subject.text.trim(),
            message: _message.text.trim(),
            bookingId: widget.bookingId,
            orderId: widget.orderId,
          );
      ref.invalidate(ticketsProvider);
      if (!mounted) return;
      FxToast.success(context, 'Ticket raised. We will reply within 4 working hours.');
      context.pushReplacement(AppRoutes.ticket(ticket.id));
    } on ApiException catch (e) {
      if (!mounted) return;
      final String? s = e.fieldError('subject');
      final String? m = e.fieldError('message');
      if (s != null || m != null) {
        setState(() {
          _subjectError = s;
          _messageError = m;
        });
      } else {
        FxToast.error(context, e);
      }
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool linked = widget.bookingId != null || widget.orderId != null;

    return Scaffold(
      appBar: AppBar(title: const Text('New ticket')),
      body: Column(
        children: <Widget>[
          Expanded(
            child: Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.all(FxSpacing.s4),
                children: <Widget>[
                  if (linked) ...<Widget>[
                    FxInlineAlert(
                      message: widget.bookingId != null
                          ? 'This ticket will be linked to your booking so our team has the details.'
                          : 'This ticket will be linked to your order so our team has the details.',
                    ),
                    const SizedBox(height: FxSpacing.s4),
                  ],
                  Text('Common topics', style: t.titleSmall),
                  const SizedBox(height: FxSpacing.s2),
                  Wrap(
                    spacing: FxSpacing.s2,
                    runSpacing: FxSpacing.s2,
                    children: <Widget>[
                      for (final String topic in _topics)
                        FxChoiceChip(
                          label: topic,
                          selected: _subject.text == topic,
                          onSelected: () => setState(() => _subject.text = topic),
                        ),
                    ],
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  FxTextField(
                    controller: _subject,
                    label: 'Subject',
                    errorText: _subjectError,
                    validator: (String? v) {
                      final String s = (v ?? '').trim();
                      if (s.length < 4) return 'Give your issue a short subject';
                      return null;
                    },
                    maxLength: 100,
                    textCapitalization: TextCapitalization.sentences,
                    textInputAction: TextInputAction.next,
                    onChanged: (_) => setState(() {}),
                  ),
                  const SizedBox(height: FxSpacing.s4),
                  FxTextField(
                    controller: _message,
                    label: 'What happened?',
                    hint: 'Describe the issue so we can help quickly.',
                    errorText: _messageError,
                    validator: (String? v) =>
                        (v ?? '').trim().length < 10 ? 'Describe the issue in at least 10 characters' : null,
                    maxLines: 8,
                    minLines: 5,
                    maxLength: 2000,
                    textCapitalization: TextCapitalization.sentences,
                  ),
                ],
              ),
            ),
          ),
          FxBottomBar(
            child: FxButton(label: 'Submit ticket', expand: true, size: FxButtonSize.lg, loading: _saving, onPressed: _submit),
          ),
        ],
      ),
    );
  }
}

/// Conversation for one ticket with a reply box while it is open.
class TicketDetailScreen extends ConsumerStatefulWidget {
  const TicketDetailScreen({super.key, required this.ticketId});

  final String ticketId;

  @override
  ConsumerState<TicketDetailScreen> createState() => _TicketDetailScreenState();
}

class _TicketDetailScreenState extends ConsumerState<TicketDetailScreen> {
  final TextEditingController _reply = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final String text = _reply.text.trim();
    if (_sending) return;
    final String? invalid = Validators.minLength(text, 2, label: 'Message');
    if (invalid != null) {
      FxToast.error(context, invalid);
      return;
    }
    setState(() => _sending = true);
    try {
      await ref.read(customerRepositoryProvider).replyTicket(widget.ticketId, text);
      _reply.clear();
      ref.invalidate(ticketsProvider);
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<List<SupportTicket>> tickets = ref.watch(ticketsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Ticket')),
      body: FxAsyncView<List<SupportTicket>>(
        value: tickets,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.invalidate(ticketsProvider),
        data: (List<SupportTicket> list) {
          SupportTicket? ticket;
          for (final SupportTicket k in list) {
            if (k.id == widget.ticketId) ticket = k;
          }
          if (ticket == null) {
            return FxEmptyState(
              icon: LucideIcons.lifeBuoy,
              title: 'Ticket not found',
              message: 'It may have been removed. Pull down on the support list to refresh.',
              actionLabel: 'Back to support',
              onAction: () => context.pop(),
            );
          }
          final SupportTicket k = ticket;
          return Column(
            children: <Widget>[
              Expanded(
                child: FxRefresh(
                  onRefresh: () => ref.refresh(ticketsProvider.future),
                  child: ListView(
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
                                Expanded(child: Text(k.subject, style: t.titleMedium)),
                                const SizedBox(width: FxSpacing.s2),
                                FxStatusBadge(label: k.status.label, tone: k.status.tone, small: true),
                              ],
                            ),
                            if (k.createdAt != null) ...<Widget>[
                              const SizedBox(height: FxSpacing.s1),
                              Text('Raised ${formatDateTime(k.createdAt!)}', style: t.bodySmall?.copyWith(color: c.textSubtle)),
                            ],
                            if (k.bookingId != null || k.orderId != null) ...<Widget>[
                              const SizedBox(height: FxSpacing.s2),
                              FxButton(
                                label: k.bookingId != null ? 'View booking' : 'View order',
                                variant: FxButtonVariant.outline,
                                size: FxButtonSize.sm,
                                onPressed: () => context.push(
                                  k.bookingId != null ? AppRoutes.booking(k.bookingId!) : AppRoutes.order(k.orderId!),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: FxSpacing.s4),
                      for (final TicketMessage m in k.messages) _Bubble(message: m),
                      if (!k.status.isOpen) ...<Widget>[
                        const SizedBox(height: FxSpacing.s2),
                        FxInlineAlert(
                          tone: FxAlertTone.success,
                          message: 'This ticket is ${k.status.label.toLowerCase()}. Raise a new ticket if you still need help.',
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              if (k.status.isOpen)
                FxBottomBar(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: <Widget>[
                      Expanded(
                        child: FxTextField(
                          controller: _reply,
                          hint: 'Write a reply',
                          maxLines: 4,
                          minLines: 1,
                          maxLength: 2000,
                          textCapitalization: TextCapitalization.sentences,
                        ),
                      ),
                      const SizedBox(width: FxSpacing.s2),
                      Padding(
                        padding: const EdgeInsets.only(bottom: FxSpacing.s6),
                        child: _sending
                            ? const SizedBox(
                                width: FxSpacing.touchTarget,
                                height: FxSpacing.touchTarget,
                                child: Padding(
                                  padding: EdgeInsets.all(FxSpacing.s3),
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                ),
                              )
                            : FxIconButton(
                                icon: LucideIcons.send,
                                label: 'Send reply',
                                color: c.onPrimary,
                                background: c.primary,
                                onPressed: _send,
                              ),
                      ),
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

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message});

  final TicketMessage message;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool mine = message.fromCustomer;
    return Semantics(
      label: '${mine ? 'You' : 'Support'} said: ${message.body}',
      excludeSemantics: true,
      child: Align(
        alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.78),
          child: Container(
            margin: const EdgeInsets.only(bottom: FxSpacing.s3),
            padding: const EdgeInsets.all(FxSpacing.s3),
            decoration: BoxDecoration(
              color: mine ? c.primary : c.surfaceSunken,
              borderRadius: FxRadius.card,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  mine ? 'You' : 'FixiT support',
                  style: t.labelSmall?.copyWith(color: mine ? c.onPrimary : c.textMuted),
                ),
                const SizedBox(height: 2),
                Text(message.body, style: t.bodyMedium?.copyWith(color: mine ? c.onPrimary : c.text)),
                if (message.at != null) ...<Widget>[
                  const SizedBox(height: FxSpacing.s1),
                  Text(
                    formatDateTime(message.at!),
                    style: t.labelSmall?.copyWith(color: mine ? c.onPrimary : c.textSubtle),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
