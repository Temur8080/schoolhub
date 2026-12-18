import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

const _statuses = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'];
const _grades = [5, 4, 3, 2];

Color gradeColor(int v) => switch (v) {
      5 => const Color(0xFF166534),
      4 => const Color(0xFF1D4ED8),
      3 => const Color(0xFFB45309),
      _ => const Color(0xFFB91C1C),
    };

String _statusLabel(AppLocalizations l10n, String? s) => switch (s) {
      'PRESENT' => l10n.attPresent,
      'LATE' => l10n.attLate,
      'ABSENT' => l10n.attAbsent,
      'EXCUSED' => l10n.attExcused,
      _ => l10n.attNotMarked,
    };

Color _statusColor(String? s) => switch (s) {
      'PRESENT' => AppColors.success,
      'LATE' => AppColors.warning,
      'ABSENT' => AppColors.danger,
      'EXCUSED' => AppColors.sky,
      _ => AppColors.textMuted,
    };

String _dateKey(DateTime d) =>
    '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String _dateLabel(String key) {
  final p = key.split('-');
  return p.length == 3 ? '${p[2]}.${p[1]}.${p[0]}' : key;
}

Color _subjectColor(Map<String, dynamic>? subject) {
  final hex = subject?['color']?.toString() ?? '';
  if (hex.length == 7 && hex.startsWith('#')) {
    final v = int.tryParse(hex.substring(1), radix: 16);
    if (v != null) return Color(0xFF000000 | v);
  }
  return AppColors.accent;
}

String _person(Map<String, dynamic>? p) =>
    p == null ? '' : '${p['lastName'] ?? ''} ${p['firstName'] ?? ''}'.trim();

