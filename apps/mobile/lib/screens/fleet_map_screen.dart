import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../constants/map_region.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/osrm_service.dart';
import '../services/sse_client.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/map_layout.dart';
import '../widgets/fleet_live_markers.dart';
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
  final _searchCtrl = TextEditingController();
  final _searchFocus = FocusNode();

  /// Qidiruv fokusda (klaviatura ochiq) bo‘lsa, pastdagi ichki tab paneli
  /// natijalarni yopmasligi uchun ro‘yxat ostida joy qoldiriladi.
  /// MediaQuery o‘rniga fokus ishlatiladi: u faqat foydalanuvchi harakatida
  /// o‘zgaradi va xaritaning birinchi yuklanishiga ta’sir qilmaydi.
  bool _searchFocused = false;
  final _sheetController = DraggableScrollableController();
  String _query = '';

  /// Xodim rangi — pin, legend, ro‘yxat va varaqda bir xil bo‘lsin.
  Color get _staffColor => AppColors.accent;

  @override
  void initState() {
    super.initState();
    _searchFocus.addListener(() {
      if (!mounted || _searchFocused == _searchFocus.hasFocus) return;
      setState(() => _searchFocused = _searchFocus.hasFocus);
    });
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
    _searchCtrl.dispose();
    _searchFocus.dispose();
    _sheetController.dispose();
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
          final prevLat = (v['lat'] as num?)?.toDouble();
          final prevLng = (v['lng'] as num?)?.toDouble();
          if (payload['heading'] == null &&
              prevLat != null &&
              prevLng != null) {
            final from = LatLng(prevLat, prevLng);
            final to = LatLng(lat, lng);
            if (const Distance().as(LengthUnit.Meter, from, to) >= 8) {
              v['heading'] = bearingBetween(from, to);
            }
          }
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
    final brandModel = [v['brand'], v['model']].whereType<String>().join(' ');
    _showDetailSheet(
      icon: Icons.directions_car_rounded,
      color: hasGps ? AppColors.success : AppColors.textMuted,
      title: formatPlate(v['plateNumber']).ifEmpty('—'),
      subtitle: brandModel.isEmpty ? null : brandModel,
      badge: approx ? l10n.fleetMapNoGps : null,
      rows: [
        ('GPS', gpsLabel),
        (
          l10n.fleetMapLastSignal,
          _formatLastSeen(l10n, v['lastSeenAt'] as String?),
        ),
        if (v['speed'] != null)
          (
            l10n.fleetMapSpeed,
            l10n.fleetMapSpeedValue(((v['speed'] as num) * 3.6).round()),
          ),
        if (inst != null)
          (l10n.staff, '${inst['firstName']} ${inst['lastName']}'),
        if (route != null) (l10n.fleetRoute, route['name'] as String? ?? '—'),
      ],
      phone: inst?['phone'] as String?,
    );
  }

  void _showStaffSheet(Map<String, dynamic> s) {
    final l10n = context.l10n;
    final approx = s['isApproximate'] as bool? ?? false;
    final name = '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();
    _showDetailSheet(
      icon: Icons.person_rounded,
      color: _staffColor,
      title: name.isEmpty ? l10n.staff : name,
      subtitle: s['roleLabel'] as String?,
      badge: approx ? l10n.fleetMapNoGps : null,
      rows: [
        if (s['phone'] != null) (l10n.fleetPhone, s['phone'] as String),
        if (s['vehiclePlate'] != null)
          (l10n.vehicle, formatPlate(s['vehiclePlate'])),
        if (s['studentName'] != null)
          (l10n.student, s['studentName'] as String),
        (
          l10n.fleetMapSource,
          l10n.fleetMapSourceLabel(s['source'] as String? ?? ''),
        ),
        (
          l10n.fleetMapLastSignal,
          _formatLastSeen(
            l10n,
            s['recordedAt'] as String? ?? s['lastSeenAt'] as String?,
          ),
        ),
      ],
      phone: s['phone'] as String?,
    );
  }

  void _showStudentSheet(Map<String, dynamic> s) {
    final l10n = context.l10n;
    final group = s['group'] as Map<String, dynamic>?;
    final name = '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();
    _showDetailSheet(
      icon: Icons.school_rounded,
      color: AppColors.sky,
      title: name.isEmpty ? l10n.students : name,
      subtitle: group?['name'] as String?,
      badge: (s['inLesson'] as bool?) == true ? l10n.inLesson : null,
      badgeColor: AppColors.sky,
      rows: [
        if (s['phone'] != null) (l10n.fleetPhone, s['phone'] as String),
        (
          l10n.fleetMapSource,
          l10n.fleetMapSourceLabel(s['source'] as String? ?? ''),
        ),
        (
          l10n.fleetMapLastSignal,
          _formatLastSeen(l10n, s['recordedAt'] as String?),
        ),
      ],
      phone: s['phone'] as String?,
    );
  }

  /// Bitta umumiy detal varag‘i: grabber, sarlavha, qatorlar va (bo‘lsa)
  /// qo‘ng‘iroq tugmasi. Matnlar tizim shrift o‘lchamiga moslashadi.
  void _showDetailSheet({
    required IconData icon,
    required Color color,
    required String title,
    String? subtitle,
    String? badge,
    Color? badgeColor,
    required List<(String, String)> rows,
    String? phone,
  }) {
    final l10n = context.l10n;
    final cleanPhone = phone?.replaceAll(RegExp(r'[^0-9+]'), '') ?? '';
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) {
        final bottomSafe = MediaQuery.of(ctx).padding.bottom;
        return SafeArea(
          top: false,
          child: Container(
            margin: EdgeInsets.fromLTRB(12, 0, 12, bottomSafe > 0 ? 4 : 12),
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 5,
                    margin: const EdgeInsets.only(bottom: 14),
                    decoration: BoxDecoration(
                      color: AppColors.textMuted.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: color.withValues(alpha: 0.14),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(icon, color: color, size: 24),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w700,
                              color: AppColors.text,
                            ),
                          ),
                          if (subtitle != null && subtitle.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text(
                                subtitle,
                                style: TextStyle(
                                  color: AppColors.textMuted,
                                  fontSize: 15,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (badge != null) ...[
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: (badgeColor ?? AppColors.textMuted).withValues(
                            alpha: 0.12,
                          ),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          badge,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: badgeColor ?? AppColors.textMuted,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 16),
                for (final r in rows)
                  if (r.$2.trim().isNotEmpty) _sheetRow(r.$1, r.$2),
                if (cleanPhone.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(AppSpacing.controlHeight),
                      ),
                      onPressed: () {
                        launchUrl(Uri.parse('tel:$cleanPhone'));
                      },
                      icon: const Icon(Icons.call_rounded),
                      label: Text(l10n.fleetMapCall),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _sheetRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 2,
            child: Text(
              label,
              style: TextStyle(fontSize: 15, color: AppColors.textMuted),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            flex: 3,
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w600,
                color: AppColors.text,
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Hech bo‘lmasa bitta obyektdan haqiqiy (taxminiy emas) GPS signal bormi.
  bool get _anySignal {
    bool live(dynamic raw, String flag) {
      final m = raw as Map;
      return (m[flag] as bool? ?? false) &&
          (m['isApproximate'] as bool?) != true;
    }

    return _vehicles.any((v) => live(v, 'hasGps')) ||
        _staff.any((s) => live(s, 'hasLiveGps')) ||
        _students.any((s) => live(s, 'hasLiveGps'));
  }

  bool _matchesQuery(dynamic raw) {
    if (_query.isEmpty) return true;
    final m = raw as Map;
    final group = m['group'];
    final hay = [
      m['plateNumber'],
      formatPlate(m['plateNumber']),
      m['firstName'],
      m['lastName'],
      m['roleLabel'],
      m['phone'],
      m['vehiclePlate'],
      if (group is Map) group['name'],
      m['brand'],
      m['model'],
      if (m['instructor'] is Map) ...[
        (m['instructor'] as Map)['firstName'],
        (m['instructor'] as Map)['lastName'],
      ],
    ].whereType<Object>().join(' ').toLowerCase();
    return hay.contains(_query);
  }

  void _expandSheet() {
    if (!_sheetController.isAttached) return;
    if (_sheetController.size < 0.6) {
      _sheetController.animateTo(
        0.6,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
      );
    }
  }

  void _focusItem(
    Map<String, dynamic> item,
    void Function(Map<String, dynamic>) showSheet,
  ) {
    FocusScope.of(context).unfocus();
    final point = _latLngOf(item);
    if (point != null) _withMap((c) => c.move(point, 16));
    showSheet(item);
  }

  /// Tez tugmalar: tanlangan sinfni xaritada ko‘rsatadi.
  void _focusGroup(String kind) {
    final source = switch (kind) {
      'vehicle' => _mapVehicles,
      'staff' => _staff.where((s) => (s['isApproximate'] as bool?) != true),
      'student' => _liveStudents,
      _ => _fuelLocations,
    };
    final points = source
        .map((e) => _latLngOf(Map<String, dynamic>.from(e as Map)))
        .whereType<LatLng>()
        .toList();
    if (points.isEmpty) return;
    if (points.length == 1) {
      _withMap((c) => c.move(points.first, 16));
      return;
    }
    _withMap(
      (c) => c.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(points),
          padding: const EdgeInsets.fromLTRB(48, 80, 48, 240),
          maxZoom: 17,
        ),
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
      final muted = night ? Colors.white70 : AppColors.textMuted;
      final strong = night ? Colors.white : AppColors.text;
      final vehicles = _vehicles.where(_matchesQuery).toList();
      final staff = _staff.where(_matchesQuery).toList();
      final students = _sheetStudents.where(_matchesQuery).toList();
      final searching = _query.isNotEmpty;
      final nothingFound =
          searching && vehicles.isEmpty && staff.isEmpty && students.isEmpty;

      Widget sectionTitle(String text) => Padding(
        padding: const EdgeInsets.only(top: 12, bottom: 2),
        child: Semantics(
          header: true,
          child: Text(
            text,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: muted,
            ),
          ),
        ),
      );

      Widget row({
        required IconData icon,
        required Color color,
        required String title,
        required String subtitle,
        required VoidCallback onTap,
      }) {
        return ListTile(
          contentPadding: EdgeInsets.zero,
          minVerticalPadding: 8,
          leading: CircleAvatar(
            backgroundColor: color.withValues(alpha: night ? 0.22 : 0.14),
            child: Icon(icon, color: color, size: 20),
          ),
          title: Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: strong,
            ),
          ),
          subtitle: Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 13, color: muted),
          ),
          trailing: Icon(Icons.chevron_right_rounded, color: muted),
          onTap: onTap,
        );
      }

      return Stack(
        children: [
          Positioned.fill(child: _buildMap(fullscreen: true)),
          DraggableScrollableSheet(
            controller: _sheetController,
            initialChildSize: 0.26,
            minChildSize: 0.14,
            maxChildSize: 0.86,
            builder: (context, scrollController) {
              return MapGlassPanel(
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(22),
                ),
                child: Padding(
                  padding: EdgeInsets.only(
                    bottom: _searchFocused ? widget.bottomInset : 0,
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
                          height: 5,
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: night
                                ? Colors.white38
                                : Colors.black.withValues(alpha: 0.22),
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                      ),
                      // Status + haqiqiy qidiruv maydoni + kuzatuv tugmasi.
                      Row(
                        children: [
                          _LiveDot(
                            live: _live && _anySignal,
                            waiting: _live && !_anySignal,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              !_live
                                  ? l10n.fleetMapTrackingPaused
                                  : !_anySignal
                                  ? l10n.fleetMapNoSignal
                                  : (_lastUpdate != null
                                        ? l10n.fleetMapLiveAt(
                                            _formatLastSeen(l10n, _lastUpdate),
                                          )
                                        : l10n.fleetMapLiveActive),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: !_live
                                    ? muted
                                    : _anySignal
                                    ? AppColors.success
                                    : AppColors.warning,
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: _live
                                ? l10n.fleetMapPauseTracking
                                : l10n.fleetMapResumeTracking,
                            onPressed: () => _setLive(!_live),
                            icon: Icon(
                              _live
                                  ? Icons.pause_circle_filled_rounded
                                  : Icons.play_circle_filled_rounded,
                              color: _live
                                  ? AppColors.success
                                  : FleetMapStyle.mapBlue(context),
                              size: 30,
                            ),
                          ),
                        ],
                      ),
                      TextField(
                        controller: _searchCtrl,
                        focusNode: _searchFocus,
                        onTap: _expandSheet,
                        onChanged: (v) =>
                            setState(() => _query = v.trim().toLowerCase()),
                        textInputAction: TextInputAction.search,
                        style: TextStyle(fontSize: 16, color: strong),
                        decoration: InputDecoration(
                          isDense: true,
                          hintText: l10n.fleetMapSearchHint,
                          hintStyle: TextStyle(color: muted),
                          prefixIcon: Icon(Icons.search_rounded, color: muted),
                          suffixIcon: searching
                              ? IconButton(
                                  tooltip: MaterialLocalizations.of(
                                    context,
                                  ).deleteButtonTooltip,
                                  icon: Icon(
                                    Icons.cancel_rounded,
                                    color: muted,
                                  ),
                                  onPressed: () {
                                    _searchCtrl.clear();
                                    setState(() => _query = '');
                                  },
                                )
                              : null,
                          filled: true,
                          fillColor: night
                              ? Colors.white.withValues(alpha: 0.10)
                              : Colors.black.withValues(alpha: 0.05),
                          contentPadding: const EdgeInsets.symmetric(
                            vertical: 12,
                          ),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                      if (!searching) ...[
                        const SizedBox(height: 14),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceAround,
                          children: [
                            _SheetPlace(
                              icon: Icons.directions_car_rounded,
                              label: l10n.vehicle,
                              count: _mapVehicles.length,
                              color: AppColors.success,
                              onTap: () => _focusGroup('vehicle'),
                            ),
                            _SheetPlace(
                              icon: Icons.person_rounded,
                              label: l10n.staff,
                              count: _staff.length,
                              color: _staffColor,
                              onTap: () => _focusGroup('staff'),
                            ),
                            _SheetPlace(
                              icon: Icons.school_rounded,
                              label: l10n.students,
                              count: _students.length,
                              color: AppColors.sky,
                              onTap: () => _focusGroup('student'),
                            ),
                            _SheetPlace(
                              icon: Icons.local_gas_station_rounded,
                              label: l10n.fleetMapFuel,
                              count: _fuelLocations.length,
                              color: AppColors.warning,
                              onTap: () => _focusGroup('fuel'),
                            ),
                          ],
                        ),
                      ],
                      if (nothingFound)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 24),
                          child: Center(
                            child: Text(
                              l10n.fleetMapNoResults,
                              style: TextStyle(fontSize: 15, color: muted),
                            ),
                          ),
                        ),
                      if (!searching || vehicles.isNotEmpty) ...[
                        sectionTitle(l10n.fleetMapVehiclesSection),
                        if (vehicles.isEmpty)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: Text(
                              l10n.fleetMapNoVehicles,
                              style: TextStyle(fontSize: 15, color: muted),
                            ),
                          ),
                        for (final raw in vehicles)
                          Builder(
                            builder: (_) {
                              final v = raw as Map<String, dynamic>;
                              final hasGps = v['hasGps'] as bool? ?? false;
                              return row(
                                icon: Icons.directions_car_rounded,
                                color: hasGps
                                    ? AppColors.success
                                    : AppColors.textMuted,
                                title: formatPlate(
                                  v['plateNumber'],
                                ).ifEmpty('—'),
                                subtitle: hasGps
                                    ? _formatLastSeen(
                                        l10n,
                                        v['lastSeenAt'] as String?,
                                      )
                                    : l10n.fleetMapGpsOff,
                                onTap: () => _focusItem(v, _showVehicleSheet),
                              );
                            },
                          ),
                      ],
                      if (staff.isNotEmpty) ...[
                        sectionTitle(l10n.fleetMapStaffSection),
                        for (final raw in staff)
                          Builder(
                            builder: (_) {
                              final s = raw as Map<String, dynamic>;
                              final name =
                                  '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                      .trim();
                              return row(
                                icon: Icons.person_rounded,
                                color: _staffColor,
                                title: name.isEmpty ? l10n.staff : name,
                                subtitle: s['roleLabel'] as String? ?? '',
                                onTap: () => _focusItem(s, _showStaffSheet),
                              );
                            },
                          ),
                      ],
                      if (students.isNotEmpty) ...[
                        sectionTitle(l10n.fleetMapStudentsSection),
                        for (final raw in students)
                          Builder(
                            builder: (_) {
                              final s = raw as Map<String, dynamic>;
                              final name =
                                  '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                      .trim();
                              final group = s['group'] as Map<String, dynamic>?;
                              final live =
                                  (s['hasLiveGps'] as bool? ?? false) &&
                                  (s['isApproximate'] as bool?) != true;
                              return row(
                                icon: Icons.school_rounded,
                                color: AppColors.sky,
                                title: name.isEmpty ? l10n.students : name,
                                subtitle: [
                                  if (group?['name'] != null) group!['name'],
                                  live
                                      ? l10n.fleetMapPhoneGps
                                      : l10n.fleetMapNoGps,
                                ].whereType<String>().join(' · '),
                                onTap: () => _focusItem(s, _showStudentSheet),
                              );
                            },
                          ),
                      ],
                    ],
                  ),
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
            tooltip: _live
                ? l10n.fleetMapPauseTracking
                : l10n.fleetMapResumeTracking,
            onPressed: () => _setLive(!_live),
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
    // Tab rejimida pastki panel xaritaning ~30% ini yopadi — obyektlar uning
    // tagida qolmasin. (Callback ichida o‘qiladi: build’ga bog‘liqlik yo‘q.)
    final bottomPad = widget.tabMode
        ? MediaQuery.sizeOf(context).height * 0.3 + 24
        : 48.0;
    _withMap(
      (c) => c.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(
            points.length == 1 ? [points.first, points.first] : points,
          ),
          padding: EdgeInsets.fromLTRB(48, 80, 48, bottomPad),
          maxZoom: 16,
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

  /// Jonli mashinada (60 m ichida) o‘tirgan xodim — alohida belgi chizilmaydi,
  /// u mashina varag‘ida ko‘rinadi.
  bool _staffInsideLiveCar(Map<String, dynamic> s, List<dynamic> liveCars) {
    final sp = _latLngOf(s);
    if (sp == null) return false;
    for (final raw in liveCars) {
      final v = raw as Map<String, dynamic>;
      final sameCar =
          (s['vehicleId'] != null && s['vehicleId'] == v['vehicleId']) ||
          (s['vehiclePlate'] != null && s['vehiclePlate'] == v['plateNumber']);
      if (!sameCar) continue;
      final vp = _latLngOf(v);
      if (vp != null && const Distance().as(LengthUnit.Meter, sp, vp) < 60) {
        return true;
      }
    }
    return false;
  }

  List<Widget> _buildLiveMarkers() {
    final scale = mapPinScale(_zoom);
    final liveCars = _mapVehicles
        .where(
          (v) =>
              (v['hasGps'] as bool? ?? false) &&
              (v['isApproximate'] as bool?) != true,
        )
        .toList();
    final items = <Map<String, dynamic>>[
      ...liveCars.map(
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
          .map((s) => Map<String, dynamic>.from(s as Map))
          .where((s) => !_staffInsideLiveCar(s, liveCars))
          .map((s) => {...s, 'kind': 'staff'}),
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

    final cars = <GlidingCar>[];
    final markers = <Marker>[];
    for (final entry in laid) {
      if (entry.isCluster) {
        markers.add(
          Marker(
            point: entry.point,
            width: 40,
            height: 40,
            alignment: Alignment.center,
            child: Semantics(
              button: true,
              label: context.l10n.fleetMapClusterLabel(entry.clusterCount ?? 0),
              excludeSemantics: true,
              child: GestureDetector(
                onTap: () => _withMap(
                  (c) => c.move(entry.point, (_zoom + 2).clamp(9, 17)),
                ),
                child: Container(
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: const Color(0xFF0F172A),
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2),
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
            ),
          ),
        );
        continue;
      }
      final item = entry.item;
      final kind = item['kind'] as String;
      if (kind == 'vehicle') {
        final speedMs = (item['speed'] as num?)?.toDouble();
        final kmh = speedMs == null ? null : speedMs * 3.6;
        final plate = formatPlate(item['plateNumber']);
        cars.add(
          GlidingCar(
            id: item['vehicleId'] as String? ?? plate,
            target: entry.point,
            semanticsLabel: plate,
            onTap: () => _showVehicleSheet(item),
            child: FleetCarMarker(
              heading: (item['heading'] as num?)?.toDouble(),
              plate: plate,
              speedKmh: kmh,
              state: fleetCarState(
                hasGps: item['hasGps'] as bool? ?? true,
                speedKmh: kmh,
              ),
              scale: scale,
            ),
          ),
        );
        continue;
      }
      final isStaff = kind == 'staff';
      markers.add(
        Marker(
          point: entry.point,
          width: FleetPersonPin.width,
          height: FleetPersonPin.height,
          // Pin uchi markazda — aynan joylashuv nuqtasida.
          alignment: Alignment.center,
          child: Semantics(
            button: true,
            label: isStaff
                ? '${item['firstName'] ?? ''} ${item['lastName'] ?? ''}, ${item['roleLabel'] ?? ''}'
                : '${item['firstName'] ?? ''} ${item['lastName'] ?? ''}',
            excludeSemantics: true,
            child: GestureDetector(
              onTap: () =>
                  isStaff ? _showStaffSheet(item) : _showStudentSheet(item),
              child: FleetPersonPin(
                name: item['firstName'] as String? ?? '',
                color: isStaff ? _staffColor : AppColors.sky,
                fallbackIcon: isStaff
                    ? Icons.person_rounded
                    : Icons.school_rounded,
                photoUrl: _photoFor(item),
                scale: scale,
                opacity: (item['isApproximate'] as bool? ?? false) ? 0.7 : 1,
              ),
            ),
          ),
        ),
      );
    }
    return [
      if (markers.isNotEmpty) MarkerLayer(markers: markers),
      if (cars.isNotEmpty) GlidingCarLayer(cars: cars),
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
  final VoidCallback onTap;

  const _SheetPlace({
    required this.icon,
    required this.label,
    required this.count,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final night = FleetMapStyle.isNight(context);
    return Expanded(
      child: Semantics(
        button: true,
        label: '$label, $count',
        excludeSemantics: true,
        child: InkWell(
          onTap: count == 0 ? null : onTap,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(
              children: [
                Container(
                  width: 52,
                  height: 52,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: night ? 0.22 : 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(icon, color: color, size: 24),
                ),
                const SizedBox(height: 6),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: night ? Colors.white : AppColors.text,
                  ),
                ),
                Text(
                  '$count',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: night ? Colors.white70 : AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _LiveDot extends StatelessWidget {
  final bool live;
  final bool waiting;

  const _LiveDot({required this.live, this.waiting = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 8,
      height: 8,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: live
            ? AppColors.success
            : waiting
            ? AppColors.warning
            : AppColors.textLight,
      ),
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
