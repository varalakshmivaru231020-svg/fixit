import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/models.dart';
import '../network/api_client.dart';
import '../repositories/auth_repository.dart';
import 'app_providers.dart';

enum AuthStatus { unknown, signedOut, needsProfile, signedIn }

@immutable
class AuthState {
  const AuthState({required this.status, this.customer});

  final AuthStatus status;
  final Customer? customer;

  bool get isSignedIn => status == AuthStatus.signedIn || status == AuthStatus.needsProfile;

  AuthState copyWith({AuthStatus? status, Customer? customer, bool clearCustomer = false}) =>
      AuthState(status: status ?? this.status, customer: clearCustomer ? null : (customer ?? this.customer));
}

/// Owns the session lifecycle. The router listens to this to redirect.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    ref.read(apiClientProvider).onUnauthorized = _onUnauthorized;
    return const AuthState(status: AuthStatus.unknown);
  }

  AuthRepository get _auth => ref.read(authRepositoryProvider);

  /// Called once at startup: restores the session and loads the profile.
  Future<void> restore() async {
    final Session? s = await _auth.storedSession();
    if (s == null) {
      state = const AuthState(status: AuthStatus.signedOut);
      return;
    }
    try {
      final Customer me = await _auth.me();
      state = AuthState(status: me.hasProfile ? AuthStatus.signedIn : AuthStatus.needsProfile, customer: me);
    } on ApiException catch (e) {
      if (e.isUnauthorized || e.isForbidden) {
        await _auth.logout();
        state = const AuthState(status: AuthStatus.signedOut);
      } else {
        // Offline: keep the user signed in with an unknown profile; screens fetch later.
        state = const AuthState(status: AuthStatus.signedIn);
      }
    }
  }

  Future<OtpRequest> requestOtp(String phone) => _auth.requestOtp(phone);

  Future<void> verifyOtp(String requestId, String otp) async {
    final OtpVerifyResult result = await _auth.verifyOtp(requestId, otp);
    Customer? me;
    try {
      me = await _auth.me();
    } on ApiException {
      me = null;
    }
    final bool needsProfile = result.isNewUser || me == null || !me.hasProfile;
    state = AuthState(status: needsProfile ? AuthStatus.needsProfile : AuthStatus.signedIn, customer: me);
  }

  Future<void> completeProfile({required String name, String? email}) async {
    final Customer me = await ref.read(customerRepositoryProvider).updateProfile(name: name, email: email);
    state = AuthState(status: AuthStatus.signedIn, customer: me);
  }

  void updateCustomer(Customer customer) {
    state = state.copyWith(customer: customer);
  }

  Future<void> refreshProfile() async {
    try {
      final Customer me = await ref.read(customerRepositoryProvider).profile();
      state = state.copyWith(customer: me);
    } on ApiException {
      // keep stale profile
    }
  }

  Future<void> signOut() async {
    await _auth.logout();
    state = const AuthState(status: AuthStatus.signedOut);
  }

  Future<void> _onUnauthorized() async {
    if (state.status != AuthStatus.signedOut) {
      state = const AuthState(status: AuthStatus.signedOut);
    }
  }
}

final NotifierProvider<AuthController, AuthState> authControllerProvider =
    NotifierProvider<AuthController, AuthState>(AuthController.new);

/// Convenience: current customer or null.
final Provider<Customer?> currentCustomerProvider =
    Provider<Customer?>((Ref ref) => ref.watch(authControllerProvider).customer);