/// Davomat: o‘quvchi — o‘zining so‘nggi 30 kuni; xodim — kun bo‘yicha darslari (`/app/attendance`).
class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key, this.apiPath, this.subtitleOverride});

  /// Ota-ona kabineti: farzand endpointi (masalan `/app/parent/children/{id}/grades`).
  final String? apiPath;

  /// Sarlavha ostidagi matn (farzand ismi).
  final String? subtitleOverride;


  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  bool _loading = true;
  String? _error;
  String _mode = '';
  Map<String, dynamic>? _data;
  String? _date;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final path = _mode == 'staff' && _date != null
        ? '/app/attendance/day?date=$_date'
        : (widget.apiPath ?? '/app/attendance');
    final res = await ApiClient.get(path);
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.lessonLoadFailed;
      });
      return;
    }
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    setState(() {
      _data = body;
      if (_mode.isEmpty) _mode = body['mode']?.toString() ?? 'staff';
      if (_mode == 'staff') _date = body['date']?.toString() ?? _date;
      _loading = false;
    });
  }

  void _shiftDay(int days) {
    final cur = DateTime.tryParse(_date ?? '') ?? DateTime.now();
    _date = _dateKey(cur.add(Duration(days: days)));
    _load();
  }

  Future<void> _pickDate() async {
    final cur = DateTime.tryParse(_date ?? '') ?? DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: cur,
      firstDate: DateTime(cur.year - 1),
      lastDate: DateTime.now().add(const Duration(days: 30)),
    );
    if (picked == null) return;
    _date = _dateKey(picked);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.attTitle,
      subtitle: widget.subtitleOverride ?? (_mode == 'student' ? l10n.attLast30 : l10n.attSubtitle),
      body: _loading && _data == null
          ? const LoadingView()
          : RefreshIndicator(onRefresh: _load, child: _content(l10n)),
    );
  }

  Widget _content(AppLocalizations l10n) {
    if (_error != null) {
      return ListView(children: [
        const SizedBox(height: 80),
        EmptyState(icon: Icons.error_outline, title: _error!),
      ]);
    }
    return _mode == 'student' ? _studentView(l10n) : _staffView(l10n);
  }

  // ───────────── Xodim ─────────────

  Widget _staffView(AppLocalizations l10n) {
    final items = (_data?['items'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final dayName = _data?['dayName']?.toString() ?? '';
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      children: [
        Row(
          children: [
            IconButton(
              onPressed: () => _shiftDay(-1),
              icon: const Icon(Icons.chevron_left_rounded),
            ),
            Expanded(
              child: InkWell(
                onTap: _pickDate,
                borderRadius: BorderRadius.circular(10),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Column(
                    children: [
                      Text(
                        _dateLabel(_date ?? ''),
                        style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text, fontSize: 16),
                      ),
                      Text(dayName, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                    ],
                  ),
                ),
              ),
            ),
            IconButton(
              onPressed: () => _shiftDay(1),
              icon: const Icon(Icons.chevron_right_rounded),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (items.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 60),
            child: EmptyState(icon: Icons.event_available_outlined, title: l10n.attNoLessons),
          ),
        for (final it in items) ...[
          _lessonCard(l10n, it),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _lessonCard(AppLocalizations l10n, Map<String, dynamic> it) {
    final subject = it['subject'] as Map<String, dynamic>?;
    final group = it['group'] as Map<String, dynamic>?;
    final counts = it['counts'] as Map<String, dynamic>? ?? const {};
    final marked = it['marked'] == true;
    final state = it['state']?.toString();
    final present = ((counts['present'] as num?) ?? 0).toInt() + ((counts['late'] as num?) ?? 0).toInt();
    final absent = ((counts['absent'] as num?) ?? 0).toInt();
    final total = ((it['studentCount'] as num?) ?? 0).toInt();
    final time = it['startTime'] != null ? '${it['startTime']}–${it['endTime']}' : '';
    final openable = state != 'upcoming' || marked;
    final Widget status;
    if (marked) {
      status = Wrap(spacing: 6, children: [
        _chip(l10n.attCame(present, total > 0 ? total : present + absent), AppColors.success),
        if (absent > 0) _chip(l10n.attAbsentN(absent), AppColors.danger),
      ]);
    } else if (state == 'upcoming') {
      status = _chip(l10n.attUpcoming, AppColors.textMuted);
    } else {
      status = _chip(l10n.attNotMarked, AppColors.warning);
    }
    return PremiumCard(
      padding: const EdgeInsets.all(14),
      onTap: openable
          ? () async {
              final changed = await Navigator.of(context).push<bool>(
                MaterialPageRoute(
                  builder: (_) => AttendanceSheetScreen(
                    groupId: it['groupId'].toString(),
                    date: _date ?? '',
                    periodNumber: (it['periodNumber'] as num).toInt(),
                  ),
                ),
              );
              if (changed == true) _load();
            }
          : null,
      child: Row(
        children: [
          Container(
            width: 4,
            height: 54,
            decoration: BoxDecoration(color: _subjectColor(subject), borderRadius: BorderRadius.circular(2)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${l10n.attPeriod((it['periodNumber'] as num).toInt())} · ${group?['name'] ?? ''}',
                  style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                ),
                Text(
                  subject?['name']?.toString() ?? '',
                  style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                ),
                if (time.isNotEmpty || it['teacher'] != null)
                  Text(
                    [time, _person(it['teacher'] as Map<String, dynamic>?)].where((e) => e.isNotEmpty).join(' · '),
                    style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                  ),
                const SizedBox(height: 6),
                status,
              ],
            ),
          ),
          if (openable) Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
        ],
      ),
    );
  }

  // ───────────── O‘quvchi ─────────────

  Widget _studentView(AppLocalizations l10n) {
    final year = _data?['year'] as Map<String, dynamic>? ?? const {};
    final summary = _data?['summary'] as Map<String, dynamic>? ?? const {};
    final items = (_data?['items'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final rate = year['attendanceRate'];
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      children: [
        PremiumCard(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              _stat(rate == null ? '—' : '$rate%', l10n.attYear, AppColors.primary),
              _stat('${summary['absent'] ?? 0}', l10n.attAbsent, AppColors.danger),
              _stat('${summary['late'] ?? 0}', l10n.attLate, AppColors.warning),
              _stat('${summary['excused'] ?? 0}', l10n.attExcused, AppColors.sky),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (items.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 40),
            child: EmptyState(icon: Icons.event_available_outlined, title: l10n.attHistoryEmpty),
          ),
        for (final it in items) ...[
          PremiumCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                Container(
                  width: 4,
                  height: 38,
                  decoration: BoxDecoration(
                    color: _subjectColor(it['subject'] as Map<String, dynamic>?),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (it['subject'] as Map?)?['name']?.toString() ?? '',
                        style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                      ),
                      Text(
                        '${_dateLabel(it['date']?.toString() ?? '')} · ${l10n.attPeriod((it['periodNumber'] as num).toInt())}'
                        '${it['notes'] != null ? ' · ${it['notes']}' : ''}',
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                    ],
                  ),
                ),
                _chip(_statusLabel(l10n, it['status']?.toString()), _statusColor(it['status']?.toString())),
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
      ],
    );
  }

  Widget _stat(String value, String label, Color color) => Expanded(
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: color)),
            const SizedBox(height: 2),
            Text(label, textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
          ],
        ),
      );
}

Widget _chip(String text, Color color) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
    );

/// Bitta dars davomati: o‘quvchilar ro‘yxati, holat tanlash va saqlash.
class AttendanceSheetScreen extends StatefulWidget {
  final String groupId;
  final String date;
  final int periodNumber;

  const AttendanceSheetScreen({
    super.key,
    required this.groupId,
    required this.date,
    required this.periodNumber,
  });

  @override
  State<AttendanceSheetScreen> createState() => _AttendanceSheetScreenState();
}

