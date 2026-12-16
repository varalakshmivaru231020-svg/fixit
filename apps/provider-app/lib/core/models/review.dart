import '../utils/json.dart';

class Review {
  const Review({
    required this.id,
    required this.bookingId,
    required this.rating,
    this.comment,
    required this.createdAt,
    required this.customerName,
    this.technicianName,
    this.serviceName,
    this.flagged,
    this.reply,
  });

  final String id;
  final String bookingId;
  final double rating;
  final String? comment;
  final DateTime createdAt;
  final String customerName;
  final String? technicianName;
  final String? serviceName;
  final bool? flagged;
  final String? reply;

  factory Review.fromJson(Json json) => Review(
        id: asString(json['id']),
        bookingId: asString(json['bookingId']),
        rating: asDouble(json['rating']),
        comment: asStringOrNull(json['comment']),
        createdAt: asDate(json['createdAt']),
        customerName: asString(json['customerName']),
        technicianName: asStringOrNull(json['technicianName']),
        serviceName: asStringOrNull(json['serviceName']),
        flagged: json['flagged'] == null ? null : asBool(json['flagged']),
        reply: asStringOrNull(json['reply']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'bookingId': bookingId,
        'rating': rating,
        'comment': comment,
        'createdAt': isoUtc(createdAt),
        'customerName': customerName,
        'technicianName': technicianName,
        'serviceName': serviceName,
        'flagged': flagged,
        'reply': reply,
      };
}
