import 'package:flutter/material.dart';

import 'api.dart';
import 'scan_screen.dart';

void main() {
  runApp(IventoScannerApp(api: ApiClient()));
}

class IventoScannerApp extends StatelessWidget {
  const IventoScannerApp({super.key, required this.api});

  final ApiClient api;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Ivento Scanner',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0F766E)),
      ),
      home: RootScreen(api: api),
    );
  }
}

class RootScreen extends StatefulWidget {
  const RootScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<RootScreen> createState() => _RootScreenState();
}

class _RootScreenState extends State<RootScreen> {
  String? _token;
  String? _notice;

  void _loggedIn(String token) {
    setState(() {
      _token = token;
      _notice = null;
    });
  }

  void _sessionExpired(String message) {
    setState(() {
      _token = null;
      _notice = message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final token = _token;
    if (token == null) {
      return LoginScreen(
        api: widget.api,
        notice: _notice,
        onLoggedIn: _loggedIn,
      );
    }
    return EventListScreen(
      api: widget.api,
      token: token,
      onLogout: () => setState(() => _token = null),
      onSessionExpired: _sessionExpired,
    );
  }
}

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.api,
    required this.onLoggedIn,
    this.notice,
  });

  final ApiClient api;
  final ValueChanged<String> onLoggedIn;
  final String? notice;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final token = await widget.api.login(
        _email.text.trim(),
        _password.text,
      );
      if (!mounted) return;
      widget.onLoggedIn(token);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final error = _error ?? widget.notice;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Ivento Scanner',
                      style: theme.textTheme.headlineMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Masuk dengan akun petugas atau admin',
                      style: theme.textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 24),
                    TextFormField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(
                        labelText: 'Email',
                        border: OutlineInputBorder(),
                      ),
                      validator: (v) =>
                          (v ?? '').trim().isEmpty ? 'Email wajib diisi' : null,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _password,
                      obscureText: true,
                      textInputAction: TextInputAction.done,
                      autofillHints: const [AutofillHints.password],
                      onFieldSubmitted: (_) => _submit(),
                      decoration: const InputDecoration(
                        labelText: 'Password',
                        border: OutlineInputBorder(),
                      ),
                      validator: (v) =>
                          (v ?? '').isEmpty ? 'Password wajib diisi' : null,
                    ),
                    if (error != null) ...[
                      const SizedBox(height: 16),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          error,
                          style: TextStyle(color: theme.colorScheme.error),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    SizedBox(
                      height: 52,
                      child: FilledButton(
                        onPressed: _submitting ? null : _submit,
                        child: _submitting
                            ? const SizedBox(
                                width: 22,
                                height: 22,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Text('Masuk'),
                      ),
                    ),
                    const SizedBox(height: 24),
                    Text(
                      'Server: ${widget.api.baseUrl}',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class EventListScreen extends StatefulWidget {
  const EventListScreen({
    super.key,
    required this.api,
    required this.token,
    required this.onLogout,
    required this.onSessionExpired,
  });

  final ApiClient api;
  final String token;
  final VoidCallback onLogout;
  final ValueChanged<String> onSessionExpired;

  @override
  State<EventListScreen> createState() => _EventListScreenState();
}

class _EventListScreenState extends State<EventListScreen> {
  late Future<List<EventSummary>> _events;

  @override
  void initState() {
    super.initState();
    _events = widget.api.events();
  }

  void _reload() {
    setState(() => _events = widget.api.events());
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pilih event'),
        actions: [
          IconButton(
            tooltip: 'Keluar',
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: FutureBuilder<List<EventSummary>>(
        future: _events,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            final message = snapshot.error is ApiException
                ? (snapshot.error as ApiException).message
                : 'Gagal memuat event';
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(message, textAlign: TextAlign.center),
                    const SizedBox(height: 16),
                    OutlinedButton(
                      onPressed: _reload,
                      child: const Text('Coba lagi'),
                    ),
                  ],
                ),
              ),
            );
          }
          final events = snapshot.data ?? const <EventSummary>[];
          if (events.isEmpty) {
            return const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text('Belum ada event yang terbit'),
              ),
            );
          }
          return ListView.separated(
            itemCount: events.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (context, index) {
              final event = events[index];
              return ListTile(
                title: Text(
                  event.name,
                  style: theme.textTheme.titleMedium,
                ),
                subtitle: Text(event.venue),
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => GateScreen(
                        api: widget.api,
                        token: widget.token,
                        event: event,
                        onSessionExpired: widget.onSessionExpired,
                      ),
                    ),
                  );
                },
              );
            },
          );
        },
      ),
    );
  }
}

class GateScreen extends StatefulWidget {
  const GateScreen({
    super.key,
    required this.api,
    required this.token,
    required this.event,
    required this.onSessionExpired,
  });

  final ApiClient api;
  final String token;
  final EventSummary event;
  final ValueChanged<String> onSessionExpired;

  @override
  State<GateScreen> createState() => _GateScreenState();
}

class _GateScreenState extends State<GateScreen> {
  static String _lastGate = '';
  final _formKey = GlobalKey<FormState>();
  late final _gate = TextEditingController(text: _lastGate);

  @override
  void dispose() {
    _gate.dispose();
    super.dispose();
  }

  void _start() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final gate = _gate.text.trim();
    _lastGate = gate;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ScanScreen(
          api: widget.api,
          token: widget.token,
          event: widget.event,
          gate: gate,
          onSessionExpired: widget.onSessionExpired,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(widget.event.name)),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Tulis nama gate atau pintu tempat kamu bertugas.',
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _gate,
                  textInputAction: TextInputAction.done,
                  onFieldSubmitted: (_) => _start(),
                  decoration: const InputDecoration(
                    labelText: 'Gate',
                    hintText: 'Contoh: Gate A',
                    border: OutlineInputBorder(),
                  ),
                  validator: (v) =>
                      (v ?? '').trim().isEmpty ? 'Gate wajib diisi' : null,
                ),
                const SizedBox(height: 24),
                SizedBox(
                  height: 52,
                  child: FilledButton.icon(
                    onPressed: _start,
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('Mulai scan'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
