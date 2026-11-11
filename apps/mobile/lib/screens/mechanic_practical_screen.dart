import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/soft_action_icons.dart';
import 'admin/admin_widgets.dart';

class MechanicPracticalScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;

  const MechanicPracticalScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<MechanicPracticalScreen> createState() =>
      _MechanicPracticalScreenState();
}

class _MechanicPracticalScreenState extends State<MechanicPracticalScreen> {
  List<Map<String, dynamic>> _sessions = [];
  List<Map<String, dynamic>> _instructors = [];
  List<Map<String, dynamic>> _vehicles = [];
  List<Map<String, dynamic>> _students = [];
  List<Map<String, dynamic>> _areas = [];
  List<Map<String, dynamic>> _routes = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final orgId = await AdminOrg.orgId();
    if (orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final amp = AdminOrg.branchQuery(leadingAmp: true);
    final bq = AdminOrg.branchQuery();
    final now = DateTime.now();
    final from = DateTime(now.year, now.month, now.day).toIso8601String();
    final to = DateTime(
      now.year,
      now.month,
      now.day,
    ).add(const Duration(days: 21)).toIso8601String();
    final results = await Future.wait([
      AdminOrg.getJson(
        '/organizations/$orgId/bookings/practical?from=$from&to=$to$amp',
      ),
      AdminOrg.getJson('/app/instructors'),
      AdminOrg.getJson('/app/vehicles'),
      AdminOrg.getJson('/organizations/$orgId/students?limit=200$amp'),
      AdminOrg.getJson('/organizations/$orgId/telematics/practice-areas$bq'),
      AdminOrg.getJson('/organizations/$orgId/telematics/routes'),
    ]);
    if (!mounted) return;
    if (!results[0].ok) {
      setState(() {
        _loading = false;
        _error = results[0].error;
      });
      return;
    }
    setState(() {
      _sessions = AdminOrg.asList(
        results[0].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _instructors = AdminOrg.asList(
        results[1].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _vehicles = AdminOrg.asList(
        results[2].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _students = AdminOrg.asList(results[3].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .where((s) {
            final st = s['status']?.toString();
            return st == null || st == 'ACTIVE' || st == 'ENROLLED';
          })
          .toList();
      _areas = AdminOrg.asList(results[4].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .where((a) => a['isActive'] != false)
          .toList();
      _routes = AdminOrg.asList(results[5].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .where((r) => r['isActive'] != false)
          .toList();
      _loading = false;
    });
  }

  String? _vehicleIdForInstructor(String? instructorId) {
    if (instructorId == null || instructorId.isEmpty) return null;
    for (final v in _vehicles) {
      final assigned =
          v['assignedInstructorId']?.toString() ??
          (v['assignedInstructor'] as Map?)?['id']?.toString();
      if (assigned == instructorId) return v['id']?.toString();
    }
    return null;
  }

  String? _soleAreaId() {
    if (_areas.length != 1) return null;
    return _areas.first['id']?.toString();
  }

  String _person(Map? p) {
    if (p == null) return '—';
    final name = '${p['firstName'] ?? ''} ${p['lastName'] ?? ''}'.trim();
    return name.isEmpty ? '—' : name;
  }

  String _when(Map<String, dynamic> s) {
    final start = AppDateTime.tryParseLocal(s['startAt']?.toString());
    final end = AppDateTime.tryParseLocal(s['endAt']?.toString());
    if (start == null) return '—';
    final date = AppDateTime.date(start);
    final range = end == null
        ? AppDateTime.time(start)
        : '${AppDateTime.time(start)} – ${AppDateTime.time(end)}';
    return '$date · $range';
  }

  List<String> _bookingIds(Map<String, dynamic> session) {
    final raw = session['bookingIds'];
    if (raw is List) {
      return raw.map((e) => e.toString()).where((e) => e.isNotEmpty).toList();
    }
    return AdminOrg.asList(session['students'])
        .whereType<Map>()
        .map((e) => e['bookingId']?.toString() ?? '')
        .where((e) => e.isNotEmpty)
        .toList();
  }

  void _snack(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? AppColors.danger : null,
      ),
    );
  }

  Future<void> _delete(Map<String, dynamic> session) async {
    final l10n = context.l10n;
    final ids = _bookingIds(session);
    if (ids.isEmpty) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.mechanicPracticalDeleteTitle),
        content: Text(l10n.mechanicPracticalDeleteBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.deleteAction),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    setState(() => _busy = true);
    final res = await AdminOrg.deleteJson(
      '/organizations/$orgId/bookings/session',
      {'bookingIds': ids},
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicDeleted);
    await _load();
  }

  int _sessionFreeSeats(Map<String, dynamic> session) {
    final free = session['freeSeats'];
    if (free is num) return free < 0 ? 0 : free.toInt();
    final occ = session['occupancy'];
    final cap = session['capacity'];
    if (occ is num && cap is num) {
      final n = cap.toInt() - occ.toInt();
      return n < 0 ? 0 : n;
    }
    final students = AdminOrg.asList(session['students']).length;
    final vehicleCap = (session['vehicle'] as Map?)?['studentCapacity'];
    final capacity = vehicleCap is num ? vehicleCap.toInt() : 1;
    final n = capacity - students;
    return n < 0 ? 0 : n;
  }

  Future<void> _openForm({
    Map<String, dynamic>? session,
    bool join = false,
  }) async {
    final l10n = context.l10n;
    if (_vehicles.isEmpty || _instructors.isEmpty || _students.isEmpty) {
      _snack(l10n.mechanicPracticalNeedData, error: true);
      return;
    }
    if (join && session != null && _sessionFreeSeats(session) <= 0) {
      return;
    }

    final existingStudents = join
        ? <Map<String, dynamic>>[]
        : AdminOrg.asList(session?['students'])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
    final joinOccupiedIds = join && session != null
        ? <String>{
            for (final s in AdminOrg.asList(session['students']))
              if (s is Map && (s['id'] ?? '').toString().isNotEmpty)
                s['id'].toString(),
          }
        : <String>{};
    final slotLocked = join && session != null;
    int? capacityOfVehicle(String? id) {
      for (final v in _vehicles) {
        if (v['id']?.toString() == id) {
          final c = v['studentCapacity'];
          if (c is num) return c.toInt();
        }
      }
      return null;
    }
    String? vehicleId =
        (session?['vehicle'] as Map?)?['id']?.toString() ??
        _vehicles.first['id']?.toString();
    String? instructorId = (session?['instructor'] as Map?)?['id']?.toString();
    String? areaId =
        (session?['practiceArea'] as Map?)?['id']?.toString() ?? _soleAreaId();
    String? routeId = (session?['route'] as Map?)?['id']?.toString();
    int? maxSelect = join && session != null
        ? _sessionFreeSeats(session)
        : capacityOfVehicle(vehicleId);
    final selectedStudentIds = <String>{
      for (final s in existingStudents)
        if ((s['id'] ?? '').toString().isNotEmpty) s['id'].toString(),
    };

    DateTime start =
        AppDateTime.tryParseLocal(session?['startAt']?.toString()) ??
        DateTime.now().add(const Duration(hours: 1));
    start = DateTime(
      start.year,
      start.month,
      start.day,
      start.hour,
      start.minute,
    );
    DateTime end =
        AppDateTime.tryParseLocal(session?['endAt']?.toString()) ??
        start.add(const Duration(hours: 1));

    Set<String> bookedAt(DateTime slotStart, DateTime slotEnd) {
      final sessionId = session?['id']?.toString();
      final booked = <String>{};
      for (final other in _sessions) {
        if (sessionId != null && other['id']?.toString() == sessionId) continue;
        if (other['status']?.toString() == 'CANCELLED') continue;
        final oStart =
            AppDateTime.tryParseLocal(other['startAt']?.toString());
        final oEnd = AppDateTime.tryParseLocal(other['endAt']?.toString());
        if (oStart == null || oEnd == null) continue;
        if (!(oStart.isBefore(slotEnd) && oEnd.isAfter(slotStart))) continue;
        for (final st in AdminOrg.asList(other['students'])) {
          if (st is! Map) continue;
          final id = st['id']?.toString();
          if (id != null && id.isNotEmpty) booked.add(id);
        }
      }
      return booked;
    }

    if (selectedStudentIds.isEmpty) {
      final booked = bookedAt(start, end)..addAll(joinOccupiedIds);
      for (final s in _students) {
        final id = s['id']?.toString();
        if (id != null && !booked.contains(id)) {
          selectedStudentIds.add(id);
          break;
        }
      }
    }

    Map<String, dynamic>? vehicleOf(String? id) {
      for (final v in _vehicles) {
        if (v['id']?.toString() == id) return v;
      }
      return null;
    }

    void applyVehicle(String? id, void Function(void Function()) setLocal) {
      vehicleId = id;
      if (!join) {
        maxSelect = capacityOfVehicle(id);
      }
      final v = vehicleOf(id);
      final assigned =
          (v?['assignedInstructor'] as Map?)?['id']?.toString() ??
          v?['assignedInstructorId']?.toString();
      if (assigned != null && assigned.isNotEmpty) {
        instructorId = assigned;
      }
      final defaultRoute =
          v?['defaultRouteId']?.toString() ??
          (v?['defaultRoute'] as Map?)?['id']?.toString();
      if (defaultRoute != null && defaultRoute.isNotEmpty) {
        routeId = defaultRoute;
      }
      setLocal(() {});
    }

    if (instructorId == null || instructorId!.isEmpty) {
      applyVehicle(vehicleId, (_) {});
      instructorId ??= _instructors.first['id']?.toString();
    }
    if (!_instructors.any((i) => i['id']?.toString() == instructorId)) {
      instructorId = _instructors.first['id']?.toString();
    }
    if (!_vehicles.any((v) => v['id']?.toString() == vehicleId)) {
      vehicleId = _vehicles.first['id']?.toString();
    }

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            final bottom = MediaQuery.of(ctx).viewInsets.bottom;
            final areaRoutes = _routes.where((r) {
              if (areaId == null) return true;
              final linked = r['practiceAreaId']?.toString();
              return linked == null || linked.isEmpty || linked == areaId;
            }).toList();
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      join
                          ? l10n.mechanicPracticalJoinTitle
                          : session == null
                              ? l10n.mechanicPracticalAdd
                              : l10n.mechanicPracticalEdit,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    if (join && session != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        [
                          l10n.mechanicPracticalOccupancy(
                            '${session['occupancy'] ?? joinOccupiedIds.length}',
                            '${session['capacity'] ?? '—'}',
                          ),
                          l10n.mechanicPracticalFreeSeats(
                            '${_sessionFreeSeats(session)}',
                          ),
                        ].join(' · '),
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textMuted,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        l10n.mechanicPracticalJoinHint,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    _TimeRangeEditor(
                      start: start,
                      end: end,
                      dateLabel: l10n.mechanicPracticalDate,
                      startLabel: l10n.mechanicPracticalStart,
                      endLabel: l10n.mechanicPracticalEnd,
                      durationLabel: () {
                        final mins = end.difference(start).inMinutes;
                        if (mins < 60) {
                          return l10n.mechanicPracticalDurationMin('$mins');
                        }
                        final hours = mins / 60;
                        final label = hours == hours.roundToDouble()
                            ? '${hours.toInt()}'
                            : hours.toStringAsFixed(1);
                        return l10n.mechanicPracticalDuration(label);
                      }(),
                      onPickDate: slotLocked
                          ? () {}
                          : () async {
                        final date = await showDatePicker(
                          context: ctx,
                          initialDate: start,
                          firstDate: DateTime.now().subtract(
                            const Duration(days: 1),
                          ),
                          lastDate: DateTime.now().add(
                            const Duration(days: 90),
                          ),
                        );
                        if (date == null) return;
                        setLocal(() {
                          final prevDur = end.difference(start);
                          start = DateTime(
                            date.year,
                            date.month,
                            date.day,
                            start.hour,
                            start.minute,
                          );
                          end = start.add(
                            prevDur.isNegative || prevDur.inMinutes < 15
                                ? const Duration(hours: 1)
                                : prevDur,
                          );
                        });
                      },
                      onPickStart: slotLocked
                          ? () {}
                          : () async {
                        final time = await showTimePicker(
                          context: ctx,
                          initialTime: TimeOfDay.fromDateTime(start),
                        );
                        if (time == null) return;
                        setLocal(() {
                          final prevDur = end.difference(start);
                          start = DateTime(
                            start.year,
                            start.month,
                            start.day,
                            time.hour,
                            time.minute,
                          );
                          final nextEnd = start.add(
                            prevDur.isNegative || prevDur.inMinutes < 15
                                ? const Duration(hours: 1)
                                : prevDur,
                          );
                          end = nextEnd;
                        });
                      },
                      onPickEnd: slotLocked
                          ? () {}
                          : () async {
                        final time = await showTimePicker(
                          context: ctx,
                          initialTime: TimeOfDay.fromDateTime(end),
                        );
                        if (time == null) return;
                        setLocal(() {
                          var next = DateTime(
                            start.year,
                            start.month,
                            start.day,
                            time.hour,
                            time.minute,
                          );
                          if (!next.isAfter(start)) {
                            next = start.add(const Duration(hours: 1));
                          }
                          end = next;
                        });
                      },
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      key: ValueKey('vehicle-$vehicleId'),
                      initialValue: vehicleId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicVehicle,
                      ),
                      items: [
                        for (final v in _vehicles)
                          DropdownMenuItem(
                            value: v['id']?.toString(),
                            child: Text(
                              [v['plateNumber'], v['brand'], v['model']]
                                  .where((e) => (e ?? '').toString().isNotEmpty)
                                  .join(' '),
                            ),
                          ),
                      ],
                      onChanged: slotLocked
                          ? null
                          : (v) => applyVehicle(v, setLocal),
                    ),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      key: ValueKey('instructor-$instructorId'),
                      initialValue: instructorId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicAssignInstructor,
                      ),
                      items: [
                        for (final i in _instructors)
                          DropdownMenuItem(
                            value: i['id']?.toString(),
                            child: Text(_person(i)),
                          ),
                      ],
                      onChanged: slotLocked
                          ? null
                          : (v) {
                        instructorId = v;
                        areaId ??= _soleAreaId();
                        final assignedVehicle = _vehicleIdForInstructor(v);
                        if (assignedVehicle != null) {
                          applyVehicle(assignedVehicle, setLocal);
                          instructorId = v;
                        } else {
                          setLocal(() {});
                        }
                      },
                    ),
                    if (_areas.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        key: ValueKey('area-$areaId'),
                        initialValue: areaId,
                        decoration: InputDecoration(
                          labelText: l10n.mechanicPracticalArea,
                        ),
                        items: [
                          for (final a in _areas)
                            DropdownMenuItem(
                              value: a['id']?.toString(),
                              child: Text(a['name']?.toString() ?? '—'),
                            ),
                        ],
                        onChanged: (v) => setLocal(() {
                          areaId = v;
                          for (final r in areaRoutes) {
                            if (r['practiceAreaId']?.toString() == v) {
                              routeId = r['id']?.toString();
                              break;
                            }
                          }
                        }),
                      ),
                    ],
                    if (areaRoutes.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        key: ValueKey('route-$routeId-$areaId'),
                        initialValue:
                            routeId != null &&
                                areaRoutes.any(
                                  (r) => r['id']?.toString() == routeId,
                                )
                            ? routeId
                            : areaRoutes.first['id']?.toString(),
                        decoration: InputDecoration(
                          labelText: l10n.mechanicAssignRoute,
                        ),
                        items: [
                          for (final r in areaRoutes)
                            DropdownMenuItem(
                              value: r['id']?.toString(),
                              child: Text(r['name']?.toString() ?? '—'),
                            ),
                        ],
                        onChanged: (v) => setLocal(() => routeId = v),
                      ),
                    ],
                    const SizedBox(height: 12),
                    Text(
                      maxSelect != null
                          ? '${l10n.mechanicAssignedStudents} · ${l10n.mechanicPracticalFreeSeats('$maxSelect')}'
                          : l10n.mechanicAssignedStudents,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 6),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 220),
                      child: SingleChildScrollView(
                        child: Builder(
                          builder: (_) {
                            final sessionId = session?['id']?.toString();
                            final booked = <String>{...joinOccupiedIds};
                            for (final other in _sessions) {
                              if (sessionId != null &&
                                  other['id']?.toString() == sessionId) {
                                continue;
                              }
                              if (other['status']?.toString() == 'CANCELLED') {
                                continue;
                              }
                              final oStart = AppDateTime.tryParseLocal(
                                other['startAt']?.toString(),
                              );
                              final oEnd = AppDateTime.tryParseLocal(
                                other['endAt']?.toString(),
                              );
                              if (oStart == null || oEnd == null) continue;
                              if (!(oStart.isBefore(end) && oEnd.isAfter(start))) {
                                continue;
                              }
                              for (final st in AdminOrg.asList(other['students'])) {
                                if (st is! Map) continue;
                                final id = st['id']?.toString();
                                if (id != null && id.isNotEmpty) booked.add(id);
                              }
                            }
                            final visible = _students.where((s) {
                              final id = s['id']?.toString();
                              if (id == null) return false;
                              if (joinOccupiedIds.contains(id)) return false;
                              return selectedStudentIds.contains(id) ||
                                  !booked.contains(id);
                            }).toList();
                            if (visible.isEmpty) {
                              return Text(
                                l10n.adminStudentsAllBooked,
                                style: TextStyle(color: AppColors.textMuted),
                              );
                            }
                            return Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                for (final s in visible)
                                  FilterChip(
                                    selected: selectedStudentIds.contains(
                                      s['id']?.toString(),
                                    ),
                                    label: Text(_person(s)),
                                    onSelected: (on) {
                                      final id = s['id']?.toString();
                                      if (id == null) return;
                                      setLocal(() {
                                        if (on) {
                                          final limit = maxSelect;
                                          if (limit != null &&
                                              selectedStudentIds.length >=
                                                  limit) {
                                            return;
                                          }
                                          selectedStudentIds.add(id);
                                        } else if (join ||
                                            selectedStudentIds.length > 1) {
                                          selectedStudentIds.remove(id);
                                        }
                                      });
                                    },
                                  ),
                              ],
                            );
                          },
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: Text(
                        join ? l10n.mechanicPracticalJoin : l10n.save,
                      ),
                    ),
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: Text(l10n.cancel),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
    if (saved != true ||
        vehicleId == null ||
        instructorId == null ||
        selectedStudentIds.isEmpty) {
      return;
    }
    if (!end.isAfter(start)) {
      end = start.add(const Duration(hours: 1));
    }
    if (_areas.isNotEmpty && (areaId == null || areaId!.isEmpty)) {
      _snack(l10n.mechanicPracticalNeedArea, error: true);
      return;
    }
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    setState(() => _busy = true);
    final payload = <String, dynamic>{
      'instructorId': instructorId,
      'vehicleId': vehicleId,
      'startAt': start.toUtc().toIso8601String(),
      'endAt': end.toUtc().toIso8601String(),
      'studentIds': selectedStudentIds.toList(),
      'practiceAreaId': ?areaId,
      'routeId': ?routeId,
    };
    final ids = (!join && session != null) ? _bookingIds(session) : const <String>[];
    final res = (join || session == null)
        ? await AdminOrg.postJson(
            '/organizations/$orgId/bookings/session',
            payload,
          )
        : await AdminOrg.patchJson('/organizations/$orgId/bookings/session', {
            ...payload,
            'bookingIds': ids,
          });
    if (!mounted) return;
    setState(() => _busy = false);
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicSaved);
    await _load();
  }

  Widget _sessionCard(AppLocalizations l10n, Map<String, dynamic> s) {
    final vehicle = s['vehicle'] as Map?;
    final instructor = s['instructor'] as Map?;
    final students = AdminOrg.asList(
      s['students'],
    ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final plate = vehicle?['plateNumber']?.toString() ?? '—';
    final free = _sessionFreeSeats(s);
    final occ = s['occupancy'] ?? students.length;
    final cap = s['capacity'] ?? '—';
    final start = AppDateTime.tryParseLocal(s['startAt']?.toString());
    final live =
        start != null &&
        start.isBefore(DateTime.now().add(const Duration(minutes: 10))) &&
        (AppDateTime.tryParseLocal(s['endAt']?.toString()) ?? start).isAfter(
          DateTime.now().subtract(const Duration(minutes: 5)),
        );

    return PremiumCard(
      padding: const EdgeInsets.all(14),
      onTap: _busy ? null : () => _openForm(session: s),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      plate,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                        color: AppColors.text,
                      ),
                    ),
                    Text(
                      _when(s),
                      style: TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              if (live)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    l10n.mechanicPracticalLive,
                    style: TextStyle(
                      color: AppColors.accent,
                      fontWeight: FontWeight.w700,
                      fontSize: 11.5,
                    ),
                  ),
                ),
              SoftDeleteIconButton(
                tooltip: l10n.deleteAction,
                onPressed: _busy ? null : () => _delete(s),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            [
              '${l10n.mechanicAssignInstructor}: ${_person(instructor)}',
              l10n.mechanicPracticalOccupancy('$occ', '$cap'),
              if (free > 0) l10n.mechanicPracticalFreeSeats('$free'),
              if ((s['practiceArea'] as Map?)?['name'] != null)
                (s['practiceArea'] as Map)['name'],
            ].join(' · '),
            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
          ),
          if (students.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              students.map(_person).join(', '),
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.text,
              ),
            ),
          ],
          if (free > 0) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: _busy
                    ? null
                    : () => _openForm(session: s, join: true),
                icon: const Icon(Icons.person_add_alt_1_rounded, size: 18),
                label: Text(l10n.mechanicPracticalJoin),
              ),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = _loading
        ? LoadingView(message: l10n.loading)
        : Column(
            children: [
              if (_error != null) AdminErrorBanner(message: _error!),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.mechanicPracticalSubtitle,
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: _busy ? null : _load,
                      icon: const Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: _sessions.isEmpty
                    ? AdminEmpty(
                        message: l10n.mechanicPracticalEmpty,
                        onRetry: _load,
                      )
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: EdgeInsets.fromLTRB(
                            16,
                            8,
                            16,
                            widget.embedded
                                ? widget.contentPadding.bottom + 88
                                : 88,
                          ),
                          itemCount: _sessions.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, i) =>
                              _sessionCard(l10n, _sessions[i]),
                        ),
                      ),
              ),
            ],
          );

    final fab = FloatingActionButton(
      onPressed: _busy ? null : () => _openForm(),
      child: const Icon(Icons.add_rounded),
    );

    if (widget.embedded) {
      return Stack(
        children: [
          Padding(padding: widget.contentPadding, child: body),
          Positioned(right: 16, bottom: 16, child: fab),
        ],
      );
    }

    return AdminPageScaffold(
      title: l10n.mechanicPracticalTitle,
      subtitle: l10n.mechanicPracticalSubtitle,
      floatingActionButton: fab,
      body: body,
    );
  }
}

