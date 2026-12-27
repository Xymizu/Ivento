import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

// 10.0.2.2 = localhost mesin host dari emulator Android.
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:3000',
);

class ApiException implements Exception {
  ApiException(this.status, this.message);

  final int status;
  final String message;

  bool get isAuthError => status == 401 || status == 403;

  @override
  String toString() => message;
}

class EventSummary {
  const EventSummary({required this.id, required this.name, required this.venue});

  final String id;
  final String name;
  final String venue;
}

sealed class ScanOutcome {
  const ScanOutcome();
}

class ScanAccepted extends ScanOutcome {
  const ScanAccepted();
}

class ScanUsed extends ScanOutcome {
  const ScanUsed({required this.usedAt, required this.gate});

  final DateTime usedAt;
  final String gate;
}

class ScanInvalid extends ScanOutcome {
  const ScanInvalid();
}

class ScanOffline extends ScanOutcome {
  const ScanOffline();
}

class ScanFailed extends ScanOutcome {
  const ScanFailed(this.message);

  final String message;
}

class ApiClient {
  ApiClient({http.Client? client, this.baseUrl = apiBaseUrl})
      : _client = client ?? http.Client();

  final http.Client _client;
  final String baseUrl;

  static const _timeout = Duration(seconds: 5);

  Future<http.Response> _send(
    String method,
    String path, {
    Object? body,
    String? token,
  }) async {
    final req = http.Request(method, Uri.parse('$baseUrl$path'));
    if (token != null) req.headers['Authorization'] = 'Bearer $token';
    if (body != null) {
      req.headers['Content-Type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    try {
      final res = await _client
          .send(req)
          .then(http.Response.fromStream)
          .timeout(_timeout);
      return res;
    } on TimeoutException {
      throw ApiException(0, 'Tidak ada koneksi');
    } on SocketException {
      throw ApiException(0, 'Tidak ada koneksi');
    } on http.ClientException {
      throw ApiException(0, 'Tidak ada koneksi');
    }
  }

  static String _errorMessage(http.Response res, String fallback) {
    try {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final error = data['error'] as Map<String, dynamic>?;
      return error?['message'] as String? ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  Future<String> login(String email, String password) async {
    final res = await _send(
      'POST',
      '/auth/login',
      body: {'email': email, 'password': password},
    );
    if (res.statusCode != 200) {
      throw ApiException(
        res.statusCode,
        _errorMessage(res, 'Login gagal (${res.statusCode})'),
      );
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return data['token'] as String;
  }

  Future<List<EventSummary>> events({required String token}) async {
    final res = await _send('GET', '/scan/events', token: token);
    if (res.statusCode != 200) {
      throw ApiException(
        res.statusCode,
        _errorMessage(res, 'Gagal memuat event (${res.statusCode})'),
      );
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    return [
      for (final e in data['events'] as List<dynamic>)
        EventSummary(
          id: (e as Map<String, dynamic>)['id'] as String,
          name: e['name'] as String,
          venue: e['venue'] as String,
        ),
    ];
  }

  Future<ScanOutcome> scan({
    required String token,
    required String eventId,
    required String gate,
    required String qr,
  }) async {
    final http.Response res;
    try {
      res = await _send(
        'POST',
        '/scan',
        token: token,
        body: {'qr': qr, 'event_id': eventId, 'gate': gate},
      );
    } on ApiException {
      // Tanpa jawaban server tiket tidak diloloskan.
      return const ScanOffline();
    }
    if (res.statusCode != 200) {
      throw ApiException(
        res.statusCode,
        _errorMessage(res, 'Scan gagal (${res.statusCode})'),
      );
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    switch (data['result']) {
      case 'accepted':
        return const ScanAccepted();
      case 'used':
        return ScanUsed(
          usedAt: DateTime.parse(data['used_at'] as String).toLocal(),
          gate: (data['used_gate'] as String?) ?? '-',
        );
      default:
        return const ScanInvalid();
    }
  }
}
