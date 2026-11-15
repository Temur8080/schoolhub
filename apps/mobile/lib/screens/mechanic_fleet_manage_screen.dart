import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/active_branch_service.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/typed_input_formatters.dart';
import '../widgets/soft_action_icons.dart';
import 'admin/admin_widgets.dart';
import '../utils/format_text.dart';

class MechanicFleetManageScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;
  final int initialTab;

  const MechanicFleetManageScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
    this.initialTab = 0,
  });

  @override
  State<MechanicFleetManageScreen> createState() =>
      _MechanicFleetManageScreenState();
}

class _MechanicFleetManageScreenState extends State<MechanicFleetManageScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<Map<String, dynamic>> _vehicles = [];
  List<Map<String, dynamic>> _instructors = [];
  List<Map<String, dynamic>> _routes = [];
  List<Map<String, dynamic>> _records = [];
  List<String> _categories = ['B'];
  Map<String, dynamic>? _metanBalance;
  bool _loading = true;
  String? _error;
  String _query = '';
  String? _serviceVehicleId;
  double _serviceTotalCost = 0;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(
      length: 2,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, 1),
    );
    _tabs.addListener(() {
      if (mounted && !_tabs.indexIsChanging) setState(() {});
    });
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
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final balanceQ = AdminOrg.branchQuery(leadingAmp: false);
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/telematics/assignments$bq'),
      AdminOrg.getJson('/organizations/$orgId/vehicles/service-records'),
      AdminOrg.getJson('/organizations/$orgId/license-categories'),
      AdminOrg.getJson(
        '/organizations/$orgId/fuel-prepaid/balance${balanceQ.isEmpty ? '' : '?$balanceQ'}',
      ),
    ]);
    if (!mounted) return;

    final assign = results[0];
    final records = results[1];
    final cats = results[2];
    final metan = results[3];

    String? err;
    if (!assign.ok) err = assign.error;
    if (!records.ok && err == null) err = records.error;

    final assignData = assign.data is Map
        ? Map<String, dynamic>.from(assign.data as Map)
        : <String, dynamic>{};
    final recordData = records.data is Map
        ? Map<String, dynamic>.from(records.data as Map)
        : <String, dynamic>{};
    final catsData = cats.data is Map
        ? Map<String, dynamic>.from(cats.data as Map)
        : <String, dynamic>{};

    final parsedCats = AdminOrg.asList(
      catsData['categories'],
    ).map((e) => e.toString()).where((e) => e.isNotEmpty).toList();
    if (parsedCats.isEmpty) {
      parsedCats.addAll(
        AdminOrg.asList(catsData['defaults']).map((e) => e.toString()),
      );
    }

    final summary = recordData['summary'] is Map
        ? Map<String, dynamic>.from(recordData['summary'] as Map)
        : <String, dynamic>{};

    setState(() {
      _vehicles = AdminOrg.asList(
        assignData['vehicles'],
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _instructors = AdminOrg.asList(
        assignData['instructors'],
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _routes = AdminOrg.asList(
        assignData['routes'],
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _records = AdminOrg.asList(
        recordData['records'],
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _serviceTotalCost =
          (summary['totalCost'] as num?)?.toDouble() ??
          _records.fold<double>(0, (s, r) {
            final c = r['cost'];
            if (c is num) return s + c.toDouble();
            return s + (double.tryParse('$c') ?? 0);
          });
      if (parsedCats.isNotEmpty) _categories = parsedCats;
      _metanBalance = metan.ok && metan.data is Map
          ? Map<String, dynamic>.from(metan.data as Map)
          : null;
      _error = err;
      _loading = false;
      if (_serviceVehicleId != null &&
          !_vehicles.any((v) => v['id']?.toString() == _serviceVehicleId)) {
        _serviceVehicleId = null;
      }
    });
  }

  double get _metanRemaining {
    final v = _metanBalance?['remainingM3'];
    if (v is num) return v.toDouble();
    return double.tryParse('$v') ?? 0;
  }

  double get _metanUnitPrice {
    final v = _metanBalance?['unitPrice'];
    if (v is num) return v.toDouble();
    return double.tryParse('$v') ?? 0;
  }

  List<Map<String, dynamic>> get _filteredVehicles {
    final q = _query.trim().toLowerCase();
    if (q.isEmpty) return _vehicles;
    return _vehicles.where((v) {
      final instructor = v['assignedInstructor'] as Map?;
      final hay = [
        v['plateNumber'],
        v['brand'],
        v['model'],
        v['status'],
        instructor?['firstName'],
        instructor?['lastName'],
        (v['defaultRoute'] as Map?)?['name'],
      ].whereType<Object>().join(' ').toLowerCase();
      return hay.contains(q);
    }).toList();
  }

  List<Map<String, dynamic>> get _filteredRecords {
    if (_serviceVehicleId == null || _serviceVehicleId!.isEmpty) {
      return _records;
    }
    return _records
        .where(
          (r) =>
              (r['vehicleId'] ?? (r['vehicle'] as Map?)?['id'])?.toString() ==
              _serviceVehicleId,
        )
        .toList();
  }

  String _personName(Map? p) {
    if (p == null) return '—';
    final name = '${p['lastName'] ?? ''} ${p['firstName'] ?? ''}'.trim();
    return name.isEmpty ? '—' : name;
  }

  String _vehicleTitle(Map<String, dynamic> v) {
    final model = '${v['brand'] ?? ''} ${v['model'] ?? ''}'.trim();
    return model.isEmpty ? formatPlate(v['plateNumber']).ifEmpty('—') : model;
  }

  String _statusLabel(AppLocalizations l10n, String? status) {
    switch (status) {
      case 'ACTIVE':
        return l10n.mechanicStatusActive;
      case 'MAINTENANCE':
        return l10n.mechanicStatusMaintenance;
      case 'INACTIVE':
        return l10n.mechanicStatusInactive;
      default:
        return status ?? '—';
    }
  }

  Color _statusColor(String? status) {
    switch (status) {
      case 'ACTIVE':
        return AppColors.success;
      case 'MAINTENANCE':
        return AppColors.warning;
      case 'INACTIVE':
        return AppColors.textMuted;
      default:
        return AppColors.textMuted;
    }
  }

  String _kindLabel(AppLocalizations l10n, String? kind) {
    switch (kind) {
      case 'FUEL':
        return l10n.mechanicKindFuel;
      case 'MILEAGE':
        return l10n.mechanicKindMileage;
      case 'REPAIR':
        return l10n.mechanicKindRepair;
      case 'MAINTENANCE':
        return l10n.mechanicKindMaintenance;
      case 'INSPECTION':
        return l10n.mechanicKindInspection;
      case 'OTHER':
        return l10n.mechanicKindOther;
      default:
        return kind ?? '—';
    }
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

  Future<void> _openVehicleForm([Map<String, dynamic>? existing]) async {
    final l10n = context.l10n;
    final isEdit = existing != null;
    final plate = TextEditingController(
      text: existing?['plateNumber']?.toString() ?? '',
    );
    final brand = TextEditingController(
      text: existing?['brand']?.toString() ?? '',
    );
    final model = TextEditingController(
      text: existing?['model']?.toString() ?? '',
    );
    final mileage = TextEditingController(
      text: existing?['mileage']?.toString() ?? '',
    );
    var category = existing?['category']?.toString() ?? _categories.first;
    if (!_categories.contains(category)) {
      _categories = [..._categories, category];
    }
    var capacity = (existing?['studentCapacity'] as num?)?.toInt() ?? 3;
    var status = existing?['status']?.toString() ?? 'ACTIVE';
    var instructorId =
        (existing?['assignedInstructor'] as Map?)?['id']?.toString() ??
        existing?['assignedInstructorId']?.toString();
    var routeId =
        existing?['defaultRouteId']?.toString() ??
        (existing?['defaultRoute'] as Map?)?['id']?.toString();
    var saving = false;

    final ok = await showModalBottomSheet<bool>(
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
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      isEdit
                          ? l10n.mechanicEditVehicle
                          : l10n.mechanicAddVehicle,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: plate,
                      textCapitalization: TextCapitalization.characters,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicPlateRequired,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: brand,
                            decoration: InputDecoration(
                              labelText: l10n.mechanicBrand,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: model,
                            decoration: InputDecoration(
                              labelText: l10n.mechanicModel,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: category,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicCategory,
                      ),
                      items: [
                        for (final c in _categories)
                          DropdownMenuItem(value: c, child: Text(c)),
                      ],
                      onChanged: (v) => setLocal(() => category = v ?? 'B'),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<int>(
                      initialValue: capacity.clamp(1, 8),
                      decoration: InputDecoration(
                        labelText: l10n.mechanicStudentCapacity,
                      ),
                      items: [
                        for (var i = 1; i <= 8; i++)
                          DropdownMenuItem(value: i, child: Text('$i')),
                      ],
                      onChanged: (v) => setLocal(() => capacity = v ?? 3),
                    ),
                    if (isEdit) ...[
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        initialValue: status,
                        decoration: InputDecoration(
                          labelText: l10n.mechanicStatus,
                        ),
                        items: [
                          for (final s in const [
                            'ACTIVE',
                            'MAINTENANCE',
                            'INACTIVE',
                          ])
                            DropdownMenuItem(
                              value: s,
                              child: Text(_statusLabel(l10n, s)),
                            ),
                        ],
                        onChanged: (v) =>
                            setLocal(() => status = v ?? 'ACTIVE'),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: mileage,
                        keyboardType: TextInputType.number,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: InputDecoration(
                          labelText: l10n.mechanicMileage,
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String?>(
                      initialValue: instructorId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicAssignInstructor,
                      ),
                      items: [
                        DropdownMenuItem<String?>(
                          value: null,
                          child: Text(l10n.mechanicUnassigned),
                        ),
                        for (final i in _instructors)
                          DropdownMenuItem<String?>(
                            value: i['id']?.toString(),
                            child: Text(_personName(i)),
                          ),
                      ],
                      onChanged: (v) => setLocal(() => instructorId = v),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String?>(
                      initialValue: routeId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicAssignRoute,
                      ),
                      items: [
                        DropdownMenuItem<String?>(
                          value: null,
                          child: Text(l10n.mechanicUnassigned),
                        ),
                        for (final r in _routes)
                          DropdownMenuItem<String?>(
                            value: r['id']?.toString(),
                            child: Text(r['name']?.toString() ?? '—'),
                          ),
                      ],
                      onChanged: (v) => setLocal(() => routeId = v),
                    ),
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              if (plate.text.trim().isEmpty) {
                                _snack(l10n.mechanicPlateRequired, error: true);
                                return;
                              }
                              setLocal(() => saving = true);
                              final orgId = await AdminOrg.orgId();
                              if (orgId == null) {
                                setLocal(() => saving = false);
                                return;
                              }
                              final body = <String, dynamic>{
                                'plateNumber': plate.text.trim().toUpperCase(),
                                'brand': brand.text.trim().isEmpty
                                    ? null
                                    : brand.text.trim(),
                                'model': model.text.trim().isEmpty
                                    ? null
                                    : model.text.trim(),
                                'category': category,
                                'studentCapacity': capacity,
                                'assignedInstructorId': instructorId,
                                'defaultRouteId': routeId,
                              };
                              if (isEdit) {
                                body['status'] = status;
                                final km = int.tryParse(mileage.text.trim());
                                if (km != null) body['mileage'] = km;
                              } else {
                                final branchId =
                                    ActiveBranchService.instance.activeBranchId;
                                if (branchId != null && branchId.isNotEmpty) {
                                  body['branchId'] = branchId;
                                }
                              }
                              body.removeWhere((_, v) => v == null);

                              final res = isEdit
                                  ? await AdminOrg.patchJson(
                                      '/organizations/$orgId/vehicles/${existing['id']}',
                                      body,
                                    )
                                  : await AdminOrg.postJson(
                                      '/organizations/$orgId/vehicles',
                                      body,
                                    );
                              if (!ctx.mounted) return;
                              setLocal(() => saving = false);
                              if (!res.ok) {
                                _snack(
                                  res.error ?? l10n.mechanicSaveFailed,
                                  error: true,
                                );
                                return;
                              }
                              Navigator.pop(ctx, true);
                            },
                      child: Text(saving ? l10n.saving : l10n.save),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );

    plate.dispose();
    brand.dispose();
    model.dispose();
    mileage.dispose();
    if (ok == true) {
      _snack(l10n.mechanicSaved);
      await _load();
    }
  }

  Future<void> _quickAssignInstructor(Map<String, dynamic> vehicle) async {
    final l10n = context.l10n;
    final current = (vehicle['assignedInstructor'] as Map?)?['id']?.toString();
    String? selected = current;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.mechanicAssignInstructor),
        content: DropdownButtonFormField<String?>(
          initialValue: selected,
          items: [
            DropdownMenuItem<String?>(
              value: null,
              child: Text(l10n.mechanicUnassigned),
            ),
            for (final i in _instructors)
              DropdownMenuItem<String?>(
                value: i['id']?.toString(),
                child: Text(_personName(i)),
              ),
          ],
          onChanged: (v) => selected = v,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.save),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/telematics/vehicles/${vehicle['id']}/instructor',
      {'instructorId': selected},
    );
    if (!mounted) return;
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicSaved);
    await _load();
  }

  Future<void> _setStatus(Map<String, dynamic> vehicle, String status) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.patchJson(
      '/organizations/$orgId/vehicles/${vehicle['id']}',
      {'status': status},
    );
    if (!mounted) return;
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicSaved);
    await _load();
  }

  Future<void> _deleteVehicle(Map<String, dynamic> vehicle) async {
    final l10n = context.l10n;
    final plate = formatPlate(vehicle['plateNumber']);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.mechanicDeleteVehicle),
        content: Text(l10n.mechanicDeleteConfirm(plate)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.deleteAction),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.deleteJson(
      '/organizations/$orgId/vehicles/${vehicle['id']}',
    );
    if (!mounted) return;
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicDeleted);
    await _load();
  }

  Future<void> _openServiceForm([Map<String, dynamic>? vehicle]) async {
    final l10n = context.l10n;
    if (_vehicles.isEmpty) {
      _snack(l10n.mechanicNoVehicles, error: true);
      return;
    }
    var vehicleId =
        vehicle?['id']?.toString() ??
        _serviceVehicleId ??
        _vehicles.first['id']?.toString();
    var kind = 'FUEL';
    var usePrepaid = _metanRemaining > 0;
    final title = TextEditingController();
    final description = TextEditingController();
    final cost = TextEditingController();
    final liters = TextEditingController();
    final odometer = TextEditingController(
      text: vehicle?['mileage']?.toString() ?? '',
    );
    final fuelLevel = TextEditingController();
    var saving = false;

    final ok = await showModalBottomSheet<bool>(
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
            final m3 = double.tryParse(liters.text.trim().replaceAll(',', '.'));
            final estimated = (usePrepaid && kind == 'FUEL' && m3 != null)
                ? (m3 * _metanUnitPrice).round()
                : null;
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      l10n.mechanicAddService,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    if (_metanBalance != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        'Metan qoldiq: ${_metanRemaining.toStringAsFixed(_metanRemaining == _metanRemaining.roundToDouble() ? 0 : 1)} m³',
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    const SizedBox(height: 14),
                    DropdownButtonFormField<String>(
                      initialValue: vehicleId,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicVehicle,
                      ),
                      items: [
                        for (final v in _vehicles)
                          DropdownMenuItem(
                            value: v['id']?.toString(),
                            child: Text(formatPlate(v['plateNumber']).ifEmpty('—')),
                          ),
                      ],
                      onChanged: (v) => setLocal(() => vehicleId = v),
                    ),
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: kind,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicServiceKind,
                      ),
                      items: [
                        for (final k in const [
                          'FUEL',
                          'MILEAGE',
                          'REPAIR',
                          'MAINTENANCE',
                          'INSPECTION',
                          'OTHER',
                        ])
                          DropdownMenuItem(
                            value: k,
                            child: Text(_kindLabel(l10n, k)),
                          ),
                      ],
                      onChanged: (v) {
                        setLocal(() {
                          kind = v ?? 'FUEL';
                          if (title.text.isEmpty) {
                            title.text = _kindLabel(l10n, kind);
                          }
                          if (kind != 'FUEL') usePrepaid = false;
                        });
                      },
                    ),
                    if (kind == 'FUEL') ...[
                      const SizedBox(height: 4),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Oldindan to‘langan metandan'),
                        subtitle: Text(
                          _metanRemaining > 0
                              ? 'Qoldiqdan ayiriladi, summa avtomatik'
                              : 'Metan qoldig‘i yo‘q — avval xarajatda to‘lov kiriting',
                        ),
                        value: usePrepaid,
                        onChanged: _metanRemaining > 0
                            ? (v) => setLocal(() => usePrepaid = v)
                            : null,
                      ),
                    ],
                    const SizedBox(height: 10),
                    TextField(
                      controller: title,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicServiceTitle,
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: description,
                      maxLines: 2,
                      decoration: InputDecoration(
                        labelText: l10n.mechanicServiceNote,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: cost,
                            enabled: !(kind == 'FUEL' && usePrepaid),
                            keyboardType: TextInputType.number,
                            inputFormatters: [ThousandsSeparatorFormatter()],
                            decoration: InputDecoration(
                              labelText: kind == 'FUEL' && usePrepaid
                                  ? (estimated == null
                                      ? 'Summa (avto)'
                                      : 'Summa ≈ $estimated')
                                  : l10n.mechanicCost,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: odometer,
                            keyboardType: TextInputType.number,
                            inputFormatters: [
                              FilteringTextInputFormatter.digitsOnly,
                            ],
                            decoration: InputDecoration(
                              labelText: l10n.mechanicMileage,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (kind == 'FUEL') ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: liters,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                decimal: true,
                              ),
                              onChanged: (_) => setLocal(() {}),
                              decoration: InputDecoration(
                                labelText: usePrepaid
                                    ? 'Metan (m³)'
                                    : l10n.mechanicLiters,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: fuelLevel,
                              keyboardType: TextInputType.number,
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                              ],
                              decoration: InputDecoration(
                                labelText: l10n.mechanicFuelLevel,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: saving
                          ? null
                          : () async {
                              final prepaid = kind == 'FUEL' && usePrepaid;
                              final t = title.text.trim().isEmpty
                                  ? (prepaid
                                      ? 'Metan (oldindan)'
                                      : _kindLabel(l10n, kind))
                                  : title.text.trim();
                              if (vehicleId == null || vehicleId!.isEmpty) {
                                _snack(l10n.mechanicNoVehicles, error: true);
                                return;
                              }
                              if (prepaid &&
                                  (double.tryParse(
                                        liters.text.trim().replaceAll(',', '.'),
                                      ) ??
                                      0) <=
                                      0) {
                                _snack('Metan hajmini (m³) kiriting', error: true);
                                return;
                              }
                              setLocal(() => saving = true);
                              final orgId = await AdminOrg.orgId();
                              if (orgId == null) {
                                setLocal(() => saving = false);
                                return;
                              }
                              final body = <String, dynamic>{
                                'kind': kind,
                                'title': t,
                                if (description.text.trim().isNotEmpty)
                                  'description': description.text.trim(),
                                if (!prepaid &&
                                    parseGroupedAmount(cost.text) != null)
                                  'cost': parseGroupedAmount(cost.text),
                                if (double.tryParse(
                                      liters.text.trim().replaceAll(',', '.'),
                                    ) !=
                                    null)
                                  'liters': double.parse(
                                    liters.text.trim().replaceAll(',', '.'),
                                  ),
                                if (int.tryParse(odometer.text.trim()) != null)
                                  'odometerKm': int.parse(odometer.text.trim()),
                                if (int.tryParse(fuelLevel.text.trim()) != null)
                                  'fuelLevel': int.parse(fuelLevel.text.trim()),
                                if (prepaid) 'usePrepaid': true,
                              };
                              final res = await AdminOrg.postJson(
                                '/organizations/$orgId/vehicles/$vehicleId/service-records',
                                body,
                              );
                              if (!ctx.mounted) return;
                              setLocal(() => saving = false);
                              if (!res.ok) {
                                _snack(
                                  res.error ?? l10n.mechanicSaveFailed,
                                  error: true,
                                );
                                return;
                              }
                              Navigator.pop(ctx, true);
                            },
                      child: Text(saving ? l10n.saving : l10n.save),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );

    title.dispose();
    description.dispose();
    cost.dispose();
    liters.dispose();
    odometer.dispose();
    fuelLevel.dispose();
    if (ok == true) {
      _snack(l10n.mechanicSaved);
      await _load();
    }
  }

  Future<void> _deleteRecord(Map<String, dynamic> record) async {
    final l10n = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.mechanicDeleteService),
        content: Text(record['title']?.toString() ?? ''),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.deleteAction),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    if (orgId == null) return;
    final res = await AdminOrg.deleteJson(
      '/organizations/$orgId/vehicles/service-records/${record['id']}',
    );
    if (!mounted) return;
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicDeleted);
    await _load();
  }

  Widget _summaryChips(AppLocalizations l10n) {
    final total = _vehicles.length;
    final active = _vehicles
        .where((v) => v['status']?.toString() == 'ACTIVE')
        .length;
    final maintenance = _vehicles
        .where((v) => v['status']?.toString() == 'MAINTENANCE')
        .length;
    final withInstructor = _vehicles
        .where((v) => v['assignedInstructor'] != null)
        .length;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          _chip(l10n.mechanicKpiTotal(total), AppColors.accent),
          const SizedBox(width: 8),
          _chip(l10n.mechanicKpiActive(active), AppColors.success),
          const SizedBox(width: 8),
          _chip(l10n.mechanicKpiMaintenance(maintenance), AppColors.warning),
          const SizedBox(width: 8),
          _chip(l10n.mechanicKpiAssigned(withInstructor), AppColors.primary),
        ],
      ),
    );
  }

  Widget _chip(String label, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w700,
          fontSize: 12.5,
        ),
      ),
    );
  }

  Widget _vehiclesTab(AppLocalizations l10n) {
    final items = _filteredVehicles;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Column(
            children: [
              _summaryChips(l10n),
              const SizedBox(height: 10),
              TextField(
                onChanged: (v) => setState(() => _query = v),
                decoration: InputDecoration(
                  hintText: l10n.mechanicSearchHint,
                  prefixIcon: const Icon(Icons.search_rounded),
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
            ],
          ),
        ),
        if (items.isEmpty)
          Expanded(
            child: AdminEmpty(message: l10n.mechanicNoVehicles, onRetry: _load),
          )
        else
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final v = items[i];
                  final status = v['status']?.toString();
                  final instructor = v['assignedInstructor'] as Map?;
                  final route = v['defaultRoute'] as Map?;
                  final color = _statusColor(status);
                  return PremiumCard(
                    padding: const EdgeInsets.all(14),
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
                                    formatPlate(v['plateNumber']).ifEmpty('—'),
                                    style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 16,
                                      color: AppColors.text,
                                    ),
                                  ),
                                  Text(
                                    _vehicleTitle(v),
                                    style: TextStyle(
                                      fontSize: 13,
                                      color: AppColors.textMuted,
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
                                color: color.withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Text(
                                _statusLabel(l10n, status),
                                style: TextStyle(
                                  color: color,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 11.5,
                                ),
                              ),
                            ),
                            PopupMenuButton<String>(
                              onSelected: (action) async {
                                switch (action) {
                                  case 'edit':
                                    await _openVehicleForm(v);
                                  case 'instructor':
                                    await _quickAssignInstructor(v);
                                  case 'service':
                                    await _openServiceForm(v);
                                  case 'maintenance':
                                    await _setStatus(v, 'MAINTENANCE');
                                  case 'active':
                                    await _setStatus(v, 'ACTIVE');
                                  case 'delete':
                                    await _deleteVehicle(v);
                                }
                              },
                              itemBuilder: (_) => [
                                PopupMenuItem(
                                  value: 'edit',
                                  child: ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(
                                      Icons.edit_outlined,
                                      color: SoftActionColors.edit,
                                    ),
                                    title: Text(l10n.edit),
                                  ),
                                ),
                                PopupMenuItem(
                                  value: 'instructor',
                                  child: ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(Icons.person_add_alt_1),
                                    title: Text(l10n.mechanicAssignInstructor),
                                  ),
                                ),
                                PopupMenuItem(
                                  value: 'service',
                                  child: ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(Icons.build_outlined),
                                    title: Text(l10n.mechanicAddService),
                                  ),
                                ),
                                if (status != 'MAINTENANCE')
                                  PopupMenuItem(
                                    value: 'maintenance',
                                    child: ListTile(
                                      dense: true,
                                      contentPadding: EdgeInsets.zero,
                                      leading: const Icon(Icons.car_repair_outlined),
                                      title: Text(l10n.mechanicMarkMaintenance),
                                    ),
                                  ),
                                if (status != 'ACTIVE')
                                  PopupMenuItem(
                                    value: 'active',
                                    child: ListTile(
                                      dense: true,
                                      contentPadding: EdgeInsets.zero,
                                      leading: const Icon(Icons.check_circle_outline),
                                      title: Text(l10n.mechanicMarkActive),
                                    ),
                                  ),
                                PopupMenuItem(
                                  value: 'delete',
                                  child: ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(
                                      Icons.delete_outline_rounded,
                                      color: SoftActionColors.delete,
                                    ),
                                    title: Text(
                                      l10n.deleteAction,
                                      style: const TextStyle(
                                        color: SoftActionColors.delete,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        _metaRow(
                          Icons.person_outline_rounded,
                          l10n.mechanicAssignInstructor,
                          _personName(instructor),
                        ),
                        const SizedBox(height: 4),
                        _metaRow(
                          Icons.route_rounded,
                          l10n.mechanicAssignRoute,
                          route?['name']?.toString() ?? l10n.mechanicUnassigned,
                        ),
                        const SizedBox(height: 4),
                        _metaRow(
                          Icons.groups_outlined,
                          l10n.mechanicStudentCapacity,
                          '${v['studentCapacity'] ?? 3}',
                        ),
                        if (v['mileage'] != null) ...[
                          const SizedBox(height: 4),
                          _metaRow(
                            Icons.speed_rounded,
                            l10n.mechanicMileage,
                            '${v['mileage']} km',
                          ),
                        ],
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _quickAssignInstructor(v),
                                icon: const Icon(
                                  Icons.person_add_alt_1,
                                  size: 18,
                                ),
                                label: Text(l10n.mechanicAssignShort),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _openServiceForm(v),
                                icon: const Icon(
                                  Icons.build_outlined,
                                  size: 18,
                                ),
                                label: Text(l10n.mechanicServiceShort),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
      ],
    );
  }

  Widget _metaRow(IconData icon, String label, String value) {
    return Row(
      children: [
        Icon(icon, size: 16, color: AppColors.textLight),
        const SizedBox(width: 6),
        Text(
          '$label: ',
          style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
        ),
        Expanded(
          child: Text(
            value,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: AppColors.text,
            ),
          ),
        ),
      ],
    );
  }

  Widget _serviceTab(AppLocalizations l10n) {
    final items = _filteredRecords;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DropdownButtonFormField<String?>(
                initialValue: _serviceVehicleId,
                decoration: InputDecoration(
                  labelText: l10n.mechanicFilterVehicle,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                items: [
                  DropdownMenuItem<String?>(
                    value: null,
                    child: Text(l10n.mechanicAllVehicles),
                  ),
                  for (final v in _vehicles)
                    DropdownMenuItem<String?>(
                      value: v['id']?.toString(),
                      child: Text(formatPlate(v['plateNumber']).ifEmpty('—')),
                    ),
                ],
                onChanged: (v) => setState(() => _serviceVehicleId = v),
              ),
              const SizedBox(height: 8),
              Text(
                l10n.mechanicServiceTotalCost(
                  _serviceTotalCost.round().toString(),
                ),
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textMuted,
                  fontSize: 13,
                ),
              ),
              if (_metanBalance != null) ...[
                const SizedBox(height: 4),
                Text(
                  'Metan qoldiq: ${_metanRemaining.toStringAsFixed(_metanRemaining == _metanRemaining.roundToDouble() ? 0 : 1)} m³',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: _metanRemaining <= 0
                        ? AppColors.danger
                        : AppColors.textMuted,
                    fontSize: 13,
                  ),
                ),
              ],
            ],
          ),
        ),
        if (items.isEmpty)
          Expanded(
            child: AdminEmpty(
              message: l10n.mechanicNoServiceRecords,
              onRetry: _load,
            ),
          )
        else
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final r = items[i];
                  final vehicle = r['vehicle'] as Map?;
                  final createdBy = r['createdBy'] as Map?;
                  final cost = r['cost'];
                  final costText = cost == null
                      ? null
                      : '${(cost is num ? cost.round() : (double.tryParse('$cost')?.round() ?? cost))} so‘m';
                  return PremiumCard(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.accentSoft,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                _kindLabel(l10n, r['kind']?.toString()),
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.accent,
                                ),
                              ),
                            ),
                            const Spacer(),
                            SoftDeleteIconButton(
                              size: 18,
                              padding: const EdgeInsets.all(6),
                              onPressed: () => _deleteRecord(r),
                            ),
                          ],
                        ),
                        Text(
                          r['title']?.toString() ?? '—',
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: AppColors.text,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          [
                            formatPlate(vehicle?['plateNumber']).ifEmpty('—'),
                            ?costText,
                            if (r['liters'] != null)
                              r['fuelPrepaidLotId'] != null
                                  ? '${r['liters']} m³'
                                  : '${r['liters']} L',
                            if (r['odometerKm'] != null)
                              '${r['odometerKm']} km',
                          ].join(' · '),
                          style: TextStyle(
                            fontSize: 12.5,
                            color: AppColors.textMuted,
                          ),
                        ),
                        if ((r['description']?.toString() ?? '')
                            .isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            r['description'].toString(),
                            style: TextStyle(
                              fontSize: 12.5,
                              color: AppColors.text,
                            ),
                          ),
                        ],
                        if (createdBy != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            _personName(createdBy),
                            style: TextStyle(
                              fontSize: 11.5,
                              color: AppColors.textLight,
                            ),
                          ),
                        ],
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = Column(
      children: [
        TabBar(
          controller: _tabs,
          labelColor: AppColors.accent,
          unselectedLabelColor: AppColors.textMuted,
          tabs: [
            Tab(text: l10n.mechanicTabVehicles),
            Tab(text: l10n.mechanicTabService),
          ],
        ),
        if (_error != null) AdminErrorBanner(message: _error!),
        Expanded(
          child: _loading
              ? LoadingView(message: l10n.loading)
              : TabBarView(
                  controller: _tabs,
                  children: [_vehiclesTab(l10n), _serviceTab(l10n)],
                ),
        ),
      ],
    );

    final fab = FloatingActionButton(
      onPressed: () async {
        if (_tabs.index == 1) {
          await _openServiceForm();
        } else {
          await _openVehicleForm();
        }
      },
      tooltip: _tabs.index == 1
          ? l10n.mechanicAddService
          : l10n.mechanicAddVehicle,
      child: const Icon(Icons.add_rounded),
    );

    if (widget.embedded) {
      return Stack(
        children: [
          Padding(padding: widget.contentPadding, child: body),
          Positioned(
            right: 16,
            bottom: widget.contentPadding.bottom + 8,
            child: fab,
          ),
        ],
      );
    }

    return AdminPageScaffold(
      title: l10n.mechanicFleetTitle,
      subtitle: l10n.mechanicFleetSubtitle,
      floatingActionButton: fab,
      body: body,
    );
  }
}
