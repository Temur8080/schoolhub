import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../constants/map_region.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/osrm_service.dart';
import '../services/sse_client.dart';
import '../theme/app_colors.dart';
import '../utils/map_layout.dart';
import '../widgets/fleet_map_widgets.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../utils/format_text.dart';

class FleetMapScreen extends StatefulWidget {
  final bool tabMode;
  final String branchQuery;
  final double bottomInset;
  final double topInset;

  const FleetMapScreen({
    super.key,
    this.tabMode = false,
    this.branchQuery = '',
    this.bottomInset = 0,
    this.topInset = 0,
  });

  @override
  State<FleetMapScreen> createState() => _FleetMapScreenState();
}

class _FleetMapScreenState extends State<FleetMapScreen> {
  final _mapController = MapController();
  bool _mapReady = false;
  List<dynamic> _vehicles = [];
  List<dynamic> _staff = [];
  List<dynamic> _students = [];
  List<dynamic> _practiceAreas = [];
  final Map<String, List<LatLng>> _routeGeometry = {};
  List<dynamic> _routes = [];
  List<dynamic> _fuelLocations = [];
  String? _error;
  bool _loading = true;
  bool _live = true;
  Timer? _timer;
  String? _orgId;
  final _sse = SseClient();
  StreamSubscription<Map<String, dynamic>>? _sseSub;
  String? _lastUpdate;
  double _zoom = MapRegion.defaultZoom;
  Timer? _sseDebounce;
  Timer? _zoomDebounce;
  final Map<String, String> _photoUrls = {};

  @override
  void initState() {
    super.initState();
    _init();
  }

  void _onMapReady() {
    if (!mounted) return;
    _mapReady = true;
    _fitMapView();
  }

  void _withMap(void Function(MapController c) action) {
    if (!_mapReady || !mounted) return;
    try {
      action(_mapController);
    } catch (_) {}
  }

