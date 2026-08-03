import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminCrmScreen extends StatefulWidget {
  const AdminCrmScreen({super.key});

  @override
  State<AdminCrmScreen> createState() => _AdminCrmScreenState();
}

class _AdminCrmScreenState extends State<AdminCrmScreen> {
  List<Map<String, dynamic>> _leads = [];
  bool _loading = true;
  String? _error;
  String? _statusFilter;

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
    final q = _statusFilter == null ? '' : '?status=$_statusFilter';
    final res = await AdminOrg.getJson('/organizations/$orgId/crm/leads$q');
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    setState(() {
      _leads = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  Future<void> _create() async {
    final first = TextEditingController();
    final last = TextEditingController();
    final phone = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yangi lid'),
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
    final res = await AdminOrg.postJson('/organizations/$orgId/crm/leads', {
      'firstName': first.text.trim(),
      'lastName': last.text.trim(),
      'phone': phone.text.trim(),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  Future<void> _setStatus(String id, String status) async {
    final res = await AdminOrg.patchJson(
      '/organizations/${await AdminOrg.orgId()}/crm/leads/$id',
      {'status': status},
    );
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
      title: 'CRM',
      subtitle: '${_leads.length} lid',
      floatingActionButton: FloatingActionButton(onPressed: _create, child: const Icon(Icons.add)),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Row(
              children: [
                for (final s in [null, 'NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'LOST'])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(s ?? 'Hammasi'),
                      selected: _statusFilter == s,
                      onSelected: (_) {
                        setState(() => _statusFilter = s);
                        _load();
                      },
                    ),
                  ),
              ],
            ),
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _leads.isEmpty
                    ? AdminEmpty(message: 'Lidlar yo\'q', onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _leads.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final l = _leads[i];
                            return PremiumCard(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${l['firstName'] ?? ''} ${l['lastName'] ?? ''}'.trim().isEmpty
                                        ? (l['fullName']?.toString() ?? 'Lid')
                                        : '${l['firstName'] ?? ''} ${l['lastName'] ?? ''}'.trim(),
                                    style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                  ),
                                  Text(
                                    '${l['phone'] ?? ''} · ${l['status'] ?? ''}',
                                    style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                  ),
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 6,
                                    children: [
                                      for (final st in ['CONTACTED', 'QUALIFIED', 'CONVERTED', 'LOST'])
                                        ActionChip(
                                          label: Text(st, style: const TextStyle(fontSize: 11)),
                                          onPressed: () => _setStatus(l['id'].toString(), st),
                                        ),
                                    ],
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
