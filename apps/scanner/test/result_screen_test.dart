import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ivento_scanner/api.dart';
import 'package:ivento_scanner/result_screen.dart';
import 'package:ivento_scanner/theme.dart';

Color _background(WidgetTester tester) {
  final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
  return scaffold.backgroundColor!;
}

void main() {
  testWidgets('Masuk tampil hijau dengan teks', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: ResultScreen(outcome: ScanAccepted())),
    );
    expect(find.text('Masuk'), findsOneWidget);
    expect(_background(tester), IventoColors.green3);
    expect(find.text('Scan berikutnya'), findsOneWidget);
  });

  testWidgets('Sudah dipakai tampil merah dengan jam dan gate', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ResultScreen(
          outcome: ScanUsed(
            usedAt: DateTime(2026, 12, 26, 9, 5),
            gate: 'Gate A',
          ),
        ),
      ),
    );
    expect(find.text('Sudah dipakai'), findsOneWidget);
    expect(find.text('Gate: Gate A'), findsOneWidget);
    expect(find.text('Jam: 09:05'), findsOneWidget);
    expect(_background(tester), IventoColors.pink);
  });

  testWidgets('Tidak valid tampil pink dengan teks', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: ResultScreen(outcome: ScanInvalid())),
    );
    expect(find.text('Tidak valid'), findsOneWidget);
    expect(_background(tester), IventoColors.pink);
  });

  testWidgets('Offline tampil Tidak ada koneksi', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: ResultScreen(outcome: ScanOffline())),
    );
    expect(find.text('Tidak ada koneksi'), findsOneWidget);
    expect(_background(tester), IventoColors.pink);
  });

  testWidgets('Scan berikutnya menutup layar hasil', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: FilledButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        const ResultScreen(outcome: ScanAccepted()),
                  ),
                ),
                child: const Text('Buka hasil'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Buka hasil'));
    await tester.pumpAndSettle();
    expect(find.text('Masuk'), findsOneWidget);

    await tester.tap(find.text('Scan berikutnya'));
    await tester.pumpAndSettle();
    expect(find.text('Masuk'), findsNothing);
    expect(find.text('Buka hasil'), findsOneWidget);
  });
}
