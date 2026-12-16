import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'fx_skeleton.dart';
import 'fx_states.dart';

/// Renders an [AsyncValue] through the four screen states.
/// Keeps showing stale data while refreshing; shows the skeleton only on first load.
class FxAsyncView<T> extends StatelessWidget {
  const FxAsyncView({
    super.key,
    required this.value,
    required this.data,
    required this.onRetry,
    this.skeleton,
    this.isEmpty,
    this.empty,
    this.errorTitle,
  });

  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final VoidCallback onRetry;
  final Widget? skeleton;
  final bool Function(T data)? isEmpty;
  final Widget? empty;
  final String? errorTitle;

  @override
  Widget build(BuildContext context) {
    if (value.hasValue && !value.hasError) {
      final T v = value.requireValue;
      if (isEmpty != null && empty != null && isEmpty!(v)) return empty!;
      return data(v);
    }
    if (value.hasError && !value.isLoading) {
      if (value.hasValue) {
        final T v = value.requireValue;
        if (isEmpty != null && empty != null && isEmpty!(v)) return empty!;
        return data(v);
      }
      return FxErrorState(error: value.error!, onRetry: onRetry, title: errorTitle);
    }
    if (value.hasValue) return data(value.requireValue);
    return skeleton ?? const FxSkeletonList();
  }
}
