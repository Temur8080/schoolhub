import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminPaymentsScreen extends StatefulWidget {
  const AdminPaymentsScreen({super.key});

  @override
  State<AdminPaymentsScreen> createState() => _AdminPaymentsScreenState();
}

class _AdminPaymentsScreenState extends State<AdminPaymentsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<Map<String, dynamic>> _payments = [];
  List<Map<String, dynamic>> _debtors = [];
  bool _loading = true;
  String? _error;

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
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/payments?limit=50'),
      AdminOrg.getJson('/organizations/$orgId/payments/debtors'),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) {
        _error = results[0].error;
      }
      _payments = AdminOrg.asList(results[0].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _debtors = results[1].ok
          ? AdminOrg.asList(results[1].data)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList()
          : [];
      _loading = false;
    });
  }

  Future<void> _recordPayment(Map<String, dynamic> debtor) async {
    final amount = TextEditingController();
    final studentId = debtor['studentId']?.toString() ?? debtor['id']?.toString();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('To\'lov yozish'),
        content: TextField(
          controller: amount,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'Summa (so\'m)'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Saqlash')),
        ],
      ),
    );
    if (ok != true || studentId == null) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final value = double.tryParse(amount.text.trim()) ?? 0;
    final res = await AdminOrg.postJson('/organizations/$orgId/payments', {
      'studentId': studentId,
      'amount': value,
      'provider': 'CASH',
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
      title: 'To\'lovlar',
      body: Column(
        children: [
          TabBar(
            controller: _tabs,
            labelColor: AppColors.accent,
            unselectedLabelColor: AppColors.textMuted,
            tabs: const [Tab(text: 'Qarzdorlar'), Tab(text: 'To\'lovlar')],
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabs,
                    children: [
                      _debtors.isEmpty
                          ? AdminEmpty(message: 'Qarzdorlar yo\'q', onRetry: _load)
                          : RefreshIndicator(
                              onRefresh: _load,
                              child: ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _debtors.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 8),
                                itemBuilder: (_, i) {
                                  final d = _debtors[i];
                                  final name = d['fullName']?.toString() ??
                                      '${d['firstName'] ?? ''} ${d['lastName'] ?? ''}'.trim();
                                  return PremiumCard(
                                    onTap: () => _recordPayment(d),
                                    padding: const EdgeInsets.all(14),
                                    child: Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text(name, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                                              Text(
                                                'Qarz: ${d['debt'] ?? d['remaining'] ?? d['amountDue'] ?? '—'}',
                                                style: TextStyle(fontSize: 12.5, color: AppColors.danger, fontWeight: FontWeight.w700),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const Icon(Icons.add_card_outlined),
                                      ],
                                    ),
                                  );
                                },
                              ),
                            ),
                      _payments.isEmpty
                          ? AdminEmpty(message: 'To\'lovlar yo\'q', onRetry: _load)
                          : RefreshIndicator(
                              onRefresh: _load,
                              child: ListView.separated(
                                padding: const EdgeInsets.all(16),
                                itemCount: _payments.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 8),
                                itemBuilder: (_, i) {
                                  final p = _payments[i];
                                  final student = p['student'] as Map?;
                                  final name = student == null
                                      ? 'To\'lov'
                                      : '${student['firstName'] ?? ''} ${student['lastName'] ?? ''}'.trim();
                                  return PremiumCard(
                                    padding: const EdgeInsets.all(14),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(name, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                                        Text(
                                          '${p['amount'] ?? ''} · ${p['provider'] ?? ''} · ${p['status'] ?? ''}',
                                          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                        ),
                                      ],
                                    ),
                                  );
                                },
                              ),
                            ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
