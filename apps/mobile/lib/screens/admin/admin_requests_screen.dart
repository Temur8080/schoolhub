import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminRequestsScreen extends StatefulWidget {
  const AdminRequestsScreen({super.key});

  @override
  State<AdminRequestsScreen> createState() => _AdminRequestsScreenState();
}

class _AdminRequestsScreenState extends State<AdminRequestsScreen> {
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
    final res = await AdminOrg.getJson('/organizations/$orgId/students/requests/inbox');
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

  Future<void> _updateStatus(String id, String status) async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/students/requests/$id',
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
      title: 'So\'rovlar',
      subtitle: '${_items.length} ta',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null) AdminErrorBanner(message: _error!),
                Expanded(
                  child: _items.isEmpty
                      ? AdminEmpty(message: 'Yangi so\'rovlar yo\'q', onRetry: _load)
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.all(16),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final r = _items[i];
                              final student = r['student'] as Map?;
                              final name = student == null
                                  ? 'O\'quvchi'
                                  : '${student['firstName'] ?? ''} ${student['lastName'] ?? ''}'.trim();
                              final status = r['status']?.toString() ?? '';
                              return PremiumCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(name, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${r['type'] ?? ''} · $status',
                                      style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                    ),
                                    if (r['message'] != null) ...[
                                      const SizedBox(height: 6),
                                      Text(r['message'].toString(), style: TextStyle(fontSize: 13, color: AppColors.text)),
                                    ],
                                    if (status == 'OPEN' || status == 'IN_PROGRESS') ...[
                                      const SizedBox(height: 10),
                                      Row(
                                        children: [
                                          TextButton(
                                            onPressed: () => _updateStatus(r['id'].toString(), 'RESOLVED'),
                                            child: const Text('Yechildi'),
                                          ),
                                          TextButton(
                                            onPressed: () => _updateStatus(r['id'].toString(), 'REJECTED'),
                                            child: Text('Rad etish', style: TextStyle(color: AppColors.danger)),
                                          ),
                                        ],
                                      ),
                                    ],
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
