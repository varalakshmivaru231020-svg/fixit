import 'enums.dart';
import 'json.dart';

class AppNotification {
  const AppNotification({required this.id, required this.title, required this.body, required this.type, required this.read, required this.createdAt, this.link});

  final String id;
  final String title;
  final String body;
  final NotificationType type;
  final bool read;
  final DateTime? createdAt;
  final String? link;

  factory AppNotification.fromJson(Json json) => AppNotification(
        id: asString(json['id']),
        title: asString(json['title']),
        body: asString(json['body']),
        type: NotificationType.fromValue(asStringOrNull(json['type'])),
        read: asBool(json['read']),
        createdAt: DateTime.tryParse(asString(json['createdAt'])),
        link: asStringOrNull(json['link']),
      );

  AppNotification copyWith({bool? read}) =>
      AppNotification(id: id, title: title, body: body, type: type, read: read ?? this.read, createdAt: createdAt, link: link);
}
