import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Visual tone for status badges. Colours resolve through [FxStatusTone.colors].
enum FxStatusTone { neutral, info, success, warning, danger, accent }

class FxToneColors {
  const FxToneColors({required this.bg, required this.fg, required this.dot});
  final Color bg;
  final Color fg;
  final Color dot;
}

extension FxStatusToneX on FxStatusTone {
  FxToneColors get colors {
    switch (this) {
      case FxStatusTone.neutral:
        return const FxToneColors(bg: FxColors.surfaceSunken, fg: FxColors.textMuted, dot: FxColors.textSubtle);
      case FxStatusTone.info:
        return const FxToneColors(bg: FxColors.infoSoft, fg: FxColors.infoText, dot: FxColors.info);
      case FxStatusTone.success:
        return const FxToneColors(bg: FxColors.successSoft, fg: FxColors.successText, dot: FxColors.success);
      case FxStatusTone.warning:
        return const FxToneColors(bg: FxColors.warningSoft, fg: FxColors.warningText, dot: FxColors.warning);
      case FxStatusTone.danger:
        return const FxToneColors(bg: FxColors.dangerSoft, fg: FxColors.dangerText, dot: FxColors.danger);
      case FxStatusTone.accent:
        return const FxToneColors(bg: FxColors.accentSoft, fg: FxColors.onAccent, dot: FxColors.accent);
    }
  }
}

/// Generic helper: parse a wire string into an enum by its [wire] value.
T enumFromWire<T>(Iterable<T> values, String? raw, T fallback, String Function(T) wireOf) {
  if (raw == null) return fallback;
  for (final T v in values) {
    if (wireOf(v) == raw) return v;
  }
  return fallback;
}

/* ---------- Booking ---------- */

enum BookingStatus {
  pending('PENDING', 'Pending', FxStatusTone.neutral),
  confirmed('CONFIRMED', 'Confirmed', FxStatusTone.success),
  technicianAssigned('TECHNICIAN_ASSIGNED', 'Assigned', FxStatusTone.info),
  technicianAccepted('TECHNICIAN_ACCEPTED', 'Accepted', FxStatusTone.info),
  onTheWay('ON_THE_WAY', 'On the way', FxStatusTone.info),
  arrived('ARRIVED', 'Arrived', FxStatusTone.info),
  inProgress('IN_PROGRESS', 'In progress', FxStatusTone.warning),
  completed('COMPLETED', 'Completed', FxStatusTone.success),
  cancelled('CANCELLED', 'Cancelled', FxStatusTone.danger),
  refundPending('REFUND_PENDING', 'Refund pending', FxStatusTone.warning),
  refunded('REFUNDED', 'Refunded', FxStatusTone.neutral),
  unknown('UNKNOWN', 'Unknown', FxStatusTone.neutral);

  const BookingStatus(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;

  static BookingStatus fromWire(String? raw) =>
      enumFromWire<BookingStatus>(BookingStatus.values, raw, BookingStatus.unknown, (BookingStatus s) => s.wire);

  bool get isActiveJob => this == BookingStatus.technicianAccepted || this == BookingStatus.confirmed || this == BookingStatus.technicianAssigned || this == BookingStatus.onTheWay || this == BookingStatus.arrived || this == BookingStatus.inProgress;
  bool get isTerminal => this == BookingStatus.completed || this == BookingStatus.cancelled || this == BookingStatus.refundPending || this == BookingStatus.refunded;
}

enum PaymentStatus {
  pending('PENDING', 'Payment pending', FxStatusTone.warning),
  paid('PAID', 'Paid', FxStatusTone.success),
  failed('FAILED', 'Payment failed', FxStatusTone.danger),
  refundPending('REFUND_PENDING', 'Refund pending', FxStatusTone.warning),
  refunded('REFUNDED', 'Refunded', FxStatusTone.neutral),
  payAfterService('PAY_AFTER_SERVICE', 'Pay after service', FxStatusTone.info),
  unknown('UNKNOWN', 'Unknown', FxStatusTone.neutral);

  const PaymentStatus(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;
  static PaymentStatus fromWire(String? raw) =>
      enumFromWire<PaymentStatus>(PaymentStatus.values, raw, PaymentStatus.unknown, (PaymentStatus s) => s.wire);
}

enum PaymentMethod {
  upi('UPI', 'UPI'),
  card('CARD', 'Card'),
  netbanking('NETBANKING', 'Net banking'),
  wallet('WALLET', 'Wallet'),
  payAfterService('PAY_AFTER_SERVICE', 'Pay after service'),
  unknown('UNKNOWN', 'Unknown');

  const PaymentMethod(this.wire, this.label);
  final String wire;
  final String label;
  static PaymentMethod fromWire(String? raw) =>
      enumFromWire<PaymentMethod>(PaymentMethod.values, raw, PaymentMethod.unknown, (PaymentMethod s) => s.wire);
}

/// Method the technician used to collect a pay-after-service amount.
enum CollectionMethod {
  cash('CASH', 'Cash'),
  upi('UPI', 'UPI');

