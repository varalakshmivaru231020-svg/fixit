import 'address.dart';
import 'cart.dart';
import 'catalogue.dart';
import 'customer.dart';
import 'enums.dart';
import 'json.dart';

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

class TimelineActor {
  const TimelineActor({required this.type, required this.name});

  final String type; // CUSTOMER | TECHNICIAN | ADMIN | SYSTEM
  final String name;

  factory TimelineActor.fromJson(Json json) =>
      TimelineActor(type: asString(json['type'], 'SYSTEM'), name: asString(json['name']));

  Json toJson() => <String, dynamic>{'type': type, 'name': name};
}

class BookingTimelineEvent {
  const BookingTimelineEvent({required this.id, required this.status, required this.title, this.note, required this.at, required this.actor});

  final String id;
  /// A BookingStatus value or NOTE | PAYMENT | REASSIGNED.
  final String status;
  final String title;
  final String? note;
  final DateTime? at;
  final TimelineActor actor;

  factory BookingTimelineEvent.fromJson(Json json) => BookingTimelineEvent(
        id: asString(json['id']),
        status: asString(json['status'], 'NOTE'),
        title: asString(json['title']),
        note: asStringOrNull(json['note']),
        at: DateTime.tryParse(asString(json['at'])),
        actor: TimelineActor.fromJson(asJson(json['actor'])),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'status': status,
        'title': title,
        'note': note,
        'at': at?.toUtc().toIso8601String(),
        'actor': actor.toJson(),
      };
}

/// `Pick<Technician, 'id' | 'name' | 'phone' | 'avatarUrl' | 'rating'>`.
class TechnicianSummary {
  const TechnicianSummary({required this.id, required this.name, required this.phone, this.avatarUrl, required this.rating});

  final String id;
  final String name;
  final String phone;
  final String? avatarUrl;
  final double rating;

