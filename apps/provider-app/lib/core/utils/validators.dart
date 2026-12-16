/// Form validators. Return an error message or null when valid.
class FxValidators {
  FxValidators._();

  static final RegExp _phone = RegExp(r'^[6-9]\d{9}$');
  static final RegExp _ifsc = RegExp(r'^[A-Z]{4}0[A-Z0-9]{6}$');
  static final RegExp _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
  static final RegExp _pincode = RegExp(r'^[1-9]\d{5}$');
  static final RegExp _account = RegExp(r'^\d{9,18}$');

  static String? required(String? v, {String label = 'This field'}) {
    if (v == null || v.trim().isEmpty) return '$label is required';
    return null;
  }

  static String? name(String? v) {
    final String? r = required(v, label: 'Name');
    if (r != null) return r;
    if (v!.trim().length < 2) return 'Enter your full name';
    return null;
  }

  static String? phone(String? v) {
    final String s = (v ?? '').replaceAll(RegExp(r'\s|-'), '');
    if (s.isEmpty) return 'Mobile number is required';
    if (!_phone.hasMatch(s)) return 'Enter a valid 10-digit mobile number';
    return null;
  }

  static String? optionalEmail(String? v) {
    if (v == null || v.trim().isEmpty) return null;
    if (!_email.hasMatch(v.trim())) return 'Enter a valid email address';
    return null;
  }

  static String? pincode(String? v) {
    if (v == null || v.trim().isEmpty) return 'Pincode is required';
    if (!_pincode.hasMatch(v.trim())) return 'Enter a valid 6-digit pincode';
    return null;
  }

  static String? ifsc(String? v) {
    if (v == null || v.trim().isEmpty) return 'IFSC code is required';
    if (!_ifsc.hasMatch(v.trim().toUpperCase())) return 'Enter a valid IFSC (e.g. HDFC0001234)';
    return null;
  }

  static String? accountNumber(String? v) {
    if (v == null || v.trim().isEmpty) return 'Account number is required';
    if (!_account.hasMatch(v.trim())) return 'Account number must be 9 to 18 digits';
    return null;
  }

  static String? confirmAccount(String? v, String original) {
    if (v == null || v.trim().isEmpty) return 'Re-enter the account number';
    if (v.trim() != original.trim()) return 'Account numbers do not match';
    return null;
  }

  static String? experience(String? v) {
    if (v == null || v.trim().isEmpty) return 'Years of experience is required';
    final int? n = int.tryParse(v.trim());
    if (n == null || n < 0 || n > 60) return 'Enter a number between 0 and 60';
    return null;
  }

  static String? otp(String? v, {int length = 6}) {
    if (v == null || v.length != length) return 'Enter the $length-digit code';
    if (!RegExp(r'^\d+$').hasMatch(v)) return 'The code contains digits only';
    return null;
  }

  static String? minLength(String? v, int min, {String label = 'This field'}) {
    if (v == null || v.trim().length < min) return '$label must be at least $min characters';
    return null;
  }
}

/// Withdraw validation shared by the sheet and tests. Returns an error or null.
String? validateWithdraw({required int? amountPaise, required int availablePaise, required int minimumPaise}) {
  if (amountPaise == null) return 'Enter an amount';
  if (amountPaise <= 0) return 'Enter an amount greater than zero';
  if (amountPaise < minimumPaise) return 'Minimum withdrawal is \u20B9${(minimumPaise / 100).toStringAsFixed(0)}';
  if (amountPaise > availablePaise) return 'You can withdraw up to \u20B9${(availablePaise / 100).toStringAsFixed(0)}';
  return null;
}
