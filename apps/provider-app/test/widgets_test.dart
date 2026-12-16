import 'package:fixit_partner/core/models/enums.dart';
import 'package:fixit_partner/core/widgets/fx_money.dart';
import 'package:fixit_partner/core/widgets/fx_status_badge.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: Center(child: child)));

void main() {
  testWidgets('FxMoney renders formatted rupees with a spoken label', (WidgetTester tester) async {
    await tester.pumpWidget(_host(const FxMoney(12345050)));
    expect(find.text('\u20B91,23,450.50'), findsOneWidget);
    expect(tester.widget<Text>(find.byType(Text)).semanticsLabel, '123450.50 rupees');
  });

  testWidgets('FxStatusBadge shows the booking status label', (WidgetTester tester) async {
    await tester.pumpWidget(_host(FxStatusBadge.booking(BookingStatus.inProgress)));
    expect(find.text('In progress'), findsOneWidget);
    expect(tester.getSemantics(find.byType(FxStatusBadge)).label, contains('Status: In progress'));
  });
}