class _AttendanceSheetScreenState extends State<AttendanceSheetScreen> {
  bool _loading = true;
  bool _saving = false;
  String? _error;
  Map<String, dynamic>? _sheet;
  final Map<String, String> _status = {};
  final Map<String, int?> _grade = {};
  bool _control = false;
  final Map<String, String> _notes = {};
  final _topic = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _topic.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final q = 'groupId=${Uri.encodeQueryComponent(widget.groupId)}&date=${widget.date}&periodNumber=${widget.periodNumber}';
    final res = await ApiClient.get('/app/attendance/sheet?$q');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.lessonLoadFailed;
      });
      return;
    }
    final sheet = jsonDecode(res.body) as Map<String, dynamic>;
    _status.clear();
    _notes.clear();
    for (final s in (sheet['students'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>()) {
      final id = s['id'].toString();
      _status[id] = s['status']?.toString() ?? 'PRESENT';
      _notes[id] = s['notes']?.toString() ?? '';
      _grade[id] = (s['grade'] as num?)?.toInt();
    }
    _topic.text = sheet['topic']?.toString() ?? '';
    _control = (sheet['students'] as List<dynamic>? ?? []).any((e) => (e as Map)['gradeKind'] == 'CONTROL');
    setState(() {
      _sheet = sheet;
      _loading = false;
    });
  }

  bool _canGrade(String? status) => status == 'PRESENT' || status == 'LATE' || status == null;

  bool get _editable => _sheet?['canMark'] == true && _sheet?['state'] == 'open';

  Future<void> _save() async {
    final sheet = _sheet;
    if (sheet == null) return;
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _saving = true);
    final students = (sheet['students'] as List<dynamic>).cast<Map<String, dynamic>>();
    final res = await ApiClient.put('/app/attendance/sheet', {
      'groupId': widget.groupId,
      'date': widget.date,
      'periodNumber': widget.periodNumber,
      'topic': _topic.text,
      'records': [
        for (final s in students)
          {
            'studentId': s['id'],
            'status': _status[s['id']] ?? 'PRESENT',
            if ((_notes[s['id']] ?? '').trim().isNotEmpty) 'notes': _notes[s['id']]!.trim(),
            'grade': _canGrade(_status[s['id']]) ? _grade[s['id']] : null,
            if (_canGrade(_status[s['id']]) && _grade[s['id']] != null)
              'gradeKind': _control ? 'CONTROL' : 'DAILY',
          },
      ],
    });
    if (!mounted) return;
    setState(() => _saving = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.attSaved)));
      Navigator.of(context).pop(true);
    } else {
      messenger.showSnackBar(
        SnackBar(
          backgroundColor: AppColors.danger,
          content: Text(
            ApiClient.messageFromBody(res.body) ?? l10n.attendanceSaveFailed,
            style: TextStyle(color: AppColors.onColor(AppColors.danger)),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final sheet = _sheet;
    final title = sheet == null
        ? l10n.attTitle
        : '${(sheet['group'] as Map?)?['name'] ?? ''} · ${l10n.attPeriod(widget.periodNumber)}';
    final subtitle = sheet == null
        ? _dateLabel(widget.date)
        : '${(sheet['subject'] as Map?)?['name'] ?? ''} · ${_dateLabel(widget.date)}';
    return PremiumScaffold(
      title: title,
      subtitle: subtitle,
      body: _loading
          ? const LoadingView()
          : _error != null
              ? ListView(children: [
                  const SizedBox(height: 80),
                  EmptyState(icon: Icons.error_outline, title: _error!),
                ])
              : _body(l10n),
    );
  }

  Widget _body(AppLocalizations l10n) {
    final sheet = _sheet!;
    final students = (sheet['students'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final counts = <String, int>{for (final s in _statuses) s: 0};
    for (final v in _status.values) {
      counts[v] = (counts[v] ?? 0) + 1;
    }
    final state = sheet['state']?.toString();
    final notice = _editable
        ? null
        : state == 'upcoming'
            ? l10n.attUpcoming
            : state == 'locked'
                ? l10n.attLocked(((sheet['editDays'] as num?) ?? 7).toInt())
                : l10n.attNoPermission;
    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            children: [
              if (notice != null) ...[
                PremiumCard(
                  accentColor: AppColors.warningSoft,
                  padding: const EdgeInsets.all(12),
                  child: Text(notice, style: TextStyle(color: AppColors.warning, fontWeight: FontWeight.w600)),
                ),
                const SizedBox(height: 12),
              ],
              if (_editable) ...[
                TextField(
                  controller: _topic,
                  maxLength: 300,
                  decoration: InputDecoration(labelText: l10n.attTopic, counterText: ''),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        value: _control,
                        title: Text(l10n.gradeControlWork),
                        onChanged: (v) => setState(() => _control = v),
                      ),
                    ),
                    TextButton.icon(
                    onPressed: () => setState(() {
                      for (final k in _status.keys) {
                        _status[k] = 'PRESENT';
                      }
                    }),
                    icon: const Icon(Icons.done_all_rounded, size: 18),
                    label: Text(l10n.attAllPresent),
                  ),
                  ],
                ),
              ] else if ((sheet['topic'] ?? '').toString().isNotEmpty) ...[
                Text('${l10n.attTopic}: ${sheet['topic']}', style: TextStyle(color: AppColors.textMuted)),
                const SizedBox(height: 8),
              ],
              if (students.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 40),
                  child: EmptyState(icon: Icons.groups_outlined, title: l10n.attNoStudents),
                ),
              for (var i = 0; i < students.length; i++) ...[
                _studentRow(l10n, i + 1, students[i]),
                const SizedBox(height: 8),
              ],
            ],
          ),
        ),
        if (_editable && students.isNotEmpty)
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
              decoration: BoxDecoration(
                color: AppColors.surface,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${l10n.attCame(counts['PRESENT']! + counts['LATE']!, students.length)} · ${l10n.attAbsentN(counts['ABSENT']!)}',
                      style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                    ),
                  ),
                  FilledButton(
                    onPressed: _saving ? null : _save,
                    child: _saving
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                        : Text(l10n.save),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _studentRow(AppLocalizations l10n, int no, Map<String, dynamic> s) {
    final id = s['id'].toString();
    final name = '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
    // Aralash o‘qish: boshqa sinfdan shu fanga keladigan o‘quvchi
    final guestFrom = s['guestFrom'] is Map ? (s['guestFrom'] as Map)['name']?.toString() : null;
    final cur = _status[id];
    return PremiumCard(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              SizedBox(
                width: 24,
                child: Text('$no', style: TextStyle(color: AppColors.textMuted, fontSize: 12)),
              ),
              Expanded(
                child: Text(name, style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.text)),
              ),
              if (guestFrom != null && guestFrom.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEDE9FE),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    guestFrom,
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF6D28D9)),
                  ),
                ),
                const SizedBox(width: 6),
              ],
              if (!_editable && s['grade'] != null) ...[
                _gradeBadge((s['grade'] as num).toInt(), s['gradeKind'] == 'CONTROL'),
                const SizedBox(width: 6),
              ],
              if (!_editable) _chip(_statusLabel(l10n, s['status']?.toString()), _statusColor(s['status']?.toString())),
            ],
          ),
          if (_editable) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final st in _statuses)
                  ChoiceChip(
                    label: Text(_statusLabel(l10n, st)),
                    selected: cur == st,
                    showCheckmark: false,
                    selectedColor: _statusColor(st).withValues(alpha: 0.18),
                    labelStyle: TextStyle(
                      fontSize: 13,
                      fontWeight: cur == st ? FontWeight.w700 : FontWeight.w500,
                      color: cur == st ? _statusColor(st) : AppColors.text,
                    ),
                    side: BorderSide(color: cur == st ? _statusColor(st) : AppColors.border),
                    onSelected: (_) => setState(() => _status[id] = st),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Text(l10n.gradeLabel, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                const SizedBox(width: 8),
                for (final g in _grades)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: _gradeButton(id, g, enabled: _canGrade(cur)),
                  ),
              ],
            ),
            if (cur == 'LATE' || cur == 'EXCUSED')
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: TextFormField(
                  initialValue: _notes[id] ?? '',
                  maxLength: 300,
                  decoration: InputDecoration(isDense: true, hintText: l10n.attNote, counterText: ''),
                  onChanged: (v) => _notes[id] = v,
                ),
              ),
          ] else if ((s['notes'] ?? '').toString().isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(left: 24, top: 4),
              child: Text(s['notes'].toString(), style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
            ),
        ],
      ),
    );
  }

  Widget _gradeButton(String id, int g, {required bool enabled}) {
    final on = enabled && _grade[id] == g;
    final color = gradeColor(g);
    return InkWell(
      onTap: enabled ? () => setState(() => _grade[id] = _grade[id] == g ? null : g) : null,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        width: 34,
        height: 34,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: on ? color : Colors.transparent,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: on ? color : AppColors.border),
        ),
        child: Text(
          '$g',
          style: TextStyle(
            fontWeight: FontWeight.w800,
            color: on ? Colors.white : (enabled ? color : AppColors.border),
          ),
        ),
      ),
    );
  }
}

Widget _gradeBadge(int value, bool control) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: control ? gradeColor(value) : Colors.transparent, width: 1.5),
      ),
      child: Text('$value', style: TextStyle(fontWeight: FontWeight.w800, color: gradeColor(value))),
    );