  const CollectionMethod(this.wire, this.label);
  final String wire;
  final String label;
}

/* ---------- KYC ---------- */

enum KycStatus {
  submitted('SUBMITTED', 'Submitted', FxStatusTone.info),
  underReview('UNDER_REVIEW', 'Under review', FxStatusTone.warning),
  approved('APPROVED', 'Approved', FxStatusTone.success),
  rejected('REJECTED', 'Rejected', FxStatusTone.danger),
  suspended('SUSPENDED', 'Suspended', FxStatusTone.danger),
  unknown('UNKNOWN', 'Not started', FxStatusTone.neutral);

  const KycStatus(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;
  static KycStatus fromWire(String? raw) =>
      enumFromWire<KycStatus>(KycStatus.values, raw, KycStatus.unknown, (KycStatus s) => s.wire);
}

enum KycDocumentType {
  aadhaar('AADHAAR', 'Aadhaar card', 'Front and back on one image or PDF', true),
  pan('PAN', 'PAN card', 'Required for payouts', true),
  photo('PHOTO', 'Profile photo', 'Clear, recent, face visible', true),
  addressProof('ADDRESS_PROOF', 'Address proof', 'Utility bill, rent agreement or passbook', true),
  drivingLicence('DRIVING_LICENCE', 'Driving licence', 'Optional', false),
  certificate('CERTIFICATE', 'Trade certificate', 'Optional, boosts your profile', false);

  const KycDocumentType(this.wire, this.label, this.hint, this.required);
  final String wire;
  final String label;
  final String hint;
  final bool required;
  static KycDocumentType? fromWire(String? raw) {
    for (final KycDocumentType t in KycDocumentType.values) {
      if (t.wire == raw) return t;
    }
    return null;
  }
}

enum KycDocumentStatus {
  pending('PENDING', 'Pending', FxStatusTone.warning),
  verified('VERIFIED', 'Verified', FxStatusTone.success),
  rejected('REJECTED', 'Rejected', FxStatusTone.danger),
  unknown('UNKNOWN', 'Unknown', FxStatusTone.neutral);

  const KycDocumentStatus(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;
  static KycDocumentStatus fromWire(String? raw) =>
      enumFromWire<KycDocumentStatus>(KycDocumentStatus.values, raw, KycDocumentStatus.unknown, (KycDocumentStatus s) => s.wire);
}

/* ---------- Money ---------- */

enum PayoutStatus {
  pending('PENDING', 'Pending', FxStatusTone.warning),
  processing('PROCESSING', 'Processing', FxStatusTone.info),
  approved('APPROVED', 'Approved', FxStatusTone.info),
  paid('PAID', 'Paid', FxStatusTone.success),
  rejected('REJECTED', 'Rejected', FxStatusTone.danger),
  unknown('UNKNOWN', 'Unknown', FxStatusTone.neutral);

  const PayoutStatus(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;
  static PayoutStatus fromWire(String? raw) =>
      enumFromWire<PayoutStatus>(PayoutStatus.values, raw, PayoutStatus.unknown, (PayoutStatus s) => s.wire);
}

enum LedgerType {
  credit('CREDIT', 'Job earnings', FxStatusTone.success),
  commission('COMMISSION', 'Platform commission', FxStatusTone.neutral),
  adjustment('ADJUSTMENT', 'Adjustment', FxStatusTone.warning),
  payout('PAYOUT', 'Payout', FxStatusTone.info),
  incentive('INCENTIVE', 'Incentive', FxStatusTone.accent),
  unknown('UNKNOWN', 'Entry', FxStatusTone.neutral);

  const LedgerType(this.wire, this.label, this.tone);
  final String wire;
  final String label;
  final FxStatusTone tone;
  static LedgerType fromWire(String? raw) =>
      enumFromWire<LedgerType>(LedgerType.values, raw, LedgerType.unknown, (LedgerType s) => s.wire);
}

/* ---------- Misc ---------- */

enum NotificationType {
  booking('BOOKING', 'Booking'),
  payment('PAYMENT', 'Payment'),
  order('ORDER', 'Order'),
  promo('PROMO', 'Promotion'),
  system('SYSTEM', 'System'),
  unknown('UNKNOWN', 'Notification');

  const NotificationType(this.wire, this.label);
  final String wire;
  final String label;
  static NotificationType fromWire(String? raw) =>
      enumFromWire<NotificationType>(NotificationType.values, raw, NotificationType.unknown, (NotificationType s) => s.wire);
}

enum ActorType {
  customer('CUSTOMER'),
  technician('TECHNICIAN'),
  admin('ADMIN'),
  system('SYSTEM');

  const ActorType(this.wire);
  final String wire;
  static ActorType fromWire(String? raw) =>
      enumFromWire<ActorType>(ActorType.values, raw, ActorType.system, (ActorType s) => s.wire);
}

enum EarningsRange {
  day('day', 'Day'),
  week('week', 'Week'),
  month('month', 'Month');

  const EarningsRange(this.wire, this.label);
  final String wire;
  final String label;
}

enum JobsTab {
  today('today', 'Today'),
  upcoming('upcoming', 'Upcoming'),
  completed('completed', 'Completed');

  const JobsTab(this.wire, this.label);
  final String wire;
  final String label;
}
