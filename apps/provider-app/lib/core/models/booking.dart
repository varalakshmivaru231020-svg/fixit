import '../utils/json.dart';
import 'address.dart';
import 'enums.dart';
import 'review.dart';
import 'technician.dart';

class CustomerRef {
  const CustomerRef({required this.id, required this.name, required this.phone, this.avatarUrl});
  final String id;
  final String name;
  final String phone;
  final String? avatarUrl;

  String get initials => initialsOf(name);

  factory CustomerRef.fromJson(Json json) => CustomerRef(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asString(json['phone']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'phone': phone, 'avatarUrl': avatarUrl};
}

class BookingItem {
  const BookingItem({
    required this.serviceId,
    required this.serviceName,
    required this.optionNames,
    required this.quantity,
    required this.unitPrice,
    required this.durationMinutes,
  });

  final String serviceId;
  final String serviceName;
  final List<String> optionNames;
  final int quantity;
  final int unitPrice;
  final int durationMinutes;

  factory BookingItem.fromJson(Json json) => BookingItem(
        serviceId: asString(json['serviceId']),
        serviceName: asString(json['serviceName']),
        optionNames: asStringList(json['optionNames']),
        quantity: asInt(json['quantity'], 1),
        unitPrice: asInt(json['unitPrice']),
        durationMinutes: asInt(json['durationMinutes']),
      );

  Json toJson() => <String, dynamic>{
        'serviceId': serviceId,
        'serviceName': serviceName,
        'optionNames': optionNames,
        'quantity': quantity,
        'unitPrice': unitPrice,
        'durationMinutes': durationMinutes,
      };
}

class PriceBreakdown {
  const PriceBreakdown({
    required this.subtotal,
    required this.additionalCharges,
    required this.visitFee,
    required this.tax,
    required this.discount,
    required this.total,
    this.couponCode,
    this.couponMessage,
  });

  final int subtotal;
  final int additionalCharges;
  final int visitFee;
  final int tax;
  final int discount;
  final int total;
  final String? couponCode;
  final String? couponMessage;

  factory PriceBreakdown.fromJson(Json json) => PriceBreakdown(
        subtotal: asInt(json['subtotal']),
        additionalCharges: asInt(json['additionalCharges']),
        visitFee: asInt(json['visitFee']),
        tax: asInt(json['tax']),
        discount: asInt(json['discount']),
        total: asInt(json['total']),
        couponCode: asStringOrNull(json['couponCode']),
        couponMessage: asStringOrNull(json['couponMessage']),
      );

  Json toJson() => <String, dynamic>{
        'subtotal': subtotal,
        'additionalCharges': additionalCharges,
        'visitFee': visitFee,
        'tax': tax,
        'discount': discount,
        'total': total,
        'couponCode': couponCode,
        'couponMessage': couponMessage,
      };

  static const PriceBreakdown zero = PriceBreakdown(subtotal: 0, additionalCharges: 0, visitFee: 0, tax: 0, discount: 0, total: 0);
}

class TimelineActor {
  const TimelineActor({required this.type, required this.name});
  final ActorType type;
  final String name;

  factory TimelineActor.fromJson(Json json) => TimelineActor(type: ActorType.fromWire(asStringOrNull(json['type'])), name: asString(json['name']));
  Json toJson() => <String, dynamic>{'type': type.wire, 'name': name};
}

class BookingTimelineEvent {
  const BookingTimelineEvent({required this.id, required this.status, required this.title, this.note, required this.at, required this.actor});

  final String id;
  /// BookingStatus wire value or 'NOTE' | 'PAYMENT' | 'REASSIGNED'.
  final String status;
  final String title;
  final String? note;
  final DateTime at;
  final TimelineActor actor;

  factory BookingTimelineEvent.fromJson(Json json) => BookingTimelineEvent(
        id: asString(json['id']),
        status: asString(json['status']),
        title: asString(json['title']),
        note: asStringOrNull(json['note']),
        at: asDate(json['at']),
        actor: TimelineActor.fromJson(asMap(json['actor'])),
      );

  Json toJson() => <String, dynamic>{'id': id, 'status': status, 'title': title, 'note': note, 'at': isoUtc(at), 'actor': actor.toJson()};
}

class Commission {
  const Commission({required this.platform, required this.technician, required this.ratePercent});
  final int platform;
  final int technician;
  final double ratePercent;

