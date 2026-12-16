import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../../bookings/providers/booking_providers.dart';

/// Confirmation shown after a booking is created. Back goes home, not to checkout.
class BookingSuccessScreen extends ConsumerWidget {
  const BookingSuccessScreen({super.key, required this.bookingId});

  final String bookingId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final AsyncValue<Booking> booking = ref.watch(bookingProvider(bookingId));

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (bool didPop, Object? _) {
        if (!didPop) context.go(AppRoutes.home);
      },
      child: Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(FxSpacing.s6),
            child: Column(
              children: <Widget>[
                Expanded(
                  child: Center(
                    child: SingleChildScrollView(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Container(
                            width: 88,
                            height: 88,
                            decoration: BoxDecoration(color: c.successSoft, shape: BoxShape.circle),
                            child: Icon(LucideIcons.checkCircle2, size: 48, color: c.success),
                          ),
                          const SizedBox(height: FxSpacing.s6),
                          Text('Booking confirmed', style: t.headlineMedium, textAlign: TextAlign.center),
                          const SizedBox(height: FxSpacing.s2),
                          Text(
                            'We will assign a verified technician and notify you.',
                            style: t.bodyLarge?.copyWith(color: c.textMuted),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: FxSpacing.s6),
                          booking.when(
                            loading: () => const FxSkeletonCard(height: 120, leading: false, lines: 3),
                            // The booking was created; a failed re-fetch must not look like a failed booking.
                            error: (Object _, StackTrace __) => const FxInlineAlert(
                              message: 'Your booking is saved. Open My bookings to see the details.',
                            ),
                            data: (Booking b) => FxCard(
                              child: Column(
                                children: <Widget>[
                                  FxKeyValue(label: 'Booking ID', value: b.reference, bold: true),
                                  FxKeyValue(label: 'Service', value: b.title),
                                  FxKeyValue(label: 'Date', value: formatDateShort(b.scheduledStart)),
                                  FxKeyValue(label: 'Time', value: formatTimeRange(b.scheduledStart, b.scheduledEnd)),
                                  FxKeyValue(label: 'Payment', value: b.paymentMethod.label),
                                  FxKeyValue(label: 'Total', value: formatMoney(b.breakdown.total), bold: true),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                FxButton(
                  label: 'View booking',
                  expand: true,
                  size: FxButtonSize.lg,
                  onPressed: () {
                    context.go(AppRoutes.bookings);
                    context.push(AppRoutes.booking(bookingId));
                  },
                ),
                const SizedBox(height: FxSpacing.s2),
                FxButton(
                  label: 'Back to home',
                  variant: FxButtonVariant.ghost,
                  expand: true,
                  onPressed: () => context.go(AppRoutes.home),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
