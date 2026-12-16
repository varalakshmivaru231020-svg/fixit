import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/models.dart';
import '../../core/network/api_client.dart';
import '../../core/providers.dart';

enum AuthStatus { unknown, unauthenticated, authenticated }

class AuthState {
  const AuthState({required this.status, this.technician, this.isNewUser = false, this.profileError});

  final AuthStatus status;
  final Technician? technician;
  final bool isNewUser;
  /// Set when the profile fetch failed after sign-in; the router shows a retry screen.
  final Object? profileError;

  static const AuthState initial = AuthState(status: AuthStatus.unknown);

  bool get isAuthenticated => status == AuthStatus.authenticated;
  bool get isRegistered => technician?.isRegistered ?? false;
  bool get isKycApproved => technician?.isKycApproved ?? false;
  bool get needsKycUpload => technician?.needsKycUpload ?? true;

  AuthState copyWith({AuthStatus? status, Technician? technician, bool? isNewUser, Object? profileError, bool clearTechnician = false, bool clearError = false}) =>
      AuthState(
        status: status ?? this.status,
        technician: clearTechnician ? null : (technician ?? this.technician),
        isNewUser: isNewUser ?? this.isNewUser,
        profileError: clearError ? null : (profileError ?? this.profileError),
      );
}

/// Owns the session and the signed-in technician profile.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() => AuthState.initial;

  ApiClient get _api => ref.read(apiClientProvider);

  /// Called once on app start: restores a persisted session and loads the profile.
  Future<void> init() async {
    if (_api.session == null) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }
    await loadProfile();
  }

  /// Fetches /tech/me. A 404 means the user has a session but has not registered yet.
  Future<void> loadProfile() async {
    try {
      final Technician t = await ref.read(technicianRepositoryProvider).profile();
      state = AuthState(status: AuthStatus.authenticated, technician: t, isNewUser: false);
    } on ApiException catch (e) {
      if (e.isNotFound) {
        state = const AuthState(status: AuthStatus.authenticated, isNewUser: true);
      } else if (e.isUnauthorized) {
        await onSessionLost();
      } else {
        state = AuthState(status: AuthStatus.authenticated, technician: state.technician, isNewUser: state.isNewUser, profileError: e);
      }
    } catch (e) {
      state = AuthState(status: AuthStatus.authenticated, technician: state.technician, isNewUser: state.isNewUser, profileError: e);
    }
  }

  /// After a successful OTP verification.
  Future<void> completeSignIn(OtpVerifyResult result) async {
    await _api.setSession(result.session);
    if (result.isNewUser) {
      state = const AuthState(status: AuthStatus.authenticated, isNewUser: true);
      return;
    }
    await loadProfile();
  }

  /// Replace the cached profile (after register / updateProfile / submitKyc / updateBank).
  void setTechnician(Technician t) {
    state = state.copyWith(status: AuthStatus.authenticated, technician: t, isNewUser: false, clearError: true);
  }

  /// Optimistic online toggle with rollback on failure. Rethrows so the UI can toast.
  Future<void> setOnline(bool online) async {
    final Technician? current = state.technician;
    if (current == null) return;
    state = state.copyWith(technician: current.copyWith(online: online));
    try {
      final bool confirmed = await ref.read(technicianRepositoryProvider).setOnline(online);
      state = state.copyWith(technician: current.copyWith(online: confirmed));
    } catch (e) {
      state = state.copyWith(technician: current);
      rethrow;
    }
  }

  Future<void> logout() async {
    try {
      await ref.read(authRepositoryProvider).logout();
    } catch (_) {
      // Best effort; the local session is cleared regardless.
    }
    await _api.setSession(null);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  /// Invoked by the API client when a refresh fails.
  Future<void> onSessionLost() async {
    await _api.setSession(null);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final NotifierProvider<AuthController, AuthState> authControllerProvider = NotifierProvider<AuthController, AuthState>(AuthController.new);

/// Convenience: the current technician or null.
final Provider<Technician?> currentTechnicianProvider = Provider<Technician?>((Ref ref) => ref.watch(authControllerProvider).technician);
