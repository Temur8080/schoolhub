import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../l10n/l10n.dart';
import '../services/active_branch_service.dart';
import '../services/api_client.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../widgets/branch_switcher.dart';
import '../widgets/camera_hls_player.dart';
import '../widgets/empty_state.dart';
import '../widgets/premium_card.dart';

class CamerasScreen extends StatefulWidget {
  const CamerasScreen({super.key});

  @override
  State<CamerasScreen> createState() => _CamerasScreenState();
}

class _CamerasScreenState extends State<CamerasScreen> {
  List<dynamic> _cameras = [];
  bool _loading = true;
  String? _orgId;
  final _branchScope = ActiveBranchService.instance;

  @override
  void initState() {
    super.initState();
    _branchScope.addListener(_onBranchChanged);
    _load();
  }

  @override
  void dispose() {
    _branchScope.removeListener(_onBranchChanged);
    super.dispose();
  }

  void _onBranchChanged() {
    if (mounted) _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final user = await ApiClient.getUser();
    _orgId = user?['organizationId'] as String?;
    await _branchScope.ensureLoaded(user: user);
    if (_orgId == null || !RoleAccess.canCamerasView(user)) {
      setState(() => _loading = false);
      return;
    }
    final q = _branchScope.branchQuery;
    final res = await ApiClient.get('/organizations/$_orgId/cameras$q');
    if (res.statusCode == 200) {
      _cameras = jsonDecode(res.body) as List<dynamic>;
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = _loading
        ? Center(child: CircularProgressIndicator(color: AppColors.accent))
        : _cameras.isEmpty
        ? PremiumCard(
            child: EmptyState(
              icon: Icons.videocam_off_outlined,
              title: l10n.camerasEmpty,
              subtitle: l10n.camerasEmptySubtitle,
            ),
          )
        : RefreshIndicator(
            onRefresh: _load,
            color: AppColors.accent,
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: _cameras.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (ctx, i) {
                final cam = _cameras[i] as Map<String, dynamic>;
                return _CameraTile(orgId: _orgId!, camera: cam);
              },
            ),
          );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  l10n.camerasTitle,
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    color: AppColors.text,
                  ),
                ),
              ),
              if (_branchScope.showSelector)
                const BranchSwitcherChip(compact: true),
            ],
          ),
        ),
        Expanded(child: body),
      ],
    );
  }
}

class _CameraTile extends StatelessWidget {
  final String orgId;
  final Map<String, dynamic> camera;

  const _CameraTile({required this.orgId, required this.camera});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = camera['name'] as String? ?? l10n.cameraDefaultName;
    final online = camera['isOnline'] == true;
    final location = camera['location'] as String?;
    final credentialsSet = camera['credentialsSet'] == true;
    final cameraId = camera['id'] as String?;

    return PremiumCard(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                          color: AppColors.text,
                        ),
                      ),
                      if (location != null && location.isNotEmpty)
                        Text(
                          location,
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textMuted,
                          ),
                        ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: online ? AppColors.successSoft : AppColors.border,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    online ? l10n.camerasLive : l10n.fleetOffline,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: online ? AppColors.success : AppColors.textMuted,
                    ),
                  ),
                ),
              ],
            ),
          ),
          GestureDetector(
            onTap: credentialsSet && cameraId != null
                ? () =>
                      _openFullscreen(context, name, online, cameraId, location)
                : null,
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: Container(
                color: const Color(0xFF0F172A),
                alignment: Alignment.center,
                child: credentialsSet && cameraId != null
                    ? FutureBuilder<String?>(
                        future: ApiClient.cameraHlsUrl(orgId, cameraId),
                        builder: (context, snapshot) {
                          final url = snapshot.data;
                          if (url == null) {
                            return Text(
                              l10n.camerasRtspConnecting,
                              style: const TextStyle(
                                color: Colors.white70,
                                fontSize: 13,
                              ),
                            );
                          }
                          return Stack(
                            fit: StackFit.expand,
                            children: [
                              CameraHlsPlayer(url: url),
                              Positioned(
                                right: 8,
                                bottom: 8,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.black54,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    l10n.camerasExpand,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          );
                        },
                      )
                    : Text(
                        l10n.camerasCredentialsNeeded,
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 13,
                        ),
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _openFullscreen(
    BuildContext context,
    String name,
    bool online,
    String cameraId,
    String? location,
  ) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (ctx) => _CameraFullscreenPage(
          orgId: orgId,
          cameraId: cameraId,
          name: name,
          online: online,
          location: location,
        ),
      ),
    );
  }
}

class _CameraFullscreenPage extends StatelessWidget {
  final String orgId;
  final String cameraId;
  final String name;
  final bool online;
  final String? location;

  const _CameraFullscreenPage({
    required this.orgId,
    required this.cameraId,
    required this.name,
    required this.online,
    this.location,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final loc = location;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(
        statusBarColor: Colors.transparent,
        systemNavigationBarColor: const Color(0xFF0B1220),
      ),
      child: Scaffold(
        backgroundColor: const Color(0xFF0B1220),
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
                child: Row(
                  children: [
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close, color: Colors.white),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          if (loc != null && loc.isNotEmpty)
                            Text(
                              loc,
                              style: TextStyle(
                                color: Colors.white.withValues(alpha: 0.65),
                                fontSize: 12,
                              ),
                            ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: online ? AppColors.successSoft : Colors.white12,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        online ? l10n.camerasRtspLive : l10n.fleetOffline,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: online ? AppColors.success : Colors.white54,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: FutureBuilder<String?>(
                  future: ApiClient.cameraHlsUrl(orgId, cameraId),
                  builder: (context, snapshot) {
                    final url = snapshot.data;
                    if (url == null) {
                      return Center(
                        child: CircularProgressIndicator(
                          color: AppColors.accent,
                        ),
                      );
                    }
                    return Center(child: CameraHlsPlayer(url: url));
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
