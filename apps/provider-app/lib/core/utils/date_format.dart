import 'package:intl/intl.dart';

/// Date helpers. API timestamps are ISO-8601 UTC; we display in local time.
class FxDates {
  FxDates._();

  static final DateFormat _time = DateFormat('h:mm a');
  static final DateFormat _dayMonth = DateFormat('d MMM');
  static final DateFormat _dayMonthYear = DateFormat('d MMM yyyy');
  static final DateFormat _weekday = DateFormat('EEE');
  static final DateFormat _full = DateFormat('EEE, d MMM yyyy · h:mm a');
  static final DateFormat _month = DateFormat('yyyy-MM');

  static String time(DateTime d) => _time.format(d.toLocal());
  static String dayMonth(DateTime d) => _dayMonth.format(d.toLocal());
  static String dayMonthYear(DateTime d) => _dayMonthYear.format(d.toLocal());
  static String weekdayShort(DateTime d) => _weekday.format(d.toLocal());
  static String full(DateTime d) => _full.format(d.toLocal());
  static String monthKey(DateTime d) => _month.format(d.toLocal());

  /// "10:00 AM – 11:30 AM"
  static String range(DateTime start, DateTime end) => '${time(start)} \u2013 ${time(end)}';

  /// "1h 30m" / "45m"
  static String duration(Duration d) {
    final int h = d.inHours;
    final int m = d.inMinutes % 60;
    if (h == 0) return '${m}m';
    if (m == 0) return '${h}h';
    return '${h}h ${m}m';
  }

  /// "23–29 November"
  static String weekRange(DateTime start, DateTime end) {
    final DateTime s = start.toLocal();
    final DateTime e = end.toLocal();
    if (s.month == e.month) return '${s.day}\u2013${e.day} ${DateFormat('MMMM').format(e)}';
    return '${DateFormat('d MMM').format(s)} \u2013 ${DateFormat('d MMM').format(e)}';
  }

  static bool isSameDay(DateTime a, DateTime b) {
    final DateTime x = a.toLocal();
    final DateTime y = b.toLocal();
    return x.year == y.year && x.month == y.month && x.day == y.day;
  }

  static String relative(DateTime d, {DateTime? now}) {
    final DateTime n = now ?? DateTime.now();
    final Duration diff = n.difference(d);
    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    return dayMonth(d);
  }
}
