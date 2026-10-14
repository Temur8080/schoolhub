import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminCamerasAdminScreen extends StatefulWidget {
  const AdminCamerasAdminScreen({super.key});

  @override
  State<AdminCamerasAdminScreen> createState() => _AdminCamerasAdminScreenState();
}

class _AdminCamerasAdminScreenState extends State<AdminCamerasAdminScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<Map<String, dynamic>> _cameras = [];
  List<Map<String, dynamic>> _agents = [];
  List<Map<String, dynamic>> _rooms = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 3, vsync: this);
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
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/cameras'),
      AdminOrg.getJson('/organizations/$orgId/cameras/agents/list'),
      AdminOrg.getJson('/organizations/$orgId/cameras/rooms/list'),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) _error = results[0].error;
      _cameras = AdminOrg.asList(results[0].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _agents = results[1].ok
          ? AdminOrg.asList(results[1].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : [];
      _rooms = results[2].ok
          ? AdminOrg.asList(results[2].data).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : [];
      _loading = false;
    });
  }

  Future<void> _createRoom() async {
    final l10n = context.l10n;
    final name = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminNewRoom),
        content: TextField(controller: name, decoration: InputDecoration(labelText: l10n.adminFuelName)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.adminCreate)),
        ],
      ),
    );
    if (ok != true || name.text.trim().isEmpty) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson('/organizations/$orgId/cameras/rooms', {
      'name': name.text.trim(),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    await _load();
  }

  Future<void> _createAgent() async {
    final l10n = context.l10n;
    final name = TextEditingController(text: 'PC agent');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.adminCameraAgent),
        content: TextField(controller: name, decoration: InputDecoration(labelText: l10n.adminFuelName)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.adminCreate)),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.postJson('/organizations/$orgId/cameras/agents', {
      'name': name.text.trim(),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? l10n.adminGenericError)));
      return;
    }
    final token = res.data is Map ? (res.data as Map)['token'] ?? (res.data as Map)['agentToken'] : null;
    if (mounted && token != null) {
      await showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l10n.adminAgentToken),
          content: SelectableText(token.toString()),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.ok))],
        ),
      );
    }
    await _load();
  }

  Widget _list(List<Map<String, dynamic>> items, String empty, String Function(Map) title, String Function(Map)? sub) {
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
    return AdminPageScaffold(
      title: l10n.adminCameraAdminTitle,
      floatingActionButton: FloatingActionButton(
        onPressed: () async {
          final choice = await showModalBottomSheet<String>(
            context: context,
            builder: (ctx) => SafeArea(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ListTile(title: Text(l10n.adminAgentLabel), onTap: () => Navigator.pop(ctx, 'agent')),
                  ListTile(title: Text(l10n.adminRoomLabel), onTap: () => Navigator.pop(ctx, 'room')),
                ],
              ),
            ),
          );
          if (choice == 'agent') await _createAgent();
          if (choice == 'room') await _createRoom();
        },
        child: const Icon(Icons.add),
      ),
      body: Column(
        children: [
          TabBar(
            controller: _tabs,
            labelColor: AppColors.accent,
            unselectedLabelColor: AppColors.textMuted,
            tabs: [
              Tab(text: l10n.camerasTitle),
              Tab(text: l10n.adminAgentsTitle),
              Tab(text: l10n.adminRoomsTitle),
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
                        _cameras,
                        l10n.camerasEmpty,
                        (c) => c['name']?.toString() ?? c['label']?.toString() ?? l10n.cameraDefaultName,
                        (c) => '${c['status'] ?? ''} · ${c['vendor'] ?? ''}',
                      ),
                      _list(
                        _agents,
                        l10n.adminAgentsEmpty,
                        (a) => a['name']?.toString() ?? l10n.adminAgentLabel,
                        (a) => '${a['status'] ?? a['isOnline'] ?? ''} · ${a['lastSeenAt'] ?? ''}',
                      ),
                      _list(
                        _rooms,
                        l10n.adminRoomsEmpty,
                        (r) => r['name']?.toString() ?? l10n.adminRoomLabel,
                        (r) => l10n.adminCamerasCount('${r['cameraCount'] ?? r['cameras']?.length ?? '—'}'),
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
