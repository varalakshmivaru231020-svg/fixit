/// Money helpers. API amounts are integer paise; always render via [formatMoney].
String formatMoney(int paise, {bool compactWhole = true, bool showSign = false}) {
  final bool negative = paise < 0;
  final int abs = paise.abs();
  final int rupees = abs ~/ 100;
  final int fraction = abs % 100;
  final String grouped = groupIndian(rupees);
  final String body = (fraction == 0 && compactWhole) ? grouped : '$grouped.${fraction.toString().padLeft(2, '0')}';
  final String sign = negative ? '-' : (showSign ? '+' : '');
  return '$sign\u20B9$body';
}

/// Indian digit grouping: 1234567 -> 12,34,567.
String groupIndian(int value) {
  final String s = value.toString();
  if (s.length <= 3) return s;
  final String last3 = s.substring(s.length - 3);
  String rest = s.substring(0, s.length - 3);
  final List<String> parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '${parts.join(',')},$last3';
}

/// Parses a user-entered rupee amount ("1,250.50") to paise. Returns null when invalid.
int? parseRupeesToPaise(String input) {
  final String cleaned = input.replaceAll(',', '').replaceAll('\u20B9', '').trim();
  if (cleaned.isEmpty) return null;
  final double? v = double.tryParse(cleaned);
  if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
  return (v * 100).round();
}
