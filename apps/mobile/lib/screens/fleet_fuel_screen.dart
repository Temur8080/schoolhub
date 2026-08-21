import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/soft_action_icons.dart';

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
    nameCtrl.dispose();
    addressCtrl.dispose();
    radiusCtrl.dispose();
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
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: PremiumCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          loc['name'] as String? ?? '',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                          ),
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
                          Row(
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