  @override
  void dispose() {
    _timer?.cancel();
    _sseDebounce?.cancel();
    _zoomDebounce?.cancel();
    _sseSub?.cancel();
    _sse.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant FleetMapScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.branchQuery != widget.branchQuery) {
      _loadLive();
      if (_live) _connectSse();
    }
  }

  Future<void> _init() async {
    final user = await ApiClient.getUser();
    _orgId = user?['organizationId'] as String?;
    if (_orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    await _loadLive();
    // SSE jonli bo‘lsa REST faqat kamdan-kam sinxronlash.
    _timer = Timer.periodic(const Duration(seconds: 180), (_) {
      if (_live) _loadLive(silent: true);
    });
    await _connectSse();
  }

  Future<void> _connectSse() async {
    if (_orgId == null || !_live) return;
    final token = await ApiClient.getToken();
    if (token == null) return;

    await _sseSub?.cancel();
    final params = StringBuffer('?token=${Uri.encodeComponent(token)}');
    final branch = widget.branchQuery;
    if (branch.startsWith('?') && branch.contains('branchId=')) {
      final q = Uri.splitQueryString(branch.substring(1));
      final bid = q['branchId'];
      if (bid != null && bid.isNotEmpty) {
        params.write('&branchId=${Uri.encodeComponent(bid)}');
      }
    }

    await _sse.connect('/organizations/$_orgId/telematics/live/stream$params');
    _sseSub = _sse.events.listen(_onSseEvent);
  }

  void _onSseEvent(Map<String, dynamic> payload) {
    if (!mounted || !_live) return;
    if (payload['type'] == 'ping') return;

    final lat = (payload['lat'] as num?)?.toDouble();
    final lng = (payload['lng'] as num?)?.toDouble();
    if (lat == null || lng == null) return;

    _lastUpdate =
        payload['lastSeenAt'] as String? ?? DateTime.now().toIso8601String();

    final vehicleId = payload['vehicleId'] as String?;
    if (vehicleId != null) {
      _vehicles = _vehicles.map((raw) {
        final v = Map<String, dynamic>.from(raw as Map);
        if (v['vehicleId'] == vehicleId) {
          v['lat'] = lat;
          v['lng'] = lng;
          v['hasGps'] = true;
          v['isApproximate'] = false;
          if (payload['speed'] != null) {
            v['speed'] = payload['speed'];
          }
          if (payload['heading'] != null) {
            v['heading'] = payload['heading'];
          }
          if (payload['lastSeenAt'] != null) {
            v['lastSeenAt'] = payload['lastSeenAt'];
          }
          if (payload['trackingSource'] != null) {
            v['trackingSource'] = payload['trackingSource'];
          }
        }
        return v;
      }).toList();
    }

    final staffId = payload['staffId'] as String?;
    if (staffId != null) {
      _staff = _staff.map((raw) {
        final s = Map<String, dynamic>.from(raw as Map);
        if (s['staffId'] == staffId) {
          s['lat'] = lat;
          s['lng'] = lng;
          s['hasLiveGps'] = true;
          s['isApproximate'] = false;
          final src = payload['trackingSource'] as String?;
          if (src == 'phone' || src == 'mobile') s['source'] = 'mobile';
        }
        return s;
      }).toList();
    }

    _sseDebounce?.cancel();
    _sseDebounce = Timer(const Duration(milliseconds: 280), () {
      if (mounted) setState(() {});
    });
  }

  Future<void> _loadLive({bool silent = false}) async {
    if (_orgId == null) return;
    if (!silent) {
      setState(() {
        _loading = true;
        _mapReady = false;
        _error = null;
      });
    }

    try {
      final liveRes = await ApiClient.get(
        '/organizations/$_orgId/telematics/live${widget.branchQuery}',
      );
      if (!mounted) return;

      if (liveRes.statusCode == 200) {
        final live = jsonDecode(liveRes.body) as Map<String, dynamic>;
        setState(() {
          _vehicles = live['vehicles'] as List<dynamic>? ?? [];
          _staff = live['staff'] as List<dynamic>? ?? [];
          _students = live['students'] as List<dynamic>? ?? [];
          _routes = live['routes'] as List<dynamic>? ?? [];
          _fuelLocations = live['fuelLocations'] as List<dynamic>? ?? [];
          _practiceAreas = live['practiceAreas'] as List<dynamic>? ?? [];
          _lastUpdate = live['updatedAt'] as String?;
          _loading = false;
          _error = null;
        });
        unawaited(_resolvePhotos());
        _loadRouteGeometries();
        if (!silent) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _fitMapView();
          });
        }
      } else {
        String detail = context.l10n.fleetMapLoadFailed;
        try {
          final body = jsonDecode(liveRes.body);
          if (body is Map && body['message'] != null) {
            final msg = body['message'];
            detail = msg is List ? msg.join('\n') : msg.toString();
          } else {
            detail =
                '${context.l10n.fleetMapLoadFailed} (${liveRes.statusCode})';
          }
        } catch (_) {
          detail = '${context.l10n.fleetMapLoadFailed} (${liveRes.statusCode})';
        }
        setState(() {
          _loading = false;
          _error = detail;
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error =
            '${context.l10n.fleetMapLoadFailed}\n${ApiClient.connectionHint}';
      });
    }
  }

  void _setLive(bool value) {
    setState(() => _live = value);
    if (value) {
      _loadLive(silent: true);
      _connectSse();
    } else {
      _sseSub?.cancel();
      _sse.close(reconnect: false);
    }
  }

  String _formatLastSeen(AppLocalizations l10n, String? iso) {
    if (iso == null) return '—';
    try {
      final dt = DateTime.parse(iso).toLocal();
      final diff = DateTime.now().difference(dt);
      if (diff.inMinutes < 1) return l10n.fleetMapNow;
      if (diff.inMinutes < 60) return l10n.fleetMapMinutesAgo(diff.inMinutes);
      if (diff.inHours < 24) return l10n.fleetMapHoursAgo(diff.inHours);
      return '${dt.day}.${dt.month}.${dt.year} ${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return iso;
    }
  }

  void _showVehicleSheet(Map<String, dynamic> v) {
    final l10n = context.l10n;
    final hasGps = v['hasGps'] as bool? ?? false;
    final approx = v['isApproximate'] as bool? ?? !hasGps;
    final trackingSource = v['trackingSource'] as String?;
    final gpsLabel = !hasGps
        ? l10n.fleetGpsOff
        : trackingSource == 'phone'
        ? l10n.fleetMapPhoneGps
        : l10n.fleetGpsActive;
    final inst = v['instructor'] as Map<String, dynamic>?;
    final route = v['route'] as Map<String, dynamic>?;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        margin: const EdgeInsets.all(16),
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.directions_car_rounded,
                  color: hasGps ? AppColors.success : AppColors.textMuted,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    formatPlate(v['plateNumber']),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (approx)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.textMuted.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      l10n.fleetMapNoGps,
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ),
              ],
            ),
            if (v['brand'] != null || v['model'] != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [v['brand'], v['model']].whereType<String>().join(' '),
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
              ),
            const SizedBox(height: 12),
            _sheetRow('GPS', gpsLabel),
            _sheetRow(
              l10n.fleetMapLastSignal,
              _formatLastSeen(l10n, v['lastSeenAt'] as String?),
            ),
            if (v['speed'] != null)
              _sheetRow(
                l10n.fleetMapSpeed,
                l10n.fleetMapSpeedValue(((v['speed'] as num) * 3.6).round()),
              ),
            if (inst != null)
              _sheetRow(l10n.staff, '${inst['firstName']} ${inst['lastName']}'),
            if (route != null)
              _sheetRow(l10n.fleetRoute, route['name'] as String? ?? '—'),
          ],
        ),
      ),
    );
  }

  void _showStaffSheet(Map<String, dynamic> s) {
    final l10n = context.l10n;
    final approx = s['isApproximate'] as bool? ?? false;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        margin: const EdgeInsets.all(16),
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.person_outline, color: Color(0xFF2563EB)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (approx)
                  Text(
                    l10n.fleetMapNoGps,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textMuted,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            _sheetRow(l10n.fleetMapPosition, s['roleLabel'] as String? ?? '—'),
            if (s['phone'] != null)
              _sheetRow(l10n.fleetPhone, s['phone'] as String),
            if (s['vehiclePlate'] != null)
              _sheetRow(l10n.vehicle, s['vehiclePlate'] as String),
            if (s['studentName'] != null)
              _sheetRow(l10n.student, s['studentName'] as String),
            _sheetRow(
              l10n.fleetMapSource,
              l10n.fleetMapSourceLabel(s['source'] as String? ?? ''),
            ),
            _sheetRow(
              l10n.fleetMapLastSignal,
              _formatLastSeen(
                l10n,
                s['recordedAt'] as String? ?? s['lastSeenAt'] as String?,
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showStudentSheet(Map<String, dynamic> s) {
    final l10n = context.l10n;
    final group = s['group'] as Map<String, dynamic>?;
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        margin: const EdgeInsets.all(16),
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.school_rounded, color: AppColors.sky),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (group != null)
              _sheetRow(l10n.students, group['name'] as String? ?? '—'),
            if (s['phone'] != null)
              _sheetRow(l10n.fleetPhone, s['phone'] as String),
            _sheetRow(
              l10n.fleetMapSource,
              l10n.fleetMapSourceLabel(s['source'] as String? ?? ''),
            ),
            _sheetRow(
              l10n.fleetMapLastSignal,
              _formatLastSeen(l10n, s['recordedAt'] as String?),
            ),
            if ((s['inLesson'] as bool?) == true)
              _sheetRow(l10n.fleetMapPosition, l10n.inLesson),
          ],
        ),
      ),
    );
  }

  Widget _sheetRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 90,
            child: Text(
              label,
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  LatLng? _latLngOf(Map<String, dynamic> item) {
    final lat = item['lat'];
    final lng = item['lng'];
    if (lat is! num || lng is! num) return null;
    return LatLng(lat.toDouble(), lng.toDouble());
  }

  LatLng get _center {
    for (final v in _vehicles) {
      final point = _latLngOf(v);
      if (point != null) return point;
    }
    for (final s in _staff) {
      final point = _latLngOf(s);
      if (point != null) return point;
    }
    return MapRegion.center;
  }

  Widget _buildMapContent() {
    final l10n = context.l10n;
    if (_loading) {
      return LoadingView(message: l10n.fleetMapPreparing);
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.error_outline_rounded,
                size: 64,
                color: AppColors.danger,
              ),
              const SizedBox(height: 16),
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 16,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: () => _loadLive(),
                icon: const Icon(Icons.refresh_rounded),
                label: Text(l10n.retry),
              ),
            ],
          ),
        ),
      );
    }

    if (widget.tabMode) {
      final night = FleetMapStyle.isNight(context);
      return Stack(
        children: [
          Positioned.fill(child: _buildMap(fullscreen: true)),
          DraggableScrollableSheet(
            initialChildSize: 0.26,
            minChildSize: 0.14,
            maxChildSize: 0.72,
            builder: (context, scrollController) {
              return MapGlassPanel(
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(22),
                ),
                child: ListView(
                  controller: scrollController,
                  padding: EdgeInsets.fromLTRB(
                    16,
                    8,
                    16,
                    widget.bottomInset + 12,
                  ),
                  children: [
                    Center(
                      child: Container(
                        width: 36,
                        height: 4,
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: night
                              ? Colors.white24
                              : Colors.black.withValues(alpha: 0.18),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),

                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: night
                            ? Colors.white.withValues(alpha: 0.08)
                            : Colors.black.withValues(alpha: 0.05),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.search_rounded,
                            size: 20,
                            color: night ? Colors.white54 : AppColors.textMuted,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _live
                                  ? l10n.fleetMapLiveTitle
                                  : l10n.fleetMapPausedTitle,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                                color: night ? Colors.white : AppColors.text,
                              ),
                            ),
                          ),
                          GestureDetector(
                            onTap: () => _setLive(!_live),
                            child: Icon(
                              _live
                                  ? Icons.pause_circle_filled_rounded
                                  : Icons.play_circle_filled_rounded,
                              color: _live
                                  ? AppColors.success
                                  : FleetMapStyle.mapBlue(context),
                              size: 26,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      l10n.fleetMapQuick,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                        color: night ? Colors.white54 : AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceAround,
                      children: [
                        _SheetPlace(
                          icon: Icons.directions_car_rounded,
                          label: l10n.vehicle,
                          count: _mapVehicles.length,
                          color: AppColors.success,
                        ),
                        _SheetPlace(
                          icon: Icons.person_rounded,
                          label: l10n.staff,
                          count: _staff.length,
                          color: FleetMapStyle.mapBlue(context),
                        ),
                        _SheetPlace(
                          icon: Icons.school_rounded,
                          label: l10n.students,
                          count: _students.length,
                          color: AppColors.sky,
                        ),
                        _SheetPlace(
                          icon: Icons.local_gas_station_rounded,
                          label: l10n.fleetMapFuel,
                          count: _fuelLocations.length,
                          color: AppColors.warning,
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text(
                      l10n.fleetMapVehiclesSection,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                        color: night ? Colors.white54 : AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    if (_mapVehicles.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Text(
                          l10n.fleetMapNoGps,
                          style: TextStyle(
                            color: night ? Colors.white54 : AppColors.textMuted,
                          ),
                        ),
                      )
                    else
                      ..._vehicles.take(12).map((raw) {
                        final v = raw as Map<String, dynamic>;
                        final plate = formatPlate(v['plateNumber']).ifEmpty('—');
                        final hasGps = v['hasGps'] as bool? ?? false;
                        final lat = (v['lat'] as num?)?.toDouble();
                        final lng = (v['lng'] as num?)?.toDouble();
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: CircleAvatar(
                            backgroundColor: hasGps
                                ? AppColors.successSoft
                                : AppColors.primarySoft,
                            child: Icon(
                              Icons.directions_car_rounded,
                              color: hasGps
                                  ? AppColors.success
                                  : AppColors.textMuted,
                              size: 20,
                            ),
                          ),
                          title: Text(
                            plate,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: night ? Colors.white : AppColors.text,
                            ),
                          ),
                          subtitle: Text(
                            hasGps
                                ? _formatLastSeen(
                                    l10n,
                                    v['lastSeenAt'] as String?,
                                  )
                                : l10n.fleetMapGpsOff,
                            style: TextStyle(
                              fontSize: 12,
                              color: night
                                  ? Colors.white54
                                  : AppColors.textMuted,
                            ),
                          ),
                          trailing: Icon(
                            Icons.chevron_right_rounded,
                            color: night ? Colors.white38 : AppColors.textLight,
                          ),
                          onTap: () {
                            if (lat != null && lng != null) {
                              _withMap((c) => c.move(LatLng(lat, lng), 16));
                            }
                            _showVehicleSheet(v);
                          },
                        );
                      }),
                    if (_staff.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        l10n.fleetMapStaffSection,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.6,
                          color: night ? Colors.white54 : AppColors.textMuted,
                        ),
                      ),
                      ..._staff.take(8).map((raw) {
                        final s = raw as Map<String, dynamic>;
                        final name =
                            '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                .trim();
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: CircleAvatar(
                            backgroundColor: AppColors.accentSoft,
                            child: Icon(
                              Icons.person_rounded,
                              color: FleetMapStyle.mapBlue(context),
                              size: 20,
                            ),
                          ),
                          title: Text(
                            name.isEmpty ? l10n.staff : name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: night ? Colors.white : AppColors.text,
                            ),
                          ),
                          subtitle: Text(
                            s['roleLabel'] as String? ?? '',
                            style: TextStyle(
                              fontSize: 12,
                              color: night
                                  ? Colors.white54
                                  : AppColors.textMuted,
                            ),
                          ),
                          onTap: () {
                            final lat = (s['lat'] as num?)?.toDouble();
                            final lng = (s['lng'] as num?)?.toDouble();
                            if (lat != null && lng != null) {
                              _withMap((c) => c.move(LatLng(lat, lng), 16));
                            }
                            _showStaffSheet(s);
                          },
                        );
                      }),
                    ],
                    if (_students.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        l10n.fleetMapStudentsSection,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.6,
                          color: night ? Colors.white54 : AppColors.textMuted,
                        ),
                      ),
                      ..._sheetStudents.take(12).map((raw) {
                        final s = raw as Map<String, dynamic>;
                        final name =
                            '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                .trim();
                        final group = s['group'] as Map<String, dynamic>?;
                        final live =
                            (s['hasLiveGps'] as bool? ?? false) &&
                            (s['isApproximate'] as bool?) != true;
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: CircleAvatar(
                            backgroundColor: AppColors.sky.withValues(
                              alpha: 0.15,
                            ),
                            child: Icon(
                              Icons.school_rounded,
                              color: AppColors.sky,
                              size: 20,
                            ),
                          ),
                          title: Text(
                            name.isEmpty ? l10n.students : name,
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: night ? Colors.white : AppColors.text,
                            ),
                          ),
                          subtitle: Text(
                            [
                              if (group?['name'] != null) group!['name'],
                              live ? l10n.fleetMapPhoneGps : l10n.fleetMapNoGps,
                            ].whereType<String>().join(' · '),
                            style: TextStyle(
                              fontSize: 12,
                              color: night
                                  ? Colors.white54
                                  : AppColors.textMuted,
                            ),
                          ),
                          onTap: () {
                            final lat = (s['lat'] as num?)?.toDouble();
                            final lng = (s['lng'] as num?)?.toDouble();
                            if (lat != null && lng != null) {
                              _withMap((c) => c.move(LatLng(lat, lng), 16));
                            }
                            _showStudentSheet(s);
                          },
                        );
                      }),
                    ],
                  ],
                ),
              );
            },
          ),
        ],
      );
    }

    return RefreshIndicator(
      onRefresh: () => _loadLive(),
      color: AppColors.accent,
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverFillRemaining(
            hasScrollBody: false,
            child: Column(
              children: [
                _buildMapHeader(),
                Expanded(child: _buildMap()),
                _buildLegend(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMapHeader({bool compact = false}) {
    final l10n = context.l10n;
    return PremiumCard(
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 12 : 16,
        vertical: compact ? 8 : 8,
      ),
      accentColor: _live ? AppColors.successSoft : AppColors.primarySoft,
      radius: compact ? 14 : 16,
      showShadow: !compact,
      child: Row(
        children: [
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: _live ? AppColors.success : AppColors.textLight,
              boxShadow: _live
                  ? [
                      BoxShadow(
                        color: AppColors.success.withValues(alpha: 0.5),
                        blurRadius: 4,
                        spreadRadius: 1,
                      ),
                    ]
                  : null,
            ),
          ),
          SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _live
                      ? (_lastUpdate != null
                            ? l10n.fleetMapLiveAt(
                                _formatLastSeen(l10n, _lastUpdate),
                              )
                            : l10n.fleetMapLiveActive)
                      : l10n.fleetMapTrackingPaused,
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 13,
                    color: _live ? AppColors.success : AppColors.textMuted,
                  ),
                ),
                Text(
                  l10n.fleetMapCount(_mapVehicles.length, _staff.length),
                  style: TextStyle(
                    fontSize: 11,
                    color: AppColors.textMuted,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            icon: Icon(
              _live
                  ? Icons.pause_circle_filled_rounded
                  : Icons.play_circle_filled_rounded,
              color: _live ? AppColors.success : AppColors.accent,
              size: 28,
            ),
            onPressed: () => _setLive(!_live),
            padding: EdgeInsets.zero,
          ),
        ],
      ),
    );
  }

  void _fitMapView() {
    final points = <LatLng>[
      ..._mapVehicles.map(
        (v) =>
            LatLng((v['lat'] as num).toDouble(), (v['lng'] as num).toDouble()),
      ),
      ..._staff
          .where((s) => s['lat'] != null && s['lng'] != null)
          .where((s) => (s['isApproximate'] as bool?) != true)
          .map(
            (s) => LatLng(
              (s['lat'] as num).toDouble(),
              (s['lng'] as num).toDouble(),
            ),
          ),
      ..._liveStudents.map(
        (s) =>
            LatLng((s['lat'] as num).toDouble(), (s['lng'] as num).toDouble()),
      ),
      ..._fuelLocations
          .where((f) => f['lat'] != null && f['lng'] != null)
          .map(
            (f) => LatLng(
              (f['lat'] as num).toDouble(),
              (f['lng'] as num).toDouble(),
            ),
          ),
    ];
    if (points.isEmpty) {
      _withMap(
        (c) => c.fitCamera(
          CameraFit.bounds(
            bounds: LatLngBounds(MapRegion.southWest, MapRegion.northEast),
            padding: const EdgeInsets.all(48),
          ),
        ),
      );
      return;
    }
    if (points.length == 1) {
      _withMap((c) => c.move(points.first, 16));
      return;
    }
    _withMap(
      (c) => c.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(points),
          padding: const EdgeInsets.fromLTRB(48, 80, 48, 200),
          maxZoom: 17,
        ),
      ),
    );
  }

  Widget _buildMap({bool fullscreen = false}) {
    final sheetReserve = widget.tabMode ? 168.0 : 0.0;
    return FleetMapFrame(
      controller: _mapController,
      fullscreen: fullscreen || !widget.tabMode,
      initialCenter: _center,
      appleControls: true,
      showMyLocation: false,
      controlsBottomInset: widget.tabMode
          ? widget.bottomInset + sheetReserve
          : widget.bottomInset,
      padding: widget.tabMode
          ? EdgeInsets.zero
          : const EdgeInsets.fromLTRB(16, 12, 16, 0),
      onFitPressed: _fitMapView,
      onMapReady: _onMapReady,
      onZoomChanged: _onZoomChanged,
      children: [
        ..._buildPracticeAreaLayers(),
        ..._buildFuelLayers(),
        ..._buildRouteLayers(),
        ..._buildTrailLayers(),
        ..._buildLiveMarkers(),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => _buildMapContent();

  Future<void> _loadRouteGeometries() async {
    if (_orgId == null) return;
    for (final r in _routes) {
      final id = r['id'] as String?;
      if (id == null || _routeGeometry.containsKey(id)) continue;
      final wps = (r['waypoints'] as List<dynamic>? ?? [])
          .map(
            (w) => LatLng(
              (w['lat'] as num).toDouble(),
              (w['lng'] as num).toDouble(),
            ),
          )
          .toList();
      if (wps.length < 2) continue;
      final road = await OsrmService.fetchRoadGeometry(
        _orgId!,
        wps,
        cacheKey: id,
      );
      if (mounted) setState(() => _routeGeometry[id] = road);
    }
  }

  List<Widget> _buildFuelLayers() {
    if (_fuelLocations.isEmpty) return [];
    final circles = <CircleMarker>[];
    final markers = <Marker>[];
    for (final raw in _fuelLocations) {
      final loc = raw as Map<String, dynamic>;
      final lat = (loc['lat'] as num?)?.toDouble();
      final lng = (loc['lng'] as num?)?.toDouble();
      if (lat == null || lng == null) continue;
      final radius = (loc['radiusMeters'] as num?)?.toDouble() ?? 80;
      circles.add(
        CircleMarker(
          point: LatLng(lat, lng),
          radius: radius,
          useRadiusInMeter: true,
          color: AppColors.warning.withValues(alpha: 0.12),
          borderColor: AppColors.warning.withValues(alpha: 0.55),
          borderStrokeWidth: 1.5,
        ),
      );
      markers.add(
        Marker(
          point: LatLng(lat, lng),
          width: 72,
          height: 72,
          alignment: Alignment.center,
          child: FleetFuelPin(name: loc['name'] as String? ?? ''),
        ),
      );
    }
    return [
      if (circles.isNotEmpty) CircleLayer(circles: circles),
      if (markers.isNotEmpty) MarkerLayer(markers: markers),
    ];
  }

  List<Widget> _buildRouteLayers() {
    final layers = <Widget>[];
    for (final r in _routes) {
      final id = r['id'] as String?;
      final waypoints = id != null && _routeGeometry.containsKey(id)
          ? _routeGeometry[id]!
          : (r['waypoints'] as List<dynamic>? ?? [])
                .map(
                  (w) => LatLng(
                    (w['lat'] as num).toDouble(),
                    (w['lng'] as num).toDouble(),
                  ),
                )
                .toList();
      if (waypoints.length < 2) continue;
      layers.add(
        PolylineLayer(
          polylines: fleetRoutePolylines(
            road: waypoints,
            lineColor: FleetMapStyle.mapBlue(context).withValues(alpha: 0.85),
            casingColor: FleetMapStyle.routeCasingFor(context),
            mutedColor: FleetMapStyle.routeMutedFor(context),
          ),
        ),
      );
    }
    return layers;
  }

  List<dynamic> get _mapVehicles =>
      _vehicles.where((v) => v['lat'] != null && v['lng'] != null).toList();

  List<dynamic> get _liveStudents => _students
      .where(
        (s) =>
            s['lat'] != null &&
            s['lng'] != null &&
            (s['hasLiveGps'] as bool? ?? false) &&
            (s['isApproximate'] as bool?) != true,
      )
      .toList();

  List<dynamic> get _sheetStudents {
    final live = <dynamic>[];
    final rest = <dynamic>[];
    for (final s in _students) {
      final isLive =
          (s['hasLiveGps'] as bool? ?? false) &&
          (s['isApproximate'] as bool?) != true;
      if (isLive) {
        live.add(s);
      } else {
        rest.add(s);
      }
    }
    return [...live, ...rest];
  }

  List<Widget> _buildPracticeAreaLayers() {
    if (_practiceAreas.isEmpty) return [];
    final polygons = <Polygon>[];
    for (final raw in _practiceAreas) {
      final area = raw as Map<String, dynamic>;
      if ((area['isActive'] as bool?) == false) continue;
      final ring = area['polygon'];
      if (ring is! List || ring.length < 3) continue;
      final points = <LatLng>[];
      for (final p in ring) {
        if (p is! Map) continue;
        final lat = (p['lat'] as num?)?.toDouble();
        final lng = (p['lng'] as num?)?.toDouble();
        if (lat == null || lng == null) continue;
        points.add(LatLng(lat, lng));
      }
      if (points.length < 3) continue;
      polygons.add(
        Polygon(
          points: points,
          color: const Color(0xFF14B8A6).withValues(alpha: 0.14),
          borderColor: const Color(0xFF0F766E).withValues(alpha: 0.75),
          borderStrokeWidth: 2,
        ),
      );
    }
    if (polygons.isEmpty) return [];
    return [PolygonLayer(polygons: polygons)];
  }

  List<Widget> _buildTrailLayers() {
    final polylines = <Polyline>[];
    for (final v in _mapVehicles) {
      final trail = v['trail'] as List<dynamic>? ?? [];
      if (trail.length < 2) continue;
      polylines.add(
        Polyline(
          points: trail
              .map(
                (p) => LatLng(
                  (p['lat'] as num).toDouble(),
                  (p['lng'] as num).toDouble(),
                ),
              )
              .toList(),
          color: AppColors.success.withValues(alpha: 0.75),
          strokeWidth: 4,
        ),
      );
    }
    if (polylines.isEmpty) return [];
    return [PolylineLayer(polylines: polylines)];
  }

  Future<void> _resolvePhotos() async {
    final paths = <String>{};
    for (final raw in [..._staff, ..._students]) {
      final path = (raw as Map)['photoUrl'] as String?;
      if (path != null && path.isNotEmpty) paths.add(path);
    }
    for (final path in paths) {
      if (_photoUrls.containsKey(path)) continue;
      final url = await ApiClient.authorizedMediaUrl(path);
      if (url != null) _photoUrls[path] = url;
    }
    if (mounted) setState(() {});
  }

  void _onZoomChanged(double zoom) {
    if ((zoom - _zoom).abs() < 0.08) return;
    _zoomDebounce?.cancel();
    _zoomDebounce = Timer(const Duration(milliseconds: 80), () {
      if (!mounted) return;
      setState(() => _zoom = zoom);
    });
  }

  String? _photoFor(Map<String, dynamic> item) {
    final path = item['photoUrl'] as String?;
    if (path == null || path.isEmpty) return null;
    return _photoUrls[path];
  }

  List<Widget> _buildLiveMarkers() {
    final scale = mapPinScale(_zoom);
    final box = (56 + 24 * scale).clamp(40, 80).toDouble();
    final items = <Map<String, dynamic>>[
      ..._mapVehicles
          .where(
            (v) =>
                (v['hasGps'] as bool? ?? false) &&
                (v['isApproximate'] as bool?) != true,
          )
          .map(
            (v) => {...Map<String, dynamic>.from(v as Map), 'kind': 'vehicle'},
          ),
      ..._staff
          .where(
            (s) =>
                (s['hasLiveGps'] as bool? ?? false) &&
                (s['isApproximate'] as bool?) != true &&
                s['lat'] != null &&
                s['lng'] != null,
          )
          .map(
            (s) => {...Map<String, dynamic>.from(s as Map), 'kind': 'staff'},
          ),
      ..._liveStudents.map(
        (s) => {...Map<String, dynamic>.from(s as Map), 'kind': 'student'},
      ),
    ];
    if (items.isEmpty) return [];
    final laid = spiderfyPoints<Map<String, dynamic>>(
      items,
      (item) => LatLng(
        (item['lat'] as num).toDouble(),
        (item['lng'] as num).toDouble(),
      ),
      _zoom,
    );
    return [
      MarkerLayer(
        markers: laid.map((entry) {
          if (entry.isCluster) {
            return Marker(
              point: entry.point,
              width: 40,
              height: 40,
              alignment: Alignment.center,
              child: GestureDetector(
                onTap: () => _withMap(
                  (c) => c.move(entry.point, (_zoom + 2).clamp(9, 17)),
                ),
                child: Container(
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(
                    color: Color(0xFF0F172A),
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    '${entry.clusterCount}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
            );
          }
          final item = entry.item;
          final kind = item['kind'] as String;
          if (kind == 'vehicle') {
            final heading = (item['heading'] as num?)?.toDouble() ?? 0;
            return Marker(
              point: entry.point,
              width: box,
              height: box,
              alignment: Alignment.center,
              child: GestureDetector(
                onTap: () => _showVehicleSheet(item),
                child: Transform.rotate(
                  angle: heading * math.pi / 180,
                  child: FleetVehiclePin(
                    hasGps: item['hasGps'] as bool? ?? true,
                    onRoute: true,
                    scale: scale,
                  ),
                ),
              ),
            );
          }
          if (kind == 'staff') {
            return Marker(
              point: entry.point,
              width: box + 8,
              height: box + 8,
              alignment: Alignment.center,
              child: GestureDetector(
                onTap: () => _showStaffSheet(item),
                child: FleetStaffPin(
                  name: item['firstName'] as String? ?? '',
                  role: item['roleLabel'] as String? ?? '',
                  approximate: item['isApproximate'] as bool? ?? false,
                  photoUrl: _photoFor(item),
                  scale: scale,
                ),
              ),
            );
          }
          return Marker(
            point: entry.point,
            width: box + 8,
            height: box + 8,
            alignment: Alignment.center,
            child: GestureDetector(
              onTap: () => _showStudentSheet(item),
              child: FleetStudentPin(
                name: item['firstName'] as String? ?? '',
                photoUrl: _photoFor(item),
                scale: scale,
              ),
            ),
          );
        }).toList(),
      ),
    ];
  }

  Widget _buildLegend({bool compact = false}) {
    final l10n = context.l10n;
    return Container(
      padding: EdgeInsets.symmetric(
        vertical: compact ? 8 : 12,
        horizontal: compact ? 10 : 12,
      ),
      decoration: BoxDecoration(
        color: AppColors.surface.withValues(alpha: compact ? 0.88 : 0.94),
        borderRadius: BorderRadius.circular(compact ? 12 : 16),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.5)),
        boxShadow: compact ? null : AppColors.cardShadow,
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: [
          _LegendItem(
            color: AppColors.success,
            icon: Icons.directions_car_rounded,
            label: l10n.vehicle,
            compact: compact,
          ),
          _LegendItem(
            color: AppColors.accent,
            icon: Icons.person_rounded,
            label: l10n.staff,
            compact: compact,
          ),
          _LegendItem(
            color: AppColors.sky,
            icon: Icons.school_rounded,
            label: l10n.students,
            compact: compact,
          ),
          _LegendItem(
            color: const Color(0xFF0F766E),
            icon: Icons.crop_square_rounded,
            label: l10n.fleetMapPractice,
            compact: compact,
          ),
          _LegendItem(
            color: AppColors.warning,
            icon: Icons.local_gas_station_rounded,
            label: l10n.fleetMapFuel,
            compact: compact,
          ),
        ],
      ),
    );
  }
}

class _SheetPlace extends StatelessWidget {
  final IconData icon;
  final String label;
  final int count;
  final Color color;

  const _SheetPlace({
    required this.icon,
    required this.label,
    required this.count,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final night = FleetMapStyle.isNight(context);
    return Column(
      children: [
        Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(
            color: color.withValues(alpha: night ? 0.22 : 0.14),
            shape: BoxShape.circle,
          ),
          child: Icon(icon, color: color, size: 24),
        ),
        const SizedBox(height: 6),
        Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w600,
            color: night ? Colors.white70 : AppColors.text,
          ),
        ),
        Text(
          '$count',
          style: TextStyle(
            fontSize: 11,
            color: night ? Colors.white38 : AppColors.textMuted,
          ),
        ),
      ],
    );
  }
}

class _LegendItem extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String label;
  final bool compact;

  const _LegendItem({
    required this.color,
    required this.icon,
    required this.label,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: color, size: compact ? 16 : 18),
        if (!compact) ...[
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: AppColors.textMuted,
            ),
          ),
        ],
      ],
    );
  }
}
