import 'package:intl/intl.dart';

/// Money helpers. API amounts are integer paise; never compute totals client-side.
String formatMoney(int paise, {bool showPaise = false}) {
  final bool negative = paise < 0;
  final int abs = paise.abs();
  final int rupees = abs ~/ 100;
  final int rem = abs % 100;
  final String grouped = _groupIndian(rupees);
  final String minor = (showPaise || rem != 0) ? '.${rem.toString().padLeft(2, '0')}' : '';
  return '${negative ? '-' : ''}\u20B9$grouped$minor';
}

/// Indian digit grouping: 12,34,567.
String _groupIndian(int value) {
  final String s = value.toString();
  if (s.length <= 3) return s;
  final String last3 = s.substring(s.length - 3);
  String rest = s.substring(0, s.length - 3);
  final List<String> parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  parts.insert(0, rest);
  return '${parts.join(',')},$last3';
}

DateTime? parseIsoDate(String? iso) {
  if (iso == null || iso.isEmpty) return null;
  return DateTime.tryParse(iso)?.toLocal();
}

/// "Wed 25 Nov, 12:30 PM"
String formatDateTime(DateTime dt) => DateFormat('EEE d MMM, h:mm a').format(dt.toLocal());

/// "Wed 25 Nov"
String formatDateShort(DateTime dt) => DateFormat('EEE d MMM').format(dt.toLocal());

/// "25 Nov 2025"
String formatDate(DateTime dt) => DateFormat('d MMM yyyy').format(dt.toLocal());

/// "12:30 PM"
String formatTime(DateTime dt) => DateFormat('h:mm a').format(dt.toLocal());

/// "12:30 PM - 1:30 PM"
String formatTimeRange(DateTime start, DateTime end) => '${formatTime(start)} - ${formatTime(end)}';

/// "yyyy-MM-dd" for slot queries.
String toApiDate(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);

String formatRelative(DateTime dt) {
  final Duration diff = DateTime.now().difference(dt.toLocal());
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  if (diff.inDays < 7) return '${diff.inDays} d ago';
  return formatDate(dt);
}

String formatDuration(int minutes) {
  if (minutes < 60) return '$minutes min';
  final int h = minutes ~/ 60;
  final int m = minutes % 60;
  return m == 0 ? '$h hr' : '$h hr $m min';
}

String pluralize(int count, String singular, [String? plural]) =>
    '$count ${count == 1 ? singular : (plural ?? '${singular}s')}';

String maskPhone(String phone) {
  final String digits = phone.replaceAll(RegExp(r'\D'), '');
  if (digits.length < 4) return phone;
  return '${'\u2022' * 6}${digits.substring(digits.length - 4)}';
}
