import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'api_client.dart';


class SseClient {
  http.Client? _client;
  StreamSubscription<String>? _lineSub;
  final _controller = StreamController<Map<String, dynamic>>.broadcast();
  bool _closed = false;
  Timer? _reconnect;
  Uri? _uri;
  Duration reconnectDelay;
  int _failCount = 0;

  SseClient({this.reconnectDelay = const Duration(seconds: 3)});

  Stream<Map<String, dynamic>> get events => _controller.stream;

  Future<void> connect(String pathWithQuery) async {
    await close(reconnect: false);
    _closed = false;
    _failCount = 0;
    if (ApiClient.baseUrl.isEmpty) {
      await ApiClient.ping();
    }
    _uri = Uri.parse('${ApiClient.baseUrl}$pathWithQuery');
    await _open();
  }

  Future<void> _open() async {
    if (_closed || _uri == null) return;
    _client = http.Client();
    try {
      final request = http.Request('GET', _uri!);
      request.headers['Accept'] = 'text/event-stream';
      request.headers['Cache-Control'] = 'no-cache';
      final auth = await ApiClient.authHeaders();
      request.headers.addAll(auth);
      final response = await _client!.send(request);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        _scheduleReconnect();
        return;
      }
      _failCount = 0;

      final lines = response.stream
          .transform(utf8.decoder)
          .transform(const LineSplitter());

      String? dataBuf;
      _lineSub = lines.listen(
        (line) {
          if (line.startsWith('data:')) {
            final chunk = line.substring(5).trimLeft();
            dataBuf = dataBuf == null ? chunk : '$dataBuf\n$chunk';
          } else if (line.isEmpty && dataBuf != null) {
            try {
              final parsed = jsonDecode(dataBuf!) as Map<String, dynamic>;
              if (!_controller.isClosed) _controller.add(parsed);
            } catch (_) {

            }
            dataBuf = null;
          }
        },
        onError: (_) => _scheduleReconnect(),
        onDone: () => _scheduleReconnect(),
        cancelOnError: true,
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    if (_closed) return;
    _lineSub?.cancel();
    _lineSub = null;
    _client?.close();
    _client = null;
    _reconnect?.cancel();
    _failCount += 1;
    final seconds = (reconnectDelay.inSeconds * (1 << (_failCount - 1).clamp(0, 4)))
        .clamp(3, 30);
    _reconnect = Timer(Duration(seconds: seconds), () {
      if (!_closed) _open();
    });
  }

  Future<void> close({bool reconnect = true}) async {
    if (!reconnect) _closed = true;
    _reconnect?.cancel();
    _reconnect = null;
    await _lineSub?.cancel();
    _lineSub = null;
    _client?.close();
    _client = null;
  }

  Future<void> dispose() async {
    await close(reconnect: false);
    await _controller.close();
  }
}
