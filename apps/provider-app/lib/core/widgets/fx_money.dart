import 'package:flutter/material.dart';

import '../utils/money.dart';

/// Renders paise as rupees through [formatMoney] with an accessible label.
class FxMoney extends StatelessWidget {
  const FxMoney(this.paise, {super.key, this.style, this.showSign = false, this.compactWhole = true, this.textAlign});

  final int paise;
  final TextStyle? style;
  final bool showSign;
  final bool compactWhole;
  final TextAlign? textAlign;

  @override
  Widget build(BuildContext context) {
    final String text = formatMoney(paise, showSign: showSign, compactWhole: compactWhole);
    final String rupees = (paise.abs() / 100).toStringAsFixed(paise.abs() % 100 == 0 ? 0 : 2);
    return Text(
      text,
      style: style,
      textAlign: textAlign,
      semanticsLabel: '${paise < 0 ? 'minus ' : ''}$rupees rupees',
    );
  }
}
