import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminSchedulesScreen extends StatefulWidget {
  const AdminSchedulesScreen({super.key});

  @override
  State<AdminSchedulesScreen> createState() => _AdminSchedulesScreenState();
}

class _AdminSchedulesScreenState extends State<AdminSchedulesScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<Map<String, dynamic>> _practical = [];
  List<Map<String, dynamic>> _instructors = [];
  List<Map<String, dynamic>> _vehicles = [];
  List<Map<String, dynamic>> _groups = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> _students = [];

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    _user = await AdminOrg.user();
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final amp = AdminOrg.branchQuery(leadingAmp: true);
    final now = DateTime.now();
    final from = DateTime(now.year, now.month, now.day)
        .subtract(const Duration(days: 1))
        .toIso8601String();
    final to = DateTime(now.year, now.month, now.day)
        .add(const Duration(days: 14))
        .toIso8601String();
    final results = await Future.wait([
      AdminOrg.getJson(
        '/organizations/$orgId/bookings/practical?from=$from&to=$to$amp',
      ),
      AdminOrg.getJson('/app/instructors'),
      AdminOrg.getJson('/app/vehicles'),
      AdminOrg.getJson('/organizations/$orgId/groups$bq'),
      AdminOrg.getJson('/organizations/$orgId/students?limit=100$amp'),
    ]);
    if (!mounted) return;
    if (!results[0].ok) {
      setState(() {
        _loading = false;
        _error = results[0].error;
      });
      return;
    }
    setState(() {
      _practical = AdminOrg.asList(results[0].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _instructors = AdminOrg.asList(results[1].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _vehicles = AdminOrg.asList(results[2].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _groups = AdminOrg.asList(results[3].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _students = AdminOrg.asList(results[4].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  Future<void> _createPractical() async {
    if (_instructors.isEmpty || _vehicles.isEmpty || _students.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Instruktor, mashina yoki o\'quvchi topilmadi')),
      );
      return;
    }
    String? instructorId = _instructors.first['id']?.toString();
    String? vehicleId = _vehicles.first['id']?.toString();
    String? studentId = _students.first['id']?.toString();
    final startCtrl = TextEditingController(
      text: DateTime.now().add(const Duration(hours: 1)).toIso8601String().substring(0, 16),
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Amaliy dars'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: studentId,
                  decoration: const InputDecoration(labelText: 'O\'quvchi'),
                  items: [
                    for (final s in _students)
                      DropdownMenuItem(
                        value: s['id']?.toString(),
                        child: Text('${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'),
                      ),
                  ],
                  onChanged: (v) => setLocal(() => studentId = v),
                ),
                DropdownButtonFormField<String>(
                  initialValue: instructorId,
                  decoration: const InputDecoration(labelText: 'Instruktor'),
                  items: [
                    for (final i in _instructors)
                      DropdownMenuItem(
                        value: i['id']?.toString(),
                        child: Text('${i['firstName'] ?? ''} ${i['lastName'] ?? ''}'),
                      ),
                  ],
                  onChanged: (v) => setLocal(() {
                    instructorId = v;
                    for (final veh in _vehicles) {
                      final assigned = veh['assignedInstructorId']?.toString() ??
                          (veh['assignedInstructor'] as Map?)?['id']?.toString();
                      if (assigned == v) {
                        vehicleId = veh['id']?.toString();
                        break;
                      }
                    }
                  }),
                ),
                DropdownButtonFormField<String>(
                  key: ValueKey('vehicle-$vehicleId'),
                  initialValue: vehicleId,
                  decoration: const InputDecoration(labelText: 'Mashina'),
                  items: [
                    for (final v in _vehicles)
                      DropdownMenuItem(
                        value: v['id']?.toString(),
                        child: Text(v['plateNumber']?.toString() ?? ''),
                      ),
                  ],
                  onChanged: (v) => setLocal(() => vehicleId = v),
                ),
                TextField(
                  controller: startCtrl,
                  decoration: const InputDecoration(labelText: 'Boshlanish (ISO)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
          ],
        ),
      ),
    );
    if (ok != true || instructorId == null || vehicleId == null || studentId == null) return;
    final start = DateTime.tryParse(startCtrl.text.trim());
    if (start == null) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson('/organizations/$orgId/bookings/session', {
      'instructorId': instructorId,
      'vehicleId': vehicleId,
      'startAt': start.toIso8601String(),
      'studentIds': [studentId],
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  Future<void> _createTheory() async {
    if (_groups.isEmpty || _instructors.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Guruh yoki o\'qituvchi topilmadi')),
      );
      return;
    }
    String? groupId = _groups.first['id']?.toString();
    String? instructorId = _instructors.first['id']?.toString();
    final title = TextEditingController(text: 'Nazariy dars');
    final startCtrl = TextEditingController(
      text: DateTime.now().add(const Duration(hours: 1)).toIso8601String().substring(0, 16),
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Nazariy dars'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: title, decoration: const InputDecoration(labelText: 'Sarlavha')),
                DropdownButtonFormField<String>(
                  initialValue: groupId,
                  decoration: const InputDecoration(labelText: 'Guruh'),
                  items: [
                    for (final g in _groups)
                      DropdownMenuItem(value: g['id']?.toString(), child: Text(g['name']?.toString() ?? '')),
                  ],
                  onChanged: (v) => setLocal(() => groupId = v),
                ),
                DropdownButtonFormField<String>(
                  initialValue: instructorId,
                  decoration: const InputDecoration(labelText: 'O\'qituvchi'),
                  items: [
                    for (final i in _instructors)
                      DropdownMenuItem(
                        value: i['id']?.toString(),
                        child: Text('${i['firstName'] ?? ''} ${i['lastName'] ?? ''}'),
                      ),
                  ],
                  onChanged: (v) => setLocal(() => instructorId = v),
                ),
                TextField(controller: startCtrl, decoration: const InputDecoration(labelText: 'Boshlanish')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
          ],
        ),
      ),
    );
    if (ok != true || groupId == null || instructorId == null) return;
    final start = DateTime.tryParse(startCtrl.text.trim());
    if (start == null) return;
    final end = start.add(const Duration(hours: 1));
    final res = await AdminOrg.postJson('/schedules', {
      'groupId': groupId,
      'instructorId': instructorId,
      'lessonType': 'THEORY',
      'title': title.text.trim(),
      'startAt': start.toIso8601String(),
      'endAt': end.toIso8601String(),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Nazariy dars yaratildi')));
  }

  String _fmt(String? iso) {
    if (iso == null) return '—';
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return iso;
    return '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')} '
        '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final canCreate = RoleAccess.canManageSchedule(_user);
    return AdminPageScaffold(
      title: 'Jadval',
      floatingActionButton: canCreate
          ? FloatingActionButton(
        onPressed: () async {
          final choice = await showModalBottomSheet<String>(
            context: context,
            builder: (ctx) => SafeArea(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ListTile(
                    leading: const Icon(Icons.directions_car),
                    title: const Text('Amaliy dars'),
                    onTap: () => Navigator.pop(ctx, 'practical'),
                  ),
                  ListTile(
                    leading: const Icon(Icons.menu_book),
                    title: const Text('Nazariy dars'),
                    onTap: () => Navigator.pop(ctx, 'theory'),
                  ),
                ],
              ),
            ),
          );
          if (choice == 'practical') await _createPractical();
          if (choice == 'theory') await _createTheory();
        },
        child: const Icon(Icons.add),
      )
          : null,
      body: Column(
        children: [
          TabBar(
            controller: _tabs,
            labelColor: AppColors.accent,
            unselectedLabelColor: AppColors.textMuted,
            tabs: const [
              Tab(text: 'Amaliy'),
              Tab(text: 'Ma\'lumot'),
            ],
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabs,
                    children: [
                      _practical.isEmpty
                          ? AdminEmpty(message: 'Amaliy mashg\'ulotlar yo\'q', onRetry: _load)
                          : RefreshIndicator(
                              onRefresh: _load,
                              child: ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _practical.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 8),
                                itemBuilder: (_, i) {
                                  final s = _practical[i];
                                  final instructor = s['instructor'] as Map?;
                                  final vehicle = s['vehicle'] as Map?;
                                  final tracking = s['tracking'] as Map?;
                                  return PremiumCard(
                                    padding: const EdgeInsets.all(14),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _fmt(s['startAt']?.toString()),
                                          style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          '${instructor?['firstName'] ?? ''} ${instructor?['lastName'] ?? ''} · ${vehicle?['plateNumber'] ?? '—'}',
                                          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                        ),
                                        Text(
                                          'Bandlik: ${s['occupancy'] ?? 0}/${s['capacity'] ?? 1}',
                                          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                        ),
                                        if (tracking != null) ...[
                                          const SizedBox(height: 4),
                                          Text(
                                            tracking['reached'] == true
                                                ? 'Poligon: ${tracking['areaName'] ?? 'yetib bordi'} · ${tracking['totalKm'] ?? 0} km'
                                                : 'Poligon: hali yetmagan · ${tracking['totalKm'] ?? 0} km',
                                            style: TextStyle(fontSize: 12, color: AppColors.accent, fontWeight: FontWeight.w700),
                                          ),
                                        ],
                                      ],
                                    ),
                                  );
                                },
                              ),
                            ),
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          PremiumCard(
                            padding: const EdgeInsets.all(14),
                            child: Text(
                              '${_instructors.length} instruktor · ${_vehicles.length} mashina · ${_groups.length} guruh',
                              style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Amaliy va nazariy darsni + tugmasi orqali qo\'shing.',
                            style: TextStyle(color: AppColors.textMuted),
                          ),
                        ],
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
