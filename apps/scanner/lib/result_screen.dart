import 'package:flutter/material.dart';

import 'api.dart';
import 'theme.dart';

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
    final (Color background, Color accent, String tag, IconData icon, String title, List<String> details) =
        switch (outcome) {
      ScanAccepted() => (
          IventoColors.green3,
          IventoColors.green,
          '( lolos )',
          Icons.check_circle_outline,
          'Masuk',
          const <String>[],
        ),
      ScanUsed(:final usedAt, :final gate) => (
          IventoColors.pink,
          IventoColors.red,
          '( ditolak )',
          Icons.block,
          'Sudah dipakai',
          ['Gate: $gate', 'Jam: ${formatClock(usedAt)}'],
        ),
      ScanInvalid() => (
          IventoColors.pink,
          IventoColors.red,
          '( ditolak )',
          Icons.gpp_bad_outlined,
          'Tidak valid',
          const <String>[],
        ),
      ScanOffline() => (
          IventoColors.pink,
          IventoColors.red,
          '( ditolak )',
          Icons.wifi_off,
          'Tidak ada koneksi',
          const <String>['Tiket tidak diloloskan, coba scan ulang'],
        ),
      ScanFailed(:final message) => (
          IventoColors.pink,
          IventoColors.red,
          '( ditolak )',
          Icons.error_outline,
          'Gagal memeriksa tiket',
          [message],
        ),
    };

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
                        IventoTag(tag),
                        const SizedBox(height: 24),
                        Container(
                          width: 112,
                          height: 112,
                          decoration: BoxDecoration(
                            color: IventoColors.surface,
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: IventoColors.ink,
                              width: iventoLine,
                            ),
                          ),
                          child: Icon(icon, size: 56, color: accent),
                        ),
                        const SizedBox(height: 24),
                        Text(
                          title,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.displaySmall,
                        ),
                        for (final line in details) ...[
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: IventoColors.surface,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: IventoColors.ink,
                                width: iventoLine,
                              ),
                            ),
                            child: Text(line, style: iventoMono),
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
