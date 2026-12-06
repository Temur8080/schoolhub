import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/invoice_list.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import '../utils/app_datetime.dart';

class StudentPaymentsScreen extends StatefulWidget {
  const StudentPaymentsScreen({super.key});

  @override
  State<StudentPaymentsScreen> createState() => _StudentPaymentsScreenState();
}

class _StudentPaymentsScreenState extends State<StudentPaymentsScreen> {
  bool _loading = true;
  bool _paying = false;
  String? _error;
  Map<String, dynamic>? _data;
  List<String> _providers = const [];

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
    final results = await Future.wait([
      ApiClient.get('/app/student/finance'),
      ApiClient.get('/app/student/payments/providers'),
    ]);
    if (!mounted) return;
    final financeRes = results[0];
    final providersRes = results[1];
    if (financeRes.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.paymentFinanceLoadFailed;
      });
      return;
    }
    final finance = jsonDecode(financeRes.body) as Map<String, dynamic>;
    List<String> providers = const [];
    if (providersRes.statusCode == 200) {
      final body = jsonDecode(providersRes.body) as Map<String, dynamic>;
      providers = (body['providers'] as List<dynamic>? ?? [])
          .map((e) => '$e')
          .toList();
    }
    setState(() {
      _data = finance;
      _providers = providers;
      _loading = false;
    });
  }

  Future<void> _pay(String provider, {int? nasiyaMonths}) async {
    final l10n = context.l10n;
    final debt = (_data?['debt'] is num)
        ? (_data!['debt'] as num).toDouble()
        : double.tryParse('${_data?['debt']}') ?? 0;
    if (debt <= 0 || _paying) return;

    setState(() => _paying = true);
    final payload = <String, dynamic>{
      'provider': provider,
      'amount': debt,
    };
    if (nasiyaMonths != null) {
      payload['nasiyaPeriodMonths'] = nasiyaMonths;
    }
    final http.Response res;
    try {
      res = await ApiClient.post('/app/student/payments/initiate', payload);
    } catch (_) {
      if (!mounted) return;
      setState(() => _paying = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.paymentInitFailed)),
      );
      return;
    }
    if (!mounted) return;
    setState(() => _paying = false);

    if (res.statusCode < 200 || res.statusCode >= 300) {
      String msg = l10n.paymentInitFailed;
      try {
        final body = jsonDecode(res.body);
        if (body is Map && body['message'] != null) {
          msg = body['message'] is List
              ? (body['message'] as List).join(', ')
              : '${body['message']}';
        }
      } catch (_) {}
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      return;
    }

    final decoded = jsonDecode(res.body);
    final body = decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};
    final paymentId = '${body['id'] ?? ''}';
    final url = '${body['paymentUrl'] ?? ''}';
    if (url.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.paymentLinkFailed)),
      );
      return;
    }

    final uri = Uri.parse(url);
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.paymentBrowserFailed)),
      );
      return;
    }

    if (!mounted) return;

    if (provider == 'UZUM_NASIYA' && paymentId.isNotEmpty) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l10n.paymentNasiyaTitle),
          content: Text(l10n.paymentNasiyaConfirmBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l10n.paymentLater),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l10n.bookingConfirm),
            ),
          ],
        ),
      );
      if (confirmed == true && mounted) {
        setState(() => _paying = true);
        http.Response? conf;
        try {
          conf = await ApiClient.post(
            '/app/student/payments/$paymentId/confirm-nasiya',
            {},
          );
        } catch (_) {}
        if (!mounted) return;
        setState(() => _paying = false);
        if (conf != null && conf.statusCode >= 200 && conf.statusCode < 300) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(l10n.paymentNasiyaConfirmed)),
          );
          await _load();
          return;
        }
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.paymentNasiyaPending)),
        );
      }
    } else if (provider == 'UZUM' && paymentId.isNotEmpty) {
      await Future<void>.delayed(const Duration(seconds: 2));
      if (mounted) {
        try {
          await ApiClient.post('/app/student/payments/$paymentId/sync-uzum', {});
        } catch (_) {}
      }
    }

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.paymentRefreshHint)),
      );
      await Future<void>.delayed(const Duration(seconds: 1));
      if (mounted) _load();
    }
  }

  Future<void> _pickNasiya() async {
    final l10n = context.l10n;
    final months = await showModalBottomSheet<int>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(
                l10n.paymentInstallmentPeriod,
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
            for (final m in [3, 6, 12])
              ListTile(
                title: Text(l10n.paymentMonths(m)),
                onTap: () => Navigator.pop(ctx, m),
              ),
            ListTile(
              title: Text(l10n.paymentAutoTariff),
              onTap: () => Navigator.pop(ctx, 0),
            ),
          ],
        ),
      ),
    );
    if (months == null) return;
    await _pay('UZUM_NASIYA', nasiyaMonths: months == 0 ? null : months);
  }

  String _money(dynamic v) => context.l10n.formatMoney(v);

  String _statusLabel(String? s) => context.l10n.paymentStatusLabel(s);

  String _providerLabel(String? p) => context.l10n.providerLabel(p);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final payments = (_data?['payments'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    final debt = (_data?['debt'] is num)
        ? (_data!['debt'] as num).toDouble()
        : double.tryParse('${_data?['debt']}') ?? 0;
    return PremiumScaffold(
      title: l10n.studentPayments,
      subtitle: l10n.studentPaymentHistorySubtitle,
      body: _loading
          ? LoadingView(message: l10n.loading)
          : _error != null
              ? EmptyState(
                  icon: Icons.error_outline,
                  title: _error!,
                  action: FilledButton(
                    onPressed: _load,
                    child: Text(l10n.retry),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.primary,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                    children: [
                      PremiumCard(
                        child: Column(
                          children: [
                            if (_data?['monthlyFee'] != null) ...[
                              _row(l10n.coursePrice, _money(_data?['monthlyFee'])),
                              const Divider(height: 20),
                            ],
                            _row(l10n.t('billedTotal'), _money(_data?['totalFee'])),
                            const Divider(height: 20),
                            _row(l10n.paid, _money(_data?['paidAmount']), color: AppColors.success),
                            const Divider(height: 20),
                            _row(l10n.debt, _money(_data?['debt']), color: AppColors.danger),
                            if ((_data?['credit'] is num) && (_data!['credit'] as num) > 0) ...[
                              const Divider(height: 20),
                              _row(l10n.t('advanceCredit'), _money(_data?['credit']), color: AppColors.success),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),
                      Text(l10n.t('monthlyInvoices'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                      const SizedBox(height: 10),
                      InvoiceList(invoices: InvoiceList.parse(_data?['invoices'])),
                      if (debt > 0 && _providers.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        PremiumCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                l10n.paymentOnlinePay,
                                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                l10n.paymentOnlinePayHint,
                                style: TextStyle(fontSize: 13, color: AppColors.textMuted),
                              ),
                              const SizedBox(height: 12),
                              if (_providers.contains('CLICK')) ...[
                                FilledButton(
                                  onPressed: _paying ? null : () => _pay('CLICK'),
                                  child: Text(_paying ? l10n.paymentOpening : l10n.payClick),
                                ),
                                const SizedBox(height: 8),
                              ],
                              if (_providers.contains('PAYME')) ...[
                                OutlinedButton(
                                  onPressed: _paying ? null : () => _pay('PAYME'),
                                  child: Text(l10n.payPayme),
                                ),
                                const SizedBox(height: 8),
                              ],
                              if (_providers.contains('UZUM')) ...[
                                OutlinedButton(
                                  onPressed: _paying ? null : () => _pay('UZUM'),
                                  child: Text(l10n.paymentUzumCheckout),
                                ),
                                const SizedBox(height: 8),
                              ],
                              if (_providers.contains('UZUM_NASIYA'))
                                FilledButton.tonal(
                                  onPressed: _paying ? null : _pickNasiya,
                                  child: Text(l10n.paymentNasiyaButton),
                                ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),
                      Text(l10n.paymentHistory, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                      const SizedBox(height: 10),
                      if (payments.isEmpty)
                        PremiumCard(
                          child: EmptyState(
                            icon: Icons.payments_outlined,
                            title: l10n.noPayments,
                            subtitle: l10n.paymentNoPaymentsSubtitle,
                          ),
                        )
                      else
                        ...payments.map((p) {
                          final at = AppDateTime.tryParseLocal(
                            '${p['paidAt'] ?? p['createdAt'] ?? ''}',
                          );
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: PremiumCard(
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _money(p['amount']),
                                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          [
                                            _statusLabel('${p['status']}'),
                                            if (p['provider'] != null) _providerLabel('${p['provider']}'),
                                            if (at != null) AppDateTime.date(at),
                                          ].join(' · '),
                                          style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                    ],
                  ),
                ),
    );
  }

  Widget _row(String label, String value, {Color? color}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: AppColors.textMuted, fontWeight: FontWeight.w600)),
        Text(
          value,
          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: color),
        ),
      ],
    );
  }
}
