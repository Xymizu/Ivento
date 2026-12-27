import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ivento_scanner/api.dart';

ApiClient clientReturning(int status, Object body) {
  return ApiClient(
    baseUrl: 'http://test',
    client: MockClient((req) async {
      expect(req.url.path, '/scan');
      expect(req.headers['Authorization'], 'Bearer token-uji');
      final sent = jsonDecode(req.body) as Map<String, dynamic>;
      expect(sent['event_id'], 'event-1');
      expect(sent['gate'], 'Gate A');
      return http.Response(jsonEncode(body), status);
    }),
  );
}

Future<ScanOutcome> scanWith(ApiClient api) => api.scan(
      token: 'token-uji',
      eventId: 'event-1',
      gate: 'Gate A',
      qr: 'qr-apa-saja',
    );

void main() {
  test('accepted menjadi ScanAccepted', () async {
    final outcome = await scanWith(clientReturning(200, {'result': 'accepted'}));
    expect(outcome, isA<ScanAccepted>());
  });

  test('used membawa jam dan gate', () async {
    final outcome = await scanWith(clientReturning(200, {
      'result': 'used',
      'used_at': '2026-12-26T02:05:00.000Z',
      'used_gate': 'Gate B',
    }));
    expect(outcome, isA<ScanUsed>());
    final used = outcome as ScanUsed;
    expect(used.gate, 'Gate B');
    expect(used.usedAt.toUtc(), DateTime.utc(2026, 12, 26, 2, 5));
  });

  test('invalid menjadi ScanInvalid', () async {
    final outcome = await scanWith(clientReturning(200, {'result': 'invalid'}));
    expect(outcome, isA<ScanInvalid>());
  });

  test('koneksi gagal menjadi ScanOffline', () async {
    final api = ApiClient(
      baseUrl: 'http://test',
      client: MockClient((_) async => throw http.ClientException('refused')),
    );
    expect(await scanWith(api), isA<ScanOffline>());
  });

  test('401 dilempar sebagai ApiException auth', () async {
    final api = clientReturning(401, {
      'error': {'code': 'UNAUTHORIZED', 'message': 'Token tidak valid'},
    });
    await expectLater(
      scanWith(api),
      throwsA(
        isA<ApiException>().having((e) => e.isAuthError, 'auth', isTrue),
      ),
    );
  });

  test('login mengembalikan token', () async {
    final api = ApiClient(
      baseUrl: 'http://test',
      client: MockClient((req) async {
        expect(req.url.path, '/auth/login');
        return http.Response(jsonEncode({'token': 'abc'}), 200);
      }),
    );
    expect(await api.login('petugas@example.com', 'rahasia'), 'abc');
  });

  test('events memakai endpoint sesuai penugasan dan token', () async {
    final api = ApiClient(
      baseUrl: 'http://test',
      client: MockClient((req) async {
        expect(req.url.path, '/scan/events');
        expect(req.headers['Authorization'], 'Bearer token-uji');
        return http.Response(
          jsonEncode({
            'events': [
              {'id': 'event-1', 'name': 'Konser', 'venue': 'GBK'},
            ],
          }),
          200,
        );
      }),
    );
    final events = await api.events(token: 'token-uji');
    expect(events, hasLength(1));
    expect(events.first.name, 'Konser');
  });
}
