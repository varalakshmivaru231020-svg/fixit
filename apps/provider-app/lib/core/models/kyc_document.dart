import '../utils/json.dart';
import 'enums.dart';

class KycDocument {
  const KycDocument({
    required this.id,
    required this.type,
    required this.fileName,
    required this.uploadedAt,
    required this.status,
    this.note,
  });

  final String id;
  final KycDocumentType type;
  final String fileName;
  final DateTime uploadedAt;
  final KycDocumentStatus status;
  final String? note;

  factory KycDocument.fromJson(Json json) => KycDocument(
        id: asString(json['id']),
        type: KycDocumentType.fromWire(asStringOrNull(json['type'])) ?? KycDocumentType.certificate,
        fileName: asString(json['fileName']),
        uploadedAt: asDate(json['uploadedAt']),
        status: KycDocumentStatus.fromWire(asStringOrNull(json['status'])),
        note: asStringOrNull(json['note']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'type': type.wire,
        'fileName': fileName,
        'uploadedAt': isoUtc(uploadedAt),
        'status': status.wire,
        'note': note,
      };

  KycDocument copyWith({String? id, KycDocumentType? type, String? fileName, DateTime? uploadedAt, KycDocumentStatus? status, String? note}) =>
      KycDocument(
        id: id ?? this.id,
        type: type ?? this.type,
        fileName: fileName ?? this.fileName,
        uploadedAt: uploadedAt ?? this.uploadedAt,
        status: status ?? this.status,
        note: note ?? this.note,
      );
}
