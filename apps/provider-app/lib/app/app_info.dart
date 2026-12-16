/// Build-time configuration. Override with --dart-define.
class AppInfo {
  AppInfo._();

  static const String name = 'FixiT Partner';
  static const String version = '0.1.0';
  static const int buildNumber = 1;

  /// REST base URL including /api/v1.
  static const String apiBaseUrl = String.fromEnvironment('FIXIT_API_BASE_URL', defaultValue: 'https://api.fixit.in/api/v1');
  static const String supportPhone = String.fromEnvironment('FIXIT_SUPPORT_PHONE', defaultValue: '+918000000000');
  static const String supportEmail = String.fromEnvironment('FIXIT_SUPPORT_EMAIL', defaultValue: 'partners@fixit.in');
  static const String termsUrl = 'https://fixit.in/partner-terms';
  static const String privacyUrl = 'https://fixit.in/privacy';

  /// Kept client-side only as a UI floor; the server remains the authority on min payout.
  static const int defaultMinPayoutPaise = 50000;
  /// Shown on the KYC upload screen; the server validates too.
  static const int maxKycFileBytes = 5 * 1024 * 1024;
  static const int maxPhotoBytes = 8 * 1024 * 1024;
  static const Duration locationInterval = Duration(seconds: 30);
}
