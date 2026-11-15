import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../utils/format_text.dart';

class FleetAlertsScreen extends StatefulWidget {
  final bool embedded;
  final String branchQuery;
  final EdgeInsets contentPadding;

  const FleetAlertsScreen({
    super.key,
    this.embedded = true,
    this.branchQuery = '',
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<FleetAlertsScreen> createState() => _FleetAlertsScreenState();
}

class _FleetAlertsScreenState extends State<FleetAlertsScreen> {
  List<dynamic> _alerts = [];
  bool _loading = true;
  String? _error;
  String? _orgId;
  bool _canResolve = false;
  bool _showResolved = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(
      const Duration(seconds: 90),
      (_) => _load(silent: true),
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant FleetAlertsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.branchQuery != widget.branchQuery) {
      _load();
    }
  }

  Future<void> _load({bool silent = false}) async {
    final user = await ApiClient.getUser();
    _orgId = user?['organizationId'] as String?;
    _canResolve = RoleAccess.canResolveFleetAlerts(user);
    if (_orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }

    if (!silent) setState(() => _loading = _alerts.isEmpty);

    final branchSuffix = widget.branchQuery.isEmpty
        ? ''
        : widget.branchQuery.replaceFirst('?', '&');
    final now = DateTime.now();
    final from = now.subtract(const Duration(days: 14));
    final fromStr =
        '${from.year}-${from.month.toString().padLeft(2, '0')}-${from.day.toString().padLeft(2, '0')}';
    final toStr =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}T23:59:59';
    final res = await ApiClient.get(
      '/organizations/$_orgId/telematics/alerts'
      '?resolved=$_showResolved'
      '&from=$fromStr'
      '&to=$toStr'
      '$branchSuffix',
    );
    if (!mounted) return;

    if (res.statusCode == 200) {
      setState(() {
        _alerts = jsonDecode(res.body) as List<dynamic>;
        _loading = false;
        _error = null;
      });
    } else {
      setState(() {
        _loading = false;
        _error = res.statusCode == 403
            ? context.l10n.fleetNoPermission
            : context.l10n.fleetLoadFailed;
      });
    }
  }

  Future<void> _resolve(String id) async {
    if (_orgId == null) return;
    final res = await ApiClient.patch(
      '/organizations/$_orgId/telematics/alerts/$id/resolve',
      {},
    );
    if (!mounted) return;
    if (res.statusCode == 200 || res.statusCode == 201) {
      setState(() => _alerts = _alerts.where((a) => a['id'] != id).toList());
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.fleetSaveFailed)),
      );
    }
  }

  IconData _alertIcon(String? type) {
    switch (type) {
      case 'OFF_ROUTE':
        return Icons.alt_route_rounded;
      case 'SPEEDING':
        return Icons.speed_rounded;
      case 'DEVICE_OFFLINE':
        return Icons.gps_off_rounded;
      default:
        return Icons.warning_amber_rounded;
    }
  }

  String _formatTime(String? iso) {
    if (iso == null) return '';
    try {
      final dt = DateTime.parse(iso).toLocal();
      return '${dt.day.toString().padLeft(2, '0')}.${dt.month.toString().padLeft(2, '0')} ${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return iso;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading && _alerts.isEmpty) {
      return LoadingView(message: l10n.fleetAlertsLoading);
    }

    if (_error != null && _alerts.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, style: TextStyle(color: AppColors.danger)),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () => _load(),
              child: Text(l10n.retry),
            ),
          ],
        ),
      );
    }

    return Padding(
      padding: widget.contentPadding,
      child: RefreshIndicator(
        onRefresh: () => _load(),
        color: AppColors.danger,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  widget.embedded ? 16 : 12,
                  8,
                  widget.embedded ? 16 : 12,
                  0,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SegmentedButton<bool>(
                      segments: [
                        ButtonSegment(
                          value: false,
                          label: Text(l10n.fleetAlertsOpenTab),
                        ),
                        ButtonSegment(
                          value: true,
                          label: Text(l10n.fleetAlertsClosedTab),
                        ),
                      ],
                      selected: {_showResolved},
                      onSelectionChanged: (s) {
                        setState(() => _showResolved = s.first);
                        _load();
                      },
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            _alerts.isEmpty
                                ? (_showResolved
                                    ? l10n.fleetAlertsClosedEmpty
                                    : l10n.fleetAlertsNone)
                                : (_showResolved
                                    ? l10n.fleetAlertsClosedCount(
                                        '${_alerts.length}',
                                      )
                                    : l10n.fleetAlertsOpenCount(_alerts.length)),
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (_alerts.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: _showResolved
                                  ? AppColors.successSoft
                                  : AppColors.dangerSoft,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              '${_alerts.length}',
                              style: TextStyle(
                                color: _showResolved
                                    ? AppColors.success
                                    : AppColors.danger,
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            if (_alerts.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.check_circle_outline_rounded,
                        size: 48,
                        color: AppColors.success,
                      ),
                      const SizedBox(height: 12),
                      Text(
                        l10n.fleetAlertsAllGood,
                        style: TextStyle(color: AppColors.textMuted),
                      ),
                    ],
                  ),
                ),
              )
            else
              SliverPadding(
                padding: EdgeInsets.all(widget.embedded ? 16 : 12),
                sliver: SliverList.separated(
                  itemCount: _alerts.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (_, i) {
                    final a = _alerts[i] as Map<String, dynamic>;
                    final device = a['device'] as Map<String, dynamic>?;
                    final vehicle = device?['vehicle'] as Map<String, dynamic>?;
                    final plateRaw = formatPlate(vehicle?['plateNumber']);
                    final plate = plateRaw.isEmpty ? null : plateRaw;
                    final type = a['alertType'] as String?;

                    return PremiumCard(
                      accentColor: AppColors.dangerSoft,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(
                            _alertIcon(type),
                            color: AppColors.danger,
                            size: 28,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  l10n.fleetAlertLabel(type),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 14,
                                  ),
                                ),
                                if (plate != null)
                                  Text(
                                    plate,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textMuted,
                                    ),
                                  ),
                                const SizedBox(height: 4),
                                Text(
                                  a['message'] as String? ?? '',
                                  style: const TextStyle(fontSize: 13),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  _formatTime(a['createdAt'] as String?),
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: AppColors.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (_canResolve && !_showResolved)
                            IconButton(
                              icon: Icon(
                                Icons.check_circle_outline_rounded,
                                color: AppColors.success,
                              ),
                              tooltip: l10n.fleetAlertResolved,
                              onPressed: () => _resolve(a['id'] as String),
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
    );
  }
}
