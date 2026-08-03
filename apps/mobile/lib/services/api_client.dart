import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform, SocketException;
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiClient {

  static const _devHost = '192.168.1.9';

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
    if (!kIsWeb && Platform.isAndroid) {
      switch (_apiMode) {
        case 'usb':
          return ['http://127.0.0.1:3001/api/v1'];
        case 'emulator':
          return ['http://10.0.2.2:3001/api/v1'];
        case 'wifi':
          return [lan];
        default:
          if (kReleaseMode) {
            return [
              'https://mcontrol.uz/api/v1',
              lan,
            ];
          }
          return [
            'http://127.0.0.1:3001/api/v1',
            'http://10.0.2.2:3001/api/v1',
            lan,
          ];
      }
    }
    return [lan];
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
    return 'Emulator: 10.0.2.2 · Wi-Fi: $_devHost · '
        'USB: adb reverse tcp:3001 tcp:3001';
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

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('token');
  }

  static Future<void> setToken(String token, Map<String, dynamic> user) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('token', token);
    await prefs.setString('user', jsonEncode(user));
  }

  static Future<void> clearAuth() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('token');
    await prefs.remove('user');
  }

  static Future<Map<String, dynamic>?> getUser() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('user');
    if (raw == null) return null;
    return jsonDecode(raw) as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>?> refreshUser() async {
    final res = await get('/app/me');
    if (res.statusCode != 200) return getUser();
    final me = jsonDecode(res.body) as Map<String, dynamic>;
    final existing = await getUser();
    final merged = <String, dynamic>{...?existing, ...me};
    final token = await getToken();
    if (token != null) {
      await setToken(token, merged);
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

  static Future<http.Response> get(String path) async {
    final token = await getToken();
    return _send(
      (base) => http.get(
        Uri.parse('$base$path'),
        headers: {
          'Content-Type': 'application/json',
          if (token != null) 'Authorization': 'Bearer $token',
        },
      ),
    );
  }

  static Future<http.Response> post(
    String path,
    Map<String, dynamic> body,
  ) async {
    final token = await getToken();
    return _send(
      (base) => http.post(
        Uri.parse('$base$path'),
        headers: {
          'Content-Type': 'application/json',
          if (token != null) 'Authorization': 'Bearer $token',
        },
        body: jsonEncode(body),
      ),
    );
  }

  static Future<http.Response> patch(
    String path,
    Map<String, dynamic> body,
  ) async {
    final token = await getToken();
    return _send(
      (base) => http.patch(
        Uri.parse('$base$path'),
        headers: {
          'Content-Type': 'application/json',
          if (token != null) 'Authorization': 'Bearer $token',
        },
        body: jsonEncode(body),
      ),
    );
  }

  static Future<http.Response> delete(String path) async {
    final token = await getToken();
    return _send(
      (base) => http.delete(
        Uri.parse('$base$path'),
        headers: {
          'Content-Type': 'application/json',
          if (token != null) 'Authorization': 'Bearer $token',
        },
      ),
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