  factory TechnicianSummary.fromJson(Json json) => TechnicianSummary(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asString(json['phone']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
        rating: asDouble(json['rating']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'phone': phone, 'avatarUrl': avatarUrl, 'rating': rating};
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

class BookingPhotos {
  const BookingPhotos({required this.before, required this.after});

  final List<String> before;
  final List<String> after;

  factory BookingPhotos.fromJson(Json json) =>
      BookingPhotos(before: asStringList(json['before']), after: asStringList(json['after']));

  Json toJson() => <String, dynamic>{'before': before, 'after': after};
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
    required this.extraWork,
    this.photos,
    this.invoiceUrl,
    this.canCancelUntil,
    this.canRescheduleUntil,
  });

  final String id;
  final String reference;
  final CustomerSummary customer;
  final List<BookingItem> items;
  final Address address;
  final DateTime scheduledStart;
  final DateTime scheduledEnd;
  final BookingStatus status;
  final PaymentStatus paymentStatus;
  final PaymentMethod paymentMethod;
  final PriceBreakdown breakdown;
  final TechnicianSummary? technician;
  final String? instructions;
  final String? startOtp;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final List<BookingTimelineEvent> timeline;
  final String? cancellationReason;
  final Review? review;
  final List<ExtraWorkItem> extraWork;
  final BookingPhotos? photos;
  final String? invoiceUrl;
  final DateTime? canCancelUntil;
  final DateTime? canRescheduleUntil;

  String get title => items.isEmpty
      ? 'Service'
      : items.length == 1
          ? items.first.serviceName
          : '${items.first.serviceName} +${items.length - 1} more';

  bool get hasPendingExtraWork => extraWork.any((ExtraWorkItem e) => !e.approvedByCustomer);

  bool get cancelAllowed =>
      status.canCancel && (canCancelUntil == null || canCancelUntil!.isAfter(DateTime.now().toUtc()));
  bool get rescheduleAllowed =>
      status.canReschedule && (canRescheduleUntil == null || canRescheduleUntil!.isAfter(DateTime.now().toUtc()));

  factory Booking.fromJson(Json json) {
    final Json? tech = asJsonOrNull(json['technician']);
    final Json? review = asJsonOrNull(json['review']);
    final Json? photos = asJsonOrNull(json['photos']);
    return Booking(
      id: asString(json['id']),
      reference: asString(json['reference']),
      customer: CustomerSummary.fromJson(asJson(json['customer'])),
      items: asList<BookingItem>(json['items'], BookingItem.fromJson),
      address: Address.fromJson(asJson(json['address'])),
      scheduledStart: DateTime.tryParse(asString(json['scheduledStart'])) ?? DateTime.now(),
      scheduledEnd: DateTime.tryParse(asString(json['scheduledEnd'])) ?? DateTime.now(),
      status: BookingStatus.fromValue(asStringOrNull(json['status'])),
      paymentStatus: PaymentStatus.fromValue(asStringOrNull(json['paymentStatus'])),
      paymentMethod: PaymentMethod.fromValue(asStringOrNull(json['paymentMethod'])),
      breakdown: PriceBreakdown.fromJson(asJson(json['breakdown'])),
      technician: tech == null ? null : TechnicianSummary.fromJson(tech),
      instructions: asStringOrNull(json['instructions']),
      startOtp: asStringOrNull(json['startOtp']),
      createdAt: DateTime.tryParse(asString(json['createdAt'])),
      updatedAt: DateTime.tryParse(asString(json['updatedAt'])),
      timeline: asList<BookingTimelineEvent>(json['timeline'], BookingTimelineEvent.fromJson),
      cancellationReason: asStringOrNull(json['cancellationReason']),
      review: review == null ? null : Review.fromJson(review),
      extraWork: asList<ExtraWorkItem>(json['extraWork'], ExtraWorkItem.fromJson),
      photos: photos == null ? null : BookingPhotos.fromJson(photos),
      invoiceUrl: asStringOrNull(json['invoiceUrl']),
      canCancelUntil: DateTime.tryParse(asString(json['canCancelUntil'])),
      canRescheduleUntil: DateTime.tryParse(asString(json['canRescheduleUntil'])),
    );
  }

  Json toJson() => <String, dynamic>{
        'id': id,
        'reference': reference,
        'customer': customer.toJson(),
        'items': items.map((BookingItem e) => e.toJson()).toList(),
        'address': address.toJson(),
        'scheduledStart': scheduledStart.toUtc().toIso8601String(),
        'scheduledEnd': scheduledEnd.toUtc().toIso8601String(),
        'status': status.value,
        'paymentStatus': paymentStatus.value,
        'paymentMethod': paymentMethod.value,
        'breakdown': breakdown.toJson(),
        'technician': technician?.toJson(),
        'instructions': instructions,
        'startOtp': startOtp,
        'createdAt': createdAt?.toUtc().toIso8601String(),
        'updatedAt': updatedAt?.toUtc().toIso8601String(),
        'timeline': timeline.map((BookingTimelineEvent e) => e.toJson()).toList(),
        'cancellationReason': cancellationReason,
        'review': review?.toJson(),
        'extraWork': extraWork.map((ExtraWorkItem e) => e.toJson()).toList(),
        'photos': photos?.toJson(),
        'invoiceUrl': invoiceUrl,
        'canCancelUntil': canCancelUntil?.toUtc().toIso8601String(),
        'canRescheduleUntil': canRescheduleUntil?.toUtc().toIso8601String(),
      };

  Booking copyWith({BookingStatus? status, PaymentStatus? paymentStatus, Review? review, List<ExtraWorkItem>? extraWork}) => Booking(
        id: id,
        reference: reference,
        customer: customer,
        items: items,
        address: address,
        scheduledStart: scheduledStart,
        scheduledEnd: scheduledEnd,
        status: status ?? this.status,
        paymentStatus: paymentStatus ?? this.paymentStatus,
        paymentMethod: paymentMethod,
        breakdown: breakdown,
        technician: technician,
        instructions: instructions,
        startOtp: startOtp,
        createdAt: createdAt,
        updatedAt: updatedAt,
        timeline: timeline,
        cancellationReason: cancellationReason,
        review: review ?? this.review,
        extraWork: extraWork ?? this.extraWork,
        photos: photos,
        invoiceUrl: invoiceUrl,
        canCancelUntil: canCancelUntil,
        canRescheduleUntil: canRescheduleUntil,
      );
}

/// Gateway payload returned when a booking/order needs online payment.
class GatewayPayment {
  const GatewayPayment({required this.gatewayOrderId, required this.amount, required this.key});

  final String gatewayOrderId;
  final int amount;
  final String key;

  factory GatewayPayment.fromJson(Json json) => GatewayPayment(
        gatewayOrderId: asString(json['gatewayOrderId']),
        amount: asInt(json['amount']),
        key: asString(json['key']),
      );
}

class CreateBookingResult {
  const CreateBookingResult({required this.booking, this.payment});

  final Booking booking;
  final GatewayPayment? payment;

  factory CreateBookingResult.fromJson(Json json) {
    final Json? p = asJsonOrNull(json['payment']);
    return CreateBookingResult(
      booking: Booking.fromJson(asJson(json['booking'])),
      payment: p == null ? null : GatewayPayment.fromJson(p),
    );
  }
}

class TechnicianLocation {
  const TechnicianLocation({required this.lat, required this.lng, this.etaMinutes, required this.updatedAt});

  final double lat;
  final double lng;
  final int? etaMinutes;
  final DateTime? updatedAt;

  factory TechnicianLocation.fromJson(Json json) => TechnicianLocation(
        lat: asDouble(json['lat']),
        lng: asDouble(json['lng']),
        etaMinutes: asIntOrNull(json['etaMinutes']),
        updatedAt: DateTime.tryParse(asString(json['updatedAt'])),
      );
}
