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
      _items = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  Future<void> _create() async {
    final name = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yangi guruh'),
        content: TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi'), autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
        ],
      ),
    );
    if (ok != true || name.text.trim().isEmpty) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final body = <String, dynamic>{'name': name.text.trim()};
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return AdminPageScaffold(
      title: 'Guruhlar',
      subtitle: '${_items.length} ta',
      floatingActionButton: FloatingActionButton(
        onPressed: _create,
        child: const Icon(Icons.add),
      ),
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
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final g = _items[i];
                              final leader = g['leader'] as Map?;
                              final leaderName = leader == null
                                  ? 'Rahbar yo\'q'
                                  : '${leader['firstName'] ?? ''} ${leader['lastName'] ?? ''}'.trim();
                              return PremiumCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      g['name']?.toString() ?? '',
                                      style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '$leaderName · ${g['studentCount'] ?? g['_count']?['students'] ?? '—'} o\'quvchi',
                                      style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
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
