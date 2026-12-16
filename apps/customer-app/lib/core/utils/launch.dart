import 'package:url_launcher/url_launcher.dart';

/// Opens [url] in the browser / a viewer app. Returns false when nothing can handle it.
Future<bool> openExternal(String url) async {
  final Uri? uri = Uri.tryParse(url);
  if (uri == null || !uri.hasScheme) return false;
  try {
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}

/// Opens the dialler with [phone] pre-filled.
Future<bool> dialPhone(String phone) async {
  final String digits = phone.replaceAll(RegExp(r'[^0-9+]'), '');
  if (digits.isEmpty) return false;
  try {
    return await launchUrl(Uri(scheme: 'tel', path: digits));
  } catch (_) {
    return false;
  }
}

/// Opens the mail composer addressed to [email].
Future<bool> composeEmail(String email, {String? subject}) async {
  try {
    return await launchUrl(
      Uri(scheme: 'mailto', path: email, queryParameters: subject == null ? null : <String, String>{'subject': subject}),
    );
  } catch (_) {
    return false;
  }
}
