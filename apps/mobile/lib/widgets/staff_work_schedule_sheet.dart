import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

import '../l10n/l10n.dart';
import '../constants/map_region.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import 'location_picker_map.dart';

const _weekDayOrder = <int>[1, 2, 3, 4, 5, 6, 0];

class _DayRow {
  final int dayOfWeek;
  final String label;
  bool enabled;
  TimeOfDay start;
  TimeOfDay end;
  String? scheduleId;

  _DayRow({
    required this.dayOfWeek,
    required this.label,
    required this.enabled,
    required this.start,
    required this.end,
    this.scheduleId,
  });
}

Future<void> showStaffWorkScheduleSheet({
  required BuildContext context,
  required String orgId,
  required String staffId,
  required String staffName,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _StaffWorkScheduleSheet(
      orgId: orgId,
      staffId: staffId,
      staffName: staffName,
    ),
  );
}

class _StaffWorkScheduleSheet extends StatefulWidget {
  final String orgId;
  final String staffId;
  final String staffName;

  const _StaffWorkScheduleSheet({
    required this.orgId,
    required this.staffId,
    required this.staffName,
  });

  @override
  State<_StaffWorkScheduleSheet> createState() =>
      _StaffWorkScheduleSheetState();
}

class _StaffWorkScheduleSheetState extends State<_StaffWorkScheduleSheet> {
  late List<_DayRow> _days;
  late final TextEditingController _nameCtrl;
  late final TextEditingController _radiusCtrl;
  double _lat = MapRegion.center.latitude;
  double _lng = MapRegion.center.longitude;
  bool _loading = true;
  String? _saving;
  String? _error;
  bool _showLocationName = false;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController();
    _radiusCtrl = TextEditingController(text: '50');
    _days = _weekDayOrder
        .map(
          (dow) => _DayRow(
            dayOfWeek: dow,
            label: '',
            enabled: dow >= 1 && dow <= 5,
            start: const TimeOfDay(hour: 9, minute: 0),
            end: const TimeOfDay(hour: 18, minute: 0),
          ),
        )
        .toList();
    _load();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _radiusCtrl.dispose();
    super.dispose();
  }

  TimeOfDay _parseTime(String value) {
    final parts = value.split(':');
    final h = int.tryParse(parts.isNotEmpty ? parts[0] : '') ?? 9;
    final m = int.tryParse(parts.length > 1 ? parts[1] : '') ?? 0;
    return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
  }

  String _fmt(TimeOfDay t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  int get _radiusMeters => int.tryParse(_radiusCtrl.text.trim()) ?? 50;

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final results = await Future.wait([
      AdminOrg.getJson(
        '/organizations/${widget.orgId}/staff-work-schedules?userId=${widget.staffId}',
      ),
      AdminOrg.getJson(
        '/organizations/${widget.orgId}/staff-work-schedules/office-location',
      ),
      AdminOrg.getJson('/organizations/${widget.orgId}/branches'),
    ]);
    if (!mounted) return;
    if (!results[0].ok) {
      setState(() {
        _loading = false;
        _error = results[0].error;
      });
      return;
    }

    final rows = AdminOrg.asList(results[0].data)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final byDay = {
      for (final r in rows) (r['dayOfWeek'] as num).toInt(): r,
    };
    final branches = AdminOrg.asList(results[2].data);
    final showName = branches.length > 1;
    final l10n = context.l10n;
    final defaultLocation = l10n.workScheduleDefaultLocation;
    final soleName = branches.length == 1
        ? (branches.first as Map)['name']?.toString() ?? defaultLocation
        : defaultLocation;

    final office = results[1].ok && results[1].data is Map
        ? Map<String, dynamic>.from(results[1].data as Map)
        : null;

    setState(() {
      _showLocationName = showName;
      _days = _weekDayOrder.map((dow) {
        final row = byDay[dow];
        final label = l10n.dayShort(dow);
        if (row == null) {
          return _DayRow(
            dayOfWeek: dow,
            label: label,
            enabled: false,
            start: const TimeOfDay(hour: 9, minute: 0),
            end: const TimeOfDay(hour: 18, minute: 0),
          );
        }
        return _DayRow(
          dayOfWeek: dow,
          label: label,
          enabled: true,
          start: _parseTime(row['startTime']?.toString() ?? '09:00'),
          end: _parseTime(row['endTime']?.toString() ?? '18:00'),
          scheduleId: row['id']?.toString(),
        );
      }).toList();

      if (rows.isNotEmpty) {
        final first = rows.first;
        _nameCtrl.text = first['locationName']?.toString() ?? soleName;
        _lat = (first['locationLat'] as num?)?.toDouble() ?? _lat;
        _lng = (first['locationLng'] as num?)?.toDouble() ?? _lng;
        _radiusCtrl.text = '${(first['radiusMeters'] as num?)?.toInt() ?? 50}';
      } else if (office != null) {
        _nameCtrl.text = office['locationName']?.toString() ?? soleName;
        _lat = (office['locationLat'] as num?)?.toDouble() ?? _lat;
        _lng = (office['locationLng'] as num?)?.toDouble() ?? _lng;
        _radiusCtrl.text = '${(office['radiusMeters'] as num?)?.toInt() ?? 50}';
      } else {
        _nameCtrl.text = soleName;
      }
      _loading = false;
    });
  }

  String _resolvedName(AppLocalizations l10n) {
    final t = _nameCtrl.text.trim();
    return t.isEmpty ? l10n.workScheduleDefaultLocation : t;
  }

  Future<void> _pickTime(int index, {required bool start}) async {
    final day = _days[index];
    final initial = start ? day.start : day.end;
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null || !mounted) return;
    setState(() {
      if (start) {
        day.start = picked;
      } else {
        day.end = picked;
      }
    });
  }

  Future<void> _save(String scope) async {
    final l10n = context.l10n;
    final locationName = _resolvedName(l10n);
    setState(() {
      _saving = scope;
      _error = null;
    });
    try {
      for (final day in _days) {
        if (day.enabled) {
          final body = {
            'userId': widget.staffId,
            'dayOfWeek': day.dayOfWeek,
            'startTime': _fmt(day.start),
            'endTime': _fmt(day.end),
            'locationName': locationName,
            'locationLat': _lat,
            'locationLng': _lng,
            'radiusMeters': _radiusMeters,
          };
          if (day.scheduleId != null) {
            final res = await AdminOrg.patchJson(
              '/organizations/${widget.orgId}/staff-work-schedules/${day.scheduleId}',
              {
                'dayOfWeek': day.dayOfWeek,
                'startTime': _fmt(day.start),
                'endTime': _fmt(day.end),
                'locationName': locationName,
                'locationLat': _lat,
                'locationLng': _lng,
                'radiusMeters': _radiusMeters,
              },
            );
            if (!res.ok) throw Exception(res.error ?? l10n.adminGenericError);
          } else {
            final res = await AdminOrg.postJson(
              '/organizations/${widget.orgId}/staff-work-schedules',
              body,
            );
            if (!res.ok) throw Exception(res.error ?? l10n.adminGenericError);
          }
        } else if (day.scheduleId != null) {
          final res = await AdminOrg.deleteJson(
            '/organizations/${widget.orgId}/staff-work-schedules/${day.scheduleId}',
          );
          if (!res.ok) throw Exception(res.error ?? l10n.adminGenericError);
        }
      }

      if (scope == 'all') {
        final res = await AdminOrg.postJson(
          '/organizations/${widget.orgId}/staff-work-schedules/apply-office-location',
          {
            'locationName': locationName,
            'locationLat': _lat,
            'locationLng': _lng,
            'radiusMeters': _radiusMeters,
          },
        );
        if (!res.ok) throw Exception(res.error ?? l10n.adminGenericError);
      }

      if (!mounted) return;
      Navigator.pop(context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _saving = null;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: Container(
        margin: const EdgeInsets.all(12),
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.92,
        ),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.workSchedule,
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          widget.staffName,
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(
                  _error!,
                  style: TextStyle(color: AppColors.danger, fontSize: 13),
                ),
              ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                      children: [
                        Text(
                          l10n.workScheduleSection,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textMuted,
                          ),
                        ),
                        const SizedBox(height: 8),
                        for (var i = 0; i < _days.length; i++)
                          _DayTile(
                            day: _days[i],
                            onToggle: (v) =>
                                setState(() => _days[i].enabled = v),
                            onStart: () => _pickTime(i, start: true),
                            onEnd: () => _pickTime(i, start: false),
                          ),
                        const SizedBox(height: 16),
                        Text(
                          l10n.workScheduleLocationSection,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textMuted,
                          ),
                        ),
                        const SizedBox(height: 8),
                        if (_showLocationName) ...[
                          TextField(
                            controller: _nameCtrl,
                            decoration: InputDecoration(
                              labelText: l10n.workScheduleLocationName,
                            ),
                          ),
                          const SizedBox(height: 8),
                        ],
                        TextField(
                          controller: _radiusCtrl,
                          decoration: InputDecoration(
                            labelText: l10n.workScheduleRadius,
                          ),
                          keyboardType: TextInputType.number,
                          onChanged: (_) => setState(() {}),
                        ),
                        const SizedBox(height: 10),
                        LocationPickerMap(
                          lat: _lat,
                          lng: _lng,
                          radiusMeters: _radiusMeters.toDouble(),
                          height: 320,
                          onChanged: (LatLng p) {
                            setState(() {
                              _lat = p.latitude;
                              _lng = p.longitude;
                            });
                          },
                        ),
                      ],
                    ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _saving != null
                          ? null
                          : () => Navigator.pop(context),
                      child: Text(l10n.cancel),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _saving != null || _loading
                          ? null
                          : () => _save('self'),
                      child: Text(_saving == 'self' ? '...' : l10n.workScheduleSaveSelf),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: _saving != null || _loading
                          ? null
                          : () => _save('all'),
                      child: Text(_saving == 'all' ? '...' : l10n.save),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DayTile extends StatelessWidget {
  final _DayRow day;
  final ValueChanged<bool> onToggle;
  final VoidCallback onStart;
  final VoidCallback onEnd;

  const _DayTile({
    required this.day,
    required this.onToggle,
    required this.onStart,
    required this.onEnd,
  });

  String _fmt(TimeOfDay t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          Checkbox(value: day.enabled, onChanged: (v) => onToggle(v ?? false)),
          SizedBox(
            width: 44,
            child: Text(
              day.label,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
          Expanded(
            child: TextButton(
              onPressed: day.enabled ? onStart : null,
              child: Text(_fmt(day.start)),
            ),
          ),
          const Text('–'),
          Expanded(
            child: TextButton(
              onPressed: day.enabled ? onEnd : null,
              child: Text(_fmt(day.end)),
            ),
          ),
        ],
      ),
    );
  }
}
