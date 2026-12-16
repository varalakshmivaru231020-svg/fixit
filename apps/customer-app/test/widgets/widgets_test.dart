import 'package:fixit_customer/core/models/models.dart';
import 'package:fixit_customer/core/widgets/widgets.dart';
import 'package:fixit_customer/features/checkout/widgets/payment_method_picker.dart';
import 'package:fixit_customer/features/checkout/widgets/slot_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: SingleChildScrollView(child: child)));

void main() {
  testWidgets('PaymentMethodPicker disables online methods without a gateway', (WidgetTester tester) async {
    PaymentMethod? picked;
    await tester.pumpWidget(
      _host(
        PaymentMethodPicker(
          value: PaymentMethod.payAfterService,
          onChanged: (PaymentMethod m) => picked = m,
          onlineAvailable: false,
        ),
      ),
    );
    expect(find.textContaining('Online payment is not available'), findsOneWidget);
    await tester.tap(find.text('UPI'));
    await tester.pump();
    expect(picked, isNull);
    await tester.tap(find.text('Pay after service'));
    await tester.pump();
    expect(picked, PaymentMethod.payAfterService);
  });

  testWidgets('PaymentMethodPicker allows online methods with a gateway', (WidgetTester tester) async {
    PaymentMethod? picked;
    await tester.pumpWidget(
      _host(
        PaymentMethodPicker(
          value: PaymentMethod.payAfterService,
          onChanged: (PaymentMethod m) => picked = m,
          onlineAvailable: true,
          offlineLabel: 'Pay on delivery',
        ),
      ),
    );
    expect(find.text('Pay on delivery'), findsOneWidget);
    await tester.tap(find.text('UPI'));
    await tester.pump();
    expect(picked, PaymentMethod.upi);
  });

  testWidgets('SlotPicker selects available slots only', (WidgetTester tester) async {
    final DateTime now = DateTime.now();
    final DateTime day = DateTime(now.year, now.month, now.day);
    final TimeSlot open = TimeSlot(id: 's1', start: day.add(const Duration(hours: 10)), end: day.add(const Duration(hours: 11)), available: true);
    final TimeSlot full = TimeSlot(id: 's2', start: day.add(const Duration(hours: 12)), end: day.add(const Duration(hours: 13)), available: false);
    final List<String> picked = <String>[];
    DateTime? changed;

    await tester.pumpWidget(
      _host(
        SlotPicker(
          date: day,
          onDateChanged: (DateTime d) => changed = d,
          slots: AsyncData<List<TimeSlot>>(<TimeSlot>[open, full]),
          selectedSlotId: null,
          onSlotSelected: (TimeSlot s) => picked.add(s.id),
        ),
      ),
    );

    await tester.tap(find.text('10:00 AM - 11:00 AM'));
    await tester.tap(find.text('12:00 PM - 1:00 PM'));
    await tester.pump();
    expect(picked, <String>['s1']);

    await tester.tap(find.text('Tmrw'));
    expect(changed, day.add(const Duration(days: 1)));
  });

  testWidgets('SlotPicker shows an empty state when a day has no slots', (WidgetTester tester) async {
    final DateTime now = DateTime.now();
    await tester.pumpWidget(
      _host(
        SlotPicker(
          date: DateTime(now.year, now.month, now.day),
          onDateChanged: (_) {},
          slots: const AsyncData<List<TimeSlot>>(<TimeSlot>[]),
          selectedSlotId: null,
          onSlotSelected: (_) {},
        ),
      ),
    );
    expect(find.text('No slots on this day'), findsOneWidget);
  });

  testWidgets('FxPagedListView renders items and asks for more near the end', (WidgetTester tester) async {
    int loads = 0;
    final Paginated<int> page = Paginated<int>(items: List<int>.generate(30, (int i) => i), page: 1, pageSize: 30, total: 60);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FxPagedListView<int>(
            page: page,
            onLoadMore: () async => loads++,
            itemBuilder: (_, int i) => SizedBox(height: 80, child: Text('Row $i')),
          ),
        ),
      ),
    );
    expect(find.text('Row 0'), findsOneWidget);
    expect(loads, 0);
    await tester.drag(find.byType(ListView), const Offset(0, -5000));
    await tester.pump();
    expect(loads, greaterThan(0));
  });
}
