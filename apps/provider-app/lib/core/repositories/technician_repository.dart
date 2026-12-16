import 'package:dio/dio.dart';

import '../models/models.dart';
import '../network/api_client.dart';
import '../utils/json.dart';

/// Input for technician.register.
class RegistrationInput {
  const RegistrationInput({
    required this.name,
    this.email,
    required this.experienceYears,
    required this.skills,
    required this.categoryIds,
    required this.serviceAreaIds,
    required this.address,
    this.emergencyContactName,
    this.emergencyContactPhone,
  });

  final String name;
  final String? email;
  final int experienceYears;
  final List<String> skills;
  final List<String> categoryIds;
  final List<String> serviceAreaIds;
  final Address address;
  final String? emergencyContactName;
  final String? emergencyContactPhone;

  Json toJson() => <String, dynamic>{
        'name': name,
        if (email != null && email!.isNotEmpty) 'email': email,
        'experienceYears': experienceYears,
        'skills': skills,
        'categoryIds': categoryIds,
        'serviceAreaIds': serviceAreaIds,
        'address': address.toRegistrationJson(),
        if (emergencyContactName != null && emergencyContactName!.isNotEmpty && emergencyContactPhone != null && emergencyContactPhone!.isNotEmpty)
          'emergencyContact': <String, dynamic>{'name': emergencyContactName, 'phone': emergencyContactPhone},
      };
}

class ListQuery {
  const ListQuery({this.page = 1, this.pageSize = 20, this.sort, this.q});
  final int page;
  final int pageSize;
  final String? sort;
  final String? q;

  Map<String, dynamic> toQuery([Map<String, dynamic>? extra]) => <String, dynamic>{
        'page': page,
        'pageSize': pageSize,
        'sort': sort,
        'q': q,
        ...?extra,
      };
}

/// Maps 1:1 to endpoints.ts `technician.*`.
class TechnicianRepository {
  const TechnicianRepository(this._api);
  final ApiClient _api;

  Future<Technician> profile() async => Technician.fromJson(asMap(await _api.get('/tech/me')));

  Future<Technician> register(RegistrationInput input) async =>
      Technician.fromJson(asMap(await _api.post('/tech/me/register', body: input.toJson())));

  Future<Technician> updateProfile({String? name, String? email, List<String>? skills, List<String>? categoryIds, List<String>? serviceAreaIds}) async {
    final Json body = <String, dynamic>{
      if (name != null) 'name': name,
      if (email != null) 'email': email,
      if (skills != null) 'skills': skills,
      if (categoryIds != null) 'categoryIds': categoryIds,
      if (serviceAreaIds != null) 'serviceAreaIds': serviceAreaIds,
    };
    return Technician.fromJson(asMap(await _api.patch('/tech/me', body: body)));
  }

  Future<KycDocument> uploadKyc(KycDocumentType type, String filePath, String fileName, {void Function(int, int)? onProgress}) async {
    final FormData form = FormData.fromMap(<String, dynamic>{
      'type': type.wire,
      'file': await MultipartFile.fromFile(filePath, filename: fileName),
    });
    return KycDocument.fromJson(asMap(await _api.upload('/tech/me/kyc', form, onProgress: onProgress)));
  }

  Future<Technician> submitKyc() async => Technician.fromJson(asMap(await _api.post('/tech/me/kyc/submit')));

  Future<BankDetails?> updateBank({required String accountHolder, required String accountNumber, required String ifsc}) async {
    final dynamic res = await _api.put('/tech/me/bank', body: <String, dynamic>{
      'accountHolder': accountHolder,
      'accountNumber': accountNumber,
      'ifsc': ifsc,
    });
    return res is Map ? BankDetails.fromJson(asMap(res)) : null;
  }

  Future<bool> setOnline(bool online) async {
    final dynamic res = await _api.post('/tech/me/availability', body: <String, dynamic>{'online': online});
    return asBool(asMap(res)['online'], online);
  }

  Future<DashboardData> dashboard() async => DashboardData.fromJson(asMap(await _api.get('/tech/me/dashboard')));

  Future<List<JobRequest>> requests() async => asListOf<JobRequest>(await _api.get('/tech/me/requests'), JobRequest.fromJson);

  /// Returns the accepted Booking, or null when declined.
  Future<Booking?> respondRequest(String id, {required bool accept, String? reason}) async {
    final dynamic res = await _api.post(
      '/tech/me/requests/$id/respond',
      body: <String, dynamic>{'accept': accept, if (reason != null && reason.isNotEmpty) 'reason': reason},
      idempotent: true,
    );
    return res is Map ? Booking.fromJson(asMap(res)) : null;
  }

