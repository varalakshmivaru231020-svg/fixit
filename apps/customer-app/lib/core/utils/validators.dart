/// Form validators. Return null when valid, a sentence-case message otherwise.
class Validators {
  Validators._();

  static final RegExp _phone = RegExp(r'^[6-9]\d{9}$');
  static final RegExp _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
  static final RegExp _pincode = RegExp(r'^\d{6}$');

  static String? required(String? v, {String label = 'This field'}) =>
      (v == null || v.trim().isEmpty) ? '$label is required' : null;

  static String? phone(String? v) {
    final String digits = (v ?? '').replaceAll(RegExp(r'\D'), '');
    if (digits.isEmpty) return 'Enter your mobile number';
    if (!_phone.hasMatch(digits)) return 'Enter a valid 10-digit mobile number';
    return null;
  }

  static String? email(String? v, {bool optional = true}) {
    final String s = (v ?? '').trim();
    if (s.isEmpty) return optional ? null : 'Enter your email';
    if (!_email.hasMatch(s)) return 'Enter a valid email address';
    return null;
  }

  static String? name(String? v) {
    final String s = (v ?? '').trim();
    if (s.isEmpty) return 'Enter your name';
    if (s.length < 2) return 'Name is too short';
    return null;
  }

  static String? pincode(String? v) {
    final String s = (v ?? '').trim();
    if (s.isEmpty) return 'Enter the pincode';
    if (!_pincode.hasMatch(s)) return 'Enter a valid 6-digit pincode';
    return null;
  }

  static String? minLength(String? v, int min, {String label = 'This field'}) {
    final String s = (v ?? '').trim();
    if (s.isEmpty) return '$label is required';
    if (s.length < min) return '$label must be at least $min characters';
    return null;
  }

  static String? otp(String? v, {int length = 6}) {
    final String s = (v ?? '').trim();
    if (s.length != length || int.tryParse(s) == null) return 'Enter the $length-digit code';
    return null;
  }
}
