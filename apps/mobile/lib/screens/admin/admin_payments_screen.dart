import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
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
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    _tabs.dispose();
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
    final l10n = context.l10n;
    final amount = TextEditingController();
    final studentId = debtor['studentId']?.toString() ?? debtor['id']?.toString();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminRecordPayment),
        content: TextField(
          controller: amount,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: l10n.adminAmountSom),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.save)),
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: l10n.adminPaymentsTitle,
      body: Column(
        children: [
          TabBar(
            controller: _tabs,
            labelColor: AppColors.accent,
            unselectedLabelColor: AppColors.textMuted,
            tabs: [
              Tab(text: l10n.adminTabDebtors),
              Tab(text: l10n.adminTabPayments),
            ],
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabs,
                    children: [
                      _debtors.isEmpty
                          ? AdminEmpty(message: l10n.adminDebtorsEmpty, onRetry: _load)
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
                                                l10n.adminDebtLabel('${d['debt'] ?? d['remaining'] ?? d['amountDue'] ?? '—'}'),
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
                          ? AdminEmpty(message: l10n.adminPaymentsEmpty, onRetry: _load)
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
                                      ? l10n.adminPaymentDefault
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