  Future<Paginated<Booking>> jobs({JobsTab? tab, ListQuery query = const ListQuery()}) async {
    final dynamic res = await _api.get('/tech/me/jobs', query: query.toQuery(<String, dynamic>{'status': tab?.wire ?? 'all'}));
    return Paginated<Booking>.fromJson(asMap(res), Booking.fromJson);
  }

  Future<JobDetail> job(String id) async => JobDetail.fromJson(asMap(await _api.get('/tech/me/jobs/$id')));

  /// Status machine: ON_THE_WAY -> ARRIVED -> (otp) IN_PROGRESS -> COMPLETED.
  Future<Booking> updateStatus(String id, BookingStatus status, {double? lat, double? lng}) async {
    assert(status == BookingStatus.onTheWay || status == BookingStatus.arrived || status == BookingStatus.completed);
    final dynamic res = await _api.post(
      '/tech/me/jobs/$id/status',
      body: <String, dynamic>{'status': status.wire, if (lat != null) 'lat': lat, if (lng != null) 'lng': lng},
      idempotent: true,
    );
    return Booking.fromJson(asMap(res));
  }

  Future<Booking> verifyStartOtp(String id, String otp) async =>
      Booking.fromJson(asMap(await _api.post('/tech/me/jobs/$id/start', body: <String, dynamic>{'otp': otp})));

  Future<List<ChecklistItem>> checklist(String id, List<ChecklistItem> items) async {
    final dynamic res = await _api.put('/tech/me/jobs/$id/checklist', body: <String, dynamic>{
      'items': items.map((ChecklistItem c) => <String, dynamic>{'id': c.id, 'done': c.done}).toList(),
    });
    return asListOf<ChecklistItem>(res, ChecklistItem.fromJson);
  }

  Future<String> uploadPhoto(String id, String phase, String filePath, String fileName, {void Function(int, int)? onProgress}) async {
    final FormData form = FormData.fromMap(<String, dynamic>{
      'phase': phase,
      'file': await MultipartFile.fromFile(filePath, filename: fileName),
    });
    return asString(asMap(await _api.upload('/tech/me/jobs/$id/photos', form, onProgress: onProgress))['url']);
  }

  Future<Booking> addExtraWork(String id, List<ExtraWorkItem> items) async {
    final dynamic res = await _api.post('/tech/me/jobs/$id/extra-work', body: <String, dynamic>{
      'items': items.map((ExtraWorkItem e) => <String, dynamic>{'label': e.label, 'amount': e.amount}).toList(),
    });
    return Booking.fromJson(asMap(res));
  }

  Future<Booking> collectPayment(String id, CollectionMethod method, {String? reference}) async {
    final dynamic res = await _api.post(
      '/tech/me/jobs/$id/collect-payment',
      body: <String, dynamic>{'method': method.wire, if (reference != null && reference.isNotEmpty) 'reference': reference},
      idempotent: true,
    );
    return Booking.fromJson(asMap(res));
  }

  Future<void> reportIssue(String id, String reason, String description) =>
      _api.post('/tech/me/jobs/$id/issues', body: <String, dynamic>{'reason': reason, 'description': description});

  Future<EarningsReport> earnings(EarningsRange range) async =>
      EarningsReport.fromJson(asMap(await _api.get('/tech/me/earnings', query: <String, dynamic>{'range': range.wire})));

  Future<Paginated<LedgerEntry>> ledger([ListQuery query = const ListQuery()]) async =>
      Paginated<LedgerEntry>.fromJson(asMap(await _api.get('/tech/me/ledger', query: query.toQuery())), LedgerEntry.fromJson);

  Future<Paginated<Payout>> payouts([ListQuery query = const ListQuery()]) async =>
      Paginated<Payout>.fromJson(asMap(await _api.get('/tech/me/payouts', query: query.toQuery())), Payout.fromJson);

  Future<Payout> requestPayout(int amountPaise) async =>
      Payout.fromJson(asMap(await _api.post('/tech/me/payouts', body: <String, dynamic>{'amount': amountPaise}, idempotent: true)));

  /// [month] is "yyyy-MM".
  Future<String> statement(String month) async =>
      asString(asMap(await _api.get('/tech/me/earnings/statement', query: <String, dynamic>{'month': month}))['url']);

  Future<Paginated<Review>> reviews([ListQuery query = const ListQuery()]) async =>
      Paginated<Review>.fromJson(asMap(await _api.get('/tech/me/reviews', query: query.toQuery())), Review.fromJson);

  Future<void> updateLocation(double lat, double lng) => _api.post('/tech/me/location', body: <String, dynamic>{'lat': lat, 'lng': lng});

  Future<Paginated<AppNotification>> notifications([ListQuery query = const ListQuery()]) async =>
      Paginated<AppNotification>.fromJson(asMap(await _api.get('/tech/me/notifications', query: query.toQuery())), AppNotification.fromJson);
}
