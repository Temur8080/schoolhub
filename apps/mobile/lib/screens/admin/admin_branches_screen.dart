import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/active_branch_service.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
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
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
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

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AdminPageScaffold(
      title: l10n.adminBranchesTitle,
      subtitle: l10n.adminBranchesSubtitle('${_items.length}'),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null) AdminErrorBanner(message: _error!),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                  child: PremiumCard(
                    padding: const EdgeInsets.all(12),
                    child: Row(
                      children: [
                        Icon(Icons.info_outline, size: 18, color: AppColors.textMuted),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            l10n.adminBranchAddHint,
                            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted, height: 1.35),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Expanded(
                  child: _items.isEmpty
                      ? AdminEmpty(message: l10n.adminBranchesEmpty, onRetry: _load)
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
                                        ListNo(i + 1),
                                        Expanded(
                                          child: Text(
                                            b['name']?.toString() ?? '',
                                            style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                          ),
                                        ),
                                        Text(
                                          active ? l10n.adminStatusActive : l10n.adminStatusInactive,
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
