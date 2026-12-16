import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/booking_providers.dart';

/// Star rating plus optional comment for a completed booking.
class RateBookingScreen extends ConsumerStatefulWidget {
  const RateBookingScreen({super.key, required this.bookingId});

  final String bookingId;

  @override
  ConsumerState<RateBookingScreen> createState() => _RateBookingScreenState();
}

class _RateBookingScreenState extends ConsumerState<RateBookingScreen> {
  final TextEditingController _comment = TextEditingController();
  int _rating = 0;
  bool _saving = false;
  bool _showError = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_rating == 0) {
      setState(() => _showError = true);
      return;
    }
    if (_saving) return;
    setState(() => _saving = true);
    try {
      final String comment = _comment.text.trim();
      await ref
          .read(bookingRepositoryProvider)
          .review(widget.bookingId, rating: _rating, comment: comment.isEmpty ? null : comment);
      ref.invalidate(bookingProvider(widget.bookingId));
      ref.invalidate(bookingsProvider);
      if (!mounted) return;
      FxToast.success(context, 'Thanks for your feedback');
      context.pop();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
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
      appBar: AppBar(title: const Text('Rate service')),
      body: FxAsyncView<Booking>(
        value: booking,
        loading: () => const FxSkeletonList(count: 2),
        onRetry: () => ref.invalidate(bookingProvider(widget.bookingId)),
        data: (Booking b) {
          if (b.review != null || !b.status.canRate) {
            return FxEmptyState(
              title: b.review != null ? 'You have already rated this service' : 'This booking cannot be rated yet',
              message: b.review != null ? 'Thanks for sharing your feedback.' : 'You can rate the service once it is completed.',
              actionLabel: 'Back to booking',
              onAction: () => context.pop(),
            );
          }
          return Column(
            children: <Widget>[
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(FxSpacing.s6),
                  children: <Widget>[
                    if (b.technician != null) ...<Widget>[
                      Center(child: FxAvatar(name: b.technician!.name, url: b.technician!.avatarUrl, size: 72)),
                      const SizedBox(height: FxSpacing.s3),
                    ],
                    Text(
                      b.technician == null ? 'How was your service?' : 'How was your service with ${b.technician!.name}?',
                      style: t.headlineSmall,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: FxSpacing.s1),
                    Text(b.title, style: t.bodyLarge?.copyWith(color: c.textMuted), textAlign: TextAlign.center),
                    const SizedBox(height: FxSpacing.s6),
                    Center(
                      child: FxStarPicker(
                        value: _rating,
                        onChanged: (int v) => setState(() {
                          _rating = v;
                          _showError = false;
                        }),
                      ),
                    ),
                    const SizedBox(height: FxSpacing.s2),
                    Text(
                      _showError ? 'Choose a rating to continue' : FxStarPicker.labels[_rating],
                      style: t.titleSmall?.copyWith(color: _showError ? c.dangerText : c.text),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: FxSpacing.s6),
                    FxTextField(
                      controller: _comment,
                      label: 'Tell us more (optional)',
                      hint: 'What went well? What could be better?',
                      maxLines: 5,
                      minLines: 3,
                      maxLength: 500,
                      textCapitalization: TextCapitalization.sentences,
                    ),
                  ],
                ),
              ),
              FxBottomBar(
                child: FxButton(label: 'Submit rating', expand: true, size: FxButtonSize.lg, loading: _saving, onPressed: _submit),
              ),
            ],
          );
        },
      ),
    );
  }
}
