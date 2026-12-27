import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'api.dart';
import 'result_screen.dart';
import 'theme.dart';

class ScanScreen extends StatefulWidget {
  const ScanScreen({
    super.key,
    required this.api,
    required this.token,
    required this.event,
    required this.gate,
    required this.onSessionExpired,
  });

  final ApiClient api;
  final String token;
  final EventSummary event;
  final String gate;
  final ValueChanged<String> onSessionExpired;

  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  final MobileScannerController _controller = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _checking = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _onDetect(BarcodeCapture capture) async {
    if (_checking) return;
    final raw = capture.barcodes
        .map((b) => b.rawValue)
        .whereType<String>()
        .firstOrNull;
    if (raw == null) return;

    setState(() => _checking = true);
    // Kamera berhenti membaca sampai petugas menutup layar hasil.
    await _controller.stop();

    var sessionExpired = false;
    try {
      ScanOutcome outcome;
      try {
        outcome = await widget.api.scan(
          token: widget.token,
          eventId: widget.event.id,
          gate: widget.gate,
          qr: raw,
        );
      } on ApiException catch (e) {
        if (!mounted) return;
        if (e.isAuthError) {
          sessionExpired = true;
          final navigator = Navigator.of(context);
          widget.onSessionExpired('Sesi berakhir, silakan login ulang');
          navigator.popUntil((route) => route.isFirst);
          return;
        }
        outcome = ScanFailed(e.message);
      } catch (_) {
        outcome = const ScanFailed('Respons server tidak dikenali');
      }
      if (!mounted) return;

      await Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => ResultScreen(outcome: outcome)),
      );
    } finally {
      if (mounted && !sessionExpired) {
        try {
          await _controller.start();
        } catch (_) {
          // Pesan izin kamera ditampilkan oleh errorBuilder.
        }
      }
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: IventoColors.ink,
      appBar: AppBar(
        backgroundColor: IventoColors.ink,
        foregroundColor: IventoColors.surface,
        surfaceTintColor: Colors.transparent,
        shape: const Border(),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.event.name,
              overflow: TextOverflow.ellipsis,
              style: theme.appBarTheme.titleTextStyle?.copyWith(
                color: IventoColors.surface,
              ),
            ),
            Text(
              'Gate: ${widget.gate}',
              style: iventoMono.copyWith(
                fontSize: 12,
                color: IventoColors.sky,
              ),
            ),
          ],
        ),
      ),
      body: Stack(
        fit: StackFit.expand,
        children: [
          MobileScanner(
            controller: _controller,
            onDetect: _onDetect,
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.no_photography_outlined,
                        color: IventoColors.surface, size: 64),
                    const SizedBox(height: 16),
                    const Text(
                      'Kamera tidak bisa dibuka. Periksa izin kamera di pengaturan HP.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: IventoColors.surface,
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 20),
                    OutlinedButton(
                      onPressed: () => _controller.start(),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: IventoColors.ink,
                        backgroundColor: IventoColors.surface,
                        side: const BorderSide(
                          color: IventoColors.ink,
                          width: iventoLine,
                        ),
                      ),
                      child: const Text('Coba lagi'),
                    ),
                  ],
                ),
              ),
            ),
          ),
          IgnorePointer(
            child: Center(
              child: Container(
                width: 240,
                height: 240,
                decoration: BoxDecoration(
                  border: Border.all(color: IventoColors.green2, width: 3),
                  borderRadius: BorderRadius.circular(20),
                ),
              ),
            ),
          ),
          IgnorePointer(
            child: Align(
              alignment: Alignment.bottomCenter,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 40),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: IventoColors.surface,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(
                      color: IventoColors.ink,
                      width: iventoLine,
                    ),
                  ),
                  child: Text(
                    'Arahkan QR ke dalam kotak',
                    style: iventoMono.copyWith(fontSize: 12),
                  ),
                ),
              ),
            ),
          ),
          if (_checking)
            const ColoredBox(
              color: Color(0xCC1D1D1D),
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: IventoColors.green2),
                    SizedBox(height: 16),
                    Text(
                      'Memeriksa tiket...',
                      style: TextStyle(
                        color: IventoColors.surface,
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
