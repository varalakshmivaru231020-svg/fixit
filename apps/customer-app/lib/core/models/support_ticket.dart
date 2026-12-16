import 'customer.dart';
import 'enums.dart';
import 'json.dart';

class TicketMessage {
  const TicketMessage({required this.id, required this.from, required this.body, required this.at});

  final String id;
  final String from; // CUSTOMER | AGENT
  final String body;
  final DateTime? at;

  bool get fromCustomer => from == 'CUSTOMER';

  factory TicketMessage.fromJson(Json json) => TicketMessage(
        id: asString(json['id']),
        from: asString(json['from'], 'AGENT'),
        body: asString(json['body']),
        at: DateTime.tryParse(asString(json['at'])),
      );
}

class SupportTicket {
  const SupportTicket({
    required this.id,
    required this.subject,
    this.bookingId,
    this.orderId,
    required this.status,
    required this.priority,
    required this.customer,
    required this.createdAt,
    required this.updatedAt,
    required this.messages,
  });

  final String id;
  final String subject;
  final String? bookingId;
  final String? orderId;
  final TicketStatus status;
  final TicketPriority priority;
  final CustomerSummary customer;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final List<TicketMessage> messages;

  factory SupportTicket.fromJson(Json json) => SupportTicket(
        id: asString(json['id']),
        subject: asString(json['subject']),
        bookingId: asStringOrNull(json['bookingId']),
        orderId: asStringOrNull(json['orderId']),
        status: TicketStatus.fromValue(asStringOrNull(json['status'])),
        priority: TicketPriority.fromValue(asStringOrNull(json['priority'])),
        customer: CustomerSummary.fromJson(asJson(json['customer'])),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        updatedAt: DateTime.tryParse(asString(json['updatedAt'])),
        messages: asList<TicketMessage>(json['messages'], TicketMessage.fromJson),
      );
}
