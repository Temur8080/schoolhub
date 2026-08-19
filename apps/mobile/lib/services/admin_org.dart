import 'dart:convert';

import 'active_branch_service.dart';
import 'api_client.dart';

class AdminOrg {
  static Future<String?> orgId() async {
    final user = await ApiClient.getUser();
    return user?['organizationId'] as String?;
  }

  static Future<Map<String, dynamic>?> user() => ApiClient.getUser();

  static String branchQuery({bool leadingAmp = false}) {
    final id = ActiveBranchService.instance.activeBranchId;
    if (id == null || id.isEmpty) return '';
    return leadingAmp
        ? '&branchId=${Uri.encodeComponent(id)}'
        : '?branchId=${Uri.encodeComponent(id)}';
  }

  static List<dynamic> asList(dynamic body) {
    if (body is List) return body;
    if (body is Map && body['data'] is List) return body['data'] as List;
    return const [];
  }

  static String errorMessage(dynamic body, int status) {
    if (body is Map && body['message'] != null) {
      final m = body['message'];
      if (m is List) return m.join(', ');
      return m.toString();
    }
    return 'Xatolik ($status)';
  }

  static Future<({bool ok, dynamic data, String? error})> getJson(
    String path,
  ) async {
    final res = await ApiClient.get(path);
    dynamic data;
    try {
      data = jsonDecode(res.body);
    } catch (_) {
      data = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return (ok: true, data: data, error: null);
    }
    return (ok: false, data: data, error: errorMessage(data, res.statusCode));
  }

  static Future<({bool ok, dynamic data, String? error})> postJson(
    String path,
    Map<String, dynamic> body,
  ) async {
    final res = await ApiClient.post(path, body);
    dynamic data;
    try {
      data = jsonDecode(res.body);
    } catch (_) {
      data = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return (ok: true, data: data, error: null);
    }
    return (ok: false, data: data, error: errorMessage(data, res.statusCode));
  }

  static Future<({bool ok, dynamic data, String? error})> patchJson(
    String path,
    Map<String, dynamic> body,
  ) async {
    final res = await ApiClient.patch(path, body);
    dynamic data;
    try {
      data = jsonDecode(res.body);
    } catch (_) {
      data = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return (ok: true, data: data, error: null);
    }
    return (ok: false, data: data, error: errorMessage(data, res.statusCode));
  }

  static Future<({bool ok, dynamic data, String? error})> deleteJson(
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    final res = await ApiClient.delete(path, body);
    dynamic data;
    try {
      data = jsonDecode(res.body);
    } catch (_) {
      data = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return (ok: true, data: data, error: null);
    }
    return (ok: false, data: data, error: errorMessage(data, res.statusCode));
  }
}
