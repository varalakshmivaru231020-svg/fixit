import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/account_providers.dart';
import '../widgets/address_tile.dart';

/// Saved addresses: add, edit, delete and choose the default.
class AddressesScreen extends ConsumerStatefulWidget {
  const AddressesScreen({super.key});

  @override
  ConsumerState<AddressesScreen> createState() => _AddressesScreenState();
}

class _AddressesScreenState extends ConsumerState<AddressesScreen> {
  /// Id of the address with a request in flight.
  String? _busyId;

  Future<void> _run(String id, Future<void> Function() op, String success) async {
    if (_busyId != null) return;
    setState(() => _busyId = id);
    try {
      await op();
      ref.invalidate(addressesProvider);
      if (mounted) FxToast.success(context, success);
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  Future<void> _delete(Address a) async {
    final bool ok = await FxConfirmDialog.show(
      context,
      title: 'Delete this address?',
      message: '${a.label.value}: ${a.oneLine}',
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (!ok) return;
    await _run(a.id, () => ref.read(customerRepositoryProvider).deleteAddress(a.id), 'Address deleted');
  }

  Future<void> _makeDefault(Address a) => _run(
        a.id,
        () => ref.read(customerRepositoryProvider).updateAddress(a.id, <String, dynamic>{'isDefault': true}),
        'Default address updated',
      );

  @override
  Widget build(BuildContext context) {
    final AsyncValue<List<Address>> addresses = ref.watch(addressesProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Saved addresses'),
        actions: <Widget>[
          FxIconButton(icon: LucideIcons.plus, label: 'Add address', onPressed: () => context.push(AppRoutes.addressNew)),
        ],
      ),
      body: FxRefresh(
        onRefresh: () => ref.refresh(addressesProvider.future),
        child: FxAsyncView<List<Address>>(
          value: addresses,
          loading: () => const FxSkeletonList(count: 3),
          onRetry: () => ref.invalidate(addressesProvider),
          isEmpty: (List<Address> l) => l.isEmpty,
          empty: () => FxEmptyState(
            icon: LucideIcons.mapPin,
            title: 'No saved addresses',
            message: 'Save your home or office address to book faster.',
            actionLabel: 'Add address',
            onAction: () => context.push(AppRoutes.addressNew),
          ),
          data: (List<Address> list) => ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(FxSpacing.s4),
            children: <Widget>[
              for (final Address a in list)
                Padding(
                  padding: const EdgeInsets.only(bottom: FxSpacing.s3),
                  child: FxCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        AddressSummary(address: a),
                        const SizedBox(height: FxSpacing.s2),
                        Wrap(
                          alignment: WrapAlignment.end,
                          spacing: FxSpacing.s1,
                          children: <Widget>[
                            if (!a.isDefault)
                              FxButton(
                                label: 'Set as default',
                                variant: FxButtonVariant.ghost,
                                size: FxButtonSize.sm,
                                loading: _busyId == a.id,
                                onPressed: _busyId == null ? () => _makeDefault(a) : null,
                              ),
                            FxButton(
                              label: 'Edit',
                              icon: LucideIcons.pencil,
                              variant: FxButtonVariant.ghost,
                              size: FxButtonSize.sm,
                              onPressed: _busyId == null ? () => context.push(AppRoutes.addressEdit(a.id)) : null,
                            ),
                            FxButton(
                              label: 'Delete',
                              icon: LucideIcons.trash2,
                              variant: FxButtonVariant.ghost,
                              size: FxButtonSize.sm,
                              semanticLabel: 'Delete ${a.label.value} address',
                              onPressed: _busyId == null ? () => _delete(a) : null,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: FxSpacing.s2),
              FxButton(
                label: 'Add new address',
                icon: LucideIcons.plus,
                variant: FxButtonVariant.outline,
                expand: true,
                onPressed: () => context.push(AppRoutes.addressNew),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
