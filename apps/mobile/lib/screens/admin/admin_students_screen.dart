import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../services/api_client.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/soft_action_icons.dart';
import 'admin_widgets.dart';

class AdminStudentsScreen extends StatefulWidget {
  const AdminStudentsScreen({super.key});

  @override
  State<AdminStudentsScreen> createState() => _AdminStudentsScreenState();
}

class _AdminStudentsScreenState extends State<AdminStudentsScreen> {
  final _search = TextEditingController();
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  bool _canMutate = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    _user = await ApiClient.getUser();
    _canMutate = RoleAccess.canMutateStudents(_user);
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final q = AdminOrg.branchQuery(leadingAmp: true);
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/students?limit=100$q',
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
        .toList();
    setState(() {
      _items = list;
      _loading = false;
    });
  }

  List<Map<String, dynamic>> get _filtered {
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return _items;
    return _items.where((s) {
      final name =
          '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.toLowerCase();
      final phone = (s['phone'] ?? '').toString().toLowerCase();
      return name.contains(q) || phone.contains(q);
    }).toList();
  }

  Future<void> _showForm({Map<String, dynamic>? existing}) async {
    final first = TextEditingController(text: existing?['firstName']?.toString() ?? '');
    final last = TextEditingController(text: existing?['lastName']?.toString() ?? '');
    final phone = TextEditingController(text: existing?['phone']?.toString() ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(existing == null ? 'Yangi o\'quvchi' : 'Tahrirlash'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: first, decoration: const InputDecoration(labelText: 'Ism')),
            TextField(controller: last, decoration: const InputDecoration(labelText: 'Familiya')),
            TextField(controller: phone, decoration: const InputDecoration(labelText: 'Telefon'), keyboardType: TextInputType.phone),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Saqlash')),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final body = {
      'firstName': first.text.trim(),
      'lastName': last.text.trim(),
      'phone': phone.text.trim(),
    };
    final res = existing == null
        ? await AdminOrg.postJson('/organizations/$orgId/students', body)
        : await AdminOrg.patchJson('/organizations/$orgId/students/${existing['id']}', body);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return AdminPageScaffold(
      title: 'O\'quvchilar',
      subtitle: '${_filtered.length} ta',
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
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: 'Qidirish...',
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
                : _filtered.isEmpty
                    ? AdminEmpty(message: 'O\'quvchilar topilmadi', onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _filtered.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final s = _filtered[i];
                            final name = '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();
                            return PremiumCard(
                              onTap: _canMutate ? () => _showForm(existing: s) : null,
                              padding: const EdgeInsets.all(14),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(name, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                                        const SizedBox(height: 2),
                                        Text(
                                          '${s['phone'] ?? ''} · ${s['status'] ?? ''}',
                                          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (_canMutate)
                                    const Icon(
                                      Icons.edit_outlined,
                                      color: SoftActionColors.edit,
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
