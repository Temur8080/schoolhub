import 'package:flutter_test/flutter_test.dart';
import 'package:avtomaktab_mobile/main.dart';

void main() {
  testWidgets('app builds', (tester) async {
    await tester.pumpWidget(const AvtomaktabApp());
    expect(find.byType(AvtomaktabApp), findsOneWidget);
  });
}
