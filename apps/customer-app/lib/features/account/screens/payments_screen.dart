import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/account_providers.dart';

/// Payment and refund history. Amounts and statuses come from the server as-is.
class PaymentsScreen extends ConsumerWidget {
  const PaymentsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<Paginated<Transaction>> txns = ref.watch(transactionsProvider(0));

    return Scaffold(
      appBar: AppBar(title: const Text('Payments and refunds')),
      body: FxRefresh(
        onRefresh: () => ref.read(transactionsProvider(0).notifier).refresh(),
        child: FxAsyncView<Paginated<Transaction>>(
          value: txns,
          loading: () => const FxSkeletonList(count: 5),
          onRetry: () => ref.invalidate(transactionsProvider(0)),
          isEmpty: (Paginated<Transaction> p) => p.items.isEmpty,
          empty: () => const FxEmptyState(
            icon: LucideIcons.creditCard,
            title: 'No payments yet',
            message: 'Payments and refunds for your bookings and orders appear here.',
          ),
          data: (Paginated<Transaction> p) => FxPagedListView<Transaction>(
            page: p,
            onLoadMore: () => ref.read(transactionsProvider(0).notifier).loadMore(),
            itemBuilder: (BuildContext context, Transaction x) => _TransactionCard(txn: x),
          ),
        ),
      ),
    );
  }
}

class _TransactionCard extends StatelessWidget {
  const _TransactionCard({required this.txn});

  final Transaction txn;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final bool refund = txn.type == TransactionType.refund;
    final String? route =
        txn.bookingId != null ? AppRoutes.booking(txn.bookingId!) : (txn.orderId != null ? AppRoutes.order(txn.orderId!) : null);
    final String amount = '${refund ? '+' : ''}${formatMoney(txn.amount)}';

    return FxCard(
      onTap: route == null ? null : () => context.push(route),
      semanticLabel: '${refund ? 'Refund' : 'Payment'} of ${formatMoney(txn.amount)}, ${txn.status.label}, ${txn.reference}',
      child: Row(
        children: <Widget>[
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: refund ? c.successSoft : c.secondarySoft, shape: BoxShape.circle),
            child: Icon(
              refund ? LucideIcons.rotateCcw : LucideIcons.arrowUpRight,
              size: 18,
              color: refund ? c.successText : c.secondary,
            ),
          ),
          const SizedBox(width: FxSpacing.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(refund ? 'Refund' : 'Payment', style: t.titleSmall),
                Text('${txn.reference} · ${txn.method.label}', style: t.bodySmall?.copyWith(color: c.textMuted)),
                if (txn.createdAt != null)
                  Text(formatDateTime(txn.createdAt!), style: t.bodySmall?.copyWith(color: c.textSubtle)),
              ],
            ),
          ),
          const SizedBox(width: FxSpacing.s2),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: <Widget>[
              Text(amount, style: t.titleSmall?.copyWith(color: refund ? c.successText : c.text)),
              const SizedBox(height: FxSpacing.s1),
              FxStatusBadge(label: txn.status.label, tone: txn.status.tone, small: true),
            ],
          ),
        ],
      ),
    );
  }
}