  factory Commission.fromJson(Json json) => Commission(
        platform: asInt(json['platform']),
        technician: asInt(json['technician']),
        ratePercent: asDouble(json['ratePercent']),
      );
  Json toJson() => <String, dynamic>{'platform': platform, 'technician': technician, 'ratePercent': ratePercent};
}

class ExtraWorkItem {
  const ExtraWorkItem({required this.label, required this.amount, required this.approvedByCustomer});
  final String label;
  final int amount;
  final bool approvedByCustomer;

  factory ExtraWorkItem.fromJson(Json json) => ExtraWorkItem(
        label: asString(json['label']),
        amount: asInt(json['amount']),
        approvedByCustomer: asBool(json['approvedByCustomer']),
      );
  Json toJson() => <String, dynamic>{'label': label, 'amount': amount, 'approvedByCustomer': approvedByCustomer};
}

class JobPhotos {
  const JobPhotos({required this.before, required this.after});
  final List<String> before;
  final List<String> after;

  factory JobPhotos.fromJson(Json json) => JobPhotos(before: asStringList(json['before']), after: asStringList(json['after']));
  Json toJson() => <String, dynamic>{'before': before, 'after': after};
  static const JobPhotos empty = JobPhotos(before: <String>[], after: <String>[]);

  JobPhotos copyWith({List<String>? before, List<String>? after}) => JobPhotos(before: before ?? this.before, after: after ?? this.after);
}

class Booking {
  const Booking({
    required this.id,
    required this.reference,
    required this.customer,
    required this.items,
    required this.address,
    required this.scheduledStart,
    required this.scheduledEnd,
    required this.status,
    required this.paymentStatus,
    required this.paymentMethod,
    required this.breakdown,
    this.technician,
    this.instructions,
    this.startOtp,
    required this.createdAt,
    required this.updatedAt,
    required this.timeline,
    this.cancellationReason,
    this.review,
    this.commission,
    this.extraWork = const <ExtraWorkItem>[],
    this.photos,
    this.invoiceUrl,
    this.canCancelUntil,
    this.canRescheduleUntil,
  });

  final String id;
  final String reference;
  final CustomerRef customer;
  final List<BookingItem> items;
  final Address address;
  final DateTime scheduledStart;
  final DateTime scheduledEnd;
  final BookingStatus status;
  final PaymentStatus paymentStatus;
  final PaymentMethod paymentMethod;
  final PriceBreakdown breakdown;
  final TechnicianRef? technician;
  final String? instructions;
  final String? startOtp;
  final DateTime createdAt;
  final DateTime updatedAt;
  final List<BookingTimelineEvent> timeline;
  final String? cancellationReason;
  final Review? review;
  final Commission? commission;
  final List<ExtraWorkItem> extraWork;
  final JobPhotos? photos;
  final String? invoiceUrl;
  final DateTime? canCancelUntil;
  final DateTime? canRescheduleUntil;

  /// Primary service label: first item, with "+N more" when several.
  String get serviceLabel {
    if (items.isEmpty) return 'Service';
    if (items.length == 1) return items.first.serviceName;
    return '${items.first.serviceName} +${items.length - 1} more';
  }

  int get totalDurationMinutes => items.fold<int>(0, (int acc, BookingItem i) => acc + i.durationMinutes * i.quantity);

  /// Technician payout as reported by the server; falls back to total when commission is absent.
  int get technicianPayout => commission?.technician ?? breakdown.total;

  bool get isPayAfterService => paymentMethod == PaymentMethod.payAfterService;
  bool get isPaid => paymentStatus == PaymentStatus.paid;
  bool get needsCollection => isPayAfterService && !isPaid && status == BookingStatus.completed;
  bool get hasPendingExtraWork => extraWork.any((ExtraWorkItem e) => !e.approvedByCustomer);

