import 'dart:convert';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../theme/app_colors.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/loading_view.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';

enum NotifyChannel { inApp, sms }

enum _NotifyScope { student, group, all }

class TeacherNotifyStudentsScreen extends StatefulWidget {
  final NotifyChannel channel;

  const TeacherNotifyStudentsScreen({
    super.key,
    this.channel = NotifyChannel.inApp,
  });

  @override
  State<TeacherNotifyStudentsScreen> createState() =>
      _TeacherNotifyStudentsScreenState();
}

class _TeacherNotifyStudentsScreenState
    extends State<TeacherNotifyStudentsScreen> {
  bool _loading = true;
  bool _sending = false;
  String? _error;
  List<Map<String, dynamic>> _students = [];
  _NotifyScope _scope = _NotifyScope.student;
  String? _studentId;
  String? _groupId;
  final Set<String> _selectedIds = {};
  final _titleCtrl = TextEditingController();
  final _bodyCtrl = TextEditingController();
  String _query = '';
  String _groupQuery = '';

  bool get _isSms => widget.channel == NotifyChannel.sms;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _bodyCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await ApiClient.get('/app/teacher/students');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.notifyStudentsLoadFailed;
      });
      return;
    }
    final decoded = jsonDecode(res.body);
    setState(() {
      _students = decoded is List ? decoded.cast<Map<String, dynamic>>() : [];
      _loading = false;
    });
  }

  List<Map<String, String>> get _groups {
    final map = <String, String>{};
    for (final s in _students) {
      final g = s['group'];
      if (g is Map) {
        final id = g['id']?.toString();
        final name = g['name']?.toString() ?? '';
        if (id != null && id.isNotEmpty) map[id] = name;
      }
    }
    final list = map.entries
        .map((e) => {'id': e.key, 'name': e.value})
        .toList()
      ..sort((a, b) => a['name']!.compareTo(b['name']!));
    return list;
  }

  List<Map<String, dynamic>> get _filteredStudents {
    final q = _query.trim().toLowerCase();
    if (q.isEmpty) return _students;
    return _students.where((s) {
      final name =
          '${s['firstName'] ?? ''} ${s['lastName'] ?? ''} ${s['phone'] ?? ''} ${s['group']?['name'] ?? ''}'
              .toLowerCase();
      return name.contains(q);
    }).toList();
  }

  int _phoneCountForGroup(String? groupId) {
    if (groupId == null) return 0;
    return _students
        .where(
          (s) =>
              s['group']?['id']?.toString() == groupId &&
              (s['phone']?.toString().trim().isNotEmpty ?? false),
        )
        .length;
  }

  List<Map<String, dynamic>> get _groupStudents {
    if (_groupId == null) return const [];
    return _students
        .where((s) => s['group']?['id']?.toString() == _groupId)
        .toList()
      ..sort((a, b) {
        final an = '${a['firstName'] ?? ''} ${a['lastName'] ?? ''}'.trim();
        final bn = '${b['firstName'] ?? ''} ${b['lastName'] ?? ''}'.trim();
        return an.compareTo(bn);
      });
  }

  List<Map<String, dynamic>> get _filteredGroupStudents {
    final q = _groupQuery.trim().toLowerCase();
    if (q.isEmpty) return _groupStudents;
    return _groupStudents.where((s) {
      final name =
          '${s['firstName'] ?? ''} ${s['lastName'] ?? ''} ${s['phone'] ?? ''}'
              .toLowerCase();
      return name.contains(q);
    }).toList();
  }

  void _applyGroup(String? id) {
    _groupId = id;
    _groupQuery = '';
    _selectedIds
      ..clear()
      ..addAll(
        _students
            .where((s) => s['group']?['id']?.toString() == id)
            .map((s) => '${s['id']}'),
      );
  }

  void _pickGroup(String? id) {
    setState(() => _applyGroup(id));
  }

  Future<void> _send() async {
    final l10n = context.l10n;
    final title = _titleCtrl.text.trim();
    final body = _bodyCtrl.text.trim();
    if (_isSms) {
      if (body.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.notifyStudentsNeedText)),
        );
        return;
      }
    } else if (title.isEmpty || body.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.notifyStudentsNeedText)),
      );
      return;
    }
    if (_scope == _NotifyScope.student && (_studentId == null || _studentId!.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.notifyStudentsNeedStudent)),
      );
      return;
    }
    if (_scope == _NotifyScope.group) {
      if (_groupId == null || _groupId!.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.notifyStudentsNeedGroup)),
        );
        return;
      }
      if (_selectedIds.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.notifyStudentsNeedStudent)),
        );
        return;
      }
    }
    setState(() => _sending = true);
    final res = await ApiClient.post('/app/teacher/notify-students', {
      'title': _isSms ? (title.isEmpty ? 'SMS' : title) : title,
      'body': body,
      'sendInApp': !_isSms,
      'sendSms': _isSms,
      if (_scope == _NotifyScope.all) 'all': true,
      if (_scope == _NotifyScope.group) 'studentIds': _selectedIds.toList(),
      if (_scope == _NotifyScope.student) 'studentIds': [_studentId],
    });
    if (!mounted) return;
    setState(() => _sending = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      var sent = _scope == _NotifyScope.student
          ? 1
          : _scope == _NotifyScope.group
              ? _selectedIds.length
              : _students.length;
      var skipped = 0;
      try {
        final decoded = jsonDecode(res.body);
        if (decoded is Map) {
          if (_isSms) {
            sent = (decoded['smsSent'] as num?)?.toInt() ??
                (decoded['sent'] as num?)?.toInt() ??
                sent;
            skipped = (decoded['skippedNoPhone'] as num?)?.toInt() ?? 0;
          } else {
            sent = (decoded['inAppSent'] as num?)?.toInt() ??
                (decoded['sent'] as num?)?.toInt() ??
                sent;
          }
        }
      } catch (_) {}
      final msg = _isSms
          ? (skipped > 0
              ? l10n.notifyStudentsSmsSentSkipped(sent, skipped)
              : l10n.notifyStudentsSmsSent(sent))
          : l10n.notifyStudentsSent(sent);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg)),
      );
      Navigator.pop(context);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.notifyStudentsFailed)),
      );
    }
  }

  Widget _scopeButton({
    required String label,
    required _NotifyScope scope,
  }) {
    final selected = _scope == scope;
    return Expanded(
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: selected ? AppColors.accent : AppColors.primarySoft,
          foregroundColor: selected ? Colors.white : AppColors.text,
          elevation: 0,
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
        onPressed: () {
          setState(() {
            _scope = scope;
            if (scope == _NotifyScope.group && _groupId != null) {
              _applyGroup(_groupId);
            } else if (scope != _NotifyScope.group) {
              _selectedIds.clear();
            }
          });
        },
        child: Text(
          label,
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: _isSms ? l10n.notifyStudentsSmsTitle : l10n.notifyStudentsPushTitle,
      subtitle: _isSms
          ? l10n.notifyStudentsSmsSubtitle
          : l10n.notifyStudentsPushSubtitle,
      body: _loading
          ? LoadingView(message: l10n.loading)
          : _error != null
              ? EmptyState(
                  icon: Icons.error_outline,
                  title: _error!,
                  action: FilledButton(onPressed: _load, child: Text(l10n.retry)),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                  children: [
                    Row(
                      children: [
                        _scopeButton(
                          label: l10n.notifyStudentsOne,
                          scope: _NotifyScope.student,
                        ),
                        const SizedBox(width: 8),
                        _scopeButton(
                          label: l10n.notifyStudentsGroup,
                          scope: _NotifyScope.group,
                        ),
                        const SizedBox(width: 8),
                        _scopeButton(
                          label: l10n.notifyStudentsAll,
                          scope: _NotifyScope.all,
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    if (_scope == _NotifyScope.all)
                      PremiumCard(
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(
                            _isSms ? Icons.sms_outlined : Icons.groups_outlined,
                            color: AppColors.accent,
                          ),
                          title: Text(l10n.notifyStudentsAll),
                          subtitle: Text(
                            _isSms
                                ? l10n.notifyStudentsSmsAllHint(
                                    _students
                                        .where(
                                          (s) =>
                                              (s['phone']
                                                      ?.toString()
                                                      .trim()
                                                      .isNotEmpty ??
                                                  false),
                                        )
                                        .length,
                                    _students.length,
                                  )
                                : l10n.notifyStudentsAllHint(_students.length),
                          ),
                        ),
                      )
                    else if (_scope == _NotifyScope.group) ...[
                      if (_groups.isEmpty)
                        EmptyState(
                          icon: Icons.groups_outlined,
                          title: l10n.notifyStudentsEmpty,
                        )
                      else ...[
                        RadioGroup<String>(
                          groupValue: _groupId,
                          onChanged: _pickGroup,
                          child: Column(
                            children: [
                              for (final g in _groups)
                                RadioListTile<String>(
                                  value: g['id']!,
                                  title: Text(g['name'] ?? ''),
                                  subtitle: Text(
                                    _isSms
                                        ? l10n.notifyStudentsSmsAllHint(
                                            _phoneCountForGroup(g['id']),
                                            _students
                                                .where(
                                                  (s) =>
                                                      s['group']?['id']
                                                          ?.toString() ==
                                                      g['id'],
                                                )
                                                .length,
                                          )
                                        : l10n.notifyStudentsAllHint(
                                            _students
                                                .where(
                                                  (s) =>
                                                      s['group']?['id']
                                                          ?.toString() ==
                                                      g['id'],
                                                )
                                                .length,
                                          ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        if (_groupId != null) ...[
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${_selectedIds.length} / ${_groupStudents.length}',
                                  style: TextStyle(
                                    color: AppColors.textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              TextButton(
                                onPressed: _groupStudents.isEmpty
                                    ? null
                                    : () => setState(() {
                                          _selectedIds
                                            ..clear()
                                            ..addAll(
                                              _groupStudents.map((s) => '${s['id']}'),
                                            );
                                        }),
                                child: Text(l10n.notifyStudentsAll),
                              ),
                              TextButton(
                                onPressed: _selectedIds.isEmpty
                                    ? null
                                    : () => setState(_selectedIds.clear),
                                child: Text(l10n.cancel),
                              ),
                            ],
                          ),
                          TextField(
                            onChanged: (v) => setState(() => _groupQuery = v),
                            decoration: InputDecoration(
                              prefixIcon: const Icon(Icons.search),
                              hintText: l10n.notifyStudentsSearch,
                            ),
                          ),
                          const SizedBox(height: 8),
                          if (_filteredGroupStudents.isEmpty)
                            EmptyState(
                              icon: Icons.school_outlined,
                              title: l10n.notifyStudentsEmpty,
                            )
                          else
                            Column(
                              children: [
                                for (final s in _filteredGroupStudents)
                                  CheckboxListTile(
                                    value: _selectedIds.contains('${s['id']}'),
                                    onChanged: (v) {
                                      setState(() {
                                        final id = '${s['id']}';
                                        if (v == true) {
                                          _selectedIds.add(id);
                                        } else {
                                          _selectedIds.remove(id);
                                        }
                                      });
                                    },
                                    title: Text(
                                      '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                          .trim(),
                                    ),
                                    subtitle: Text(
                                      [
                                        if (s['phone'] != null &&
                                            '${s['phone']}'.trim().isNotEmpty)
                                          '${s['phone']}'
                                        else if (_isSms)
                                          l10n.notifyStudentsNoPhone,
                                      ].join(' · '),
                                      style: TextStyle(
                                        color: AppColors.textMuted,
                                        fontSize: 12,
                                      ),
                                    ),
                                    controlAffinity:
                                        ListTileControlAffinity.leading,
                                  ),
                              ],
                            ),
                        ],
                      ],
                    ] else ...[
                      TextField(
                        onChanged: (v) => setState(() => _query = v),
                        decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.search),
                          hintText: l10n.notifyStudentsSearch,
                        ),
                      ),
                      const SizedBox(height: 8),
                      if (_filteredStudents.isEmpty)
                        EmptyState(
                          icon: Icons.school_outlined,
                          title: l10n.notifyStudentsEmpty,
                        )
                      else
                        RadioGroup<String>(
                          groupValue: _studentId,
                          onChanged: (v) => setState(() => _studentId = v),
                          child: Column(
                            children: [
                              for (final s in _filteredStudents)
                                RadioListTile<String>(
                                  value: '${s['id']}',
                                  title: Text(
                                    '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                        .trim(),
                                  ),
                                  subtitle: Text(
                                    [
                                      if (s['group']?['name'] != null)
                                        '${s['group']['name']}',
                                      if (s['phone'] != null &&
                                          '${s['phone']}'.trim().isNotEmpty)
                                        '${s['phone']}'
                                      else if (_isSms)
                                        l10n.notifyStudentsNoPhone,
                                    ].join(' · '),
                                    style: TextStyle(
                                      color: AppColors.textMuted,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                    ],
                    const SizedBox(height: 12),
                    PremiumCard(
                      child: Column(
                        children: [
                          TextField(
                            controller: _titleCtrl,
                            maxLength: 80,
                            decoration: InputDecoration(
                              labelText: l10n.notifyStudentsSubject,
                            ),
                          ),
                          TextField(
                            controller: _bodyCtrl,
                            maxLength: _isSms ? 640 : 1000,
                            maxLines: 4,
                            decoration: InputDecoration(
                              labelText: l10n.notifyStudentsBody,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _sending ? null : _send,
                      child: Text(
                        _sending
                            ? l10n.loading
                            : (_isSms
                                ? l10n.notifyStudentsSendSms
                                : l10n.notifyStudentsSendPush),
                      ),
                    ),
                  ],
                ),
    );
  }
}
