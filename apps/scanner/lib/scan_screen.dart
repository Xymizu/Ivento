import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'api.dart';
import 'result_screen.dart';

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
        final navigator = Navigator.of(context);
        widget.onSessionExpired('Sesi berakhir, silakan login ulang');
        navigator.popUntil((route) => route.isFirst);
        return;
      }
      outcome = ScanFailed(e.message);
    }
    if (!mounted) return;

    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => ResultScreen(outcome: outcome)),
    );
    if (!mounted) return;

    try {
      await _controller.start();
    } catch (_) {
      // Pesan izin kamera ditampilkan oleh errorBuilder.
    }
    if (!mounted) return;
    setState(() => _checking = false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.event.name, overflow: TextOverflow.ellipsis),
            Text(
              'Gate: ${widget.gate}',
              style: theme.textTheme.bodySmall?.copyWith(color: Colors.white70),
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
                        color: Colors.white, size: 64),
                    const SizedBox(height: 16),
                    const Text(
                      'Kamera tidak bisa dibuka. Periksa izin kamera di pengaturan HP.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white, fontSize: 16),
                    ),
                    const SizedBox(height: 16),
                    OutlinedButton(
                      onPressed: () => _controller.start(),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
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
                  border: Border.all(color: Colors.white, width: 3),
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
            ),
          ),
          if (_checking)
            const ColoredBox(
              color: Color(0x99000000),
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: Colors.white),
                    SizedBox(height: 16),
                    Text(
                      'Memeriksa tiket...',
                      style: TextStyle(color: Colors.white, fontSize: 16),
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
