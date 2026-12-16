import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/tokens.dart';

/// Six-box OTP input backed by a single invisible [TextField] so paste, autofill
/// and the system keyboard all work. Calls [onCompleted] once [length] digits are entered.
class FxOtpField extends StatefulWidget {
  const FxOtpField({
    super.key,
    this.length = 6,
    this.onCompleted,
    this.onChanged,
    this.errorText,
    this.autofocus = true,
    this.enabled = true,
    this.controller,
  });

  final int length;
  final ValueChanged<String>? onCompleted;
  final ValueChanged<String>? onChanged;
  final String? errorText;
  final bool autofocus;
  final bool enabled;
  final TextEditingController? controller;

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
    _focus.addListener(_onFocus);
  }

  @override
  void dispose() {
    _controller.removeListener(_onText);
    _focus.removeListener(_onFocus);
    if (widget.controller == null) _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onFocus() {
    if (mounted) setState(() {});
  }

  void _onText() {
    if (mounted) setState(() {});
    final String v = _controller.text;
    widget.onChanged?.call(v);
    if (v.length == widget.length) widget.onCompleted?.call(v);
  }

  @override
  Widget build(BuildContext context) {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    final String value = _controller.text;
    final bool hasError = widget.errorText != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Semantics(
          label: 'One-time password, ${widget.length} digits',
          textField: true,
          child: GestureDetector(
            onTap: widget.enabled ? () => _focus.requestFocus() : null,
            child: Stack(
              children: <Widget>[
                Row(
                  children: List<Widget>.generate(widget.length, (int i) {
                    final bool filled = i < value.length;
                    final int cursor = value.length >= widget.length ? widget.length - 1 : value.length;
                    final bool active = _focus.hasFocus && i == cursor;
                    return Expanded(
                      child: Padding(
                        padding: EdgeInsets.only(right: i == widget.length - 1 ? 0 : FxSpacing.s2),
                        child: AnimatedContainer(
                          duration: FxMotion.of(context, FxMotion.fast),
                          height: 56,
                          decoration: BoxDecoration(
                            color: c.surface,
                            borderRadius: FxRadius.input,
                            border: Border.all(
                              color: hasError ? c.danger : (active ? c.ring : c.border),
                              width: active || hasError ? 2 : 1,
                            ),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            filled ? value[i] : '',
                            style: t.headlineSmall?.copyWith(color: c.text),
                          ),
                        ),
                      ),
                    );
                  }),
                ),
                Positioned.fill(
                  child: ExcludeSemantics(
                    child: Opacity(
                      opacity: 0,
                      child: TextField(
                        controller: _controller,
                        focusNode: _focus,
                        autofocus: widget.autofocus,
                        enabled: widget.enabled,
                        keyboardType: TextInputType.number,
                        textInputAction: TextInputAction.done,
                        maxLength: widget.length,
                        autofillHints: const <String>[AutofillHints.oneTimeCode],
                        inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly],
                        showCursor: false,
                        enableInteractiveSelection: false,
                        decoration: const InputDecoration(counterText: '', border: InputBorder.none),
                        style: const TextStyle(color: Colors.transparent),
                        cursorColor: Colors.transparent,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (hasError) ...<Widget>[
          const SizedBox(height: FxSpacing.s2),
          Text(widget.errorText!, style: t.bodySmall?.copyWith(color: c.dangerText)),
        ],
      ],
    );
  }
}
