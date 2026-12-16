import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/tokens.dart';

/// Six-box OTP input backed by a single invisible text field so paste and autofill work.
class FxOtpField extends StatefulWidget {
  const FxOtpField({
    super.key,
    this.length = 6,
    required this.onChanged,
    this.onCompleted,
    this.controller,
    this.autofocus = true,
    this.enabled = true,
    this.errorText,
  });

  final int length;
  final ValueChanged<String> onChanged;
  final ValueChanged<String>? onCompleted;
  final TextEditingController? controller;
  final bool autofocus;
  final bool enabled;
  final String? errorText;

  @override
  State<FxOtpField> createState() => _FxOtpFieldState();
}

class _FxOtpFieldState extends State<FxOtpField> {
  late final TextEditingController _controller = widget.controller ?? TextEditingController();
  final FocusNode _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onText);
    _focus.addListener(() => setState(() {}));
  }

  void _onText() {
    setState(() {});
    widget.onChanged(_controller.text);
    if (_controller.text.length == widget.length) widget.onCompleted?.call(_controller.text);
  }

  @override
  void dispose() {
    _controller.removeListener(_onText);
    if (widget.controller == null) _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final String text = _controller.text;
    final bool hasError = widget.errorText != null;
    final TextTheme t = Theme.of(context).textTheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Semantics(
          label: 'One-time code, ${text.length} of ${widget.length} digits entered',
          textField: true,
          child: GestureDetector(
            onTap: widget.enabled ? () => _focus.requestFocus() : null,
            child: Stack(
              alignment: Alignment.center,
              children: <Widget>[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: List<Widget>.generate(widget.length, (int i) {
                    final bool filled = i < text.length;
                    final bool active = _focus.hasFocus && (i == text.length || (i == widget.length - 1 && text.length == widget.length));
                    return AnimatedContainer(
                      duration: FxMotion.respect(context, FxMotion.fast),
                      curve: FxMotion.standard,
                      width: 48,
                      height: 56,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: widget.enabled ? FxColors.surface : FxColors.surfaceSunken,
                        borderRadius: FxRadius.input,
                        border: Border.all(
                          color: hasError ? FxColors.danger : (active ? FxColors.ring : FxColors.border),
                          width: active || hasError ? 2 : 1,
                        ),
                      ),
                      child: Text(filled ? text[i] : '', style: t.headlineMedium),
                    );
                  }),
                ),
                Positioned.fill(
                  child: Opacity(
                    opacity: 0,
                    child: TextField(
                      controller: _controller,
                      focusNode: _focus,
                      enabled: widget.enabled,
                      autofocus: widget.autofocus,
                      keyboardType: TextInputType.number,
                      textInputAction: TextInputAction.done,
                      autofillHints: const <String>[AutofillHints.oneTimeCode],
                      inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(widget.length)],
                      showCursor: false,
                      enableInteractiveSelection: false,
                      decoration: const InputDecoration(border: InputBorder.none, filled: false),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (hasError)
          Padding(
            padding: const EdgeInsets.only(top: FxSpace.s2),
            child: Text(widget.errorText!, style: t.bodySmall?.copyWith(color: FxColors.dangerText)),
          ),
      ],
    );
  }
}
