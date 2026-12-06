import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';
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
  late DateTime _month;
  DateTime? _day;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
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

  String _fmtDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  (String, String) _dateRange() {
    final day = _day;
    if (day != null) {
      final ymd = _fmtDate(day);
      return (ymd, ymd);
    }
    final from = DateTime(_month.year, _month.month, 1);
    final to = DateTime(_month.year, _month.month + 1, 0);
    return (_fmtDate(from), _fmtDate(to));
  }

  String _periodLabel() {
    final day = _day;
    if (day != null) return _fmtDate(day);
    return '${_month.year.toString().padLeft(4, '0')}-${_month.month.toString().padLeft(2, '0')}';
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final last = DateTime(_month.year, _month.month + 1, 0).day;
    final fallbackDay =
        (now.year == _month.year && now.month == _month.month ? now.day : 1).clamp(1, last);
    final initial = _day ?? DateTime(_month.year, _month.month, fallbackDay);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 366)),
      helpText: context.l10n.adminFilterByDay,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _day = DateTime(picked.year, picked.month, picked.day);
      _month = DateTime(picked.year, picked.month);
    });
    // Kun tanlanganda to‘lovlar tabiga o‘tish
    _tabs.animateTo(1);
    unawaited(_load());
  }

  void _clearDay() {
    if (_day == null) return;
    setState(() => _day = null);
    unawaited(_load());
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
    final (from, to) = _dateRange();
    final branch = AdminOrg.branchQuery(leadingAmp: true);
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/payments?limit=50&from=$from&to=$to$branch'),
      AdminOrg.getJson('/organizations/$orgId/payments/debtors${AdminOrg.branchQuery(leadingAmp: false)}'),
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
          inputFormatters: [ThousandsSeparatorFormatter()],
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
    final value = parseGroupedAmount(amount.text) ?? 0;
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
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: PremiumCard(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () {
                      setState(() {
                        _day = null;
                        _month = DateTime(_month.year, _month.month - 1);
                      });
                      unawaited(_load());
                    },
                    icon: const Icon(Icons.chevron_left_rounded),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: _pickDay,
                      borderRadius: BorderRadius.circular(10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                        child: Text(
                          _periodLabel(),
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                  ),
                  if (_day != null)
                    IconButton(
                      tooltip: l10n.adminWholeMonth,
                      onPressed: _clearDay,
                      icon: const Icon(Icons.close_rounded),
                    )
                  else
                    IconButton(
                      tooltip: l10n.adminFilterByDay,
                      onPressed: _pickDay,
                      icon: const Icon(Icons.calendar_today_outlined),
                    ),
                  IconButton(
                    onPressed: () {
                      setState(() {
                        _day = null;
                        _month = DateTime(_month.year, _month.month + 1);
                      });
                      unawaited(_load());
                    },
                    icon: const Icon(Icons.chevron_right_rounded),
                  ),
                ],
              ),
            ),
          ),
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
                                      '${d['lastName'] ?? ''} ${d['firstName'] ?? ''}'.trim();
                                  return PremiumCard(
                                    onTap: () => _recordPayment(d),
                                    padding: const EdgeInsets.all(14),
                                    child: Row(
                                      children: [
                                        ListNo(i + 1),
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
                                      : '${student['lastName'] ?? ''} ${student['firstName'] ?? ''}'.trim();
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
                                              Text(name, style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                                              Text(
                                                '${p['amount'] ?? ''} · ${p['provider'] ?? ''} · ${p['status'] ?? ''}',
                                                style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                              ),
                                            ],
                                          ),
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