  factory Booking.fromJson(Json json) => Booking(
        id: asString(json['id']),
        reference: asString(json['reference']),
        customer: CustomerRef.fromJson(asMap(json['customer'])),
        items: asListOf<BookingItem>(json['items'], BookingItem.fromJson),
        address: Address.fromJson(asMap(json['address'])),
        scheduledStart: asDate(json['scheduledStart']),
        scheduledEnd: asDate(json['scheduledEnd']),
        status: BookingStatus.fromWire(asStringOrNull(json['status'])),
        paymentStatus: PaymentStatus.fromWire(asStringOrNull(json['paymentStatus'])),
        paymentMethod: PaymentMethod.fromWire(asStringOrNull(json['paymentMethod'])),
        breakdown: PriceBreakdown.fromJson(asMap(json['breakdown'])),
        technician: json['technician'] is Map ? TechnicianRef.fromJson(asMap(json['technician'])) : null,
        instructions: asStringOrNull(json['instructions']),
        startOtp: asStringOrNull(json['startOtp']),
        createdAt: asDate(json['createdAt']),
        updatedAt: asDate(json['updatedAt']),
        timeline: asListOf<BookingTimelineEvent>(json['timeline'], BookingTimelineEvent.fromJson),
        cancellationReason: asStringOrNull(json['cancellationReason']),
        review: json['review'] is Map ? Review.fromJson(asMap(json['review'])) : null,
        commission: json['commission'] is Map ? Commission.fromJson(asMap(json['commission'])) : null,
        extraWork: asListOf<ExtraWorkItem>(json['extraWork'], ExtraWorkItem.fromJson),
        photos: json['photos'] is Map ? JobPhotos.fromJson(asMap(json['photos'])) : null,
        invoiceUrl: asStringOrNull(json['invoiceUrl']),
        canCancelUntil: asDateOrNull(json['canCancelUntil']),
        canRescheduleUntil: asDateOrNull(json['canRescheduleUntil']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'reference': reference,
        'customer': customer.toJson(),
        'items': items.map((BookingItem i) => i.toJson()).toList(),
        'address': address.toJson(),
        'scheduledStart': isoUtc(scheduledStart),
        'scheduledEnd': isoUtc(scheduledEnd),
        'status': status.wire,
        'paymentStatus': paymentStatus.wire,
        'paymentMethod': paymentMethod.wire,
        'breakdown': breakdown.toJson(),
        'technician': technician?.toJson(),
        'instructions': instructions,
        'startOtp': startOtp,
        'createdAt': isoUtc(createdAt),
        'updatedAt': isoUtc(updatedAt),
        'timeline': timeline.map((BookingTimelineEvent e) => e.toJson()).toList(),
        'cancellationReason': cancellationReason,
        'review': review?.toJson(),
        'commission': commission?.toJson(),
        'extraWork': extraWork.map((ExtraWorkItem e) => e.toJson()).toList(),
        'photos': photos?.toJson(),
        'invoiceUrl': invoiceUrl,
        'canCancelUntil': canCancelUntil == null ? null : isoUtc(canCancelUntil!),
        'canRescheduleUntil': canRescheduleUntil == null ? null : isoUtc(canRescheduleUntil!),
      };

  Booking copyWith({
    BookingStatus? status,
    PaymentStatus? paymentStatus,
    PaymentMethod? paymentMethod,
    PriceBreakdown? breakdown,
    List<BookingTimelineEvent>? timeline,
    List<ExtraWorkItem>? extraWork,
    JobPhotos? photos,
    DateTime? updatedAt,
    Review? review,
    Commission? commission,
  }) =>
      Booking(
        id: id,
        reference: reference,
        customer: customer,
        items: items,
        address: address,
        scheduledStart: scheduledStart,
        scheduledEnd: scheduledEnd,
        status: status ?? this.status,
        paymentStatus: paymentStatus ?? this.paymentStatus,
        paymentMethod: paymentMethod ?? this.paymentMethod,
        breakdown: breakdown ?? this.breakdown,
        technician: technician,
        instructions: instructions,
        startOtp: startOtp,
        createdAt: createdAt,
        updatedAt: updatedAt ?? this.updatedAt,
        timeline: timeline ?? this.timeline,
        cancellationReason: cancellationReason,
        review: review ?? this.review,
        commission: commission ?? this.commission,
        extraWork: extraWork ?? this.extraWork,
        photos: photos ?? this.photos,
        invoiceUrl: invoiceUrl,
        canCancelUntil: canCancelUntil,
        canRescheduleUntil: canRescheduleUntil,
      );
}
