import 'package:flutter/material.dart';

import '../../services/active_branch_service.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminBranchesScreen extends StatefulWidget {
  const AdminBranchesScreen({super.key});

  @override
  State<AdminBranchesScreen> createState() => _AdminBranchesScreenState();
}

class _AdminBranchesScreenState extends State<AdminBranchesScreen> {
  List<Map<String, dynamic>> _items = [];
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
    final res = await AdminOrg.getJson('/organizations/$orgId/branches?includeInactive=true');
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    setState(() {
      _items = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
    await ActiveBranchService.instance.refresh();
  }

  Future<void> _create() async {
    final name = TextEditingController();
    final address = TextEditingController();
    final phone = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yangi filial'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi')),
            TextField(controller: address, decoration: const InputDecoration(labelText: 'Manzil')),
            TextField(controller: phone, decoration: const InputDecoration(labelText: 'Telefon')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
        ],
      ),
    );
    if (ok != true || name.text.trim().isEmpty) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson('/organizations/$orgId/branches', {
      'name': name.text.trim(),
      if (address.text.trim().isNotEmpty) 'address': address.text.trim(),
      if (phone.text.trim().isNotEmpty) 'phone': phone.text.trim(),
    });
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
      title: 'Filiallar',
      subtitle: '${_items.length} ta',
      floatingActionButton: FloatingActionButton(onPressed: _create, child: const Icon(Icons.add)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null) AdminErrorBanner(message: _error!),
                Expanded(
                  child: _items.isEmpty
                      ? AdminEmpty(message: 'Filiallar yo\'q', onRetry: _load)
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.all(16),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final b = _items[i];
                              final active = b['isActive'] != false;
                              return PremiumCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            b['name']?.toString() ?? '',
                                            style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                          ),
                                        ),
                                        Text(
                                          active ? 'Faol' : 'Nofaol',
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: active ? AppColors.success : AppColors.textMuted,
                                          ),
                                        ),
                                      ],
                                    ),
                                    if (b['address'] != null) ...[
                                      const SizedBox(height: 4),
                                      Text(b['address'].toString(), style: TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                                    ],
                                    if (b['phone'] != null)
                                      Text(b['phone'].toString(), style: TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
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
