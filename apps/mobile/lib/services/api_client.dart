import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform, SocketException;
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../constants/app_brand.dart';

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
    const prod = AppBrand.apiUrl;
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
          // Release: faqat HTTPS. Shifrlanmagan LAN zaxira manzili token'ni
          // begona Wi-Fi tarmog'iga ochiq yuborishi mumkin edi.
          if (kReleaseMode) {
            return [prod];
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
      return [prod];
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
    return 'Prod: ${AppBrand.domain} · Emulator: 10.0.2.2 · Wi-Fi: $_devHost · '
        'USB local: adb reverse tcp:3001 tcp:3001';
  }

  /// Ilova ishlab turganda sessiya bekor bo'lsa (parol almashtirildi, hisob bloklandi,
  /// o'qish tugadi) chaqiriladi. Argument — foydalanuvchiga ko'rsatiladigan server xabari.
  static void Function(String? serverMessage)? onSessionExpired;
  static bool _sessionExpiredFired = false;

  static void _checkSessionExpired(
    http.Response response,
    String? path,
    String? token,
  ) {
    if (response.statusCode != 401 || token == null || path == null) return;
    // Login/OTP so'rovlari o'zining 401 xatosini o'zi ko'rsatadi.
    if (path.startsWith('/auth/')) return;
    // Javob kelguncha boshqa hisobga kirilgan bo'lsa — eski so'rov natijasini e'tiborsiz qoldiramiz.
    if (token != _cachedToken) return;
    if (_sessionExpiredFired) return;
    _sessionExpiredFired = true;
    final message = messageFromBody(response.body);
    scheduleMicrotask(() => onSessionExpired?.call(message));
  }

  static Future<http.Response> _send(
    Future<http.Response> Function(String baseUrl) request, {
    String? path,
    String? token,
  }) async {
    Object? lastNetworkError;
    for (final candidate in _orderedBaseUrls) {
      try {
        final response = await request(candidate);
        _resolvedBaseUrl = candidate;
        _checkSessionExpired(response, path, token);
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

  /// Ekranlar uchun: tarmoq xatosi (internet yo'q, timeout) exception emas,
  /// 503 javob sifatida qaytadi. Aks holda try/catch'siz ekranlarda
  /// `_loading`/`_saving` holati `true`da qotib qolardi (cheksiz spinner, o'chiq tugma).
  static Future<http.Response> _sendSafe(
    Future<http.Response> Function(String baseUrl) request, {
    String? path,
    String? token,
  }) async {
    try {
      return await _send(request, path: path, token: token);
    } on SocketException {
      return _networkErrorResponse();
    } on http.ClientException {
      return _networkErrorResponse();
    } on TimeoutException {
      return _networkErrorResponse();
    } on StateError {
      return _networkErrorResponse();
    }
  }

  static const networkErrorStatus = 503;

  static http.Response _networkErrorResponse() => http.Response(
        jsonEncode({
          'message':
              "Serverga ulanib bo'lmadi. Internet aloqasini tekshirib, qayta urinib ko'ring",
          'networkError': true,
        }),
        networkErrorStatus,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );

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

  /// Token Keychain / Android Keystore'da saqlanadi (oddiy SharedPreferences'da emas).
  /// `first_unlock` — ekran qulflangan paytda ham fon GPS xizmati tokenni o'qiy oladi.
  static const _secure = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );
  static const _secureTokenKey = 'auth_token';
  static const _legacyTokenKey = 'token';
  /// SharedPreferences'dagi belgi: o'chirib qayta o'rnatilganda prefs tozalanadi,
  /// iOS Keychain esa saqlanib qoladi — belgi bo'lmasa eski tokenni ishlatmaymiz.
  static const _secureMarkerKey = 'auth_token_secure';

  static Future<String?> _readSecureToken() async {
    try {
      return await _secure.read(key: _secureTokenKey);
    } catch (_) {
      // Keystore buzilgan (masalan zaxiradan tiklangan) — qayta login talab qilinadi.
      return null;
    }
  }

  static Future<String?> getToken() async {
    if (_cachedToken != null) return _cachedToken;
    final prefs = await _prefsInstance();
    final legacy = prefs.getString(_legacyTokenKey);
    if (legacy != null) {
      // Eski versiyadan migratsiya: foydalanuvchi tizimdan chiqib ketmaydi.
      try {
        await _secure.write(key: _secureTokenKey, value: legacy);
        await prefs.setBool(_secureMarkerKey, true);
        await prefs.remove(_legacyTokenKey);
      } catch (_) {}
      _cachedToken = legacy;
      return legacy;
    }
    if (prefs.getBool(_secureMarkerKey) != true) {
      try {
        await _secure.delete(key: _secureTokenKey);
      } catch (_) {}
      return null;
    }
    _cachedToken = await _readSecureToken();
    return _cachedToken;
  }

  static Future<void> setToken(String token, Map<String, dynamic> user) async {
    if (token != _cachedToken) _sessionExpiredFired = false;
    final clean = _sanitizeUser(user);
    final prefs = await _prefsInstance();
    if (token != _cachedToken || prefs.getBool(_secureMarkerKey) != true) {
      await _secure.write(key: _secureTokenKey, value: token);
      await prefs.setBool(_secureMarkerKey, true);
      await prefs.remove(_legacyTokenKey);
    }
    _cachedToken = token;
    _cachedUser = clean;
    await prefs.setString('user', jsonEncode(clean));
  }

  static Future<void> clearAuth() async {
    _cachedToken = null;
    _cachedUser = null;
    final prefs = await _prefsInstance();
    try {
      await _secure.delete(key: _secureTokenKey);
    } catch (_) {}
    await prefs.remove(_secureMarkerKey);
    await prefs.remove(_legacyTokenKey);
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
    return _sendSafe(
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
      path: path,
      token: token,
    );
  }

  static Future<http.Response> post(
    String path,
    Map<String, dynamic> body, {
    Duration? timeout,
  }) async {
    final token = await getToken();
    return _sendSafe(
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
      path: path,
      token: token,
    );
  }

  static Future<http.Response> patch(
    String path,
    Map<String, dynamic> body,
  ) async {
    final token = await getToken();
    return _sendSafe(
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
      path: path,
      token: token,
    );
  }

  static Future<http.Response> put(
    String path,
    Map<String, dynamic> body,
  ) async {
    final token = await getToken();
    return _sendSafe(
      (base) => http
          .put(
            Uri.parse('$base$path'),
            headers: {
              'Content-Type': 'application/json',
              if (token != null) 'Authorization': 'Bearer $token',
            },
            body: jsonEncode(body),
          )
          .timeout(_defaultTimeout),
      path: path,
      token: token,
    );
  }

  static Future<http.Response> delete(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final token = await getToken();
    return _sendSafe(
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
      path: path,
      token: token,
    );
  }

  static Future<http.Response> uploadFile(
    String path, {
    required List<int> bytes,
    required String fileName,
    required Map<String, String> fields,
  }) async {
    final token = await getToken();
    return _sendSafe((base) async {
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
    }, path: path, token: token);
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
