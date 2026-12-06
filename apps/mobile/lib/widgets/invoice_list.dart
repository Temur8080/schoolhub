import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import 'premium_card.dart';

/// Oylik hisoblar (billing) ro‘yxati — o‘quvchi va ota-ona moliya ekranlari uchun.
class InvoiceList extends StatelessWidget {
  final List<Map<String, dynamic>> invoices;

  const InvoiceList({super.key, required this.invoices});

  static List<Map<String, dynamic>> parse(dynamic raw) =>
      (raw as List<dynamic>? ?? const []).whereType<Map>().map((e) => e.cast<String, dynamic>()).toList();

  static double _num(dynamic v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;

  String _period(AppLocalizations l10n, String period) {
    final parts = period.split('-');
    final month = parts.length == 2 ? int.tryParse(parts[1]) : null;
    if (month == null || month < 1 || month > 12) return period;
    return '${l10n.monthFull(month)} ${parts[0]}';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (invoices.isEmpty) {
      return PremiumCard(
        child: Text(l10n.t('invoicesEmpty'), style: TextStyle(color: AppColors.textMuted)),
      );
    }
    return Column(
      children: invoices.map((inv) {
        final status = '${inv['status']}';
        final overdue = inv['overdue'] == true;
        final remaining = _num(inv['remaining']);
        final discount = _num(inv['discountAmount']);
        final color = switch (status) {
          'PAID' => AppColors.success,
          'PARTIAL' => AppColors.warning,
          'CANCELLED' => AppColors.textMuted,
          _ => AppColors.danger,
        };
        final label = switch (status) {
          'PAID' => l10n.t('invoicePaid'),
          'PARTIAL' => l10n.t('invoicePartial'),
          'CANCELLED' => l10n.t('invoiceCancelled'),
          _ => l10n.t('invoiceUnpaid'),
        };
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: PremiumCard(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _period(l10n, '${inv['period']}'),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        [
                          l10n.formatMoney(inv['amount']),
                          if (discount > 0) '−${l10n.formatMoney(discount)} ${inv['discountReason'] ?? ''}'.trim(),
                          '${l10n.t('invoiceDue')}: ${inv['dueDate'] ?? ''}',
                        ].join(' · '),
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      overdue ? '$label · ${l10n.t('invoiceOverdue')}' : label,
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12, color: color),
                    ),
                    if (remaining > 0 && status != 'CANCELLED')
                      Text(
                        l10n.formatMoney(remaining),
                        style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.danger),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }
}
