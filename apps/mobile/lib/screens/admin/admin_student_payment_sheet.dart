import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../utils/app_datetime.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';

Future<void> showAdminStudentPaymentSheet(
  BuildContext context, {
  required Map<String, dynamic> student,
  required VoidCallback onChanged,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _StudentPaymentSheet(
      student: student,
      onChanged: onChanged,
    ),
  );
}

class _StudentPaymentSheet extends StatefulWidget {
  final Map<String, dynamic> student;
  final VoidCallback onChanged;

  const _StudentPaymentSheet({
    required this.student,
    required this.onChanged,
  });

  @override
  State<_StudentPaymentSheet> createState() => _StudentPaymentSheetState();
}

class _StudentPaymentSheetState extends State<_StudentPaymentSheet> {
  bool _loading = true;
  bool _saving = false;
  String? _error;
  Map<String, dynamic>? _finance;
  final _amountCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  String _provider = 'CASH';
  late DateTime _paidAt;

  @override
  void initState() {
    super.initState();
    _paidAt = DateTime.now();
    _load();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  String get _studentId => widget.student['id']?.toString() ?? '';

  String get _name =>
      '${widget.student['firstName'] ?? ''} ${widget.student['lastName'] ?? ''}'
          .trim();

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final orgId = await AdminOrg.orgId();
    if (orgId == null || _studentId.isEmpty) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/payments/student/$_studentId',
    );
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error ?? context.l10n.adminGenericError;
      });
      return;
    }
    setState(() {
      _finance = res.data is Map
          ? Map<String, dynamic>.from(res.data as Map)
          : null;
      _loading = false;
    });
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    final amount = num.tryParse(_amountCtrl.text.replaceAll(' ', ''));
    if (amount == null || amount <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.adminPaymentNeedAmount)),
      );
      return;
    }
    setState(() => _saving = true);
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      setState(() => _saving = false);
      return;
    }
    final paidAt =
        '${_paidAt.year.toString().padLeft(4, '0')}-'
        '${AppDateTime.two(_paidAt.month)}-${AppDateTime.two(_paidAt.day)}';
    final res = await AdminOrg.postJson('/organizations/$orgId/payments', {
      'studentId': _studentId,
      'amount': amount,
      'provider': _provider,
      'paidAt': paidAt,
      if (_descCtrl.text.trim().isNotEmpty) 'description': _descCtrl.text.trim(),
    });
    if (!mounted) return;
    setState(() => _saving = false);
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    _amountCtrl.clear();
    _descCtrl.clear();
    widget.onChanged();
    await _load();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.adminPaymentAdded)),
    );
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _paidAt,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked == null) return;
    setState(() => _paidAt = picked);
  }

  String _formatSom(Object? n) {
    final v = (n is num) ? n.toDouble() : double.tryParse('$n') ?? 0;
    return '${v.round()} so‘m';
  }

  String _formatWhen(Object? iso) {
    final dt = AppDateTime.tryParseLocal(iso?.toString());
    if (dt == null) return '—';
    return AppDateTime.dateTime(dt);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final student = _finance?['student'] as Map<String, dynamic>?;
    final payments =
        (_finance?['payments'] as List?)?.whereType<Map>().toList() ?? [];
    final totalFee = student?['totalFee'] ?? widget.student['totalFee'] ?? 0;
    final paid = student?['paidAmount'] ?? widget.student['paidAmount'] ?? 0;
    final debt = student?['debt'] ??
        ((num.tryParse('$totalFee') ?? 0) - (num.tryParse('$paid') ?? 0));
    final height = MediaQuery.of(context).size.height * 0.85;

    return Container(
      height: height,
      margin: const EdgeInsets.all(12),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.adminPaymentTitle,
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      _name,
                      style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(_error!, style: TextStyle(color: AppColors.danger)),
            ),
          if (_loading)
            const Expanded(child: Center(child: CircularProgressIndicator()))
          else
            Expanded(
              child: ListView(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(l10n.adminPaymentTotalFee,
                                  style: TextStyle(
                                      fontSize: 11, color: AppColors.textMuted)),
                              Text(_formatSom(totalFee),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w800)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(l10n.adminPaymentPaid,
                                  style: TextStyle(
                                      fontSize: 11, color: AppColors.textMuted)),
                              Text(_formatSom(paid),
                                  style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: AppColors.success)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(l10n.adminPaymentDebt,
                                  style: TextStyle(
                                      fontSize: 11, color: AppColors.textMuted)),
                              Text(_formatSom(debt),
                                  style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: (num.tryParse('$debt') ?? 0) > 0
                                          ? AppColors.danger
                                          : AppColors.success)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          l10n.adminPaymentAdd,
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _amountCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [ThousandsSeparatorFormatter()],
                          decoration: InputDecoration(
                            labelText: l10n.adminPaymentAmount,
                          ),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _pickDate,
                          icon: const Icon(Icons.calendar_today, size: 16),
                          label: Text(
                            '${l10n.adminPaymentDate}: '
                            '${AppDateTime.two(_paidAt.day)}.${AppDateTime.two(_paidAt.month)}.${_paidAt.year}',
                          ),
                        ),
                        const SizedBox(height: 8),
                        DropdownButtonFormField<String>(
                          initialValue: _provider,
                          decoration: InputDecoration(
                            labelText: l10n.adminPaymentMethod,
                          ),
                          items: [
                            DropdownMenuItem(
                              value: 'CASH',
                              child: Text(l10n.adminPaymentCash),
                            ),
                            DropdownMenuItem(
                              value: 'CARD',
                              child: Text(l10n.adminPaymentCard),
                            ),
                          ],
                          onChanged: (v) {
                            if (v != null) setState(() => _provider = v);
                          },
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _descCtrl,
                          decoration: InputDecoration(
                            labelText: l10n.adminPaymentNote,
                          ),
                        ),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: _saving ? null : _submit,
                          child: Text(
                            _saving ? l10n.loading : l10n.adminPaymentSubmit,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    l10n.adminPaymentHistory,
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 8),
                  if (payments.isEmpty)
                    Text(l10n.adminPaymentHistoryEmpty,
                        style: TextStyle(color: AppColors.textMuted))
                  else
                    ...payments.map((raw) {
                      final p = Map<String, dynamic>.from(raw);
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _formatSom(p['amount']),
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w800),
                                    ),
                                    Text(
                                      '${p['provider'] ?? ''} · ${p['status'] ?? ''}'
                                      '${p['description'] != null ? ' · ${p['description']}' : ''}',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: AppColors.textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Text(
                                _formatWhen(p['paidAt'] ?? p['createdAt']),
                                style: TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                  fontWeight: FontWeight.w600,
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
        ],
      ),
    );
  }
}
