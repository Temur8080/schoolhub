import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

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
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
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
    final name = TextEditingController();
    final lat = TextEditingController(text: '41.3194');
    final lng = TextEditingController(text: '61.0742');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yoqilg\'i joyi'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi')),
            TextField(controller: lat, decoration: const InputDecoration(labelText: 'Lat')),
            TextField(controller: lng, decoration: const InputDecoration(labelText: 'Lng')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Saqlash')),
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  Future<void> _addPracticeArea() async {
    final name = TextEditingController(text: 'Mashq poligoni');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Poligon'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi')),
            const SizedBox(height: 8),
            Text(
              'Standart to\'rtburchak (Hazorasp markazi atrofida) yaratiladi. Aniq chizish web-admin orqali.',
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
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
                Text(title(item), style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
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
    final body = Column(
      children: [
        TabBar(
          controller: _tabs,
          isScrollable: true,
          labelColor: AppColors.accent,
          unselectedLabelColor: AppColors.textMuted,
          tabs: const [
            Tab(text: 'Mashinalar'),
            Tab(text: 'Marshrut'),
            Tab(text: 'Yoqilg\'i'),
            Tab(text: 'Poligon'),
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
                      'Mashinalar yo\'q',
                      (v) => v['plateNumber']?.toString() ?? '',
                      (v) => '${v['brand'] ?? ''} ${v['model'] ?? ''} · ${v['status'] ?? ''}',
                    ),
                    _list(
                      _routes,
                      'Marshrutlar yo\'q',
                      (r) => r['name']?.toString() ?? '',
                      (r) => 'Radius: ${r['geofenceRadius'] ?? 500} m',
                    ),
                    _list(
                      _fuel,
                      'Yoqilg\'i joylari yo\'q',
                      (f) => f['name']?.toString() ?? '',
                      (f) => '${f['lat']}, ${f['lng']}',
                    ),
                    _list(
                      _areas,
                      'Poligonlar yo\'q',
                      (a) => a['name']?.toString() ?? '',
                      (a) {
                        final poly = a['polygon'];
                        final n = poly is List ? poly.length : 0;
                        return '$n nuqta';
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
                  title: const Text('Yoqilg\'i joyi'),
                  onTap: () => Navigator.pop(ctx, 'fuel'),
                ),
                ListTile(
                  title: const Text('Poligon'),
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
      title: 'Avtopark',
      floatingActionButton: fab,
      body: body,
    );
  }
}
