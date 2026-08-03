import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminStaffScreen extends StatefulWidget {
  const AdminStaffScreen({super.key});

  @override
  State<AdminStaffScreen> createState() => _AdminStaffScreenState();
}

class _AdminStaffScreenState extends State<AdminStaffScreen> {
  List<Map<String, dynamic>> _staff = [];
  List<Map<String, dynamic>> _pending = [];
  bool _loading = true;
  String? _error;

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
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/staff$bq'),
      AdminOrg.getJson('/organizations/$orgId/staff/pending-approval'),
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
      _staff = AdminOrg.asList(results[0].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _pending = results[1].ok
          ? AdminOrg.asList(results[1].data)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : [];
      _loading = false;
    });
  }

  Future<void> _approve(String userId) async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/staff/$userId/approve',
      {},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  Future<void> _editPayroll(Map<String, dynamic> staff) async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    if (!mounted) return;
    final salary = TextEditingController(
      text: staff['baseSalary']?.toString() ?? '0',
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${staff['firstName'] ?? ''} — ish haqi'),
        content: TextField(
          controller: salary,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'Asosiy stavka (so\'m)'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Saqlash')),
        ],
      ),
    );
    if (ok != true) return;
    final value = double.tryParse(salary.text.trim().replaceAll(' ', '')) ?? 0;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/staff/${staff['id']}/payroll-settings',
      {'baseSalary': value},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Saqlandi')));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return AdminPageScaffold(
      title: 'Hodimlar',
      subtitle: '${_staff.length} ta',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) AdminErrorBanner(message: _error!),
                  if (_pending.isNotEmpty) ...[
                    Text('Tasdiqlash kutilmoqda', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                    const SizedBox(height: 8),
                    for (final p in _pending)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${p['firstName'] ?? ''} ${p['lastName'] ?? ''} · ${RoleAccess.roleLabel(p['role']?.toString())}',
                                  style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                                ),
                              ),
                              FilledButton(
                                onPressed: () => _approve(p['id'].toString()),
                                child: const Text('Tasdiqlash'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 12),
                  ],
                  Text('Barcha hodimlar', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  if (_staff.isEmpty)
                    const AdminEmpty(message: 'Hodimlar yo\'q')
                  else
                    for (final s in _staff)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          onTap: () => _editPayroll(s),
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(),
                                      style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                    ),
                                    Text(
                                      '${RoleAccess.roleLabel(s['role']?.toString())} · ${s['phone'] ?? ''}',
                                      style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                    ),
                                  ],
                                ),
                              ),
                              Icon(Icons.payments_outlined, color: AppColors.textLight),
                            ],
                          ),
                        ),
                      ),
                ],
              ),
            ),
    );
  }
}
