import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform, SocketException;
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiClient {

  static const _devHost = '192.168.1.4';

  static const _apiMode = String.fromEnvironment(
    'API_MODE',
    defaultValue: 'auto',
  );
  static String? _resolvedBaseUrl;

  static List<String> get _baseUrlCandidates {
    const fromEnv = String.fromEnvironment('API_URL');
    if (fromEnv.isNotEmpty) return [fromEnv];
    if (kIsWeb) return ['http://localhost:3001/api/v1'];

    const hostOverride = String.fromEnvironment('API_HOST');
    if (hostOverride.isNotEmpty) {
      return ['http://$hostOverride:3001/api/v1'];
    }

    final lan = 'http://$_devHost:3001/api/v1';
    const prod = 'https://mcontrol.uz/api/v1';
    if (!kIsWeb && Platform.isAndroid) {
      switch (_apiMode) {
        case 'prod':
        case 'production':
          return [prod];
        case 'usb':
          return ['http://127.0.0.1:3001/api/v1'];
        case 'emulator':
          return ['http://10.0.2.2:3001/api/v1'];
        case 'wifi':
          return [lan];
        default:
          if (kReleaseMode) {
            return [prod, lan];
          }
          return [
            'http://127.0.0.1:3001/api/v1',
            'http://10.0.2.2:3001/api/v1',
            lan,
            prod,
          ];
      }
    }
    // Windows/desktop and iOS: try loopback first, then LAN IP, then prod.
    if (kReleaseMode) {
      return [prod, 'http://127.0.0.1:3001/api/v1', lan];
    }
    return [
      'http://127.0.0.1:3001/api/v1',
      'http://localhost:3001/api/v1',
      lan,
      prod,
    ];
  }

  static String get baseUrl => _resolvedBaseUrl ?? _baseUrlCandidates.first;

  static Iterable<String> get _orderedBaseUrls sync* {
    final resolved = _resolvedBaseUrl;
    if (resolved != null) yield resolved;
    for (final candidate in _baseUrlCandidates) {
      if (candidate != resolved) yield candidate;
    }
  }

  static String get connectionHint {
    return 'Prod: mcontrol.uz · Emulator: 10.0.2.2 · Wi-Fi: $_devHost · '
        'USB local: adb reverse tcp:3001 tcp:3001';
  }

  static Future<http.Response> _send(
    Future<http.Response> Function(String baseUrl) request,
  ) async {
    Object? lastNetworkError;
    for (final candidate in _orderedBaseUrls) {
      try {
        final response = await request(candidate);
        _resolvedBaseUrl = candidate;
        return response;
      } on SocketException catch (error) {
        lastNetworkError = error;
      } on http.ClientException catch (error) {
        lastNetworkError = error;
      } on TimeoutException catch (error) {
        lastNetworkError = error;
      }
    }
    throw lastNetworkError ?? StateError('API manzili topilmadi');
  }

  static Future<bool> ping() async {
    try {
      final res = await _send(
        (base) => http
            .get(Uri.parse('$base/platform/plans'))
            .timeout(const Duration(seconds: 4)),
      );
      return res.statusCode > 0;
    } catch (_) {
      return false;
    }
  }

  static String? _cachedToken;
  static Map<String, dynamic>? _cachedUser;
  static SharedPreferences? _prefs;

  static Future<SharedPreferences> _prefsInstance() async {
    return _prefs ??= await SharedPreferences.getInstance();
  }

  static Map<String, dynamic> _sanitizeUser(Map<String, dynamic> user) {
    final copy = Map<String, dynamic>.from(user);
    copy.remove('profilePhotoBase64');
    copy.remove('faceDescriptor');
    return copy;
  }

  static Future<String?> getToken() async {
    if (_cachedToken != null) return _cachedToken;
    final prefs = await _prefsInstance();
    _cachedToken = prefs.getString('token');
    return _cachedToken;
  }

  static Future<void> setToken(String token, Map<String, dynamic> user) async {
    final clean = _sanitizeUser(user);
    _cachedToken = token;
    _cachedUser = clean;
    final prefs = await _prefsInstance();
    await prefs.setString('token', token);
    await prefs.setString('user', jsonEncode(clean));
  }

  static Future<void> clearAuth() async {
    _cachedToken = null;
    _cachedUser = null;
    final prefs = await _prefsInstance();
    await prefs.remove('token');
    await prefs.remove('user');
  }

  static Future<Map<String, dynamic>?> getUser() async {
    if (_cachedUser != null) return Map<String, dynamic>.from(_cachedUser!);
    final prefs = await _prefsInstance();
    final raw = prefs.getString('user');
    if (raw == null) return null;
    final decoded = jsonDecode(raw) as Map<String, dynamic>;
    _cachedUser = _sanitizeUser(decoded);
    return Map<String, dynamic>.from(_cachedUser!);
  }

  static Future<Map<String, dynamic>?> refreshUser() async {
    final res = await get('/app/me');
    if (res.statusCode != 200) return getUser();
    final me = jsonDecode(res.body) as Map<String, dynamic>;
    final existing = await getUser();
    final merged = _sanitizeUser(<String, dynamic>{...?existing, ...me});
    final token = await getToken();
    if (token != null) {
      await setToken(token, merged);
    } else {
      _cachedUser = merged;
    }
    return merged;
  }

  static Future<Map<String, String>> authHeaders() async {
    final token = await getToken();
    return {if (token != null) 'Authorization': 'Bearer $token'};
  }

  static Future<String?> cameraHlsUrl(String orgId, String cameraId) async {
    final token = await getToken();
    if (token == null) return null;
    if (_resolvedBaseUrl == null) await ping();
    final encoded = Uri.encodeComponent(token);
    return '$baseUrl/organizations/$orgId/cameras/$cameraId/hls/index.m3u8?token=$encoded';
  }

  static Future<String?> cameraLiveUrl(String orgId, String cameraId) async {
    final token = await getToken();
    if (token == null) return null;
    if (_resolvedBaseUrl == null) await ping();
    final encoded = Uri.encodeComponent(token);
    return '$baseUrl/organizations/$orgId/cameras/$cameraId/live?token=$encoded';
  }

  static Future<String?> authorizedMediaUrl(String path) async {
    final token = await getToken();
    if (token == null || path.isEmpty) return null;
    if (_resolvedBaseUrl == null) await ping();
    final encoded = Uri.encodeComponent(token);
    if (path.startsWith('http://') || path.startsWith('https://')) {
      final sep = path.contains('?') ? '&' : '?';
      return '$path${sep}token=$encoded';
    }
    return '$baseUrl$path?token=$encoded';
  }

  static const _defaultTimeout = Duration(seconds: 15);

  static Future<http.Response> get(String path, {Duration? timeout}) async {
    final token = await getToken();
    return _send(
      (base) => http
          .get(
            Uri.parse('$base$path'),
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-cache',
              'Pragma': 'no-cache',
              if (token != null) 'Authorization': 'Bearer $token',
            },
          )
          .timeout(timeout ?? _defaultTimeout),
    );
  }

  static Future<http.Response> post(
    String path,
    Map<String, dynamic> body, {
    Duration? timeout,
  }) async {
    final token = await getToken();
    return _send(
      (base) => http
          .post(
            Uri.parse('$base$path'),
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-cache',
              if (token != null) 'Authorization': 'Bearer $token',
            },
            body: jsonEncode(body),
          )
          .timeout(timeout ?? _defaultTimeout),
    );
  }

  static Future<http.Response> patch(
    String path,
    Map<String, dynamic> body,
  ) async {
    final token = await getToken();
    return _send(
      (base) => http
          .patch(
            Uri.parse('$base$path'),
            headers: {
              'Content-Type': 'application/json',
              if (token != null) 'Authorization': 'Bearer $token',
            },
            body: jsonEncode(body),
          )
          .timeout(_defaultTimeout),
    );
  }

  static Future<http.Response> delete(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final token = await getToken();
    return _send(
      (base) => http
          .delete(
            Uri.parse('$base$path'),
            headers: {
              'Content-Type': 'application/json',
              if (token != null) 'Authorization': 'Bearer $token',
            },
            body: body == null ? null : jsonEncode(body),
          )
          .timeout(_defaultTimeout),
    );
  }

  static Future<http.Response> uploadFile(
    String path, {
    required List<int> bytes,
    required String fileName,
    required Map<String, String> fields,
  }) async {
    final token = await getToken();
    return _send((base) async {
      final request = http.MultipartRequest('POST', Uri.parse('$base$path'));
      if (token != null) {
        request.headers['Authorization'] = 'Bearer $token';
      }
      request.fields.addAll(fields);
      request.files.add(
        http.MultipartFile.fromBytes('file', bytes, filename: fileName),
      );
      final streamed = await request.send().timeout(
        const Duration(seconds: 45),
      );
      return http.Response.fromStream(streamed);
    });
  }

  static String _errorMessage(http.Response res, Map<String, dynamic>? body) {
    final message = body?['message'];
    if (message is String) return message;
    if (message is List && message.isNotEmpty) return message.first.toString();
    return 'Kirish muvaffaqiyatsiz (${res.statusCode})';
  }

  static String? messageFromBody(String raw) {
    try {
      final body = jsonDecode(raw);
      if (body is Map && body['message'] != null) {
        final message = body['message'];
        if (message is String) return message;
        if (message is List && message.isNotEmpty) return message.first.toString();
      }
    } catch (_) {}
    return null;
  }

  static String? studyEndedMessage(http.Response res) {
    if (res.statusCode != 401 && res.statusCode != 403) return null;
    final msg = messageFromBody(res.body) ?? '';
    if (msg.contains('STUDY_ENDED')) {
      return msg.replaceFirst(RegExp(r'^STUDY_ENDED:\s*'), '');
    }
    return null;
  }

  static String displayAuthError(String raw) {
    return raw.replaceFirst(RegExp(r'^STUDY_ENDED:\s*'), '');
  }

  static Future<Map<String, dynamic>> login(
    String login,
    String password,
  ) async {
    try {

      final res = await _send(
        (base) => http
            .post(
              Uri.parse('$base/auth/login'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode({
                'login': login,
                'password': password,
                'client': 'app',
              }),
            )
            .timeout(const Duration(seconds: 12)),
      );
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 && res.statusCode != 201) {
        throw Exception(
          _errorMessage(res, body is Map<String, dynamic> ? body : null),
        );
      }
      return body as Map<String, dynamic>;
    } on http.ClientException catch (e) {
      final msg = e.message.toLowerCase();
      if (msg.contains('connection timed out') ||
          msg.contains('failed host lookup') ||
          msg.contains('connection refused') ||
          msg.contains('network is unreachable')) {
        throw Exception('Serverga ulanib bo\'lmadi.\n$connectionHint');
      }
      throw Exception('Tarmoq xatosi: ${e.message}');
    } on SocketException catch (e) {
      throw Exception(
        'Serverga ulanib bo\'lmadi.\n$connectionHint\n(${e.message})',
      );
    } on TimeoutException {
      throw Exception('Serverga ulanish vaqti tugadi.\n$connectionHint');
    }
  }
}
