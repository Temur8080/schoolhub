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

/// API CrmLeadStatus (+ mobile aliases NEW→LEAD, CONVERTED→ENROLLED).
const _crmFilters = <String?>[null, 'LEAD', 'CONTACTED', 'QUALIFIED', 'ENROLLED', 'LOST'];
const _crmActions = <String>['CONTACTED', 'QUALIFIED', 'ENROLLED', 'LOST'];

class AdminCrmScreen extends StatefulWidget {
  const AdminCrmScreen({super.key});

  @override
  State<AdminCrmScreen> createState() => _AdminCrmScreenState();
}

class _AdminCrmScreenState extends State<AdminCrmScreen> {
  List<Map<String, dynamic>> _leads = [];
  bool _loading = true;
  String? _error;
  String? _statusFilter;

  @override
  void initState() {
    super.initState();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    unawaited(_load(silent: true));
  }

  String _filterLabel(AppLocalizations l10n, String? status) {
    switch (status) {
      case 'LEAD':
      case 'NEW':
        return l10n.adminFilterNew;
      case 'CONTACTED':
        return l10n.adminFilterContacted;
      case 'QUALIFIED':
        return l10n.adminFilterQualified;
      case 'ENROLLED':
      case 'CONVERTED':
        return l10n.adminFilterConverted;
      case 'LOST':
        return l10n.adminFilterLost;
      default:
        return l10n.adminFilterAll;
    }
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      _error = null;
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
    final q = _statusFilter == null ? '' : '?status=$_statusFilter';
    final res = await AdminOrg.getJson('/organizations/$orgId/crm/leads$q');
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    setState(() {
      _leads = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  Future<void> _create() async {
    final l10n = context.l10n;
    final first = TextEditingController();
    final last = TextEditingController();
    final phone = TextEditingController(text: uzPhonePrefix);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminNewLead),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: first, decoration: InputDecoration(labelText: l10n.adminFirstName)),
            TextField(controller: last, decoration: InputDecoration(labelText: l10n.adminLastName)),
            TextField(
              controller: phone,
              decoration: InputDecoration(labelText: l10n.adminPhone),
              keyboardType: TextInputType.phone,
              inputFormatters: [UzPhoneFormatter()],
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.save)),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson('/organizations/$orgId/crm/leads', {
      'firstName': first.text.trim(),
      'lastName': last.text.trim(),
      'phone': phonePayload(phone.text),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Future<void> _setStatus(String id, String status) async {
    final l10n = context.l10n;
    final res = await AdminOrg.patchJson(
      '/organizations/${await AdminOrg.orgId()}/crm/leads/$id',
      {'status': status},
    );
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
      title: l10n.adminCrmTitle,
      subtitle: l10n.adminLeadsCount('${_leads.length}'),
      floatingActionButton: FloatingActionButton(onPressed: _create, child: const Icon(Icons.add)),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Row(
              children: [
                for (final s in _crmFilters)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(_filterLabel(l10n, s)),
                      selected: _statusFilter == s,
                      onSelected: (_) {
                        setState(() => _statusFilter = s);
                        _load();
                      },
                    ),
                  ),
              ],
            ),
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _leads.isEmpty
                    ? AdminEmpty(message: l10n.adminLeadsEmpty, onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _leads.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final l = _leads[i];
                            final status = l['status']?.toString();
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
                                  Text(
                                    '${l['firstName'] ?? ''} ${l['lastName'] ?? ''}'.trim().isEmpty
                                        ? (l['fullName']?.toString() ?? l10n.adminLeadDefault)
                                        : '${l['firstName'] ?? ''} ${l['lastName'] ?? ''}'.trim(),
                                    style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                                  ),
                                  Text(
                                    '${l['phone'] ?? ''} · ${_filterLabel(l10n, status)}',
                                    style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                                  ),
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 6,
                                    children: [
                                      for (final st in _crmActions)
                                        if (st != status)
                                          ActionChip(
                                            label: Text(_filterLabel(l10n, st), style: const TextStyle(fontSize: 11)),
                                            onPressed: () => _setStatus(l['id'].toString(), st),
                                          ),
                                    ],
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
          ),
        ],
      ),
    );
  }
}
