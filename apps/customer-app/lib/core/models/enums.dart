/// Status vocabularies mirrored from packages/ui/src/lib/status.ts and api-client/types.ts.
library;

enum FxTone { neutral, info, success, warning, danger, accent, purple }

enum BookingStatus {
  pending('PENDING', 'Pending', FxTone.warning),
  confirmed('CONFIRMED', 'Confirmed', FxTone.info),
  technicianAssigned('TECHNICIAN_ASSIGNED', 'Technician assigned', FxTone.info),
  technicianAccepted('TECHNICIAN_ACCEPTED', 'Technician accepted', FxTone.info),
  onTheWay('ON_THE_WAY', 'On the way', FxTone.purple),
  arrived('ARRIVED', 'Arrived', FxTone.purple),
  inProgress('IN_PROGRESS', 'In progress', FxTone.accent),
  completed('COMPLETED', 'Completed', FxTone.success),
  cancelled('CANCELLED', 'Cancelled', FxTone.danger),
  refundPending('REFUND_PENDING', 'Refund pending', FxTone.warning),
  refunded('REFUNDED', 'Refunded', FxTone.neutral),
  unknown('UNKNOWN', 'Unknown', FxTone.neutral);

  const BookingStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static BookingStatus fromValue(String? v) =>
      BookingStatus.values.firstWhere((BookingStatus s) => s.value == v, orElse: () => BookingStatus.unknown);

  bool get isActive => !<BookingStatus>{completed, cancelled, refundPending, refunded, unknown}.contains(this);
  bool get isTrackable => this == technicianAssigned || this == technicianAccepted || this == onTheWay || this == arrived || this == inProgress;
  bool get isLive => this == onTheWay || this == arrived;
  bool get canCancel => this == pending || this == confirmed || this == technicianAssigned || this == technicianAccepted;
  bool get canReschedule => this == pending || this == confirmed || this == technicianAssigned;
  bool get canRate => this == completed;
  bool get canInvoice => this == completed || this == refunded;

  /// Ordered steps shown on the booking status stepper.
  static const List<BookingStatus> progressSteps = <BookingStatus>[
    confirmed,
    technicianAssigned,
    onTheWay,
    arrived,
    inProgress,
    completed,
  ];

  int get stepIndex {
    switch (this) {
      case pending:
      case confirmed:
        return 0;
      case technicianAssigned:
      case technicianAccepted:
        return 1;
      case onTheWay:
        return 2;
      case arrived:
        return 3;
      case inProgress:
        return 4;
      case completed:
        return 5;
      case cancelled:
      case refundPending:
      case refunded:
      case unknown:
        return -1;
    }
  }
}

enum PaymentStatus {
  pending('PENDING', 'Pending', FxTone.warning),
  paid('PAID', 'Paid', FxTone.success),
  failed('FAILED', 'Failed', FxTone.danger),
  refundPending('REFUND_PENDING', 'Refund pending', FxTone.warning),
  refunded('REFUNDED', 'Refunded', FxTone.neutral),
  payAfterService('PAY_AFTER_SERVICE', 'Pay after service', FxTone.neutral),
  unknown('UNKNOWN', 'Unknown', FxTone.neutral);

  const PaymentStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static PaymentStatus fromValue(String? v) =>
      PaymentStatus.values.firstWhere((PaymentStatus s) => s.value == v, orElse: () => PaymentStatus.unknown);
}

enum PaymentMethod {
  upi('UPI', 'UPI', 'Pay with any UPI app'),
  card('CARD', 'Credit / debit card', 'Visa, Mastercard, RuPay'),
  netbanking('NETBANKING', 'Net banking', 'All major banks'),
  wallet('WALLET', 'Wallet', 'Paytm, PhonePe and more'),
  payAfterService('PAY_AFTER_SERVICE', 'Pay after service', 'Cash or UPI to the technician');

  const PaymentMethod(this.value, this.label, this.description);
  final String value;
  final String label;
  final String description;

  static PaymentMethod fromValue(String? v) =>
      PaymentMethod.values.firstWhere((PaymentMethod s) => s.value == v, orElse: () => PaymentMethod.payAfterService);

  bool get isOnline => this != payAfterService;
}

