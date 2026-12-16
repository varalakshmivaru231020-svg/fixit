import '../utils/json.dart';
import 'enums.dart';
import 'kyc_document.dart';

class BankDetails {
  const BankDetails({required this.accountHolder, required this.accountNumberMasked, required this.ifsc, required this.verified});

  final String accountHolder;
  final String accountNumberMasked;
  final String ifsc;
  final bool verified;

  factory BankDetails.fromJson(Json json) => BankDetails(
        accountHolder: asString(json['accountHolder']),
        accountNumberMasked: asString(json['accountNumberMasked']),
        ifsc: asString(json['ifsc']),
        verified: asBool(json['verified']),
      );

  Json toJson() => <String, dynamic>{
        'accountHolder': accountHolder,
        'accountNumberMasked': accountNumberMasked,
        'ifsc': ifsc,
        'verified': verified,
      };
}

class Technician {
  const Technician({
    required this.id,
    required this.name,
    required this.phone,
    this.email,
    this.avatarUrl,
    required this.kycStatus,
    required this.online,
    required this.active,
    required this.skills,
    required this.categoryIds,
    required this.serviceAreaIds,
    required this.rating,
    required this.ratingCount,
    required this.jobsCompleted,
    required this.jobsThisMonth,
    required this.experienceYears,
    required this.joinedAt,
    this.lastActiveAt,
    required this.currentLoad,
    this.bank,
    required this.kycDocuments,
    this.rejectionReason,
  });

  final String id;
  final String name;
  final String phone;
  final String? email;
  final String? avatarUrl;
  final KycStatus kycStatus;
  final bool online;
  final bool active;
  final List<String> skills;
  final List<String> categoryIds;
  final List<String> serviceAreaIds;
  final double rating;
  final int ratingCount;
  final int jobsCompleted;
  final int jobsThisMonth;
  final int experienceYears;
  final DateTime joinedAt;
  final DateTime? lastActiveAt;
  final int currentLoad;
  final BankDetails? bank;
  final List<KycDocument> kycDocuments;
  final String? rejectionReason;

  /// Registration is complete once the profile carries a name and at least one category and area.
  bool get isRegistered => name.trim().isNotEmpty && categoryIds.isNotEmpty && serviceAreaIds.isNotEmpty;

  bool get isKycApproved => kycStatus == KycStatus.approved;

  /// True when no document has been uploaded yet, or the profile was rejected and needs re-upload.
  bool get needsKycUpload => kycDocuments.isEmpty || kycStatus == KycStatus.rejected || kycStatus == KycStatus.unknown;

  String get initials => initialsOf(name);

  String get firstName {
    final List<String> parts = name.trim().split(RegExp(r'\s+'));
    return parts.isEmpty ? '' : parts.first;
  }

  factory Technician.fromJson(Json json) => Technician(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asString(json['phone']),
        email: asStringOrNull(json['email']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
        kycStatus: KycStatus.fromWire(asStringOrNull(json['kycStatus'])),
        online: asBool(json['online']),
        active: asBool(json['active'], true),
        skills: asStringList(json['skills']),
        categoryIds: asStringList(json['categoryIds']),
        serviceAreaIds: asStringList(json['serviceAreaIds']),
        rating: asDouble(json['rating']),
        ratingCount: asInt(json['ratingCount']),
        jobsCompleted: asInt(json['jobsCompleted']),
        jobsThisMonth: asInt(json['jobsThisMonth']),
        experienceYears: asInt(json['experienceYears']),
        joinedAt: asDate(json['joinedAt']),
        lastActiveAt: asDateOrNull(json['lastActiveAt']),
        currentLoad: asInt(json['currentLoad']),
        bank: json['bank'] is Map ? BankDetails.fromJson(asMap(json['bank'])) : null,
        kycDocuments: asListOf<KycDocument>(json['kycDocuments'], KycDocument.fromJson),
        rejectionReason: asStringOrNull(json['rejectionReason']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'name': name,
        'phone': phone,
        'email': email,
        'avatarUrl': avatarUrl,
        'kycStatus': kycStatus.wire,
        'online': online,
        'active': active,
        'skills': skills,
        'categoryIds': categoryIds,
        'serviceAreaIds': serviceAreaIds,
        'rating': rating,
        'ratingCount': ratingCount,
        'jobsCompleted': jobsCompleted,
        'jobsThisMonth': jobsThisMonth,
        'experienceYears': experienceYears,
        'joinedAt': isoUtc(joinedAt),
        'lastActiveAt': lastActiveAt == null ? null : isoUtc(lastActiveAt!),
        'currentLoad': currentLoad,
        'bank': bank?.toJson(),
        'kycDocuments': kycDocuments.map((KycDocument d) => d.toJson()).toList(),
        'rejectionReason': rejectionReason,
      };

  Technician copyWith({
    String? name,
    String? email,
    String? avatarUrl,
    KycStatus? kycStatus,
    bool? online,
    bool? active,
    List<String>? skills,
    List<String>? categoryIds,
    List<String>? serviceAreaIds,
    double? rating,
    int? ratingCount,
    int? jobsCompleted,
    int? jobsThisMonth,
    int? experienceYears,
    DateTime? lastActiveAt,
    int? currentLoad,
    BankDetails? bank,
    List<KycDocument>? kycDocuments,
    String? rejectionReason,
  }) =>
      Technician(
        id: id,
        name: name ?? this.name,
        phone: phone,
        email: email ?? this.email,
        avatarUrl: avatarUrl ?? this.avatarUrl,
        kycStatus: kycStatus ?? this.kycStatus,
        online: online ?? this.online,
        active: active ?? this.active,
        skills: skills ?? this.skills,
        categoryIds: categoryIds ?? this.categoryIds,
        serviceAreaIds: serviceAreaIds ?? this.serviceAreaIds,
        rating: rating ?? this.rating,
        ratingCount: ratingCount ?? this.ratingCount,
        jobsCompleted: jobsCompleted ?? this.jobsCompleted,
        jobsThisMonth: jobsThisMonth ?? this.jobsThisMonth,
        experienceYears: experienceYears ?? this.experienceYears,
        joinedAt: joinedAt,
        lastActiveAt: lastActiveAt ?? this.lastActiveAt,
        currentLoad: currentLoad ?? this.currentLoad,
        bank: bank ?? this.bank,
        kycDocuments: kycDocuments ?? this.kycDocuments,
        rejectionReason: rejectionReason ?? this.rejectionReason,
      );
}

/// Lightweight reference used inside Booking / Payout (Pick<Technician, ...>).
class TechnicianRef {
  const TechnicianRef({required this.id, required this.name, this.phone, this.avatarUrl, this.rating});
  final String id;
  final String name;
  final String? phone;
  final String? avatarUrl;
  final double? rating;

  factory TechnicianRef.fromJson(Json json) => TechnicianRef(
        id: asString(json['id']),
        name: asString(json['name']),
        phone: asStringOrNull(json['phone']),
        avatarUrl: asStringOrNull(json['avatarUrl']),
        rating: asDoubleOrNull(json['rating']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'name': name, 'phone': phone, 'avatarUrl': avatarUrl, 'rating': rating};
}

/// "Ravi Kumar" -> "RK". Shared by technician and customer avatars.
String initialsOf(String name) {
  final List<String> parts = name.trim().split(RegExp(r'\s+')).where((String p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
  return (parts.first.substring(0, 1) + parts.last.substring(0, 1)).toUpperCase();
}
