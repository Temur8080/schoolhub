import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';

class AdminExamsScreen extends StatefulWidget {
  const AdminExamsScreen({super.key});

  @override
  State<AdminExamsScreen> createState() => _AdminExamsScreenState();
}

class _AdminExamsScreenState extends State<AdminExamsScreen> {
  List<Map<String, dynamic>> _items = [];
  Map<String, dynamic>? _summary;
  List<Map<String, dynamic>> _groups = [];
  bool _loading = true;
  String? _error;
  String _examType = '';
  String _status = '';
  final String _groupId = '';
  late DateTime _month;

  static const _types = <String, String>{
    'THEORY': 'Nazariy',
    'AREA': 'Amaliy',
  };

  String _typeLabel(String? type) {
    if (type == null || type.isEmpty) return '—';
    if (type == 'ROAD') return 'Amaliy';
    return _types[type] ?? type;
  }

  static const _statuses = <String, String>{
    'ATTENDED': 'Ketgan',
    'PASSED': 'O‘tdi',
    'FAILED': 'O‘tmadi',
    'NO_SHOW': 'Kelmagan',
  };

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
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
    unawaited(_load(silent: true));
  }

  String _fmtDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  (String, String) _dateRange() {
    final from = DateTime(_month.year, _month.month, 1);
    final to = DateTime(_month.year, _month.month + 1, 0);
    return (_fmtDate(from), _fmtDate(to));
  }

  String _person(Map<String, dynamic>? s) {
    if (s == null) return '—';
    final name =
        '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
    return name.isEmpty ? '—' : name;
  }

  Future<void> _load({bool silent = false}) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = l10n.adminGenericError;
      });
      return;
    }
    if (!silent) setState(() => _loading = true);
    final (from, to) = _dateRange();
    final branch = AdminOrg.branchQuery(leadingAmp: true);
    final filter = StringBuffer('from=$from&to=$to&limit=100$branch');
    if (_examType.isNotEmpty) filter.write('&examType=$_examType');
    if (_status.isNotEmpty) filter.write('&status=$_status');
    if (_groupId.isNotEmpty) filter.write('&groupId=$_groupId');

    final listRes = await AdminOrg.getJson(
      '/organizations/$orgId/exams?$filter',
    );
    final sumRes = await AdminOrg.getJson(
      '/organizations/$orgId/exams/summary?from=$from&to=$to$branch${_groupId.isNotEmpty ? '&groupId=$_groupId' : ''}',
    );
    final groupsRes = await AdminOrg.getJson(
      '/organizations/$orgId/groups?kind=STANDARD&status=active',
    );
    if (!mounted) return;
    if (!listRes.ok) {
      setState(() {
        _loading = false;
        _error = listRes.error ?? l10n.adminGenericError;
      });
      return;
    }
    final data = listRes.data is Map
        ? Map<String, dynamic>.from(listRes.data as Map)
        : <String, dynamic>{};
    setState(() {
      _items = AdminOrg.asList(data['data'])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _summary = sumRes.ok && sumRes.data is Map
          ? Map<String, dynamic>.from(sumRes.data as Map)
          : null;
      _groups = groupsRes.ok
          ? AdminOrg.asList(groupsRes.data)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : [];
      _loading = false;
      _error = null;
    });
  }

  Future<void> _openSendSheet() async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;

    var groupId = _groupId;
    var date = _fmtDate(DateTime.now());
    var sendSms = true;
    var candidates = <Map<String, dynamic>>[];
    var selected = <String>{};
    var loading = true;

    Future<List<Map<String, dynamic>>> fetchCandidates(String gId) async {
      final branch = AdminOrg.branchQuery(leadingAmp: true);
      final q = StringBuffer('examType=THEORY$branch');
      if (gId.isNotEmpty) q.write('&groupId=$gId');
      final res = await AdminOrg.getJson(
        '/organizations/$orgId/exams/candidates?$q',
      );
      if (!res.ok) return [];
      return AdminOrg.asList(res.data is Map ? (res.data as Map)['data'] : res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    }

    candidates = await fetchCandidates(groupId);
    loading = false;
    if (!mounted) return;

    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            Future<void> reload(String gId) async {
              setLocal(() => loading = true);
              final list = await fetchCandidates(gId);
              if (!ctx.mounted) return;
              setLocal(() {
                candidates = list;
                selected = {};
                loading = false;
              });
            }

            final bottom = MediaQuery.of(ctx).viewInsets.bottom;
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.adminExamsSendTitle,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: groupId.isEmpty ? '' : groupId,
                    decoration: InputDecoration(
                      labelText: l10n.notifyStudentsGroup,
                      isDense: true,
                      border: const OutlineInputBorder(),
                    ),
                    items: [
                      DropdownMenuItem(value: '', child: Text(l10n.adminExamsAllGroups)),
                      for (final g in _groups)
                        DropdownMenuItem(
                          value: g['id']?.toString() ?? '',
                          child: Text(g['name']?.toString() ?? ''),
                        ),
                    ],
                    onChanged: (v) {
                      final next = v ?? '';
                      setLocal(() => groupId = next);
                      unawaited(reload(next));
                    },
                  ),
                  const SizedBox(height: 10),
                  Text(l10n.adminExamsDate, style: TextStyle(color: AppColors.textMuted, fontSize: 12.5)),
                  const SizedBox(height: 4),
                  OutlinedButton(
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: DateTime.tryParse(date) ?? DateTime.now(),
                        firstDate: DateTime(2020),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setLocal(() => date = _fmtDate(picked));
                      }
                    },
                    child: Text(date),
                  ),
                  const SizedBox(height: 4),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                    value: sendSms,
                    onChanged: (v) => setLocal(() => sendSms = v ?? true),
                    title: Text(l10n.adminExamsSendSms),
                    controlAffinity: ListTileControlAffinity.leading,
                  ),
                  const SizedBox(height: 6),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.of(ctx).size.height * 0.35,
                    ),
                    child: loading
                        ? const Center(child: CircularProgressIndicator())
                        : candidates.isEmpty
                            ? Text(
                                l10n.adminExamsNoCandidates,
                                style: TextStyle(color: AppColors.textMuted),
                              )
                            : ListView.builder(
                                shrinkWrap: true,
                                itemCount: candidates.length,
                                itemBuilder: (_, i) {
                                  final c = candidates[i];
                                  final id = c['id']?.toString() ?? '';
                                  final checked = selected.contains(id);
                                  return CheckboxListTile(
                                    dense: true,
                                    value: checked,
                                    onChanged: (v) {
                                      setLocal(() {
                                        if (v == true) {
                                          selected.add(id);
                                        } else {
                                          selected.remove(id);
                                        }
                                      });
                                    },
                                    title: Text(_person(c)),
                                    subtitle: Text(
                                      (c['group'] as Map?)?['name']?.toString() ?? '',
                                    ),
                                  );
                                },
                              ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: selected.isEmpty
                        ? null
                        : () => Navigator.pop(ctx, true),
                    child: Text(l10n.adminExamsSave),
                  ),
                ],
              ),
            );
          },
        );
      },
    );

    if (ok != true || selected.isEmpty) return;
    final body = <String, dynamic>{
      'studentIds': selected.toList(),
      'examinedAt': date,
      'sendSms': sendSms,
    };
    if (groupId.isNotEmpty) body['groupId'] = groupId;
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/exams/schedule',
      body,
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    final data = res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null;
    final students = data?['students']?.toString() ?? '${selected.length}';
    final sms = data?['smsSent']?.toString();
    final msg = sendSms && sms != null
        ? l10n.adminExamsScheduledSms(students, sms)
        : l10n.adminExamsScheduled(students);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    await _load();
  }

  Future<void> _quickResult(Map<String, dynamic> row, String status) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    final id = row['id']?.toString();
    if (orgId == null || id == null) return;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/exams/$id',
      {'status': status, 'graduateIfComplete': true},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    final graduated = res.data is Map && (res.data as Map)['graduated'] == true;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          graduated ? l10n.adminExamsGraduated : l10n.adminExamsSaved,
        ),
      ),
    );
    await _load();
  }

  Future<void> _setResult(Map<String, dynamic> row) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final id = row['id']?.toString();
    if (id == null || !mounted) return;

    var status = 'PASSED';
    final scoreCtrl = TextEditingController(
      text: row['score']?.toString() ?? '',
    );
    final protocolCtrl = TextEditingController(
      text: row['protocolNo']?.toString() ?? '',
    );

    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            final bottom = MediaQuery.of(ctx).viewInsets.bottom;
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.adminExamsResultTitle,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${_person(row['student'] is Map ? Map<String, dynamic>.from(row['student'] as Map) : null)} · ${_typeLabel(row['examType']?.toString())}',
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: status,
                    decoration: InputDecoration(
                      labelText: l10n.adminExamsResult,
                      border: const OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'PASSED', child: Text('O‘tdi')),
                      DropdownMenuItem(value: 'FAILED', child: Text('O‘tmadi')),
                      DropdownMenuItem(value: 'NO_SHOW', child: Text('Kelmagan')),
                    ],
                    onChanged: (v) => setLocal(() => status = v ?? 'PASSED'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: scoreCtrl,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: l10n.adminExamsScore,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: protocolCtrl,
                    decoration: InputDecoration(
                      labelText: l10n.adminExamsProtocol,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: Text(l10n.adminExamsSave),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (ok != true) return;

    final body = <String, dynamic>{
      'status': status,
      'protocolNo': protocolCtrl.text.trim().isEmpty
          ? null
          : protocolCtrl.text.trim(),
      'graduateIfComplete': true,
    };
    final score = double.tryParse(scoreCtrl.text.trim());
    if (score != null) body['score'] = score;

    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/exams/$id',
      body,
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    final graduated = res.data is Map && (res.data as Map)['graduated'] == true;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          graduated ? l10n.adminExamsGraduated : l10n.adminExamsSaved,
        ),
      ),
    );
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final awaiting = _summary?['awaitingResult'];
    final passed = _summary?['passed'];
    final failed = _summary?['failed'];

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(l10n.adminExamsTitle),
        actions: [
          IconButton(
            onPressed: _loading ? null : () => _load(),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openSendSheet,
        icon: const Icon(Icons.person_add_alt_1),
        label: Text(l10n.adminExamsSendShort),
      ),
      body: RefreshIndicator(
        onRefresh: () => _load(),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
          children: [
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Text(_error!, style: TextStyle(color: AppColors.danger)),
              ),
            Row(
              children: [
                Expanded(
                  child: PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l10n.adminExamsAwaiting, style: TextStyle(color: AppColors.textMuted, fontSize: 12)),
                        Text('$awaiting', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l10n.adminExamsPassed, style: TextStyle(color: AppColors.textMuted, fontSize: 12)),
                        Text('$passed', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20, color: AppColors.success)),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l10n.adminExamsFailed, style: TextStyle(color: AppColors.textMuted, fontSize: 12)),
                        Text('$failed', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20, color: AppColors.danger)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                DropdownButton<String>(
                  value: _examType.isEmpty ? '' : _examType,
                  hint: Text(l10n.adminExamsType),
                  items: [
                    DropdownMenuItem(value: '', child: Text(l10n.adminExamsAll)),
                    for (final e in _types.entries)
                      DropdownMenuItem(value: e.key, child: Text(e.value)),
                  ],
                  onChanged: (v) {
                    setState(() => _examType = v ?? '');
                    _load();
                  },
                ),
                DropdownButton<String>(
                  value: _status.isEmpty ? '' : _status,
                  hint: Text(l10n.adminExamsStatus),
                  items: [
                    DropdownMenuItem(value: '', child: Text(l10n.adminExamsAll)),
                    for (final e in _statuses.entries)
                      DropdownMenuItem(value: e.key, child: Text(e.value)),
                  ],
                  onChanged: (v) {
                    setState(() => _status = v ?? '');
                    _load();
                  },
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (_loading)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_items.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  l10n.adminExamsEmpty,
                  style: TextStyle(color: AppColors.textMuted),
                ),
              )
            else
              ...List.generate(_items.length, (i) {
                final row = _items[i];
                final student = row['student'] is Map
                    ? Map<String, dynamic>.from(row['student'] as Map)
                    : null;
                final st = row['status']?.toString() ?? '';
                final type = row['examType']?.toString() ?? '';
                final canResult = st == 'PLANNED' || st == 'ATTENDED';
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            ListNo(i + 1),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _person(student),
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.text,
                                ),
                              ),
                            ),
                            if (st != 'PLANNED')
                              Text(
                                _statuses[st] ?? st,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: st == 'PASSED'
                                      ? AppColors.success
                                      : st == 'FAILED' || st == 'NO_SHOW'
                                          ? AppColors.danger
                                          : AppColors.accent,
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          [
                            _typeLabel(type),
                            (row['group'] as Map?)?['name']?.toString(),
                            (row['examinedAt']?.toString() ?? '').split('T').first,
                          ].where((e) => (e ?? '').isNotEmpty).join(' · '),
                          style: TextStyle(color: AppColors.textMuted, fontSize: 12.5),
                        ),
                        if (canResult) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            alignment: WrapAlignment.end,
                            children: [
                              FilledButton.tonal(
                                onPressed: () => _quickResult(row, 'PASSED'),
                                child: Text(l10n.adminExamsPassed),
                              ),
                              OutlinedButton(
                                onPressed: () => _quickResult(row, 'FAILED'),
                                child: Text(l10n.adminExamsFailed),
                              ),
                              TextButton(
                                onPressed: () => _setResult(row),
                                child: Text(l10n.adminExamsResultMore),
                              ),
                            ],
                          ),
                        ] else if (st == 'PASSED' || st == 'FAILED' || st == 'NO_SHOW') ...[
                          const SizedBox(height: 4),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(
                              onPressed: () => _setResult(row),
                              child: Text(l10n.adminExamsResultEdit),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
