import 'package:shared_preferences/shared_preferences.dart';

/// Non-sensitive local preferences.
class AppPrefs {
  AppPrefs(this._prefs);

  final SharedPreferences _prefs;

  static const String _onboardingDone = 'fixit.onboardingDone';
  static const String _areaName = 'fixit.areaName';
  static const String _areaId = 'fixit.areaId';
  static const String _recentSearches = 'fixit.recentSearches';

  static Future<AppPrefs> load() async => AppPrefs(await SharedPreferences.getInstance());

  bool get onboardingDone => _prefs.getBool(_onboardingDone) ?? false;
  Future<void> setOnboardingDone() => _prefs.setBool(_onboardingDone, true);

  String? get areaName => _prefs.getString(_areaName);
  String? get areaId => _prefs.getString(_areaId);
  Future<void> setArea({required String id, required String name}) async {
    await _prefs.setString(_areaId, id);
    await _prefs.setString(_areaName, name);
  }

  List<String> get recentSearches => _prefs.getStringList(_recentSearches) ?? <String>[];
  Future<void> addRecentSearch(String q) async {
    final List<String> list = <String>[q, ...recentSearches.where((String e) => e != q)].take(8).toList();
    await _prefs.setStringList(_recentSearches, list);
  }

  Future<void> clearRecentSearches() => _prefs.remove(_recentSearches);
}