enum OrderStatus {
  placed('PLACED', 'Placed', FxTone.info),
  confirmed('CONFIRMED', 'Confirmed', FxTone.info),
  packed('PACKED', 'Packed', FxTone.info),
  shipped('SHIPPED', 'Shipped', FxTone.purple),
  outForDelivery('OUT_FOR_DELIVERY', 'Out for delivery', FxTone.purple),
  delivered('DELIVERED', 'Delivered', FxTone.success),
  cancelled('CANCELLED', 'Cancelled', FxTone.danger),
  returned('RETURNED', 'Returned', FxTone.neutral),
  refunded('REFUNDED', 'Refunded', FxTone.neutral),
  unknown('UNKNOWN', 'Unknown', FxTone.neutral);

  const OrderStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static OrderStatus fromValue(String? v) =>
      OrderStatus.values.firstWhere((OrderStatus s) => s.value == v, orElse: () => OrderStatus.unknown);

  bool get canCancel => this == placed || this == confirmed || this == packed;
  bool get isActive => this == placed || this == confirmed || this == packed || this == shipped || this == outForDelivery;

  static const List<OrderStatus> progressSteps = <OrderStatus>[placed, confirmed, packed, shipped, outForDelivery, delivered];

  int get stepIndex {
    final int i = progressSteps.indexOf(this);
    return i;
  }
}

enum AddressLabel {
  home('Home'),
  work('Work'),
  other('Other');

  const AddressLabel(this.value);
  final String value;

  static AddressLabel fromValue(String? v) =>
      AddressLabel.values.firstWhere((AddressLabel s) => s.value == v, orElse: () => AddressLabel.other);
}

enum NotificationType {
  booking('BOOKING'),
  payment('PAYMENT'),
  order('ORDER'),
  promo('PROMO'),
  system('SYSTEM');

  const NotificationType(this.value);
  final String value;

  static NotificationType fromValue(String? v) =>
      NotificationType.values.firstWhere((NotificationType s) => s.value == v, orElse: () => NotificationType.system);
}

enum TicketStatus {
  open('OPEN', 'Open', FxTone.info),
  inProgress('IN_PROGRESS', 'In progress', FxTone.warning),
  resolved('RESOLVED', 'Resolved', FxTone.success),
  closed('CLOSED', 'Closed', FxTone.neutral);

  const TicketStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static TicketStatus fromValue(String? v) =>
      TicketStatus.values.firstWhere((TicketStatus s) => s.value == v, orElse: () => TicketStatus.open);

  bool get isOpen => this == open || this == inProgress;
}

enum TicketPriority {
  low('LOW'),
  medium('MEDIUM'),
  high('HIGH');

  const TicketPriority(this.value);
  final String value;

  static TicketPriority fromValue(String? v) =>
      TicketPriority.values.firstWhere((TicketPriority s) => s.value == v, orElse: () => TicketPriority.medium);
}

enum TransactionStatus {
  success('SUCCESS', 'Successful', FxTone.success),
  failed('FAILED', 'Failed', FxTone.danger),
  pending('PENDING', 'Pending', FxTone.warning),
  refunded('REFUNDED', 'Refunded', FxTone.neutral);

  const TransactionStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static TransactionStatus fromValue(String? v) =>
      TransactionStatus.values.firstWhere((TransactionStatus s) => s.value == v, orElse: () => TransactionStatus.pending);
}

enum TransactionType {
  payment('PAYMENT'),
  refund('REFUND');

  const TransactionType(this.value);
  final String value;

  static TransactionType fromValue(String? v) =>
      TransactionType.values.firstWhere((TransactionType s) => s.value == v, orElse: () => TransactionType.payment);
}

enum CouponType {
  percent('PERCENT'),
  flat('FLAT');

  const CouponType(this.value);
  final String value;

  static CouponType fromValue(String? v) =>
      CouponType.values.firstWhere((CouponType s) => s.value == v, orElse: () => CouponType.flat);
}

enum BannerActionType {
  service('SERVICE'),
  category('CATEGORY'),
  url('URL'),
  coupon('COUPON'),
  none('NONE');

  const BannerActionType(this.value);
  final String value;

  static BannerActionType fromValue(String? v) =>
      BannerActionType.values.firstWhere((BannerActionType s) => s.value == v, orElse: () => BannerActionType.none);
}

enum AccountStatus {
  active('ACTIVE', 'Active', FxTone.success),
  inactive('INACTIVE', 'Inactive', FxTone.neutral);

  const AccountStatus(this.value, this.label, this.tone);
  final String value;
  final String label;
  final FxTone tone;

  static AccountStatus fromValue(String? v) =>
      AccountStatus.values.firstWhere((AccountStatus s) => s.value == v, orElse: () => AccountStatus.active);
}
