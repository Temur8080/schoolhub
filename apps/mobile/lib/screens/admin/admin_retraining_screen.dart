import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/active_branch_service.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/soft_action_icons.dart';
import '../../widgets/typed_input_formatters.dart';
import 'admin_widgets.dart';

/// Qayta tayyorlash — guruhsiz oqim (web bilan bir xil).
/// O‘quvchi to‘g‘ridan-to‘g‘ri qo‘shiladi; backend uni filialning yashirin
/// «Qayta tayyorlash» guruhiga biriktiradi, shuning uchun amaliy darsga oddiy
/// o‘quvchilar kabi yoziladi.
class AdminRetrainingScreen extends StatefulWidget {
  const AdminRetrainingScreen({super.key});

  @override
  State<AdminRetrainingScreen> createState() => _AdminRetrainingScreenState();
}

class _AdminRetrainingScreenState extends State<AdminRetrainingScreen> {
  final _search = TextEditingController();
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  String _query = '';

  @override
  void initState() {
    super.initState();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    _search.dispose();
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    _load(silent: true);
  }

  bool get _canManage => RoleAccess.canMutateGroups(_user);

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    _user = await AdminOrg.user();
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/retraining/students${AdminOrg.branchQuery()}',
    );
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (!res.ok) {
        _error = res.error;
        return;
      }
      _error = null;
      _items = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    });
  }

  String _name(Map<String, dynamic> s) =>
      '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();

  num _num(dynamic v) => v is num ? v : num.tryParse('${v ?? 0}') ?? 0;

  String _money(dynamic v) => groupThousands(_num(v).round().toString());

  String _date(dynamic v) {
    final raw = v?.toString() ?? '';
    if (raw.length < 10) return '—';
    final p = raw.substring(0, 10).split('-');
    return p.length == 3 ? '${p[2]}.${p[1]}.${p[0]}' : '—';
  }

  List<Map<String, dynamic>> get _filtered {
    final q = _query.trim().toLowerCase();
    if (q.isEmpty) return _items;
    final digits = q.replaceAll(RegExp(r'\D'), '');
    return _items.where((s) {
      if (_name(s).toLowerCase().contains(q)) return true;
      final phone = (s['phone'] ?? '').toString().replaceAll(RegExp(r'\D'), '');
      return digits.length >= 3 && phone.contains(digits);
    }).toList();
  }

  Future<void> _add() async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final catsRes = await AdminOrg.getJson('/organizations/$orgId/license-categories');
    if (!mounted) return;
    final catsData = catsRes.data is Map ? catsRes.data as Map : const {};
    final categories = (catsData['categories'] is List
            ? (catsData['categories'] as List)
            : const ['B'])
        .map((e) => e.toString())
        .toList();
    if (categories.isEmpty) categories.add('B');
    final prices = catsData['prices'] is Map ? catsData['prices'] as Map : const {};

    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _AddStudentSheet(
        orgId: orgId,
        categories: categories,
        prices: prices,
      ),
    );
    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.adminRetrainingAdded)),
      );
      await _load(silent: true);
    }
  }

  Future<void> _remove(Map<String, dynamic> s) async {
    final l10n = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminRetrainingRemove),
        content: Text(l10n.adminRetrainingRemoveConfirm(_name(s))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.adminRetrainingRemove),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.deleteJson('/organizations/$orgId/students/${s['id']}');
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    await _load(silent: true);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final items = _filtered;
    return AdminPageScaffold(
      title: l10n.adminRetraining,
      subtitle: l10n.adminStudentsCount('${_items.length}'),
      floatingActionButton: _canManage
          ? FloatingActionButton.extended(
              onPressed: _add,
              icon: const Icon(Icons.person_add_alt_1_outlined),
              label: Text(l10n.adminRetrainingAdd),
            )
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null) AdminErrorBanner(message: _error!),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: Text(
                    l10n.adminRetrainingHint,
                    style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                  ),
                ),
                if (_items.length > 5)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                    child: TextField(
                      controller: _search,
                      onChanged: (v) => setState(() => _query = v),
                      decoration: InputDecoration(
                        prefixIcon: const Icon(Icons.search),
                        hintText: l10n.search,
                        isDense: true,
                      ),
                    ),
                  ),
                Expanded(
                  child: items.isEmpty
                      ? AdminEmpty(
                          message: _items.isEmpty
                              ? '${l10n.adminRetrainingEmpty}\n${l10n.adminRetrainingEmptyHint}'
                              : l10n.searchNoResults,
                          onRetry: _load,
                        )
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
                            itemCount: items.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (_, i) => _card(items[i], i),
                          ),
                        ),
                ),
              ],
            ),
    );
  }

  Widget _card(Map<String, dynamic> s, int i) {
    final l10n = context.l10n;
    final total = _num(s['totalFee']);
    final paid = _num(s['paidAmount']);
    final debt = total - paid;
    final lessons = (s['_count'] is Map ? (s['_count'] as Map)['lessonBookings'] : null) ?? 0;
    final phone = (s['phone'] ?? '').toString();
    final branch = s['branch'] is Map ? (s['branch'] as Map)['name']?.toString() : null;
    final showBranch = branch != null && (ActiveBranchService.instance.activeBranchId ?? '').isEmpty;
    return PremiumCard(
      padding: const EdgeInsets.all(14),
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
                        _name(s),
                        style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                      ),
                    ),
                    _Badge(text: s['category']?.toString() ?? 'B', color: AppColors.accent),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  [
                    if (phone.isNotEmpty) displayUzPhone(phone),
                    _date(s['enrolledAt'] ?? s['createdAt']),
                    if (showBranch) branch,
                  ].join(' · '),
                  style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    _Badge(
                      text: l10n.adminRetrainingLessons('$lessons'),
                      color: (lessons is num && lessons > 0) ? AppColors.success : AppColors.textMuted,
                    ),
                    if (total > 0)
                      _Badge(
                        text: debt > 0
                            ? l10n.adminDebtLabel(_money(debt))
                            : '${_money(paid)} / ${_money(total)} so‘m',
                        color: debt > 0 ? AppColors.warning : AppColors.success,
                      ),
                  ],
                ),
              ],
            ),
          ),
          if (_canManage)
            IconButton(
              tooltip: l10n.adminRetrainingRemove,
              onPressed: () => _remove(s),
              icon: const Icon(Icons.person_remove_outlined, color: SoftActionColors.delete),
            ),
        ],
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: color),
      ),
    );
  }
}

