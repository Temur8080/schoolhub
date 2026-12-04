import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/soft_action_icons.dart';
import '../utils/format_text.dart';
import '../utils/dispose_later.dart';

class FleetFuelScreen extends StatefulWidget {
  final bool embedded;
  final String branchQuery;
  final EdgeInsets contentPadding;

  const FleetFuelScreen({
    super.key,
    this.embedded = true,
    this.branchQuery = '',
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<FleetFuelScreen> createState() => _FleetFuelScreenState();
}

class _FleetFuelScreenState extends State<FleetFuelScreen> {
  List<dynamic> _locations = [];
  bool _loading = true;
  String? _error;
  String? _orgId;
  bool _canManage = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final user = await ApiClient.getUser();
    _orgId = user?['organizationId'] as String?;
    _canManage = RoleAccess.canManageFuelLocations(user);
    if (_orgId == null) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    if (!mounted) return;
    setState(() => _loading = true);
    try {
      final res = await ApiClient.get(
        '/organizations/$_orgId/telematics/fuel-locations${widget.branchQuery}',
      );
      if (!mounted) return;
      if (res.statusCode == 200) {
        setState(() {
          _locations = jsonDecode(res.body) as List<dynamic>;
          _error = null;
        });
      } else {
        setState(() => _error = context.l10n.fleetLoadFailed);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showVisits(Map<String, dynamic> loc) async {
    if (_orgId == null) return;
    final locationId = loc['id'] as String?;
    if (locationId == null) return;
    final todayStr = loc['todayDate'] as String? ?? _isoDate(DateTime.now());
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return _FuelVisitsSheet(
          orgId: _orgId!,
          locationId: locationId,
          locationName: loc['name'] as String? ?? '',
          initialDate: todayStr,
        );
      },
    );
  }

  static String _isoDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-'
      '${AppDateTime.two(d.month)}-${AppDateTime.two(d.day)}';

  Future<void> _showForm([Map<String, dynamic>? existing]) async {
    if (!_canManage || _orgId == null) return;
    final l10n = context.l10n;
    final nameCtrl = TextEditingController(
      text: existing?['name'] as String? ?? '',
    );
    final addressCtrl = TextEditingController(
      text: existing?['address'] as String? ?? '',
    );
    final radiusCtrl = TextEditingController(
      text: '${existing?['radiusMeters'] ?? 100}',
    );
    var lat = (existing?['lat'] as num?)?.toDouble() ?? 41.3173;
    var lng = (existing?['lng'] as num?)?.toDouble() ?? 61.0656;
    var saving = false;

    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setSheet) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Container(
                margin: const EdgeInsets.all(16),
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        existing == null
                            ? l10n.fleetFuelNewLocation
                            : l10n.fleetFuelEditLocation,
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: nameCtrl,
                        decoration: InputDecoration(
                          labelText: l10n.fleetFuelNameRequired,
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: addressCtrl,
                        decoration: InputDecoration(
                          labelText: l10n.fleetFuelAddress,
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: radiusCtrl,
                        decoration: InputDecoration(
                          labelText: l10n.fleetFuelRadius,
                        ),
                        keyboardType: TextInputType.number,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        l10n.fleetFuelCoords(
                          lat.toStringAsFixed(5),
                          lng.toStringAsFixed(5),
                        ),
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        onPressed: () async {
                          try {
                            final pos =
                                await LocationService.getVerifiedPosition();
                            setSheet(() {
                              lat = pos.latitude;
                              lng = pos.longitude;
                            });
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(e.toString())),
                              );
                            }
                          }
                        },
                        icon: const Icon(Icons.my_location),
                        label: Text(l10n.fleetFuelCurrentLocation),
                      ),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: saving
                            ? null
                            : () async {
                                if (nameCtrl.text.trim().isEmpty) return;
                                setSheet(() => saving = true);
                                final body = {
                                  'name': nameCtrl.text.trim(),
                                  if (addressCtrl.text.trim().isNotEmpty)
                                    'address': addressCtrl.text.trim(),
                                  'lat': lat,
                                  'lng': lng,
                                  'radiusMeters':
                                      int.tryParse(radiusCtrl.text) ?? 100,
                                };
                                final path = existing == null
                                    ? '/organizations/$_orgId/telematics/fuel-locations'
                                    : '/organizations/$_orgId/telematics/fuel-locations/${existing['id']}';
                                final res = existing == null
                                    ? await ApiClient.post(path, body)
                                    : await ApiClient.patch(path, body);
                                if (!context.mounted) return;
                                if (res.statusCode == 200 ||
                                    res.statusCode == 201) {
                                  Navigator.pop(ctx);
                                  _load();
                                } else {
                                  setSheet(() => saving = false);
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        ApiClient.messageFromBody(res.body) ??
                                            l10n.fleetSaveFailed,
                                      ),
                                    ),
                                  );
                                }
                              },
                        style: FilledButton.styleFrom(
                          backgroundColor: AppColors.success,
                          foregroundColor: AppColors.onColor(AppColors.success),
                        ),
                        child: Text(
                          saving ? l10n.fleetSaving : l10n.save,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
    disposeLater([nameCtrl, addressCtrl, radiusCtrl]);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading) return LoadingView(message: l10n.fleetFuelLoading);

    return Padding(
      padding: widget.contentPadding,
      child: RefreshIndicator(
        onRefresh: _load,
        color: AppColors.success,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.all(widget.embedded ? 16 : 12),
          children: [
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(_error!, style: TextStyle(color: AppColors.danger)),
              ),
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(
                l10n.fleetFuelVisitsHint,
                style: TextStyle(fontSize: 13, color: AppColors.textMuted),
              ),
            ),
            if (_canManage)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Align(
                  alignment: Alignment.centerRight,
                  child: FloatingActionButton(
                    mini: true,
                    heroTag: 'fuel_add_location',
                    onPressed: () => _showForm(),
                    backgroundColor: AppColors.accent,
                    tooltip: l10n.fleetFuelAddLocation,
                    child: const Icon(Icons.add_rounded),
                  ),
                ),
              ),
            if (_locations.isEmpty)
              PremiumCard(
                child: Text(l10n.fleetFuelEmpty),
              )
            else
              ..._locations.map((raw) {
                final loc = raw as Map<String, dynamic>;
                final todayCount = (loc['todayVisitCount'] as num?)?.toInt() ?? 0;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: PremiumCard(
                    onTap: () => _showVisits(loc),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                loc['name'] as String? ?? '',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 16,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: todayCount > 0
                                    ? AppColors.success.withValues(alpha: 0.15)
                                    : AppColors.textMuted.withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                l10n.fleetFuelTodayVisits(todayCount),
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: todayCount > 0
                                      ? AppColors.success
                                      : AppColors.textMuted,
                                ),
                              ),
                            ),
                          ],
                        ),
                        if (loc['address'] != null)
                          Text(
                            loc['address'] as String,
                            style: TextStyle(
                              color: AppColors.textMuted,
                              fontSize: 13,
                            ),
                          ),
                        Text(
                          l10n.fleetFuelRadiusValue(loc['radiusMeters']),
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textMuted,
                          ),
                        ),
                        if (_canManage) ...[
                          const SizedBox(height: 8),
                          GestureDetector(
                            onTap: () {},
                            behavior: HitTestBehavior.opaque,
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                SoftEditIconButton(
                                  tooltip: l10n.edit,
                                  onPressed: () => _showForm(loc),
                                ),
                                SoftDeleteIconButton(
                                  tooltip: l10n.fleetDelete,
                                  onPressed: () async {
                                    final id = loc['id'] as String;
                                    final name = loc['name'] as String? ??
                                        l10n.fleetFuelPlace;
                                    final confirmed = await showDialog<bool>(
                                      context: context,
                                      builder: (ctx) => AlertDialog(
                                        title: Text(l10n.fleetDelete),
                                        content: Text(
                                          l10n.fleetFuelDeleteConfirm(name),
                                        ),
                                        actions: [
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, false),
                                            child: Text(l10n.cancel),
                                          ),
                                          FilledButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, true),
                                            style: FilledButton.styleFrom(
                                              backgroundColor: AppColors.danger,
                                              foregroundColor: AppColors.onColor(
                                                AppColors.danger,
                                              ),
                                            ),
                                            child: Text(l10n.fleetDelete),
                                          ),
                                        ],
                                      ),
                                    );
                                    if (confirmed != true || !context.mounted) {
                                      return;
                                    }
                                    final res = await ApiClient.delete(
                                      '/organizations/$_orgId/telematics/fuel-locations/$id',
                                    );
                                    if (!context.mounted) return;
                                    final messenger = ScaffoldMessenger.of(
                                      context,
                                    );
                                    if (res.statusCode >= 200 &&
                                        res.statusCode < 300) {
                                      messenger.showSnackBar(
                                        SnackBar(
                                          content: Text(l10n.fleetFuelDeleted),
                                        ),
                                      );
                                      _load();
                                    } else {
                                      messenger.showSnackBar(
                                        SnackBar(
                                          content: Text(
                                            l10n.fleetFuelDeleteFailedStatus(
                                              res.statusCode,
                                            ),
                                            style: TextStyle(
                                              color: AppColors.onColor(
                                                AppColors.danger,
                                              ),
                                            ),
                                          ),
                                          backgroundColor: AppColors.danger,
                                        ),
                                      );
                                    }
                                  },
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}

