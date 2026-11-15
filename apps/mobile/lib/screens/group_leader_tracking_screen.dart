import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../constants/map_region.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/fleet_map_widgets.dart';
import '../widgets/loading_view.dart';
import '../utils/format_text.dart';

class GroupLeaderTrackingScreen extends StatefulWidget {
  const GroupLeaderTrackingScreen({super.key});

  @override
  State<GroupLeaderTrackingScreen> createState() =>
      _GroupLeaderTrackingScreenState();
}

class _GroupLeaderTrackingScreenState extends State<GroupLeaderTrackingScreen> {
  final _mapController = MapController();
  final _searchController = TextEditingController();
  Timer? _timer;
  List<dynamic> _groups = [];
  Map<String, dynamic>? _today;
  bool _loading = true;
  String? _error;
  String _query = '';

  int _filter = 0;
  final Set<String> _marking = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_load());
      _timer = Timer.periodic(const Duration(seconds: 75), (_) {
        unawaited(_load(false));
      });
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _searchController.dispose();
    _mapController.dispose();
    super.dispose();
  }

  Map<String, Map<String, dynamic>> get _todayById {
    final map = <String, Map<String, dynamic>>{};
    final list = _today?['students'] as List<dynamic>? ?? const [];
    for (final raw in list) {
      final s = raw as Map<String, dynamic>;
      final id = s['id'] as String?;
      if (id != null) map[id] = s;
    }
    return map;
  }

  Iterable<Map<String, dynamic>> get _students sync* {
    final todayMap = _todayById;
    for (final group in _groups) {
      final groupMap = group as Map<String, dynamic>;
      for (final student
          in groupMap['students'] as List<dynamic>? ?? const []) {
        final base = Map<String, dynamic>.from(student as Map<String, dynamic>);
        final id = base['id'] as String?;
        final extra = id != null ? todayMap[id] : null;
        yield {
          ...base,
          'groupName': groupMap['name'],
          if (extra != null) ...{
            'attendanceStatus': extra['attendanceStatus'],
            'scheduleId': extra['scheduleId'],
            'inLesson': extra['inLesson'] == true,
            'currentLesson': extra['currentLesson'],
          },
        };
      }
    }

    if (_groups.isEmpty && todayMap.isNotEmpty) {
      for (final s in todayMap.values) {
        yield Map<String, dynamic>.from(s);
      }
    }
  }

  List<Map<String, dynamic>> get _filteredStudents {
    var all = _students.toList();
    final q = _query.trim().toLowerCase();
    if (q.isNotEmpty) {
      all = all.where((s) {
        final name = '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
            .toLowerCase();
        final group = '${s['groupName'] ?? ''}'.toLowerCase();
        return name.contains(q) || group.contains(q);
      }).toList();
    }
    switch (_filter) {
      case 1:
        return all.where((s) => s['inLesson'] == true).toList();
      case 2:
        return all
            .where(
              (s) =>
                  s['attendanceStatus'] == 'PRESENT' ||
                  s['attendanceStatus'] == 'LATE',
            )
            .toList();
      case 3:
        return all.where((s) => s['attendanceStatus'] == 'ABSENT').toList();
      case 4:
        return all.where((s) => s['attendanceStatus'] == null).toList();
      default:
        return all;
    }
  }

  Map<String, dynamic>? get _stats => _today?['stats'] as Map<String, dynamic>?;

  Future<void> _load([bool showLoading = true]) async {
    if (showLoading && mounted) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        ApiClient.get('/app/group-leader/live-students'),
        ApiClient.get('/app/group-leader/today'),
      ]);
      final liveRes = results[0];
      final todayRes = results[1];
      if (liveRes.statusCode != 200 && todayRes.statusCode != 200) {
        if (!mounted) return;
        throw Exception(context.l10n.dataFetchFailed);
      }
      if (!mounted) return;
      setState(() {
        if (liveRes.statusCode == 200) {
          final data = jsonDecode(liveRes.body) as Map<String, dynamic>;
          _groups = data['groups'] as List<dynamic>? ?? [];
        }
        if (todayRes.statusCode == 200) {
          _today = jsonDecode(todayRes.body) as Map<String, dynamic>;
        }
        _error = null;
        _loading = false;
      });
      if (showLoading) _fitLocations();
    } catch (exception) {
      if (!mounted) return;
      setState(() {
        _error = exception.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _markAttendance(
    Map<String, dynamic> student,
    String status,
  ) async {
    final l10n = context.l10n;
    final scheduleId = student['scheduleId'] as String?;
    final studentId = student['id'] as String?;
    if (scheduleId == null || studentId == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.noScheduleToday)));
      return;
    }
    if (_marking.contains(studentId)) return;
    setState(() => _marking.add(studentId));
    try {
      final res = await ApiClient.post('/attendance', {
        'scheduleId': scheduleId,
        'studentId': studentId,
        'status': status,
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        HapticFeedback.lightImpact();
        await _load(false);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                status == 'PRESENT' ? l10n.markedPresent : l10n.markedAbsent,
              ),
            ),
          );
        }
      } else {
        throw Exception(l10n.attendanceSaveFailed);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _marking.remove(studentId));
    }
  }

  LatLng? _studentPoint(Map<String, dynamic> student) {
    for (final key in ['phoneLocation', 'vehicleLocation']) {
      final location = student[key];
      if (location is Map<String, dynamic> &&
          location['lat'] is num &&
          location['lng'] is num) {
        return LatLng(
          (location['lat'] as num).toDouble(),
          (location['lng'] as num).toDouble(),
        );
      }
    }
    return null;
  }

  void _fitLocations() {
    final points = <LatLng>[];
    for (final s in _students) {
      final p = _studentPoint(s);
      if (p != null) points.add(p);
    }
    if (points.isEmpty) return;
    try {
      if (points.length == 1) {
        _mapController.move(points.first, 15);
      } else {
        final bounds = LatLngBounds.fromPoints(points);
        _mapController.fitCamera(
          CameraFit.bounds(bounds: bounds, padding: const EdgeInsets.all(56)),
        );
      }
    } catch (_) {}
  }

  void _focusStudent(Map<String, dynamic> student) {
    final point = _studentPoint(student);
    if (point == null) return;
    _mapController.move(point, 16);
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'FRESH':
        return AppColors.success;
      case 'STALE':
        return AppColors.warning;
      default:
        return AppColors.danger;
    }
  }

  String _statusLabel(String status, AppLocalizations l10n) =>
      l10n.liveGpsStatusLabel(status);

  String _attendanceLabel(String? status, AppLocalizations l10n) =>
      l10n.attendanceStatusLabel(status);

  Color _attendanceColor(String? status) {
    switch (status) {
      case 'PRESENT':
        return AppColors.success;
      case 'ABSENT':
        return AppColors.danger;
      case 'LATE':
        return AppColors.warning;
      default:
        return AppColors.warning;
    }
  }

  List<Marker> _markers(AppLocalizations l10n) {
    final night = FleetMapStyle.isNight(context);
    final markers = <Marker>[];
    final seenVehicles = <String>{};

    for (final student in _students) {
      final phone = student['phoneLocation'] as Map<String, dynamic>?;
      final vehicleLocation =
          student['vehicleLocation'] as Map<String, dynamic>?;
      final name = '${student['firstName'] ?? ''} ${student['lastName'] ?? ''}'
          .trim();
      final phonePoint =
          phone != null && phone['lat'] is num && phone['lng'] is num
          ? LatLng(
              (phone['lat'] as num).toDouble(),
              (phone['lng'] as num).toDouble(),
            )
          : null;
      if (phonePoint != null) {
        final phoneStatus = phone?['status']?.toString() ?? 'OFFLINE';
        markers.add(
          _labeledMarker(
            point: phonePoint,
            label: name.isEmpty ? l10n.student : name,
            color: student['inLesson'] == true
                ? AppColors.sky
                : _statusColor(phoneStatus),
            icon: Icons.person_pin_circle_rounded,
            night: night,
          ),
        );
      }

      final vehicle = vehicleLocation?['vehicle'] as Map<String, dynamic>?;
      final vid = vehicle?['id'] as String?;
      if (vehicleLocation != null &&
          vehicleLocation['lat'] is num &&
          vehicleLocation['lng'] is num &&
          vid != null &&
          seenVehicles.add(vid)) {
        markers.add(
          _labeledMarker(
            point: LatLng(
              (vehicleLocation['lat'] as num).toDouble(),
              (vehicleLocation['lng'] as num).toDouble(),
            ),
            label: formatPlate(vehicle?['plateNumber']).ifEmpty(l10n.vehicle),
            color: AppColors.accent,
            icon: Icons.directions_car_rounded,
            night: night,
          ),
        );
      }
    }
    return markers;
  }

  Marker _labeledMarker({
    required LatLng point,
    required String label,
    required Color color,
    required IconData icon,
    required bool night,
  }) {
    return Marker(
      point: point,
      width: 140,
      height: 54,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: night ? const Color(0xE6282C34) : AppColors.surface,
              borderRadius: BorderRadius.circular(10),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.18),
                  blurRadius: 8,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: night ? Colors.white : AppColors.text,
              ),
            ),
          ),
          Icon(icon, color: color, size: 28),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading && _groups.isEmpty && _today == null) {
      return LoadingView(message: l10n.studentsLoading);
    }

    final students = _filteredStudents;
    final night = FleetMapStyle.isNight(context);
    final bottomNav = MediaQuery.of(context).padding.bottom + 72;
    final stats = _stats;

    return Stack(
      children: [
        Positioned.fill(
          child: FleetMapFrame(
            controller: _mapController,
            fullscreen: true,
            appleControls: true,
            controlsBottomInset: bottomNav + 180,
            initialCenter: MapRegion.center,
            onFitPressed: _fitLocations,
            children: [MarkerLayer(markers: _markers(l10n))],
          ),
        ),
        DraggableScrollableSheet(
          initialChildSize: 0.38,
          minChildSize: 0.18,
          maxChildSize: 0.88,
          builder: (context, scrollController) {
            return MapGlassPanel(
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(22),
              ),
              child: ListView(
                controller: scrollController,
                padding: EdgeInsets.fromLTRB(16, 8, 16, bottomNav),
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
                  if (stats != null) ...[
                    Row(
                      children: [
                        _MiniStat(
                          label: l10n.totalStudents,
                          value: '${stats['totalStudents'] ?? 0}',
                          color: AppColors.accent,
                          night: night,
                        ),
                        _MiniStat(
                          label: l10n.inLesson,
                          value: '${stats['inLesson'] ?? 0}',
                          color: AppColors.sky,
                          night: night,
                        ),
                        _MiniStat(
                          label: l10n.checkIn,
                          value: '${stats['present'] ?? 0}',
                          color: AppColors.success,
                          night: night,
                        ),
                        _MiniStat(
                          label: l10n.checkOut,
                          value: '${stats['absent'] ?? 0}',
                          color: AppColors.danger,
                          night: night,
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                  ],
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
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
                          child: TextField(
                            controller: _searchController,
                            onChanged: (v) => setState(() => _query = v),
                            style: TextStyle(
                              color: night ? Colors.white : AppColors.text,
                              fontWeight: FontWeight.w600,
                            ),
                            decoration: InputDecoration(
                              hintText: l10n.searchStudent,
                              hintStyle: TextStyle(
                                color: night
                                    ? Colors.white38
                                    : AppColors.textMuted,
                              ),
                              border: InputBorder.none,
                              enabledBorder: InputBorder.none,
                              focusedBorder: InputBorder.none,
                              filled: false,
                              contentPadding: const EdgeInsets.symmetric(
                                vertical: 12,
                              ),
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: l10n.refresh,
                          onPressed: () => _load(),
                          icon: Icon(
                            Icons.refresh_rounded,
                            color: FleetMapStyle.mapBlue(context),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        for (final item in [
                          (0, l10n.filterAll),
                          (1, l10n.inLesson),
                          (2, l10n.checkIn),
                          (3, l10n.checkOut),
                          (4, l10n.unmarked),
                        ])
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(item.$2),
                              selected: _filter == item.$1,
                              onSelected: (_) =>
                                  setState(() => _filter = item.$1),
                              selectedColor: AppColors.accentSoft,
                              labelStyle: TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 12,
                                color: _filter == item.$1
                                    ? AppColors.accent
                                    : (night
                                          ? Colors.white70
                                          : AppColors.textMuted),
                              ),
                              side: BorderSide(
                                color: night
                                    ? Colors.white24
                                    : AppColors.border,
                              ),
                              backgroundColor: Colors.transparent,
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    Text(
                      _error!,
                      style: TextStyle(color: AppColors.danger, fontSize: 13),
                    ),
                  ],
                  const SizedBox(height: 12),
                  if (students.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 24),
                      child: Text(
                        _query.isEmpty
                            ? l10n.noStudentsFilter
                            : l10n.searchNoResults,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: night ? Colors.white54 : AppColors.textMuted,
                        ),
                      ),
                    )
                  else
                    ...students.map((student) {
                      final phone =
                          student['phoneLocation'] as Map<String, dynamic>?;
                      final phoneStatus =
                          phone?['status']?.toString() ?? 'PAUSED';
                      final hasPoint = _studentPoint(student) != null;
                      final name =
                          '${student['firstName'] ?? ''} ${student['lastName'] ?? ''}'
                              .trim();
                      final att = student['attendanceStatus'] as String?;
                      final inLesson = student['inLesson'] == true;
                      final scheduleId = student['scheduleId'] as String?;
                      final id = student['id'] as String? ?? '';
                      final busy = _marking.contains(id);
                      final lesson =
                          student['currentLesson'] as Map<String, dynamic>?;
                      final instructor =
                          lesson?['instructor'] as Map<String, dynamic>?;
                      final vehicle =
                          lesson?['vehicle'] as Map<String, dynamic>?;

                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: night
                              ? Colors.white.withValues(alpha: 0.06)
                              : Colors.black.withValues(alpha: 0.03),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: night ? Colors.white12 : AppColors.border,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            InkWell(
                              onTap: hasPoint
                                  ? () => _focusStudent(student)
                                  : null,
                              child: Row(
                                children: [
                                  CircleAvatar(
                                    backgroundColor: _attendanceColor(
                                      att,
                                    ).withValues(alpha: 0.16),
                                    child: Icon(
                                      inLesson
                                          ? Icons.school_rounded
                                          : Icons.person_rounded,
                                      color: inLesson
                                          ? AppColors.sky
                                          : _attendanceColor(att),
                                      size: 20,
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          name.isEmpty ? l10n.student : name,
                                          style: TextStyle(
                                            fontWeight: FontWeight.w700,
                                            color: night
                                                ? Colors.white
                                                : AppColors.text,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          [
                                                student['groupName'] ?? '',
                                                _attendanceLabel(att, l10n),
                                                if (inLesson)
                                                  l10n.inLessonNowShort,
                                                l10n.gpsPrefix(
                                                  _statusLabel(
                                                    phoneStatus,
                                                    l10n,
                                                  ),
                                                ),
                                              ]
                                              .where(
                                                (e) => e.toString().isNotEmpty,
                                              )
                                              .join(' · '),
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: night
                                                ? Colors.white54
                                                : AppColors.textMuted,
                                          ),
                                        ),
                                        if (inLesson && instructor != null)
                                          Padding(
                                            padding: const EdgeInsets.only(
                                              top: 4,
                                            ),
                                            child: Text(
                                              [
                                                    '${instructor['firstName'] ?? ''} ${instructor['lastName'] ?? ''}'
                                                        .trim(),
                                                    if (vehicle != null)
                                                      formatPlate(vehicle['plateNumber']),
                                                  ]
                                                  .where((e) => e.isNotEmpty)
                                                  .join(' · '),
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w600,
                                                color: AppColors.sky,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                  Icon(
                                    hasPoint
                                        ? Icons.my_location_rounded
                                        : Icons.location_off_outlined,
                                    color: hasPoint
                                        ? FleetMapStyle.mapBlue(context)
                                        : (night
                                              ? Colors.white24
                                              : AppColors.textLight),
                                    size: 20,
                                  ),
                                ],
                              ),
                            ),
                            if (scheduleId != null) ...[
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: FilledButton(
                                      onPressed: busy
                                          ? null
                                          : () => _markAttendance(
                                              student,
                                              'PRESENT',
                                            ),
                                      style: FilledButton.styleFrom(
                                        backgroundColor: AppColors.success,
                                        minimumSize: const Size(0, 40),
                                        padding: EdgeInsets.zero,
                                      ),
                                      child: Text(l10n.checkIn),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: OutlinedButton(
                                      onPressed: busy
                                          ? null
                                          : () => _markAttendance(
                                              student,
                                              'ABSENT',
                                            ),
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: AppColors.danger,
                                        side: BorderSide(
                                          color: AppColors.danger.withValues(
                                            alpha: 0.5,
                                          ),
                                        ),
                                        minimumSize: const Size(0, 40),
                                        padding: EdgeInsets.zero,
                                      ),
                                      child: Text(l10n.checkOut),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      );
                    }),
                ],
              ),
            );
          },
        ),
      ],
    );
  }
}

class _MiniStat extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  final bool night;

  const _MiniStat({
    required this.label,
    required this.value,
    required this.color,
    required this.night,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 3),
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: night ? 0.18 : 0.1),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: TextStyle(
                fontWeight: FontWeight.w800,
                fontSize: 16,
                color: color,
              ),
            ),
            Text(
              label,
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w600,
                color: night ? Colors.white70 : AppColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
