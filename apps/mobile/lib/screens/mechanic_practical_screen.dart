import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/soft_action_icons.dart';
import 'admin/admin_widgets.dart';
import '../utils/format_text.dart';
import '../utils/group_utils.dart';

class MechanicPracticalScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;

  /// «+ Amaliy dars» dan ochilganda forma darhol ochiladi (ikkinchi «+» shart emas).
  final bool openFormOnStart;

  const MechanicPracticalScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
    this.openFormOnStart = false,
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
  List<Map<String, dynamic>> _groups = [];
  List<Map<String, dynamic>> _areas = [];
  List<Map<String, dynamic>> _routes = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load().then((_) {
      if (mounted && widget.openFormOnStart && _error == null) _openForm();
    });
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
      AdminOrg.getJson('/organizations/$orgId/students?limit=500$amp'),
      AdminOrg.getJson('/organizations/$orgId/telematics/practice-areas$bq'),
      AdminOrg.getJson('/organizations/$orgId/telematics/routes'),
      // Web kabi: avval guruh tanlanadi (oddiy + qayta tayyorlash, faol)
      AdminOrg.getJson(
        '/organizations/$orgId/groups${bq.isEmpty ? '?' : '$bq&'}status=active',
      ),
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
      // O‘qishi tugagan guruh va uning o‘quvchilari darsga qo‘yilmaydi
      final allGroups = AdminOrg.asList(results[6].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      final finishedIds = {
        for (final g in allGroups)
          if (isGroupFinished(g)) g['id']?.toString(),
      };
      _groups = allGroups.where((g) => !isGroupFinished(g)).toList();
      _students = _students
          .where((s) => !finishedIds.contains(_groupIdOf(s)))
          .toList();
      _routes = AdminOrg.asList(results[5].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .where((r) => r['isActive'] != false)
          .toList();
      _loading = false;
    });
  }

  String? _groupIdOf(Map<String, dynamic> s) =>
      s['groupId']?.toString() ?? (s['group'] as Map?)?['id']?.toString();

  String _groupLabel(Map<String, dynamic> g) => g['name']?.toString() ?? '—';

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
    if (orgId == null || !mounted || _busy) return;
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

  /// Sozlamalardagi vaqt chegarasi o‘tgan bo‘lsa — bildirishnoma ko‘rsatadi, true qaytaradi.
  /// Tarmoq xatosida forma ochiladi (server baribir tekshiradi).
  Future<bool> _practicalCreateClosedNotice() async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return false;
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/bookings/practical/create-window',
    );
    final data = res.data;
    if (!res.ok || data is! Map || data['closed'] != true) return false;
    final deadline = (data['deadline'] ?? '').toString();
    if (deadline.isEmpty) return false;
    if (!mounted) return true;
    final l10n = context.l10n;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.practicalCreateClosedTitle),
        content: Text(l10n.practicalCreateClosed(deadline)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(l10n.ok),
          ),
        ],
      ),
    );
    return true;
  }

  Future<void> _openForm({
    Map<String, dynamic>? session,
    bool join = false,
  }) async {
    // Yangi amaliy dars qo‘shish (tahrirlash / qo‘shilish emas) — vaqt chegarasi
    if (session == null && !join && await _practicalCreateClosedNotice()) {
      return;
    }
    if (!mounted) return;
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

    // Guruhlar: tahrirda — mavjud o‘quvchilar guruhlari, yangida — birinchi guruh
    final selectedGroupIds = <String>{
      for (final s in existingStudents)
        if (_groupIdOf(s) != null) _groupIdOf(s)!,
    };
    if (selectedGroupIds.isEmpty && _groups.isNotEmpty) {
      final first = _groups.first['id']?.toString();
      if (first != null) selectedGroupIds.add(first);
    }

    if (selectedStudentIds.isEmpty) {
      final booked = bookedAt(start, end)..addAll(joinOccupiedIds);
      for (final s in _students) {
        if (!selectedGroupIds.contains(_groupIdOf(s))) continue;
        final id = s['id']?.toString();
        if (id != null && !booked.contains(id)) {
          selectedStudentIds.add(id);
          break;
        }
      }
    }

    // ── Vaqt bo‘yicha bandlik (web bilan bir xil: GET /bookings/availability) ──
    final availOrgId = await AdminOrg.orgId();
    if (!mounted) return;
    final excludeBookingIds =
        (!join && session != null) ? _bookingIds(session) : const <String>[];
    Map<String, dynamic>? avail;
    var availLoading = false;
    var availReq = 0;
    var availStarted = false;
    String? formError;

    Map? instAvail(String? id) {
      final m = avail?['instructors'];
      return (m is Map && id != null) ? m[id] as Map? : null;
    }

    Map? vehAvail(String? id) {
      final m = avail?['vehicles'];
      return (m is Map && id != null) ? m[id] as Map? : null;
    }

    /// Instruktor shu vaqtda bo‘shmi (yoki faqat shu mashinadagi sessiyada).
    bool instructorOk(String? id, String? forVehicleId) {
      if (slotLocked) return true;
      final a = instAvail(id);
      if (a == null || a['freeForPractical'] == true) return true;
      final only = a['practicalOnlyVehicleId']?.toString();
      return only != null && (forVehicleId == null || forVehicleId == only);
    }

    bool vehicleOk(String? id, String? forInstructorId) {
      if (slotLocked) return true;
      final v = vehAvail(id);
      if (v != null && v['freeForPractical'] != true) return false;
      final a = instAvail(forInstructorId);
      final only = a?['practicalOnlyVehicleId']?.toString();
      if (a != null && a['freeForPractical'] != true && only != null) {
        return only == id;
      }
      return true;
    }

    Future<void> loadAvail(
      BuildContext ctx,
      void Function(void Function()) setLocal,
    ) async {
      if (slotLocked || availOrgId == null || !end.isAfter(start)) return;
      final req = ++availReq;
      setLocal(() => availLoading = true);
      final q = StringBuffer()
        ..write('startAt=${Uri.encodeComponent(start.toUtc().toIso8601String())}')
        ..write('&endAt=${Uri.encodeComponent(end.toUtc().toIso8601String())}');
      if (excludeBookingIds.isNotEmpty) {
        q.write('&excludeBookingIds=${Uri.encodeComponent(excludeBookingIds.join(','))}');
      }
      final res = await AdminOrg.getJson(
        '/organizations/$availOrgId/bookings/availability?$q',
      );
      if (req != availReq || !ctx.mounted) return;
      setLocal(() {
        availLoading = false;
        avail = res.ok && res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null;
        // Vaqt o‘zgarib, tanlangan instruktor/mashina band bo‘lib qolsa — bo‘shatamiz
        if (instructorId != null && !instructorOk(instructorId, null)) {
          instructorId = null;
        }
        if (vehicleId != null && !vehicleOk(vehicleId, instructorId)) {
          vehicleId = null;
          if (!join) maxSelect = null;
        }
      });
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
      if (assigned != null && assigned.isNotEmpty && instructorOk(assigned, id)) {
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
      useSafeArea: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            final bottom = MediaQuery.of(ctx).viewInsets.bottom;
            if (!availStarted) {
              availStarted = true;
              WidgetsBinding.instance.addPostFrameCallback(
                (_) => loadAvail(ctx, setLocal),
              );
            }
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
                        if (ctx.mounted) await loadAvail(ctx, setLocal);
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
                        if (ctx.mounted) await loadAvail(ctx, setLocal);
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
                        if (ctx.mounted) await loadAvail(ctx, setLocal);
                      },
                    ),
                    if (!slotLocked) ...[
                      const SizedBox(height: 8),
                      Text(
                        availLoading
                            ? l10n.practicalCheckingAvail
                            : l10n.practicalTimeFirstHint,
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                      if (availLoading) ...[
                        const SizedBox(height: 6),
                        const LinearProgressIndicator(minHeight: 2),
                      ],
                    ],
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      key: ValueKey('vehicle-$vehicleId'),
                      initialValue: vehicleId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicVehicle,
                      ),
                      hint: Text(l10n.practicalSelect),
                      items: [
                        for (final v in _vehicles)
                          () {
                            final ok = vehicleOk(v['id']?.toString(), instructorId);
                            final label = [formatPlate(v['plateNumber']), v['brand'], v['model']]
                                .where((e) => (e ?? '').toString().isNotEmpty)
                                .join(' ');
                            return DropdownMenuItem(
                              value: v['id']?.toString(),
                              enabled: ok,
                              child: Text(
                                ok ? label : '$label · ${l10n.practicalBusy}',
                                style: ok ? null : TextStyle(color: AppColors.textLight),
                              ),
                            );
                          }(),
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
                      hint: Text(l10n.practicalSelect),
                      items: [
                        for (final i in _instructors)
                          () {
                            final ok = instructorOk(i['id']?.toString(), null);
                            return DropdownMenuItem(
                              value: i['id']?.toString(),
                              enabled: ok,
                              child: Text(
                                ok ? _person(i) : '${_person(i)} · ${l10n.practicalBusy}',
                                style: ok ? null : TextStyle(color: AppColors.textLight),
                              ),
                            );
                          }(),
                      ],
                      onChanged: slotLocked
                          ? null
                          : (v) {
                        instructorId = v;
                        areaId ??= _soleAreaId();
                        final assignedVehicle = _vehicleIdForInstructor(v);
                        if (assignedVehicle != null && vehicleOk(assignedVehicle, v)) {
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
                          routeId = null;
                          for (final r in _routes) {
                            if (r['practiceAreaId']?.toString() == v) {
                              routeId = r['id']?.toString();
                              break;
                            }
                          }
                        }),
                      ),
                    ],
                    if (_groups.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(
                        l10n.practicalGroupsLabel('${selectedGroupIds.length}'),
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: AppColors.text,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final g in _groups)
                            FilterChip(
                              selected: selectedGroupIds.contains(g['id']?.toString()),
                              label: Text(_groupLabel(g)),
                              onSelected: (on) {
                                final gid = g['id']?.toString();
                                if (gid == null) return;
                                setLocal(() {
                                  if (on) {
                                    selectedGroupIds.add(gid);
                                  } else {
                                    selectedGroupIds.remove(gid);
                                    // Olib tashlangan guruh o‘quvchilari tanlovdan chiqadi
                                    selectedStudentIds.removeWhere((id) {
                                      final st = _students.firstWhere(
                                        (x) => x['id']?.toString() == id,
                                        orElse: () => const {},
                                      );
                                      return st.isNotEmpty && _groupIdOf(st) == gid;
                                    });
                                  }
                                  formError = null;
                                });
                              },
                            ),
                        ],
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
                            if (selectedGroupIds.isEmpty) {
                              return Text(
                                l10n.practicalPickGroupFirst,
                                style: TextStyle(color: AppColors.textMuted),
                              );
                            }
                            final visible = _students.where((s) {
                              final id = s['id']?.toString();
                              if (id == null) return false;
                              if (joinOccupiedIds.contains(id)) return false;
                              if (!selectedGroupIds.contains(_groupIdOf(s)) &&
                                  !selectedStudentIds.contains(id)) {
                                return false;
                              }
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
                    if (formError != null) ...[
                      Text(
                        formError!,
                        style: TextStyle(
                          color: AppColors.danger,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                    FilledButton(
                      onPressed: availLoading
                          ? null
                          : () {
                              String? err;
                              if (vehicleId == null || instructorId == null) {
                                err = l10n.practicalPickResources;
                              } else if (selectedStudentIds.isEmpty) {
                                err = l10n.practicalNeedStudent;
                              } else if (_areas.isNotEmpty &&
                                  (areaId == null || areaId!.isEmpty)) {
                                err = l10n.mechanicPracticalNeedArea;
                              }
                              if (err != null) {
                                setLocal(() => formError = err);
                                return;
                              }
                              Navigator.pop(ctx, true);
                            },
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
    if (orgId == null || !mounted || _busy) return;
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
    final plate = formatPlate(vehicle?['plateNumber']).ifEmpty('—');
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
              // Alohida sahifada yangilash tugmasi sarlavhada; ichki (embedded) rejimda — shu qatorda
              if (widget.embedded)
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
      actions: [
        IconButton(
          onPressed: _busy ? null : _load,
          icon: const Icon(Icons.refresh_rounded),
        ),
      ],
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