class _FuelVisitsSheet extends StatefulWidget {
  final String orgId;
  final String locationId;
  final String locationName;
  final String initialDate;

  const _FuelVisitsSheet({
    required this.orgId,
    required this.locationId,
    required this.locationName,
    required this.initialDate,
  });

  @override
  State<_FuelVisitsSheet> createState() => _FuelVisitsSheetState();
}

class _FuelVisitsSheetState extends State<_FuelVisitsSheet> {
  late DateTime _date;
  Map<String, dynamic>? _data;
  bool _loading = true;
  String? _error;
  String? _expandedVehicleId;

  @override
  void initState() {
    super.initState();
    _date = DateTime.tryParse(widget.initialDate) ?? DateTime.now();
    _load();
  }

  String get _dateStr =>
      '${_date.year.toString().padLeft(4, '0')}-'
      '${AppDateTime.two(_date.month)}-${AppDateTime.two(_date.day)}';

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.get(
        '/organizations/${widget.orgId}/telematics/fuel-locations/${widget.locationId}/visits?date=$_dateStr',
      );
      if (!mounted) return;
      if (res.statusCode == 200) {
        setState(() {
          _data = jsonDecode(res.body) as Map<String, dynamic>;
          _expandedVehicleId = null;
          _loading = false;
        });
      } else {
        setState(() {
          _error = context.l10n.fleetLoadFailed;
          _loading = false;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked == null) return;
    setState(() => _date = picked);
    await _load();
  }

  String _formatTime(String? iso) {
    final dt = AppDateTime.tryParseLocal(iso);
    if (dt == null) return '—';
    return AppDateTime.time(dt);
  }

  String _vehicleLabel(Map<String, dynamic>? vehicle) {
    if (vehicle == null) return '—';
    final plate = formatPlate(vehicle['plateNumber']);
    final brand = vehicle['brand'] as String?;
    final model = vehicle['model'] as String?;
    final parts = [brand, model].whereType<String>().where((s) => s.isNotEmpty);
    if (parts.isEmpty) return plate;
    return '$plate · ${parts.join(' ')}';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final vehicles = (_data?['vehicles'] as List<dynamic>?) ?? [];
    final totalVisits = (_data?['totalVisits'] as num?)?.toInt() ?? 0;
    final uniqueVehicles = (_data?['uniqueVehicles'] as num?)?.toInt() ?? 0;
    final height = MediaQuery.of(context).size.height * 0.75;

    return Container(
      height: height,
      margin: const EdgeInsets.all(12),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.locationName,
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      l10n.fleetFuelVisitsTitle,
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
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              OutlinedButton.icon(
                onPressed: _pickDate,
                icon: const Icon(Icons.calendar_today, size: 16),
                label: Text('${l10n.fleetFuelDate}: $_dateStr'),
              ),
              const Spacer(),
              if (_data != null) ...[
                Text(
                  l10n.fleetFuelUniqueVehicles(uniqueVehicles),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.accent,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  l10n.fleetFuelTotalVisits(totalVisits),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.success,
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 12),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(_error!, style: TextStyle(color: AppColors.danger)),
            ),
          Expanded(
            child: _loading
                ? Center(child: Text(l10n.fleetFuelVisitsLoading))
                : vehicles.isEmpty
                    ? Center(child: Text(l10n.fleetFuelVisitsEmpty))
                    : ListView.separated(
                        itemCount: vehicles.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final row = vehicles[index] as Map<String, dynamic>;
                          final vehicle =
                              row['vehicle'] as Map<String, dynamic>?;
                          final vehicleId = vehicle?['id'] as String? ?? '$index';
                          final visitCount =
                              (row['visitCount'] as num?)?.toInt() ?? 0;
                          final lastEntered =
                              row['lastEnteredAt'] as String?;
                          final entries =
                              (row['entries'] as List<dynamic>?) ?? [];
                          final open = _expandedVehicleId == vehicleId;
                          return Material(
                            color: AppColors.primarySoft,
                            borderRadius: BorderRadius.circular(12),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () {
                                setState(() {
                                  _expandedVehicleId =
                                      open ? null : vehicleId;
                                });
                              },
                              child: Padding(
                                padding: const EdgeInsets.all(12),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                _vehicleLabel(vehicle),
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w700,
                                                ),
                                              ),
                                              Text(
                                                l10n.fleetFuelLastEntered(
                                                  _formatTime(lastEntered),
                                                ),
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
                                            color: const Color(0xFFFEF3C7),
                                            borderRadius:
                                                BorderRadius.circular(8),
                                          ),
                                          child: Text(
                                            l10n.fleetFuelVisitTimes(visitCount),
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                              color: Color(0xFF92400E),
                                              fontSize: 12,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    if (open) ...[
                                      const SizedBox(height: 8),
                                      const Divider(height: 1),
                                      ...entries.map((raw) {
                                        final entry =
                                            raw as Map<String, dynamic>;
                                        final instructor = entry['instructor']
                                            as Map<String, dynamic>?;
                                        final name = instructor == null
                                            ? l10n.fleetFuelNoInstructor
                                            : '${instructor['firstName'] ?? ''} ${instructor['lastName'] ?? ''}'
                                                .trim();
                                        return Padding(
                                          padding: const EdgeInsets.only(
                                            top: 8,
                                          ),
                                          child: Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text(
                                                _formatTime(
                                                  entry['enteredAt'] as String?,
                                                ),
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                              Flexible(
                                                child: Text(
                                                  name.isEmpty
                                                      ? l10n
                                                          .fleetFuelNoInstructor
                                                      : name,
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    color: AppColors.textMuted,
                                                  ),
                                                  textAlign: TextAlign.end,
                                                ),
                                              ),
                                            ],
                                          ),
                                        );
                                      }),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
