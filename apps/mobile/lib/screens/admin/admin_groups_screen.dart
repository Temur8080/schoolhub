import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminGroupsScreen extends StatefulWidget {
  const AdminGroupsScreen({super.key});

  @override
  State<AdminGroupsScreen> createState() => _AdminGroupsScreenState();
}

class _AdminGroupsScreenState extends State<AdminGroupsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  String? _role;

  @override
  void initState() {
    super.initState();
    _load();
  }

  bool get _canManage =>
      _role == 'DIRECTOR' || _role == 'MODERATOR' || _role == 'SUPER_ADMIN';

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final user = await AdminOrg.user();
    _role = user?['role']?.toString();
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/groups${AdminOrg.branchQuery()}',
    );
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
      builder: (_) => const _NewGroupSheet(),
    );
    if (created == true && mounted) await _load();
  }

  Future<void> _complete(Map<String, dynamic> group) async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Guruhni tugatish'),
        content: const Text(
          'Guruh tugatilsa, o‘quvchilar profiliga kira olmaydi.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Bekor'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Tugatish'),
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
      ).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return AdminPageScaffold(
      title: 'Guruhlar',
      subtitle: '${_items.length} ta',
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
                      ? AdminEmpty(message: 'Guruhlar yo\'q', onRetry: _load)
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
                                  ? 'Rahbar yo\'q'
                                  : '${leader['firstName'] ?? ''} ${leader['lastName'] ?? ''}'
                                        .trim();
                              final active = g['isActive'] != false;
                              return PremiumCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            g['name']?.toString() ?? '',
                                            style: TextStyle(
                                              fontWeight: FontWeight.w800,
                                              color: AppColors.text,
                                            ),
                                          ),
                                        ),
                                        if (_canManage && active)
                                          IconButton(
                                            tooltip: 'Tugatish',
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
                                      '${g['studentCount'] ?? g['_count']?['students'] ?? '—'} o\'quvchi${active ? '' : ' · Tugatilgan'}',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        color: AppColors.textMuted,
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
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Guruh nomi majburiy');
      return;
    }
    if (_start.text.isEmpty || _end.text.isEmpty) {
      setState(() => _error = 'Boshlanish va tugash sanalari majburiy');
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
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final body = <String, dynamic>{
      'name': _name.text.trim(),
      'category': _category.text.trim().isEmpty ? 'B' : _category.text.trim(),
      'maxStudents': int.tryParse(_maxStudents.text.trim()) ?? 24,
      'startDate': _start.text,
      'endDate': _end.text,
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
        _error = res.error ?? 'Xato';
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
                    'Yangi guruh',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Nom, muddat va xodimlarni kiriting.',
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
                    decoration: const InputDecoration(labelText: 'Nomi *'),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _category,
                          decoration: const InputDecoration(
                            labelText: 'Toifa *',
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: _maxStudents,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'Maks. o‘quvchilar',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _dateField('Boshlanish *', _start)),
                      const SizedBox(width: 10),
                      Expanded(child: _dateField('Tugash *', _end)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Muddat tugagach o‘quvchilar profilga kira olmaydi.',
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
                      decoration: const InputDecoration(
                        labelText: 'Guruh rahbari',
                      ),
                      items: [
                        const DropdownMenuItem(
                          value: '',
                          child: Text('Biriktirilmagan'),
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
                      decoration: const InputDecoration(
                        labelText: 'O‘qituvchi (nazariy)',
                      ),
                      items: [
                        const DropdownMenuItem(
                          value: '',
                          child: Text('Biriktirilmagan'),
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
                      'Instruktorlar (amaliy)',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 6),
                    if (_instructors.isEmpty)
                      Text(
                        'Hozircha instruktorlar yo‘q',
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
                      child: const Text('Bekor'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: _saving ? null : _submit,
                      child: Text(_saving ? 'Saqlanmoqda...' : 'Yaratish'),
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
