import 'package:flutter/material.dart';

import 'api.dart';

String formatClock(DateTime time) {
  final h = time.hour.toString().padLeft(2, '0');
  final m = time.minute.toString().padLeft(2, '0');
  return '$h:$m';
}

class ResultScreen extends StatelessWidget {
  const ResultScreen({super.key, required this.outcome});

  final ScanOutcome outcome;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (Color background, IconData icon, String title, List<String> details) =
        switch (outcome) {
      ScanAccepted() => (
          const Color(0xFF15803D),
          Icons.check_circle_outline,
          'Masuk',
          const <String>[],
        ),
      ScanUsed(:final usedAt, :final gate) => (
          const Color(0xFFB91C1C),
          Icons.block,
          'Sudah dipakai',
          ['Gate: $gate', 'Jam: ${formatClock(usedAt)}'],
        ),
      ScanInvalid() => (
          const Color(0xFFB91C1C),
          Icons.gpp_bad_outlined,
          'Tidak valid',
          const <String>[],
        ),
      ScanOffline() => (
          const Color(0xFFB91C1C),
          Icons.wifi_off,
          'Tidak ada koneksi',
          const <String>['Tiket tidak diloloskan, coba scan ulang'],
        ),
      ScanFailed(:final message) => (
          const Color(0xFFB91C1C),
          Icons.error_outline,
          'Gagal memeriksa tiket',
          [message],
        ),
    };

    const foreground = Colors.white;

    return Scaffold(
      backgroundColor: background,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
          child: Column(
            children: [
              Expanded(
                child: Center(
                  child: Semantics(
                    liveRegion: true,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(icon, size: 112, color: foreground),
                        const SizedBox(height: 24),
                        Text(
                          title,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.displaySmall?.copyWith(
                            color: foreground,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        for (final line in details) ...[
                          const SizedBox(height: 12),
                          Text(
                            line,
                            textAlign: TextAlign.center,
                            style: theme.textTheme.headlineSmall?.copyWith(
                              color: foreground,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: FilledButton.icon(
                  onPressed: () => Navigator.of(context).pop(),
                  style: FilledButton.styleFrom(
                    backgroundColor: foreground,
                    foregroundColor: background,
                    textStyle: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  icon: const Icon(Icons.qr_code_scanner),
                  label: const Text('Scan berikutnya'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
