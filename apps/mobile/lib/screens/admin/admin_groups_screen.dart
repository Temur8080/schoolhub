import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminGroupsScreen extends StatefulWidget {
  /// `intake == true` — Guruh yig‘ish (yaratish + tasdiqlash).
  /// `retraining == true` — Qayta tayyorlash (RETRAINING guruhlar).
  /// aks holda — tasdiqlangan Guruhlar katalogi.
  const AdminGroupsScreen({
    super.key,
    this.intake = false,
    this.retraining = false,
  });

  final bool intake;
  final bool retraining;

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
  bool get _isCatalog => !widget.intake && !widget.retraining;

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
    final status = widget.retraining
        ? 'open'
        : (widget.intake ? 'forming' : 'confirmed');
    final kind = widget.retraining
        ? 'RETRAINING'
        : 'STANDARD';
    final sep = bq.isEmpty ? '?' : '&';
    final path = bq.isEmpty
        ? '/organizations/$orgId/groups?status=$status&kind=$kind'
        : '/organizations/$orgId/groups$bq${sep}status=$status&kind=$kind';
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
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _loading = false;
    });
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
      builder: (_) => _NewGroupSheet(kind: widget.retraining ? 'RETRAINING' : 'STANDARD'),
    );
    if (created == true && mounted) await _load();
  }

  bool get _isIntakeMode => widget.intake || widget.retraining;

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

  Future<void> _confirm(Map<String, dynamic> group) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminConfirmGroupTitle),
        content: Text(l10n.adminConfirmGroupBodyIntake),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.adminConfirmGroup),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/groups/${group['id']}/confirm',
      {},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    final sent = (res.data is Map ? (res.data as Map)['smsSent'] : null)?.toString() ?? '0';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.adminGroupConfirmSmsSent(sent))),
    );
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: widget.retraining
          ? l10n.adminRetraining
          : (widget.intake ? l10n.adminGroupIntake : l10n.groups),
      subtitle: widget.retraining
          ? l10n.adminRetrainingSubtitle
          : (widget.intake
              ? l10n.adminGroupIntakeSubtitle
              : l10n.adminItemCount('${_items.length}')),
      floatingActionButton: _isIntakeMode && _canManage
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
                          message: widget.retraining
                              ? l10n.adminRetrainingEmpty
                              : (widget.intake
                                  ? l10n.adminGroupIntakeEmpty
                                  : l10n.adminGroupsEmpty),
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
                              final isForming = g['confirmedAt'] == null;
                              final countRaw = g['studentCount'] ??
                                  g['_count']?['students'] ??
                                  0;
                              final countNum = countRaw is num
                                  ? countRaw.toInt()
                                  : int.tryParse('$countRaw') ?? 0;
                              final count = '$countNum';
                              final studentsLine = _isIntakeMode
                                  ? l10n.adminStudentsCount(count)
                                  : (active
                                      ? l10n.adminStudentsCount(count)
                                      : '${l10n.adminStudentsCount(count)} · ${l10n.adminCompleted}');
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
                                        if (_isIntakeMode &&
                                            isForming &&
                                            _canManage &&
                                            countNum > 0)
                                          IconButton(
                                            tooltip: l10n.adminConfirmGroup,
                                            onPressed: () => _confirm(g),
                                            icon: const Icon(
                                              Icons.verified_outlined,
                                            ),
                                          ),
                                        if (_isCatalog &&
                                            _canSendContract &&
                                            active)
                                          IconButton(
                                            tooltip: l10n.adminSendContract,
                                            onPressed: () => _sendContracts(g),
                                            icon: const Icon(
                                              Icons.description_outlined,
                                            ),
                                          ),
                                        if (_isCatalog &&
                                            _canManage &&
                                            active)
                                          IconButton(
                                            tooltip: l10n.adminFinish,
                                            onPressed: () => _complete(g),
                                            icon: const Icon(
                                              Icons.flag_outlined,
                                            ),
                                          ),
                                        if (_isIntakeMode &&
                                            isForming &&
                                            _canManage)
                                          IconButton(
                                            tooltip: l10n.adminFinish,
                                            onPressed: () => _complete(g),
                                            icon: const Icon(
                                              Icons.close,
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
                                    if (_isIntakeMode && isForming)
                                      Text(
                                        countNum > 0
                                            ? l10n.adminGroupConfirmWaiting
                                            : (widget.retraining
                                                ? l10n.adminRetrainingEmptyHint
                                                : l10n.adminGroupIntakeEmptyHint),
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          color: countNum > 0
                                              ? AppColors.warning
                                              : AppColors.textMuted,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    if (widget.retraining && !isForming)
                                      Text(
                                        l10n.adminRetrainingActive,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          color: AppColors.success,
                                          fontWeight: FontWeight.w600,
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
  const _NewGroupSheet({this.kind = 'STANDARD'});

  final String kind;

  @override
  State<_NewGroupSheet> createState() => _NewGroupSheetState();
}

class _NewGroupSheetState extends State<_NewGroupSheet> {
  final _name = TextEditingController();
  final _category = TextEditingController(text: 'B');
  final _maxStudents = TextEditingController(text: '24');
  late final TextEditingController _start;
  late final TextEditingController _end;
  String _leaderId = '';
  String _theoryTeacherId = '';
  final Set<String> _instructorIds = {};
  List<Map<String, dynamic>> _leaders = [];
  List<Map<String, dynamic>> _teachers = [];
  bool _loadingStaff = true;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    final end = now.add(const Duration(days: 120));
    _start = TextEditingController(text: _iso(now));
    _end = TextEditingController(text: _iso(end));
    _loadStaff();
  }

  String _iso(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  String _person(Map<String, dynamic> u) =>
      '${u['firstName'] ?? ''} ${u['lastName'] ?? ''}'.trim();

  Future<void> _loadStaff() async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      if (mounted) setState(() => _loadingStaff = false);
      return;
    }
    final q = AdminOrg.branchQuery();
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/groups/leader-candidates$q'),
      AdminOrg.getJson('/organizations/$orgId/groups/teacher-candidates$q'),
    ]);
    if (!mounted) return;
    setState(() {
      _leaders = AdminOrg.asList(
        results[0].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _teachers = AdminOrg.asList(
        results[1].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _loadingStaff = false;
    });
  }

  List<Map<String, dynamic>> get _theoryTeachers => _teachers
      .where((t) => t['role'] == 'THEORY_TEACHER' || t['role'] == null)
      .toList();

  List<Map<String, dynamic>> get _instructors =>
      _teachers.where((t) => t['role'] == 'INSTRUCTOR').toList();

  Future<void> _pickDate(TextEditingController c) async {
    final now = DateTime.now();
    final parsed = DateTime.tryParse(c.text);
    final picked = await showDatePicker(
      context: context,
      initialDate: parsed ?? now,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 5),
    );
    if (picked != null) {
      setState(() => c.text = _iso(picked));
    }
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (_name.text.trim().isEmpty) {
      setState(() => _error = l10n.adminGroupNameRequired);
      return;
    }
    if (_start.text.isEmpty || _end.text.isEmpty) {
      setState(() => _error = l10n.adminDatesRequired);
      return;
    }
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
      'name': _name.text.trim(),
      'category': _category.text.trim().isEmpty ? 'B' : _category.text.trim(),
      'maxStudents': int.tryParse(_maxStudents.text.trim()) ?? 24,
      'startDate': _start.text,
      'endDate': _end.text,
      'kind': widget.kind,
      if (_leaderId.isNotEmpty) 'leaderId': _leaderId,
      if (_theoryTeacherId.isNotEmpty) 'theoryTeacherId': _theoryTeacherId,
      if (_instructorIds.isNotEmpty) 'instructorIds': _instructorIds.toList(),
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
    _name.dispose();
    _category.dispose();
    _maxStudents.dispose();
    _start.dispose();
    _end.dispose();
    super.dispose();
  }

  Widget _dateField(String label, TextEditingController c) {
    return TextField(
      controller: c,
      readOnly: true,
      decoration: InputDecoration(labelText: label),
      onTap: () => _pickDate(c),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theoryOptions = _theoryTeachers.isNotEmpty
        ? _theoryTeachers
        : _teachers;
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.88,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.adminNewGroup,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.adminNewGroupHint,
                    style: TextStyle(
                      fontSize: 12.5,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
                children: [
                  if (_error != null) ...[
                    Text(_error!, style: TextStyle(color: AppColors.danger)),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: _name,
                    autofocus: true,
                    decoration: InputDecoration(labelText: l10n.adminNameLabel),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _category,
                          decoration: InputDecoration(
                            labelText: l10n.adminCategoryLabel,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: _maxStudents,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(
                            labelText: l10n.adminMaxStudentsLabel,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _dateField(l10n.adminStartDateLabel, _start),
                      ),
                      const SizedBox(width: 10),
                      Expanded(child: _dateField(l10n.adminEndDateLabel, _end)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    l10n.adminGroupExpiryHint,
                    style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 16),
                  if (_loadingStaff)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 12),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else ...[
                    DropdownButtonFormField<String>(
                      initialValue: _leaderId.isEmpty ? '' : _leaderId,
                      decoration: InputDecoration(
                        labelText: l10n.adminGroupLeaderLabel,
                      ),
                      items: [
                        DropdownMenuItem(
                          value: '',
                          child: Text(l10n.adminUnassigned),
                        ),
                        ..._leaders.map(
                          (u) => DropdownMenuItem(
                            value: u['id']?.toString() ?? '',
                            child: Text(_person(u)),
                          ),
                        ),
                      ],
                      onChanged: (v) => setState(() => _leaderId = v ?? ''),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: _theoryTeacherId.isEmpty
                          ? ''
                          : _theoryTeacherId,
                      decoration: InputDecoration(
                        labelText: l10n.adminTheoryTeacherLabel,
                      ),
                      items: [
                        DropdownMenuItem(
                          value: '',
                          child: Text(l10n.adminUnassigned),
                        ),
                        ...theoryOptions.map(
                          (u) => DropdownMenuItem(
                            value: u['id']?.toString() ?? '',
                            child: Text(_person(u)),
                          ),
                        ),
                      ],
                      onChanged: (v) =>
                          setState(() => _theoryTeacherId = v ?? ''),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      l10n.adminInstructorsPractical,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 6),
                    if (_instructors.isEmpty)
                      Text(
                        l10n.adminNoInstructorsYet,
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 13,
                        ),
                      )
                    else
                      ..._instructors.map((u) {
                        final id = u['id']?.toString() ?? '';
                        return CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          value: _instructorIds.contains(id),
                          title: Text(_person(u)),
                          onChanged: (v) {
                            setState(() {
                              if (v == true) {
                                _instructorIds.add(id);
                              } else {
                                _instructorIds.remove(id);
                              }
                            });
                          },
                        );
                      }),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _saving
                          ? null
                          : () => Navigator.pop(context, false),
                      child: Text(l10n.cancel),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: _saving ? null : _submit,
                      child: Text(
                        _saving ? l10n.saving : l10n.adminCreate,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
