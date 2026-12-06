import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

/// Sinflar ro‘yxati: yaratish (daraja + harf + sinf rahbari), shartnoma yuborish, yakunlash.
class AdminGroupsScreen extends StatefulWidget {
  const AdminGroupsScreen({super.key});

  @override
  State<AdminGroupsScreen> createState() => _AdminGroupsScreenState();
}

class _AdminGroupsScreenState extends State<AdminGroupsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;

  @override
  void initState() {
    super.initState();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    _load(silent: true);
  }

  bool get _canManage => RoleAccess.canMutateGroups(_user);
  bool get _canSendContract => RoleAccess.canSendContract(_user);

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      _error = null;
    }
    _user = await AdminOrg.user();
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final sep = bq.isEmpty ? '?' : '&';
    final path = bq.isEmpty
        ? '/organizations/$orgId/groups?status=confirmed'
        : '/organizations/$orgId/groups$bq${sep}status=confirmed';
    final res = await AdminOrg.getJson(path);
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    setState(() {
      _items = AdminOrg.asList(
        res.data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
        // Faol → muddati o‘tgan → tugatilgan (web bilan bir xil; barqaror)
        ..sort((a, b) => _sortRank(a).compareTo(_sortRank(b)));
      _loading = false;
    });
  }

  /// Tugash sanasi o‘tgan, lekin hali yopilmagan sinf.
  bool _isOverdue(Map<String, dynamic> g) {
    if (g['isActive'] == false) return false;
    final end = DateTime.tryParse(g['endDate']?.toString() ?? '');
    if (end == null) return false;
    final now = DateTime.now();
    return end.toLocal().isBefore(DateTime(now.year, now.month, now.day));
  }

  int _sortRank(Map<String, dynamic> g) {
    if (g['isActive'] == false) return 2;
    return _isOverdue(g) ? 1 : 0;
  }

  String _fmtDate(dynamic raw) {
    final s = raw?.toString() ?? '';
    if (s.length >= 10) {
      final p = s.substring(0, 10).split('-');
      if (p.length == 3) return '${p[2]}.${p[1]}.${p[0]}';
    }
    return '—';
  }

  Future<void> _create() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (_) => const _NewGroupSheet(),
    );
    if (created == true && mounted) await _load();
  }

  Future<void> _complete(Map<String, dynamic> group) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminCompleteGroupTitle),
        content: Text(l10n.adminCompleteGroupBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.adminFinish),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final res = await AdminOrg.deleteJson(
      '/organizations/$orgId/groups/${group['id']}',
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Future<void> _sendContracts(Map<String, dynamic> group) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final name = group['name']?.toString() ?? '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminSendContract),
        content: Text(l10n.adminSendContractAsk(name)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.adminSendContract),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/groups/${group['id']}/contracts',
      {},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    final data = res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null;
    final sent = data?['sent']?.toString() ?? '0';
    final skipped = data?['skipped']?.toString() ?? '0';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.adminContractSent(sent, skipped))),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: l10n.groups,
      subtitle: l10n.adminItemCount('${_items.length}'),
      floatingActionButton: _canManage
          ? FloatingActionButton(
              onPressed: _create,
              child: const Icon(Icons.add),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null) AdminErrorBanner(message: _error!),
                Expanded(
                  child: _items.isEmpty
                      ? AdminEmpty(
                          message: l10n.adminGroupsEmpty,
                          onRetry: _load,
                        )
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.all(16),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final g = _items[i];
                              final leader = g['leader'] as Map?;
                              final leaderName = leader == null
                                  ? l10n.adminNoLeader
                                  : '${leader['firstName'] ?? ''} ${leader['lastName'] ?? ''}'
                                        .trim();
                              final active = g['isActive'] != false;
                              final countRaw = g['studentCount'] ??
                                  g['_count']?['students'] ??
                                  0;
                              final countNum = countRaw is num
                                  ? countRaw.toInt()
                                  : int.tryParse('$countRaw') ?? 0;
                              final count = '$countNum';
                              final studentsLine = active
                                  ? l10n.adminStudentsCount(count)
                                  : '${l10n.adminStudentsCount(count)} · ${l10n.adminCompleted}';
                              return PremiumCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        ListNo(i + 1),
                                        Expanded(
                                          child: Text(
                                            g['name']?.toString() ?? '',
                                            style: TextStyle(
                                              fontWeight: FontWeight.w800,
                                              color: AppColors.text,
                                            ),
                                          ),
                                        ),
                                        if (_canSendContract &&
                                            active)
                                          IconButton(
                                            tooltip: l10n.adminSendContract,
                                            onPressed: () => _sendContracts(g),
                                            icon: const Icon(
                                              Icons.description_outlined,
                                            ),
                                          ),
                                        if (_canManage && active)
                                          IconButton(
                                            tooltip: l10n.adminFinish,
                                            onPressed: () => _complete(g),
                                            icon: const Icon(
                                              Icons.flag_outlined,
                                            ),
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '$leaderName · ${_fmtDate(g['startDate'])} — ${_fmtDate(g['endDate'])}',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        color: AppColors.textMuted,
                                      ),
                                    ),
                                    Text(
                                      studentsLine,
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        color: AppColors.textMuted,
                                      ),
                                    ),
                                    if (_isOverdue(g))
                                      Text(
                                        l10n.adminGroupOverdue,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          color: AppColors.warning,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                ),
              ],
            ),
    );
  }
}

