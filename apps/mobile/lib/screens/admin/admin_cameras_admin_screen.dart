import 'package:flutter/material.dart';

import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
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
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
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
    final name = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Yangi xona'),
        content: TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    await _load();
  }

  Future<void> _createAgent() async {
    final name = TextEditingController(text: 'PC agent');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Kamera agenti'),
        content: TextField(controller: name, decoration: const InputDecoration(labelText: 'Nomi')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Bekor')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yaratish')),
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.error ?? 'Xato')));
      return;
    }
    final token = res.data is Map ? (res.data as Map)['token'] ?? (res.data as Map)['agentToken'] : null;
    if (mounted && token != null) {
      await showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Agent token'),
          content: SelectableText(token.toString()),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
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
    return AdminPageScaffold(
      title: 'Kamera admin',
      floatingActionButton: FloatingActionButton(
        onPressed: () async {
          final choice = await showModalBottomSheet<String>(
            context: context,
            builder: (ctx) => SafeArea(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ListTile(title: const Text('Agent'), onTap: () => Navigator.pop(ctx, 'agent')),
                  ListTile(title: const Text('Xona'), onTap: () => Navigator.pop(ctx, 'room')),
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
            tabs: const [Tab(text: 'Kameralar'), Tab(text: 'Agentlar'), Tab(text: 'Xonalar')],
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
                        'Kameralar yo\'q',
                        (c) => c['name']?.toString() ?? c['label']?.toString() ?? 'Kamera',
                        (c) => '${c['status'] ?? ''} · ${c['vendor'] ?? ''}',
                      ),
                      _list(
                        _agents,
                        'Agentlar yo\'q',
                        (a) => a['name']?.toString() ?? 'Agent',
                        (a) => '${a['status'] ?? a['isOnline'] ?? ''} · ${a['lastSeenAt'] ?? ''}',
                      ),
                      _list(
                        _rooms,
                        'Xonalar yo\'q',
                        (r) => r['name']?.toString() ?? 'Xona',
                        (r) => '${r['cameraCount'] ?? r['cameras']?.length ?? '—'} kamera',
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
