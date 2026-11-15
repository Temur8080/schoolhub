import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/api_client.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';
import '../../widgets/soft_action_icons.dart';
import 'admin_student_history_screen.dart';
import 'admin_student_payment_sheet.dart';
import 'admin_widgets.dart';

String _money(dynamic v) {
  final n = v is num ? v : num.tryParse('${v ?? 0}') ?? 0;
  return groupThousands(n.round().toString());
}

int _byLastName(Map a, Map b) {
  final last = (a['lastName'] ?? '')
      .toString()
      .toLowerCase()
      .compareTo((b['lastName'] ?? '').toString().toLowerCase());
  if (last != 0) return last;
  return (a['firstName'] ?? '')
      .toString()
      .toLowerCase()
      .compareTo((b['firstName'] ?? '').toString().toLowerCase());
}

class AdminStudentsScreen extends StatefulWidget {
  const AdminStudentsScreen({super.key});

  @override
  State<AdminStudentsScreen> createState() => _AdminStudentsScreenState();
}

class _AdminStudentsScreenState extends State<AdminStudentsScreen> {
  final _search = TextEditingController();
  Timer? _searchTimer;
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  bool _canMutate = false;
  bool _canPay = false;

  @override
  void initState() {
    super.initState();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    _searchTimer?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    _load(silent: true);
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      _error = null;
    }
    _user = await ApiClient.getUser();
    _canMutate = RoleAccess.canMutateStudents(_user);
    _canPay = RoleAccess.canManagePayments(_user);
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final branch = AdminOrg.branchQuery(leadingAmp: true);
    final q = _search.text.trim();
    final search = q.isEmpty ? '' : '&q=${Uri.encodeQueryComponent(q)}';
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/students?limit=100$search$branch',
    );
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    final list = AdminOrg.asList(res.data)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList()
      ..sort(_byLastName);
    setState(() {
      _items = list;
      _loading = false;
    });
  }

  void _onSearchChanged(String _) {
    _searchTimer?.cancel();
    _searchTimer = Timer(const Duration(milliseconds: 300), () {
      if (mounted) _load();
    });
  }

  Future<void> _showForm({Map<String, dynamic>? existing}) async {
    final l10n = context.l10n;
    final first = TextEditingController(text: existing?['firstName']?.toString() ?? '');
    final last = TextEditingController(text: existing?['lastName']?.toString() ?? '');
    final phone = TextEditingController(
      text: formatUzPhone(existing?['phone']?.toString() ?? ''),
    );
    final canAssignReferrer = RoleAccess.isOrgAdmin(_user);
    final referred = existing?['referredBy'];
    String? referredByUserId = referred is Map
        ? referred['id']?.toString()
        : existing?['referredByUserId']?.toString();
    List<Map<String, dynamic>> staffOptions = const [];
    if (canAssignReferrer) {
      final orgId = await AdminOrg.orgId();
      if (orgId != null) {
        final branch = AdminOrg.branchQuery();
        final staffRes = await AdminOrg.getJson('/organizations/$orgId/staff$branch');
        if (staffRes.ok) {
          const roles = {
            'DIRECTOR',
            'MODERATOR',
            'INSTRUCTOR',
            'REGISTRAR',
            'GROUP_LEADER',
            'ACCOUNTANT',
            'THEORY_TEACHER',
            'MECHANIC',
            'MARKETOLOG',
          };
          staffOptions = AdminOrg.asList(staffRes.data)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .where((s) =>
                  s['isActive'] != false && roles.contains(s['role']?.toString()))
              .toList()
            ..sort(_byLastName);
        }
      }
      if (referredByUserId != null &&
          !staffOptions.any((s) => s['id']?.toString() == referredByUserId)) {
        referredByUserId = null;
      }
    }
    if (!mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(existing == null ? l10n.adminNewStudent : l10n.adminEditStudent),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: last,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(labelText: l10n.adminLastName),
                ),
                TextField(
                  controller: first,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(labelText: l10n.adminFirstName),
                ),
                TextField(
                  controller: phone,
                  decoration: InputDecoration(labelText: '${l10n.adminPhone} (${l10n.optional})'),
                  keyboardType: TextInputType.phone,
                  inputFormatters: [UzPhoneFormatter()],
                ),
                if (canAssignReferrer) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String?>(
                    initialValue: referredByUserId,
                    decoration: InputDecoration(
                      labelText: '${l10n.adminReferredBy} (${l10n.optional})',
                    ),
                    items: [
                      DropdownMenuItem<String?>(
                        value: null,
                        child: Text(l10n.adminReferredByNone),
                      ),
                      ...staffOptions.map((s) {
                        final name =
                            '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
                        final role = RoleAccess.roleLabel(s['role']?.toString(), l10n);
                        return DropdownMenuItem<String?>(
                          value: s['id']?.toString(),
                          child: Text('$name · $role', overflow: TextOverflow.ellipsis),
                        );
                      }),
                    ],
                    onChanged: (v) => setLocal(() => referredByUserId = v),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.save)),
          ],
        ),
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final body = <String, dynamic>{
      'firstName': first.text.trim(),
      'lastName': last.text.trim(),
    };
    final phoneVal = phonePayload(phone.text);
    if (existing != null || phoneVal.isNotEmpty) {
      body['phone'] = phoneVal;
    }
    if (canAssignReferrer) {
      body['referredByUserId'] = referredByUserId;
    }
    final res = existing == null
        ? await AdminOrg.postJson('/organizations/$orgId/students', body)
        : await AdminOrg.patchJson('/organizations/$orgId/students/${existing['id']}', body);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: l10n.students,
      subtitle: l10n.adminItemCount('${_items.length}'),
      floatingActionButton: _canMutate
          ? FloatingActionButton(
              onPressed: () => _showForm(),
              child: const Icon(Icons.add),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                hintText: l10n.search,
                prefixIcon: const Icon(Icons.search),
                filled: true,
                fillColor: AppColors.surface,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _items.isEmpty
                    ? AdminEmpty(message: l10n.adminStudentsNotFound, onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _items.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final s = _items[i];
                            final name = '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
                            final paid = s['paidAmount'];
                            final total = s['totalFee'];
                            return PremiumCard(
                              padding: const EdgeInsets.all(14),
                              child: Row(
                                children: [
                                  ListNo(i + 1),
                                  Expanded(
                                    child: InkWell(
                                      // Web kabi: o‘quvchi ustiga bosilganda dars tarixi
                                      onTap: () => Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) => AdminStudentHistoryScreen(
                                            studentId: s['id'].toString(),
                                            studentName: name,
                                          ),
                                        ),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            name,
                                            style: TextStyle(
                                              fontWeight: FontWeight.w800,
                                              color: AppColors.text,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            [
                                              if ((s['phone'] ?? '').toString().isNotEmpty)
                                                displayUzPhone(s['phone'].toString()),
                                              l10n.studentStatusLabel(s['status']?.toString()),
                                            ].join(' · '),
                                            style: TextStyle(
                                              fontSize: 12.5,
                                              color: AppColors.textMuted,
                                            ),
                                          ),
                                          if (RoleAccess.isOrgAdmin(_user) &&
                                              s['referredBy'] is Map)
                                            Text(
                                              '${l10n.adminReferredBy}: ${'${(s['referredBy'] as Map)['lastName'] ?? ''} ${(s['referredBy'] as Map)['firstName'] ?? ''}'.trim()}',
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: AppColors.textMuted,
                                              ),
                                            ),
                                          if (paid != null || total != null)
                                            Text(
                                              '${_money(paid)} / ${_money(total)} so‘m',
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: AppColors.textMuted,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  if (_canPay)
                                    IconButton(
                                      tooltip: l10n.adminPaymentTitle,
                                      onPressed: () =>
                                          showAdminStudentPaymentSheet(
                                        context,
                                        student: s,
                                        onChanged: _load,
                                      ),
                                      icon: Icon(
                                        Icons.payments_outlined,
                                        color: AppColors.success,
                                      ),
                                    ),
                                  if (_canMutate)
                                    IconButton(
                                      tooltip: l10n.adminEditStudent,
                                      onPressed: () => _showForm(existing: s),
                                      icon: const Icon(
                                        Icons.edit_outlined,
                                        color: SoftActionColors.edit,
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