class _NewGroupSheet extends StatefulWidget {
  const _NewGroupSheet();

  @override
  State<_NewGroupSheet> createState() => _NewGroupSheetState();
}

/// Yangi sinf: daraja (1–11) + harf → nom "7-A"; o‘quv yili — joriy (server o‘zi qo‘yadi).
class _NewGroupSheetState extends State<_NewGroupSheet> {
  int _gradeLevel = 1;
  final _letter = TextEditingController(text: 'A');
  final _maxStudents = TextEditingController(text: '30');
  String _leaderId = '';
  List<Map<String, dynamic>> _leaders = [];
  bool _loadingStaff = true;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadStaff();
  }

  String _person(Map<String, dynamic> u) =>
      '${u['lastName'] ?? ''} ${u['firstName'] ?? ''}'.trim();

  Future<void> _loadStaff() async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      if (mounted) setState(() => _loadingStaff = false);
      return;
    }
    final q = AdminOrg.branchQuery();
    final res = await AdminOrg.getJson('/organizations/$orgId/groups/leader-candidates$q');
    if (!mounted) return;
    setState(() {
      _leaders = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loadingStaff = false;
    });
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    setState(() {
      _saving = true;
      _error = null;
    });
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() {
        _saving = false;
        _error = l10n.fleetOrgNotFound;
      });
      return;
    }
    final body = <String, dynamic>{
      'gradeLevel': _gradeLevel,
      if (_letter.text.trim().isNotEmpty) 'letter': _letter.text.trim().toUpperCase(),
      'maxStudents': int.tryParse(_maxStudents.text.trim()) ?? 30,
      if (_leaderId.isNotEmpty) 'leaderId': _leaderId,
    };
    final active = await AdminOrg.user();
    final bq = AdminOrg.branchQuery();
    if (bq.contains('branchId=')) {
      body['branchId'] = Uri.decodeComponent(bq.split('branchId=').last);
    } else if (active?['branchId'] != null) {
      body['branchId'] = active!['branchId'];
    }
    final res = await AdminOrg.postJson('/organizations/$orgId/groups', body);
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _saving = false;
        _error = res.error ?? l10n.adminGenericError;
      });
      return;
    }
    Navigator.pop(context, true);
  }

  @override
  void dispose() {
    _letter.dispose();
    _maxStudents.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    final preview = '$_gradeLevel-${_letter.text.trim().toUpperCase()}';
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
            child: Text(
              '${l10n.adminNewGroup} · $preview',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null) ...[
                  Text(_error!, style: TextStyle(color: AppColors.danger)),
                  const SizedBox(height: 10),
                ],
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        initialValue: _gradeLevel,
                        decoration: InputDecoration(labelText: l10n.adminGradeLevelLabel),
                        items: [
                          for (var g = 1; g <= 11; g++)
                            DropdownMenuItem(value: g, child: Text('$g')),
                        ],
                        onChanged: (v) => setState(() => _gradeLevel = v ?? 1),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _letter,
                        maxLength: 2,
                        textCapitalization: TextCapitalization.characters,
                        decoration: InputDecoration(labelText: l10n.adminLetterLabel, counterText: ''),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: _maxStudents,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(labelText: l10n.adminMaxStudentsLabel),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (_loadingStaff)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else
                  DropdownButtonFormField<String>(
                    initialValue: _leaderId,
                    decoration: InputDecoration(labelText: l10n.adminGroupLeaderLabel),
                    items: [
                      DropdownMenuItem(value: '', child: Text(l10n.adminUnassigned)),
                      ..._leaders.map(
                        (u) => DropdownMenuItem(
                          value: u['id']?.toString() ?? '',
                          child: Text(_person(u)),
                        ),
                      ),
                    ],
                    onChanged: (v) => setState(() => _leaderId = v ?? ''),
                  ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _saving ? null : () => Navigator.pop(context, false),
                    child: Text(l10n.cancel),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: _saving ? null : _submit,
                    child: Text(_saving ? l10n.saving : l10n.adminCreate),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