class _TimeRangeEditor extends StatelessWidget {
  final DateTime start;
  final DateTime end;
  final String dateLabel;
  final String startLabel;
  final String endLabel;
  final String durationLabel;
  final VoidCallback onPickDate;
  final VoidCallback onPickStart;
  final VoidCallback onPickEnd;

  const _TimeRangeEditor({
    required this.start,
    required this.end,
    required this.dateLabel,
    required this.startLabel,
    required this.endLabel,
    required this.durationLabel,
    required this.onPickDate,
    required this.onPickStart,
    required this.onPickEnd,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
      decoration: BoxDecoration(
        color: AppColors.primarySoft.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _TimeField(
            label: dateLabel,
            value: AppDateTime.date(start),
            icon: Icons.calendar_month_rounded,
            onTap: onPickDate,
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _TimeField(
                  label: startLabel,
                  value: AppDateTime.time(start),
                  icon: Icons.play_arrow_rounded,
                  onTap: onPickStart,
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Icon(
                  Icons.arrow_forward_rounded,
                  size: 18,
                  color: AppColors.textMuted,
                ),
              ),
              Expanded(
                child: _TimeField(
                  label: endLabel,
                  value: AppDateTime.time(end),
                  icon: Icons.stop_rounded,
                  onTap: onPickEnd,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerLeft,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: AppColors.border),
              ),
              child: Text(
                durationLabel,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.primaryDark,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TimeField extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final VoidCallback onTap;

  const _TimeField({
    required this.label,
    required this.value,
    required this.icon,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: label,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: AppColors.border),
            ),
            contentPadding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
            suffixIcon: Icon(icon, color: AppColors.primary),
          ),
          child: Text(
            value,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppColors.text,
            ),
          ),
        ),
      ),
    );
  }
}
