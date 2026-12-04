import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../l10n/l10n.dart';
import '../constants/map_region.dart';
import '../services/api_client.dart';
import '../services/sse_client.dart';
import '../theme/app_colors.dart';
import '../widgets/fleet_map_widgets.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';

class InstructorLiveLessonScreen extends StatefulWidget {
  const InstructorLiveLessonScreen({super.key});

  @override
  State<InstructorLiveLessonScreen> createState() =>
      _InstructorLiveLessonScreenState();
}

class _InstructorLiveLessonScreenState extends State<InstructorLiveLessonScreen> {
  final _mapController = MapController();
  final _sse = SseClient();
  StreamSubscription<Map<String, dynamic>>? _sseSub;
  Timer? _poll;
  bool _loading = true;
  bool _confirming = false;
  String? _error;
  Map<String, dynamic>? _data;

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 45), (_) => _load(silent: true));
    _connectSse();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _sseSub?.cancel();
    unawaited(_sse.close());
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _connectSse() async {
    await _sse.connect('/app/instructor/live-lesson/stream');
    _sseSub = _sse.events.listen((event) {
      if (event['type'] == 'ping') return;
      // SSE delta emas — kamdan-kam to‘liq yuklash.
      unawaited(_load(silent: true));
    });
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loading = true);
    try {
      final response = await ApiClient.get('/app/instructor/live-lesson');
      if (!mounted) return;
      if (response.statusCode != 200) {
        setState(() {
          _error = context.l10n.liveLessonLoadFailed('${response.statusCode}');
          _loading = false;
        });
        return;
      }
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      setState(() {
        _data = data;
        _error = null;
        _loading = false;
      });
      final center = data['center'] as Map<String, dynamic>?;
      if (center?['lat'] != null && center?['lng'] != null) {
        _mapController.move(
          LatLng(
            (center!['lat'] as num).toDouble(),
            (center['lng'] as num).toDouble(),
          ),
          15,
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _confirmNearby() async {
    if (_confirming) return;
    final l10n = context.l10n;
    setState(() => _confirming = true);
    try {
      final response = await ApiClient.post(
        '/app/instructor/live-lesson/confirm-nearby',
        {},
      );
      if (!mounted) return;
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        final marked = body['marked'] ?? 0;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.liveLessonMarkedCount('$marked'))),
        );
        await _load(silent: true);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.liveLessonMarkFailed('${response.statusCode}')),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _confirming = false);
    }
  }

  Color _statusColor(String? track, String? attendance) {
    if (attendance == 'PRESENT' || attendance == 'LATE') return AppColors.success;
    if (track == 'NEARBY') return const Color(0xFF0A7A3E);
    if (track == 'FAR') return AppColors.warning;
    if (track == 'STALE') return AppColors.textMuted;
    return AppColors.textLight;
  }

  String _statusLabel(AppLocalizations l10n, String? track, String? attendance) {
    if (attendance == 'PRESENT') return l10n.standingPresent;
    if (attendance == 'LATE') return l10n.standingLate;
    if (attendance == 'ABSENT') return l10n.standingAbsent;
    if (track == 'NEARBY') return l10n.liveLessonStatusNearby;
    if (track == 'FAR') return l10n.liveLessonStatusFar;
    if (track == 'STALE') return l10n.liveLessonStatusStale;
    return l10n.liveLessonStatusNoGps;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading && _data == null) {
      return LoadingView(message: l10n.loading);
    }
    final active = _data?['active'] == true;
    final session = _data?['session'] as Map<String, dynamic>?;
    final students = (_data?['students'] as List<dynamic>? ?? const [])
        .cast<Map<String, dynamic>>();
    final center = _data?['center'] as Map<String, dynamic>?;
    final radius = (_data?['geofenceRadiusMeters'] as num?)?.toDouble() ?? 150;
    final nearbyCount = session?['nearbyCount'] as int? ??
        students.where((s) => s['trackStatus'] == 'NEARBY').length;

    final markers = <Marker>[];
    if (center?['lat'] != null && center?['lng'] != null) {
      final c = LatLng(
        (center!['lat'] as num).toDouble(),
        (center['lng'] as num).toDouble(),
      );
      markers.add(
        Marker(
          point: c,
          width: 44,
          height: 44,
          child: const Icon(Icons.directions_car_filled, color: kMapBlue, size: 36),
        ),
      );
    }
    for (final s in students) {
      final loc = s['location'] as Map<String, dynamic>?;
      if (loc?['lat'] == null || loc?['lng'] == null) continue;
      final color = _statusColor(
        s['trackStatus'] as String?,
        s['attendanceStatus'] as String?,
      );
      markers.add(
        Marker(
          point: LatLng(
            (loc!['lat'] as num).toDouble(),
            (loc['lng'] as num).toDouble(),
          ),
          width: 36,
          height: 36,
          child: Container(
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 2),
            ),
            alignment: Alignment.center,
            child: Text(
              () {
                final name = '${s['firstName'] ?? '?'}'.trim();
                return name.isEmpty ? '?' : name[0].toUpperCase();
              }(),
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w700,
                fontSize: 12,
              ),
            ),
          ),
        ),
      );
    }

    final mapCenter = center?['lat'] != null
        ? LatLng(
            (center!['lat'] as num).toDouble(),
            (center['lng'] as num).toDouble(),
          )
        : MapRegion.center;

    return Column(
      children: [
        if (_error != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Text(_error!, style: TextStyle(color: AppColors.danger)),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: PremiumCard(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Icon(
                  active ? Icons.radar_rounded : Icons.event_busy_outlined,
                  color: active ? AppColors.accent : AppColors.textMuted,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        active ? l10n.liveLessonActiveTitle : l10n.liveLessonNoActive,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: AppColors.text,
                        ),
                      ),
                      Text(
                        active
                            ? l10n.liveLessonSessionSummary(
                                '${session?['studentCount'] ?? 0}',
                                '$nearbyCount',
                                '${session?['presentCount'] ?? 0}',
                              )
                            : l10n.liveLessonTrackingOpens,
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                    ],
                  ),
                ),
                if (active && nearbyCount > 0)
                  FilledButton(
                    onPressed: _confirming ? null : _confirmNearby,
                    child: _confirming
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text(l10n.liveLessonConfirmNearby),
                  ),
              ],
            ),
          ),
        ),
        Expanded(
          flex: 5,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: FlutterMap(
                mapController: _mapController,
                options: MapOptions(
                  initialCenter: mapCenter,
                  initialZoom: active ? 15 : MapRegion.defaultZoom,
                ),
                children: [
                  ...FleetMapStyle.tileLayers(context, FleetMapType.standard),
                  if (center?['lat'] != null)
                    CircleLayer(
                      circles: [
                        CircleMarker(
                          point: mapCenter,
                          radius: radius,
                          useRadiusInMeter: true,
                          color: kMapBlue.withValues(alpha: 0.12),
                          borderColor: kMapBlue.withValues(alpha: 0.55),
                          borderStrokeWidth: 2,
                        ),
                      ],
                    ),
                  MarkerLayer(markers: markers),
                ],
              ),
            ),
          ),
        ),
        Expanded(
          flex: 4,
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            itemCount: students.length,
            separatorBuilder: (context, index) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final s = students[index];
              final track = s['trackStatus'] as String?;
              final attendance = s['attendanceStatus'] as String?;
              final dist = s['distanceMeters'];
              return PremiumCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                child: Row(
                  children: [
                    Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(
                        color: _statusColor(track, attendance),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(),
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: AppColors.text,
                            ),
                          ),
                          Text(
                            dist != null
                                ? '${_statusLabel(l10n, track, attendance)} · $dist m'
                                : _statusLabel(l10n, track, attendance),
                            style: TextStyle(
                              fontSize: 12,
                              color: AppColors.textMuted,
                            ),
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
      ],
    );
  }
}
