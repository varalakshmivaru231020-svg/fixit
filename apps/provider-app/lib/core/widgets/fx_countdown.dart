import 'dart:async';

import 'package:flutter/material.dart';

import '../theme/tokens.dart';

/// Formats a remaining duration as m:ss (e.g. 0:45). Never negative.
String formatCountdown(Duration remaining) {
  final int total = remaining.isNegative ? 0 : remaining.inSeconds;
  final int m = total ~/ 60;
  final int s = total % 60;
  return '$m:${s.toString().padLeft(2, '0')}';
}

/// Live countdown to [expiresAt]. Calls [onExpired] exactly once when it reaches zero.
/// [clock] is injectable for tests.
class FxCountdown extends StatefulWidget {
  const FxCountdown({
    super.key,
    required this.expiresAt,
    this.onExpired,
    this.prefix = 'Respond in ',
    this.style,
    this.urgentUnderSeconds = 15,
    this.clock,
  });

  final DateTime expiresAt;
  final VoidCallback? onExpired;
  final String prefix;
  final TextStyle? style;
  final int urgentUnderSeconds;
  final DateTime Function()? clock;

  @override
  State<FxCountdown> createState() => _FxCountdownState();
}

class _FxCountdownState extends State<FxCountdown> {
  Timer? _timer;
  late Duration _remaining;
  bool _fired = false;

  DateTime _now() => (widget.clock ?? DateTime.now)();

  @override
  void initState() {
    super.initState();
    _remaining = widget.expiresAt.difference(_now());
    _checkExpiry();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
  }

  @override
  void didUpdateWidget(covariant FxCountdown old) {
    super.didUpdateWidget(old);
    if (old.expiresAt != widget.expiresAt) {
      _fired = false;
      _tick();
    }
  }

  void _tick() {
    if (!mounted) return;
    setState(() => _remaining = widget.expiresAt.difference(_now()));
    _checkExpiry();
  }

  void _checkExpiry() {
    if (_remaining.inSeconds <= 0 && !_fired) {
      _fired = true;
      _timer?.cancel();
      _timer = null;
      final VoidCallback? cb = widget.onExpired;
      if (cb != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) cb();
        });
      }
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bool urgent = _remaining.inSeconds <= widget.urgentUnderSeconds;
    final String text = formatCountdown(_remaining);
    final TextStyle base = widget.style ?? Theme.of(context).textTheme.labelMedium!.copyWith(fontWeight: FontWeight.w700);
    return Semantics(
      liveRegion: true,
      label: '${widget.prefix}$text',
      child: ExcludeSemantics(
        child: Text.rich(
          TextSpan(
            children: <InlineSpan>[
              TextSpan(text: widget.prefix, style: base.copyWith(fontWeight: FontWeight.w500)),
              TextSpan(text: text, style: base.copyWith(color: urgent ? FxColors.dangerText : base.color, fontFeatures: const <FontFeature>[FontFeature.tabularFigures()])),
            ],
          ),
        ),
      ),
    );
  }
}
