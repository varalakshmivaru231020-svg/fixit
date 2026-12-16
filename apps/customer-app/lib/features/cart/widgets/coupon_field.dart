import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/widgets/widgets.dart';
import '../providers/cart_controller.dart';

/// Apply / remove a coupon on the service cart.
class CouponField extends ConsumerStatefulWidget {
  const CouponField({super.key, this.couponCode, this.message});

  final String? couponCode;
  final String? message;

  @override
  ConsumerState<CouponField> createState() => _CouponFieldState();
}

class _CouponFieldState extends ConsumerState<CouponField> {
  final TextEditingController _code = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    final String code = _code.text.trim();
    if (code.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(cartProvider.notifier).applyCoupon(code);
      _code.clear();
      if (mounted) FxToast.success(context, 'Coupon $code applied');
    } on ApiException catch (e) {
      setState(() => _error = e.fieldError('code') ?? e.message);
    } catch (_) {
      setState(() => _error = 'Could not apply this coupon.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await ref.read(cartProvider.notifier).removeCoupon();
      if (mounted) FxToast.info(context, 'Coupon removed');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final String? applied = widget.couponCode;

    if (applied != null && applied.isNotEmpty) {
      return Container(
        padding: const EdgeInsets.all(FxSpacing.s3),
        decoration: BoxDecoration(color: c.successSoft, borderRadius: FxRadius.input),
        child: Row(
          children: <Widget>[
            Icon(LucideIcons.ticket, size: 18, color: c.successText),
            const SizedBox(width: FxSpacing.s3),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text('$applied applied', style: t.titleSmall?.copyWith(color: c.successText)),
                  if (widget.message != null) Text(widget.message!, style: t.bodySmall?.copyWith(color: c.successText)),
                ],
              ),
            ),
            FxButton(label: 'Remove', variant: FxButtonVariant.ghost, size: FxButtonSize.sm, loading: _busy, onPressed: _remove),
          ],
        ),
      );
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Expanded(
          child: FxTextField(
            controller: _code,
            hint: 'Coupon code',
            errorText: _error,
            textCapitalization: TextCapitalization.characters,
            inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]'))],
            prefix: Icon(LucideIcons.ticket, size: 18, color: c.textMuted),
            onSubmitted: (_) => _apply(),
          ),
        ),
        const SizedBox(width: FxSpacing.s2),
        FxButton(label: 'Apply', variant: FxButtonVariant.outline, loading: _busy, onPressed: _apply),
      ],
    );
  }
}
