import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';
import '../../utils/format_text.dart';

class AdminFleetAdminScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;

  const AdminFleetAdminScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<AdminFleetAdminScreen> createState() => _AdminFleetAdminScreenState();
}

class _AdminFleetAdminScreenState extends State<AdminFleetAdminScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<Map<String, dynamic>> _vehicles = [];
  List<Map<String, dynamic>> _routes = [];
  List<Map<String, dynamic>> _fuel = [];
  List<Map<String, dynamic>> _areas = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 4, vsync: this);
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
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/vehicles$bq'),
      AdminOrg.getJson('/organizations/$orgId/telematics/routes'),
      AdminOrg.getJson('/organizations/$orgId/telematics/fuel-locations$bq'),
      AdminOrg.getJson('/organizations/$orgId/telematics/practice-areas$bq'),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) _error = results[0].error;
      _vehicles = AdminOrg.asList(results[0].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _routes = AdminOrg.asList(results[1].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _fuel = AdminOrg.asList(results[2].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _areas = AdminOrg.asList(results[3].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _loading = false;
    });
  }

  Future<void> _addFuel() async {
    final l10n = context.l10n;
    final name = TextEditingController();
    final lat = TextEditingController(text: '41.3194');
    final lng = TextEditingController(text: '61.0742');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminFuelLocationTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: name, decoration: InputDecoration(labelText: l10n.adminFuelName)),
            TextField(controller: lat, decoration: InputDecoration(labelText: l10n.adminLatitude)),
            TextField(controller: lng, decoration: InputDecoration(labelText: l10n.adminLongitude)),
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
    final res = await AdminOrg.postJson('/organizations/$orgId/telematics/fuel-locations', {
      'name': name.text.trim(),
      'lat': double.tryParse(lat.text) ?? 41.3194,
      'lng': double.tryParse(lng.text) ?? 61.0742,
      'radiusMeters': 100,
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Future<void> _addPracticeArea() async {
    final l10n = context.l10n;
    final name = TextEditingController(text: l10n.adminPracticeAreaDefaultName);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminPracticeAreaTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: name, decoration: InputDecoration(labelText: l10n.adminFuelName)),
            const SizedBox(height: 8),
            Text(
              l10n.adminPracticeAreaHint,
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.adminCreate)),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    const cLat = 41.3194;
    const cLng = 61.0742;
    const d = 0.0015;
    final res = await AdminOrg.postJson('/organizations/$orgId/telematics/practice-areas', {
      'name': name.text.trim(),
      'polygon': [
        {'lat': cLat - d, 'lng': cLng - d},
        {'lat': cLat - d, 'lng': cLng + d},
        {'lat': cLat + d, 'lng': cLng + d},
        {'lat': cLat + d, 'lng': cLng - d},
      ],
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Widget _list(List<Map<String, dynamic>> items, String empty, String Function(Map<String, dynamic>) title, [String Function(Map<String, dynamic>)? sub]) {
    if (items.isEmpty) return AdminEmpty(message: empty, onRetry: _load);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: items.length,
        separatorBuilder: (_, _) => const SizedBox(height: 8),
        itemBuilder: (_, i) {
          final item = items[i];
          return PremiumCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    ListNo(i + 1),
                    Expanded(child: Text(title(item), style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text))),
                  ],
                ),
                if (sub != null) ...[
                  const SizedBox(height: 4),
                  Text(sub(item), style: TextStyle(fontSize: 12.5, color: AppColors.textMuted)),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = Column(
      children: [
        TabBar(
          controller: _tabs,
          isScrollable: true,
          labelColor: AppColors.accent,
          unselectedLabelColor: AppColors.textMuted,
          tabs: [
            Tab(text: l10n.adminTabVehicles),
            Tab(text: l10n.adminTabRoute),
            Tab(text: l10n.adminTabFuel),
            Tab(text: l10n.adminPracticeAreaTitle),
          ],
        ),
        if (_error != null) AdminErrorBanner(message: _error!),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : TabBarView(
                  controller: _tabs,
                  children: [
                    _list(
                      _vehicles,
                      l10n.adminVehiclesEmpty,
                      (v) => formatPlate(v['plateNumber']),
                      (v) => '${v['brand'] ?? ''} ${v['model'] ?? ''} · ${v['status'] ?? ''}',
                    ),
                    _list(
                      _routes,
                      l10n.adminRoutesEmpty,
                      (r) => r['name']?.toString() ?? '',
                      (r) => l10n.radiusLabel((r['geofenceRadius'] as num?)?.toInt() ?? 500),
                    ),
                    _list(
                      _fuel,
                      l10n.adminFuelLocationsEmpty,
                      (f) => f['name']?.toString() ?? '',
                      (f) => '${f['lat']}, ${f['lng']}',
                    ),
                    _list(
                      _areas,
                      l10n.adminAreasEmpty,
                      (a) => a['name']?.toString() ?? '',
                      (a) {
                        final poly = a['polygon'];
                        final n = poly is List ? poly.length : 0;
                        return l10n.adminPointsCount('$n');
                      },
                    ),
                  ],
                ),
        ),
      ],
    );

    final fab = FloatingActionButton(
      onPressed: () async {
        final choice = await showModalBottomSheet<String>(
          context: context,
          builder: (ctx) => SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ListTile(
                  title: Text(l10n.adminFuelLocationTitle),
                  onTap: () => Navigator.pop(ctx, 'fuel'),
                ),
                ListTile(
                  title: Text(l10n.adminPracticeAreaTitle),
                  onTap: () => Navigator.pop(ctx, 'area'),
                ),
              ],
            ),
          ),
        );
        if (choice == 'fuel') await _addFuel();
        if (choice == 'area') await _addPracticeArea();
      },
      child: const Icon(Icons.add),
    );

    if (widget.embedded) {
      return Stack(
        children: [
          Padding(padding: widget.contentPadding, child: body),
          Positioned(
            right: 16,
            bottom: widget.contentPadding.bottom + 8,
            child: fab,
          ),
        ],
      );
    }

    return AdminPageScaffold(
      title: l10n.adminFleetTitle,
      floatingActionButton: fab,
      body: body,
    );
  }
}
