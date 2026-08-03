import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'api_client.dart';
import 'app_preferences.dart';
import 'role_access.dart';

class ActiveBranchService extends ChangeNotifier {
  ActiveBranchService._();
  static final ActiveBranchService instance = ActiveBranchService._();

  List<Map<String, dynamic>> _branches = [];
  String? _storedBranchId;
  Map<String, dynamic>? _user;
  String? _orgId;
  bool _loading = false;
  bool _loaded = false;

  List<Map<String, dynamic>> get branches =>
      List.unmodifiable(_branches.where((b) => b['isActive'] != false));

  bool get loading => _loading;

  bool get isMultiBranch => RoleAccess.hasMultipleBranches(branches);

  bool get showSelector =>
      RoleAccess.isOrgAdmin(_user) && isMultiBranch;

  String? get activeBranchId {
    if (!isMultiBranch) return null;
    return _storedBranchId;
  }

  String get branchQuery {
    final id = activeBranchId;
    if (id == null || id.isEmpty) return '';
    return '?branchId=${Uri.encodeComponent(id)}';
  }

  String? get activeBranchName {
    final id = activeBranchId;
    if (id == null || id.isEmpty) return null;
    for (final b in branches) {
      if (b['id'] == id) return b['name'] as String? ?? '';
    }
    return null;
  }

  Future<void> ensureLoaded({Map<String, dynamic>? user}) async {
    final u = user ?? await ApiClient.getUser();
    _user = u;
    final orgId = u?['organizationId'] as String?;

    if (!RoleAccess.isOrgAdmin(u)) {
      final locked = u?['branchId'] as String?;
      if (_storedBranchId != locked || _branches.isNotEmpty) {
        _storedBranchId = locked;
        _branches = [];
        _orgId = orgId;
        _loaded = true;
        notifyListeners();
      }
      return;
    }

    if (_loaded && !_loading && _orgId == orgId) return;

    await refresh(user: u);
  }

  Future<void> refresh({Map<String, dynamic>? user}) async {
    final u = user ?? await ApiClient.getUser();
    _user = u;
    final orgId = u?['organizationId'] as String?;
    _orgId = orgId;

    if (!RoleAccess.isOrgAdmin(u) || orgId == null) {
      _branches = [];
      _storedBranchId = u?['branchId'] as String?;
      _loaded = true;
      notifyListeners();
      return;
    }

    _loading = true;
    notifyListeners();

    try {
      final stored = await AppPreferences.getActiveBranchId();
      final res = await ApiClient.get('/organizations/$orgId/branches');
      if (res.statusCode == 200) {
        final list = jsonDecode(res.body) as List<dynamic>;
        _branches = list
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      } else {
        _branches = [];
      }

      final active = branches;
      var next = stored;
      if (next != null &&
          next.isNotEmpty &&
          !active.any((b) => b['id'] == next)) {
        next = null;
        await AppPreferences.setActiveBranchId(null);
      }
      if (active.length <= 1) {
        next = null;
        await AppPreferences.setActiveBranchId(null);
      }
      _storedBranchId = (next == null || next.isEmpty) ? null : next;
    } catch (_) {
      _branches = [];
      _storedBranchId = null;
    } finally {
      _loading = false;
      _loaded = true;
      notifyListeners();
    }
  }

  Future<void> setActiveBranchId(String? id) async {
    if (!isMultiBranch) {
      _storedBranchId = null;
      await AppPreferences.setActiveBranchId(null);
      notifyListeners();
      return;
    }
    final next = (id == null || id.isEmpty) ? null : id;
    if (_storedBranchId == next) return;
    _storedBranchId = next;
    await AppPreferences.setActiveBranchId(next);
    notifyListeners();
  }
}
