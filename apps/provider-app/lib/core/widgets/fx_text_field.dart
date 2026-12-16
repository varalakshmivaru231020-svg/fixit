import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/tokens.dart';

/// Labelled text field with visible label, hint, helper and inline error.
class FxTextField extends StatelessWidget {
  const FxTextField({
    super.key,
    required this.label,
    this.controller,
    this.hint,
    this.helper,
    this.validator,
    this.keyboardType,
    this.textInputAction,
    this.obscureText = false,
    this.maxLength,
    this.maxLines = 1,
    this.minLines,
    this.prefix,
    this.prefixText,
    this.suffix,
    this.inputFormatters,
    this.onChanged,
    this.onFieldSubmitted,
    this.enabled = true,
    this.readOnly = false,
    this.autofocus = false,
    this.textCapitalization = TextCapitalization.none,
    this.autovalidateMode = AutovalidateMode.onUserInteraction,
    this.initialValue,
    this.focusNode,
    this.optional = false,
    this.onTap,
  });

  final String label;
  final TextEditingController? controller;
  final String? hint;
  final String? helper;
  final FormFieldValidator<String>? validator;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final bool obscureText;
  final int? maxLength;
  final int maxLines;
  final int? minLines;
  final Widget? prefix;
  final String? prefixText;
  final Widget? suffix;
  final List<TextInputFormatter>? inputFormatters;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onFieldSubmitted;
  final bool enabled;
  final bool readOnly;
  final bool autofocus;
  final TextCapitalization textCapitalization;
  final AutovalidateMode autovalidateMode;
  final String? initialValue;
  final FocusNode? focusNode;
  final bool optional;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        ExcludeSemantics(
          child: Padding(
            padding: const EdgeInsets.only(bottom: FxSpace.s2),
            child: Row(
              children: <Widget>[
                Text(label, style: t.labelMedium?.copyWith(color: FxColors.text)),
                if (optional) ...<Widget>[
                  const SizedBox(width: FxSpace.s1),
                  Text('(optional)', style: t.bodySmall?.copyWith(color: FxColors.textSubtle)),
                ],
              ],
            ),
          ),
        ),
        Semantics(
          label: label,
          textField: true,
          child: TextFormField(
            controller: controller,
            initialValue: controller == null ? initialValue : null,
            focusNode: focusNode,
            validator: validator,
            keyboardType: keyboardType,
            textInputAction: textInputAction,
            obscureText: obscureText,
            maxLength: maxLength,
            maxLines: maxLines,
            minLines: minLines,
            inputFormatters: inputFormatters,
            onChanged: onChanged,
            onFieldSubmitted: onFieldSubmitted,
            enabled: enabled,
            readOnly: readOnly,
            autofocus: autofocus,
            onTap: onTap,
            textCapitalization: textCapitalization,
            autovalidateMode: autovalidateMode,
            style: t.bodyLarge,
            decoration: InputDecoration(
              hintText: hint,
              helperText: helper,
              helperMaxLines: 2,
              errorMaxLines: 2,
              prefixIcon: prefix,
              prefixText: prefixText,
              suffixIcon: suffix,
              counterText: '',
            ),
          ),
        ),
      ],
    );
  }
}

/// Section label used above groups of fields / lists.
class FxSectionTitle extends StatelessWidget {
  const FxSectionTitle(this.title, {super.key, this.trailing, this.padding = const EdgeInsets.only(bottom: FxSpace.s3)});
  final String title;
  final Widget? trailing;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: <Widget>[
          Expanded(child: Text(title, style: Theme.of(context).textTheme.titleLarge, semanticsLabel: '$title section')),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}
