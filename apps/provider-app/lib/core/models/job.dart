import '../utils/json.dart';
import 'booking.dart';

class JobRequest {
  const JobRequest({required this.id, required this.booking, required this.expiresAt, required this.expectedEarnings, this.distanceKm});

  final String id;
  final Booking booking;
  final DateTime expiresAt;
  final int expectedEarnings;
  final double? distanceKm;

  bool isExpired([DateTime? now]) => (now ?? DateTime.now()).toUtc().isAfter(expiresAt.toUtc());

  factory JobRequest.fromJson(Json json) => JobRequest(
        id: asString(json['id']),
        booking: Booking.fromJson(asMap(json['booking'])),
        expiresAt: asDate(json['expiresAt']),
        expectedEarnings: asInt(json['expectedEarnings']),
        distanceKm: asDoubleOrNull(json['distanceKm']),
      );

  Json toJson() => <String, dynamic>{
        'id': id,
        'booking': booking.toJson(),
        'expiresAt': isoUtc(expiresAt),
        'expectedEarnings': expectedEarnings,
        'distanceKm': distanceKm,
      };
}

class ChecklistItem {
  const ChecklistItem({required this.id, required this.label, required this.required, required this.done});

  final String id;
  final String label;
  final bool required;
  final bool done;

  factory ChecklistItem.fromJson(Json json) => ChecklistItem(
        id: asString(json['id']),
        label: asString(json['label']),
        required: asBool(json['required'], true),
        done: asBool(json['done']),
      );

  Json toJson() => <String, dynamic>{'id': id, 'label': label, 'required': required, 'done': done};

  ChecklistItem copyWith({bool? done}) => ChecklistItem(id: id, label: label, required: required, done: done ?? this.done);
}

/// Response of technician.job(id): Booking & { checklist: ChecklistItem[] }.
class JobDetail {
  const JobDetail({required this.booking, required this.checklist});

  final Booking booking;
  final List<ChecklistItem> checklist;

  bool get requiredChecklistDone => checklist.where((ChecklistItem c) => c.required).every((ChecklistItem c) => c.done);

  factory JobDetail.fromJson(Json json) => JobDetail(
        booking: Booking.fromJson(json),
        checklist: asListOf<ChecklistItem>(json['checklist'], ChecklistItem.fromJson),
      );

  JobDetail copyWith({Booking? booking, List<ChecklistItem>? checklist}) =>
      JobDetail(booking: booking ?? this.booking, checklist: checklist ?? this.checklist);
}

class EarningsSummary {
  const EarningsSummary({
    required this.today,
    required this.week,
    required this.month,
    required this.pending,
    required this.available,
    required this.commissionDeducted,
    required this.incentives,
    required this.jobsCompleted,
  });

  final int today;
  final int week;
  final int month;
  final int pending;
  final int available;
  final int commissionDeducted;
  final int incentives;
  final int jobsCompleted;

  factory EarningsSummary.fromJson(Json json) => EarningsSummary(
        today: asInt(json['today']),
        week: asInt(json['week']),
        month: asInt(json['month']),
        pending: asInt(json['pending']),
        available: asInt(json['available']),
        commissionDeducted: asInt(json['commissionDeducted']),
        incentives: asInt(json['incentives']),
        jobsCompleted: asInt(json['jobsCompleted']),
      );

  Json toJson() => <String, dynamic>{
        'today': today,
        'week': week,
        'month': month,
        'pending': pending,
        'available': available,
        'commissionDeducted': commissionDeducted,
        'incentives': incentives,
        'jobsCompleted': jobsCompleted,
      };

  static const EarningsSummary zero =
      EarningsSummary(today: 0, week: 0, month: 0, pending: 0, available: 0, commissionDeducted: 0, incentives: 0, jobsCompleted: 0);
}

/// Response of technician.dashboard().
class DashboardData {
  const DashboardData({
    required this.earnings,
    required this.jobsToday,
    required this.newRequests,
    required this.rating,
    required this.completed,
    required this.pending,
    required this.upcoming,
  });

  final EarningsSummary earnings;
  final List<Booking> jobsToday;
  final List<JobRequest> newRequests;
  final double rating;
  final int completed;
  final int pending;
  final int upcoming;

  factory DashboardData.fromJson(Json json) => DashboardData(
        earnings: EarningsSummary.fromJson(asMap(json['earnings'])),
        jobsToday: asListOf<Booking>(json['jobsToday'], Booking.fromJson),
        newRequests: asListOf<JobRequest>(json['newRequests'], JobRequest.fromJson),
        rating: asDouble(json['rating']),
        completed: asInt(json['completed']),
        pending: asInt(json['pending']),
        upcoming: asInt(json['upcoming']),
      );

  DashboardData copyWith({List<JobRequest>? newRequests, List<Booking>? jobsToday}) => DashboardData(
        earnings: earnings,
        jobsToday: jobsToday ?? this.jobsToday,
        newRequests: newRequests ?? this.newRequests,
        rating: rating,
        completed: completed,
        pending: pending,
        upcoming: upcoming,
      );
}