class _AddStudentSheet extends StatefulWidget {
  const _AddStudentSheet({
    required this.orgId,
    required this.categories,
    required this.prices,
  });

  final String orgId;
  final List<String> categories;
  final Map prices;

  @override
  State<_AddStudentSheet> createState() => _AddStudentSheetState();
}

class _AddStudentSheetState extends State<_AddStudentSheet> {
  final _last = TextEditingController();
  final _first = TextEditingController();
  final _phone = TextEditingController();
  final _total = TextEditingController();
  final _paid = TextEditingController();
  late String _category;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _category = widget.categories.contains('B') ? 'B' : widget.categories.first;
    _applyPrice();
  }

  @override
  void dispose() {
    _last.dispose();
    _first.dispose();
    _phone.dispose();
    _total.dispose();
    _paid.dispose();
    super.dispose();
  }

  void _applyPrice() {
    final p = widget.prices[_category];
    final n = p is num ? p : num.tryParse('${p ?? ''}');
    if (n != null && n > 0) _total.text = groupThousands(n.round().toString());
  }

  int? _amount(TextEditingController c) {
    final digits = c.text.replaceAll(RegExp(r'\D'), '');
    return digits.isEmpty ? null : int.tryParse(digits);
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    if (_last.text.trim().isEmpty || _first.text.trim().isEmpty) {
      setState(() => _error = l10n.adminRequiredNames);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final phone = phonePayload(_phone.text);
    final total = _amount(_total);
    final paid = _amount(_paid);
    final branchId = ActiveBranchService.instance.activeBranchId;
    final res = await AdminOrg.postJson('/organizations/${widget.orgId}/retraining/students', {
      'lastName': _last.text.trim(),
      'firstName': _first.text.trim(),
      if (phone.isNotEmpty) 'phone': phone,
      'category': _category,
      'totalFee': ?total,
      'paidAmount': ?paid,
      if (branchId != null && branchId.isNotEmpty) 'branchId': branchId,
    });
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
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              l10n.adminRetrainingAdd,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text),
            ),
            const SizedBox(height: 4),
            Text(
              l10n.adminRetrainingHint,
              style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              AdminErrorBanner(message: _error!),
            ],
            const SizedBox(height: 12),
            TextField(
              controller: _last,
              autofocus: true,
              textCapitalization: TextCapitalization.words,
              autocorrect: false,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(labelText: '${l10n.adminLastName} *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _first,
              textCapitalization: TextCapitalization.words,
              autocorrect: false,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(labelText: '${l10n.adminFirstName} *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              inputFormatters: [UzPhoneFormatter()],
              decoration: InputDecoration(labelText: '${l10n.adminPhone} (${l10n.optional})'),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              initialValue: _category,
              decoration: InputDecoration(labelText: l10n.adminCategoryLabel),
              items: widget.categories
                  .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                  .toList(),
              onChanged: (v) {
                if (v == null) return;
                setState(() {
                  _category = v;
                  _applyPrice();
                });
              },
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _total,
                    keyboardType: TextInputType.number,
                    inputFormatters: [ThousandsSeparatorFormatter()],
                    decoration: InputDecoration(labelText: l10n.adminTotalFeeLabel),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _paid,
                    keyboardType: TextInputType.number,
                    inputFormatters: [ThousandsSeparatorFormatter()],
                    decoration: InputDecoration(labelText: l10n.adminPaidAmountLabel),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            FilledButton(
              onPressed: _saving ? null : _save,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              child: _saving
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : Text(l10n.adminRetrainingAdd),
            ),
          ],
        ),
      ),
    );
  }
}
