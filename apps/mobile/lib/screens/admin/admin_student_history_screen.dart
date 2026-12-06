import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../utils/app_datetime.dart';
import '../../utils/format_text.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

/// O‘quvchining dars davomati (web «Davomat» tabi bilan bir xil):
/// oy filtri, qisqa statistika va darslar ro‘yxati.
class AdminStudentHistoryScreen extends StatefulWidget {
  const AdminStudentHistoryScreen({
    super.key,
    required this.studentId,
    required this.studentName,
  });

  final String studentId;
  final String studentName;

  @override
  State<AdminStudentHistoryScreen> createState() => _AdminStudentHistoryScreenState();
}

class _AdminStudentHistoryScreenState extends State<AdminStudentHistoryScreen> {
  late DateTime _month;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _summary;
  List<Map<String, dynamic>> _items = [];
  int _req = 0;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
    _load();
  }

  Future<void> _load() async {
    final req = ++_req;
    setState(() {
      _loading = true;
      _error = null;
    });
    String d(DateTime x) => '${x.year}-${AppDateTime.two(x.month)}-${AppDateTime.two(x.day)}';
    final from = DateTime(_month.year, _month.month);
    final to = DateTime(_month.year, _month.month + 1, 0);
    final q = 'from=${d(from)}&to=${d(to)}';
    final res = await AdminOrg.getJson('/attendance/student/${widget.studentId}/history?$q');
    if (!mounted || req != _req) return;
    setState(() {
      _loading = false;
      if (!res.ok || res.data is! Map) {
        _error = res.error ?? context.l10n.adminGenericError;
        _items = [];
        _summary = null;
        return;
      }
      final data = Map<String, dynamic>.from(res.data as Map);
      _summary = data['summary'] is Map ? Map<String, dynamic>.from(data['summary'] as Map) : null;
      _items = AdminOrg.asList(data['items'])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    });
  }

  String _monthLabel(DateTime m) {
    final names = context.l10n.historyMonthNames.split(',');
    final name = names.length == 12 ? names[m.month - 1].trim() : AppDateTime.two(m.month);
    return '$name ${m.year}';
  }

  Future<void> _pickMonth() async {
    final now = DateTime.now();
    final months = List.generate(12, (i) => DateTime(now.year, now.month - i));
    final picked = await showModalBottomSheet<DateTime>(
      context: context,
      backgroundColor: AppColors.surface,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            for (final m in months)
              ListTile(
                title: Text(_monthLabel(m)),
                trailing: m == _month ? Icon(Icons.check_rounded, color: AppColors.accent) : null,
                onTap: () => Navigator.pop(ctx, m),
              ),
          ],
        ),
      ),
    );
    if (picked == null || picked == _month) return;
    _month = picked;
    await _load();
  }

  (String, Color) _status(String? s) {
    final l10n = context.l10n;
    switch (s) {
      case 'PRESENT':
        return (l10n.historyStatusPresent, AppColors.success);
      case 'LATE':
        return (l10n.historyStatusLate, AppColors.warning);
      case 'ABSENT':
        return (l10n.historyStatusAbsent, AppColors.danger);
      case 'EXCUSED':
        return (l10n.historyStatusExcused, AppColors.accent);
      default:
        return (l10n.historyStatusUnmarked, AppColors.textMuted);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final s = _summary;
    return AdminPageScaffold(
      title: l10n.historyTitle,
      subtitle: widget.studentName,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                OutlinedButton.icon(
                  onPressed: _pickMonth,
                  icon: const Icon(Icons.calendar_month_outlined, size: 18),
                  label: Text(_monthLabel(_month)),
                ),
              ],
            ),
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          if (s != null && !_loading)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Row(
                children: [
                  _Stat(value: s['rate'] == null ? '—' : '${s['rate']}%', label: l10n.attRate),
                  const SizedBox(width: 8),
                  _Stat(value: '${s['absent'] ?? 0}', label: l10n.attAbsent),
                  const SizedBox(width: 8),
                  _Stat(value: '${s['late'] ?? 0}', label: l10n.attLate),
                  const SizedBox(width: 8),
                  _Stat(value: '${s['excused'] ?? 0}', label: l10n.attExcused),
                ],
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _items.isEmpty
                    ? AdminEmpty(message: l10n.historyEmpty, onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _items.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) => _row(_items[i], i),
                        ),
                      ),
          ),
        ],
      ),
    );
  }

  Widget _row(Map<String, dynamic> r, int i) {
    final l10n = context.l10n;
    final (statusText, statusColor) = _status(r['status']?.toString());
    final subject = r['subject'] is Map ? (r['subject'] as Map)['name']?.toString() ?? '—' : '—';
    final teacher = r['teacher'] is Map ? formatPersonDisplay(r['teacher']) : '';
    final date = (r['date']?.toString() ?? '').split('-').reversed.join('.');
    final period = (r['periodNumber'] as num?)?.toInt();
    final notes = r['notes']?.toString() ?? '';
    final topic = r['topic']?.toString() ?? '';
    return PremiumCard(
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ListNo(i + 1),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        subject,
                        style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: statusColor.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        statusText,
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: statusColor),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  [
                    if (date.isNotEmpty) date,
                    if (period != null) l10n.attPeriod(period),
                    if (teacher.isNotEmpty) teacher,
                    if (topic.isNotEmpty) topic,
                    if (notes.isNotEmpty) notes,
                  ].join(' · '),
                  style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.value, required this.label});

  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: PremiumCard(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11, color: AppColors.textMuted, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}
