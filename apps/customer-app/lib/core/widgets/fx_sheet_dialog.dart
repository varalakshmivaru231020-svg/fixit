import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';
import 'fx_button.dart';

/// Modal bottom sheet (28px top radius) with a title row, scrollable body and safe-area padding.
class FxBottomSheet {
  FxBottomSheet._();

  static Future<T?> show<T>(
    BuildContext context, {
    required String title,
    required Widget Function(BuildContext) builder,
    bool isDismissible = true,
    bool scrollable = true,
  }) {
    return showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      isDismissible: isDismissible,
      useSafeArea: true,
      builder: (BuildContext ctx) {
        final FxSemanticColors c = ctx.fx;
        final TextTheme t = Theme.of(ctx).textTheme;
        final Widget body = Padding(
          padding: EdgeInsets.only(
            left: FxSpacing.s4,
            right: FxSpacing.s4,
            bottom: FxSpacing.s4 + MediaQuery.viewInsetsOf(ctx).bottom,
          ),
          child: builder(ctx),
        );
        return ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.9),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(FxSpacing.s4, 0, FxSpacing.s2, FxSpacing.s2),
                child: Row(
                  children: <Widget>[
                    Expanded(child: Text(title, style: t.titleLarge)),
                    FxIconButton(
                      icon: LucideIcons.x,
                      label: 'Close',
                      color: c.textMuted,
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
              ),
              if (scrollable) Flexible(child: SingleChildScrollView(child: body)) else body,
            ],
          ),
        );
      },
    );
  }
}

/// Confirmation dialog for destructive or irreversible actions.
class FxConfirmDialog {
  FxConfirmDialog._();

  static Future<bool> show(
    BuildContext context, {
    required String title,
    required String message,
    String confirmLabel = 'Confirm',
    String cancelLabel = 'Cancel',
    bool destructive = false,
  }) async {
    final bool? result = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actionsPadding: const EdgeInsets.fromLTRB(FxSpacing.s4, 0, FxSpacing.s4, FxSpacing.s4),
        actions: <Widget>[
          FxButton(
            label: cancelLabel,
            variant: FxButtonVariant.outline,
            onPressed: () => Navigator.of(ctx).pop(false),
          ),
          FxButton(
            label: confirmLabel,
            variant: destructive ? FxButtonVariant.danger : FxButtonVariant.primary,
            onPressed: () => Navigator.of(ctx).pop(true),
          ),
        ],
      ),
    );
    return result ?? false;
  }
}

/// Dialog that collects a short reason (cancellations, deletion requests).
class FxReasonDialog {
  FxReasonDialog._();

  static Future<String?> show(
    BuildContext context, {
    required String title,
    required String message,
    required List<String> reasons,
    String confirmLabel = 'Continue',
    bool destructive = true,
    bool allowOther = true,
  }) {
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => _ReasonDialog(
        title: title,
        message: message,
        reasons: reasons,
        confirmLabel: confirmLabel,
        destructive: destructive,
        allowOther: allowOther,
      ),
    );
  }
}

class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog({
    required this.title,
    required this.message,
    required this.reasons,
    required this.confirmLabel,
    required this.destructive,
    required this.allowOther,
  });

  final String title;
  final String message;
  final List<String> reasons;
  final String confirmLabel;
  final bool destructive;
  final bool allowOther;

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  String? _selected;
  final TextEditingController _other = TextEditingController();

  @override
  void dispose() {
    _other.dispose();
    super.dispose();
  }

  String? get _value {
    if (_selected == null) return null;
    if (_selected == '__other__') {
      final String s = _other.text.trim();
      return s.isEmpty ? null : s;
    }
    return _selected;
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return AlertDialog(
      title: Text(widget.title),
      contentPadding: const EdgeInsets.fromLTRB(FxSpacing.s6, FxSpacing.s4, FxSpacing.s6, 0),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(widget.message, style: t.bodyMedium?.copyWith(color: context.fx.textMuted)),
            const SizedBox(height: FxSpacing.s3),
            for (final String r in widget.reasons)
              RadioListTile<String>(
                value: r,
                groupValue: _selected,
                onChanged: (String? v) => setState(() => _selected = v),
                title: Text(r, style: t.bodyMedium),
                contentPadding: EdgeInsets.zero,
                dense: true,
              ),
            if (widget.allowOther)
              RadioListTile<String>(
                value: '__other__',
                groupValue: _selected,
                onChanged: (String? v) => setState(() => _selected = v),
                title: Text('Other', style: t.bodyMedium),
                contentPadding: EdgeInsets.zero,
                dense: true,
              ),
            if (_selected == '__other__')
              TextField(
                controller: _other,
                onChanged: (_) => setState(() {}),
                maxLines: 2,
                decoration: const InputDecoration(hintText: 'Tell us more'),
              ),
          ],
        ),
      ),
      actionsPadding: const EdgeInsets.all(FxSpacing.s4),
      actions: <Widget>[
        FxButton(label: 'Back', variant: FxButtonVariant.outline, onPressed: () => Navigator.of(context).pop()),
        FxButton(
          label: widget.confirmLabel,
          variant: widget.destructive ? FxButtonVariant.danger : FxButtonVariant.primary,
          onPressed: _value == null ? null : () => Navigator.of(context).pop(_value),
        ),
      ],
    );
  }
}
