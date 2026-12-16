import 'package:flutter/material.dart';

import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';

enum LegalKind { terms, privacy }

class _Section {
  const _Section(this.heading, this.body);

  final String heading;
  final List<String> body;
}

const String _updated = '1 December 2026';

/// Mirrors the customer website copy (apps/customer-web/src/features/static). Draft text:
/// it must be reviewed and replaced by legal counsel before launch.
const List<_Section> _terms = <_Section>[
  _Section('Who we are', <String>[
    'FixiT ("we", "us") operates a marketplace that connects customers with independent, verified home-service professionals ("technicians") and sells related products. These terms govern your use of the FixiT website and apps.',
    'By creating an account or placing a booking you agree to these terms and to our Privacy policy.',
  ]),
  _Section('Bookings and pricing', <String>[
    'Prices shown before checkout are the standard price for the described scope of work. Additional charges (spare parts, extra work) are listed on each service page and are only added after you approve them in the app.',
    'All prices include applicable taxes unless stated otherwise. A visit fee may apply if a booking is cancelled after the technician has arrived.',
  ]),
  _Section('Cancellation and rescheduling', <String>[
    'You may cancel or reschedule free of charge until the cut-off time shown on your booking. After the cut-off a cancellation fee, as displayed at checkout, may be deducted from any refund.',
    'Refunds are returned to the original payment method within 5 to 7 working days.',
  ]),
  _Section('Warranty', <String>[
    'Workmanship on completed services is covered for the warranty period shown on the service page (typically 30 days). Parts carry the manufacturer warranty. To claim, raise a support ticket with your booking reference.',
  ]),
  _Section('Your responsibilities', <String>[
    'Provide accurate address and contact details, ensure safe access for the technician, and share the start code only when the technician is present. You are responsible for securing valuables during the visit.',
  ]),
  _Section('Payments', <String>[
    'Online payments are processed by a PCI-DSS compliant payment partner. FixiT never stores your full card details. Pay-after-service bookings must be settled with the technician before the job is marked complete.',
  ]),
  _Section('Liability', <String>[
    'Technicians are independent contractors. FixiT verifies identity and skills but is not the employer of the technician. Our liability for any claim is limited to the amount paid for the booking in question, except where law provides otherwise.',
  ]),
  _Section('Changes to these terms', <String>[
    'We may update these terms. Material changes are notified in-app at least 14 days before they apply. Continued use after that date means you accept the new terms.',
  ]),
  _Section('Contact', <String>[
    'Questions about these terms: legal@fixit.example, or write to FixiT, Sudhama Nagar, Bengaluru 560027.',
  ]),
];

const List<_Section> _privacy = <_Section>[
  _Section('What we collect', <String>[
    'Account details (name, mobile number, email), saved addresses, booking and order history, payment references from our payment partner, and device information needed to send notifications.',
    'With your permission we use your location to suggest your service area and to pin an address. You can book without sharing location.',
  ]),
  _Section('How we use it', <String>[
    'To create and fulfil bookings and orders, assign a technician, process payments and refunds, provide support, prevent fraud, and improve our services.',
    'We send service messages about your bookings. Promotional messages are sent only if you have not opted out.',
  ]),
  _Section('Who we share it with', <String>[
    'The assigned technician sees your name, service address, contact number and booking details. Payment, messaging and cloud partners process data on our behalf under contract. We do not sell your personal data.',
  ]),
  _Section('How long we keep it', <String>[
    'For as long as your account is active. Invoices and payment records are kept for the period required by tax law even after an account is deleted.',
  ]),
  _Section('Your choices', <String>[
    'You can edit your profile and addresses, turn off promotional notifications, and request deletion of your account from Account, Delete account. Deletion requests are completed within 30 days.',
  ]),
  _Section('Security', <String>[
    'Data is encrypted in transit. Sign-in uses a one-time code sent to your mobile number, and session tokens are kept in secure device storage.',
  ]),
  _Section('Contact', <String>[
    'Privacy questions or requests: privacy@fixit.example, or write to FixiT, Sudhama Nagar, Bengaluru 560027.',
  ]),
];

/// Terms of service / Privacy policy.
class LegalScreen extends StatelessWidget {
  const LegalScreen({super.key, required this.kind});

  final LegalKind kind;

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final List<_Section> sections = kind == LegalKind.terms ? _terms : _privacy;
    final String title = kind == LegalKind.terms ? 'Terms of service' : 'Privacy policy';

    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(
        padding: const EdgeInsets.all(FxSpacing.s4),
        children: <Widget>[
          Text('Last updated $_updated', style: t.bodySmall?.copyWith(color: c.textSubtle)),
          const SizedBox(height: FxSpacing.s3),
          const FxInlineAlert(
            tone: FxAlertTone.warning,
            title: 'Placeholder copy',
            message:
                'This text is a draft written by the product team to show layout and tone. It must be reviewed and replaced by legal counsel before launch.',
          ),
          for (int i = 0; i < sections.length; i++) ...<Widget>[
            const SizedBox(height: FxSpacing.s6),
            Semantics(header: true, child: Text('${i + 1}. ${sections[i].heading}', style: t.titleMedium)),
            for (final String p in sections[i].body)
              Padding(
                padding: const EdgeInsets.only(top: FxSpacing.s2),
                child: Text(p, style: t.bodyLarge?.copyWith(height: FxTextStyles.leadingRelaxed)),
              ),
          ],
          const SizedBox(height: FxSpacing.s8),
        ],
      ),
    );
  }
}
