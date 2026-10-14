import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';
import '../../widgets/staff_work_schedule_sheet.dart';
import 'admin_widgets.dart';

int _byFirstName(Map a, Map b) {
  final first = (a['firstName'] ?? '')
      .toString()
      .toLowerCase()
      .compareTo((b['firstName'] ?? '').toString().toLowerCase());
  if (first != 0) return first;
  return (a['lastName'] ?? '')
      .toString()
      .toLowerCase()
      .compareTo((b['lastName'] ?? '').toString().toLowerCase());
}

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

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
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
          .toList()
        ..sort(_byFirstName);
      _pending = results[1].ok
          ? (AdminOrg.asList(results[1].data)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
            ..sort(_byFirstName))
          : [];
      _loading = false;
    });
  }

  Future<void> _approve(String userId) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/staff/$userId/approve',
      {},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Future<void> _editSchedule(Map<String, dynamic> staff) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final id = staff['id']?.toString();
    if (id == null || id.isEmpty) return;
    final name =
        '${staff['firstName'] ?? ''} ${staff['lastName'] ?? ''}'.trim();
    await showStaffWorkScheduleSheet(
      context: context,
      orgId: orgId,
      staffId: id,
      staffName: name.isEmpty ? l10n.staff : name,
    );
  }

  Future<void> _editPayroll(Map<String, dynamic> staff) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    if (!mounted) return;
    final salary = TextEditingController(
      text: groupThousands(staff['baseSalary']?.toString() ?? '0'),
    );
    var period = (staff['salaryPeriod'] as String?) ?? 'MONTH';
    final latePenalty = TextEditingController(
      text: groupThousands(staff['latePenaltyPerMinute']?.toString() ?? '0'),
    );
    final staffName = '${staff['firstName'] ?? ''} ${staff['lastName'] ?? ''}'.trim();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminPayrollFor(staffName)),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: salary,
                keyboardType: TextInputType.number,
                inputFormatters: [ThousandsSeparatorFormatter()],
                decoration: InputDecoration(
                  labelText: l10n.adminBaseSalary,
                ),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: period,
                decoration: InputDecoration(labelText: l10n.adminPeriod),
                items: [
                  DropdownMenuItem(value: 'HOUR', child: Text(l10n.adminSalaryHourly)),
                  DropdownMenuItem(value: 'DAY', child: Text(l10n.adminSalaryDaily)),
                  DropdownMenuItem(value: 'WEEK', child: Text(l10n.adminSalaryWeekly)),
                  DropdownMenuItem(value: 'MONTH', child: Text(l10n.adminSalaryMonthly)),
                ],
                onChanged: (v) {
                  if (v != null) period = v;
                },
              ),
              const SizedBox(height: 10),
              TextField(
                controller: latePenalty,
                keyboardType: TextInputType.number,
                inputFormatters: [ThousandsSeparatorFormatter()],
                decoration: InputDecoration(
                  labelText: l10n.adminLatePenalty,
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.save),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final value = double.tryParse(salary.text.trim().replaceAll(' ', '')) ?? 0;
    final late =
        double.tryParse(latePenalty.text.trim().replaceAll(' ', '')) ?? 0;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/staff/${staff['id']}/payroll-settings',
      {
        'baseSalary': value,
        'salaryPeriod': period,
        'latePenaltyPerMinute': late,
      },
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.adminPayrollSaved)),
    );
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: l10n.staff,
      subtitle: l10n.adminItemCount('${_staff.length}'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) AdminErrorBanner(message: _error!),
                  if (_pending.isNotEmpty) ...[
                    Text(l10n.adminPendingApproval, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                    const SizedBox(height: 8),
                    for (var i = 0; i < _pending.length; i++)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            children: [
                              ListNo(i + 1),
                              Expanded(
                                child: Text(
                                  '${_pending[i]['firstName'] ?? ''} ${_pending[i]['lastName'] ?? ''} · ${RoleAccess.roleLabel(_pending[i]['role']?.toString(), l10n)}',
                                  style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                                ),
                              ),
                              FilledButton(
                                onPressed: () => _approve(_pending[i]['id'].toString()),
                                child: Text(l10n.adminApprove),
                              ),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 12),
                  ],
                  Text(l10n.adminAllStaff, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  if (_staff.isEmpty)
                    AdminEmpty(message: l10n.adminStaffEmpty)
                  else
                    for (var i = 0; i < _staff.length; i++) ...[
                      Builder(builder: (context) {
                      final s = _staff[i];
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              ListNo(i + 1),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(),
                                      style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                    ),
                                    Text(
                                      '${RoleAccess.roleLabel(s['role']?.toString(), l10n)} · ${s['phone'] ?? ''}',
                                      style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                tooltip: l10n.adminWorkScheduleTooltip,
                                onPressed: () => _editSchedule(s),
                                icon: Icon(
                                  Icons.schedule_rounded,
                                  color: AppColors.textLight,
                                ),
                              ),
                              IconButton(
                                tooltip: l10n.adminPayrollTooltip,
                                onPressed: () => _editPayroll(s),
                                icon: Icon(
                                  Icons.payments_outlined,
                                  color: AppColors.textLight,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                      }),
                    ],
                ],
              ),
            ),
    );
  }
}
