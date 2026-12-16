import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/models/models.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

IconData addressLabelIcon(AddressLabel label) {
  switch (label) {
    case AddressLabel.home:
      return LucideIcons.home;
    case AddressLabel.work:
      return LucideIcons.briefcase;
    case AddressLabel.other:
      return LucideIcons.mapPin;
  }
}

/// Read-only address summary: label, default badge, full address and contact.
class AddressSummary extends StatelessWidget {
  const AddressSummary({super.key, required this.address, this.showContact = true});

  final Address address;
  final bool showContact;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: c.secondarySoft, borderRadius: FxRadius.input),
          child: Icon(addressLabelIcon(address.label), size: 20, color: c.secondary),
        ),
        const SizedBox(width: FxSpacing.s3),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Text(address.label.value, style: t.titleSmall),
                  if (address.isDefault) ...<Widget>[
                    const SizedBox(width: FxSpacing.s2),
                    const FxStatusBadge(label: 'Default', tone: FxTone.info, small: true),
                  ],
                ],
              ),
              const SizedBox(height: 2),
              Text(address.oneLine, style: t.bodyMedium?.copyWith(color: c.textMuted)),
              if (showContact) ...<Widget>[
                const SizedBox(height: 2),
                Text('${address.contactName} · ${address.contactPhone}', style: t.bodySmall?.copyWith(color: c.textSubtle)),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
