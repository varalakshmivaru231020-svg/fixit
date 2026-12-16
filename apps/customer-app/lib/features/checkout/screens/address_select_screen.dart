import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../app/routes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../../account/providers/account_providers.dart';
import '../../account/widgets/address_tile.dart';
import '../providers/checkout_controller.dart';

/// Picks the address used for the current checkout (service booking or shop order).
class AddressSelectScreen extends ConsumerWidget {
  const AddressSelectScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<List<Address>> addresses = ref.watch(addressesProvider);
    final String? selectedId = ref.watch(checkoutProvider.select((CheckoutState s) => s.address?.id));

    return Scaffold(
      appBar: AppBar(title: const Text('Choose address')),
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
            message: 'Add an address so we know where to send the technician.',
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
                  child: FxSelectTile(
                    title: '${a.label.value}${a.isDefault ? ' · Default' : ''}',
                    subtitle: '${a.oneLine}\n${a.contactName} · ${a.contactPhone}',
                    leading: addressLabelIcon(a.label),
                    selected: a.id == selectedId,
                    onTap: () {
                      ref.read(checkoutProvider.notifier).setAddress(a);
                      context.pop();
                    },
                    trailing: FxIconButton(
                      icon: LucideIcons.pencil,
                      label: 'Edit ${a.label.value} address',
                      onPressed: () => context.push(AppRoutes.addressEdit(a.id)),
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
