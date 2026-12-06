import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/active_branch_service.dart';
import '../services/api_client.dart';
import '../services/role_access.dart';
import '../widgets/branch_switcher.dart';
import '../widgets/fleet_map_widgets.dart';
import 'fleet_alerts_screen.dart';
import 'fleet_fuel_screen.dart';
import 'fleet_map_screen.dart';
import 'mechanic_fleet_manage_screen.dart';

class FleetTabShell extends StatefulWidget {
  const FleetTabShell({super.key});

  @override
  State<FleetTabShell> createState() => _FleetTabShellState();
}

class _FleetTabShellState extends State<FleetTabShell> {
  int _tab = 0;
  bool _showLiveMap = false;
  bool _showAlertsTab = false;
  bool _showFuelTab = false;
  bool _showManageTab = false;
  final Set<int> _visited = {0};

  final _branchScope = ActiveBranchService.instance;

  static const _bottomBarHeight = FleetBottomTabBar.height;

  /// Match Asosiy header breathing room (SafeArea + StaffScreenHeader top pad).
  static const _overlayTopPad = 22.0;
  static const _branchChipHeight = 44.0;

  List<({String id, IconData icon})> _tabDefs() {
    final items = <({String id, IconData icon})>[];
    if (_showLiveMap) {
      items.add((id: 'live', icon: Icons.my_location_rounded));
    }
    if (_showAlertsTab) {
      items.add((id: 'alerts', icon: Icons.warning_amber_rounded));
    }
    if (_showFuelTab) {
      items.add((id: 'fuel', icon: Icons.local_gas_station_rounded));
    }
    if (_showManageTab) {
      items.add((id: 'manage', icon: Icons.tune_rounded));
    }
    return items;
  }

  bool get _showBranchFilter => _branchScope.showSelector;

  String get _branchQuery => _branchScope.branchQuery;

  String? get _branchId => _branchScope.activeBranchId;

  bool get _showBottomBar => _tabDefs().length > 1;

  @override
  void initState() {
    super.initState();
    _branchScope.addListener(_onBranchChanged);
    _loadContext();
  }

  @override
  void dispose() {
    _branchScope.removeListener(_onBranchChanged);
    super.dispose();
  }

  void _onBranchChanged() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _loadContext() async {
    final user = await ApiClient.getUser();
    _showLiveMap = RoleAccess.canFleet(user);
    _showAlertsTab = RoleAccess.canFleet(user);
    _showFuelTab = RoleAccess.canManageFuelLocations(user);
    _showManageTab = RoleAccess.canManageVehicles(user);
    await _branchScope.ensureLoaded(user: user);
    if (mounted) setState(() {});
  }

  Widget _childAt(int index, List<({String id, IconData icon})> defs) {
    if (!_visited.contains(index) || index < 0 || index >= defs.length) {
      return const SizedBox.shrink();
    }
    final safeTop = MediaQuery.of(context).padding.top;
    // Space below status bar for overlays only — map stays edge-to-edge.
    final topInset =
        _showBranchFilter ? _overlayTopPad + _branchChipHeight : 0.0;
    final listTop = _showBranchFilter
        ? safeTop + _overlayTopPad + _branchChipHeight + 12
        : safeTop + 16;
    final branchKey = _branchId ?? 'all';
    final bottomInset = (_showBottomBar ? _bottomBarHeight : 0.0) + 12.0;
    final listPadding = EdgeInsets.only(
      top: listTop,
      bottom: bottomInset + 4,
    );
    final id = defs[index].id;
    switch (id) {
      case 'live':
        return FleetMapScreen(
          key: ValueKey('live-$branchKey'),
          tabMode: true,
          branchQuery: _branchQuery,
          bottomInset: bottomInset,
          topInset: topInset,
        );
      case 'alerts':
        return FleetAlertsScreen(
          key: ValueKey('alerts-$branchKey'),
          embedded: true,
          branchQuery: _branchQuery,
          contentPadding: listPadding,
        );
      case 'fuel':
        return FleetFuelScreen(
          key: ValueKey('fuel-$branchKey'),
          embedded: true,
          branchQuery: _branchQuery,
          contentPadding: listPadding,
        );
      case 'manage':
        return MechanicFleetManageScreen(
          key: ValueKey('manage-$branchKey'),
          embedded: true,
          contentPadding: listPadding,
        );
      default:
        return const SizedBox.shrink();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final defs = _tabDefs();
    final safeTab = defs.isEmpty ? 0 : _tab.clamp(0, defs.length - 1);
    if (!_visited.contains(safeTab)) {
      _visited.add(safeTab);
    }
    final items = defs
        .map(
          (d) => (
            label: l10n.fleetTabLabel(d.id),
            icon: d.icon,
          ),
        )
        .toList();
    final isMapTab =
        defs.isNotEmpty && defs[safeTab].id == 'live' && _showLiveMap;

    final children = List<Widget>.generate(
      defs.isEmpty ? 1 : defs.length,
      (i) => _childAt(i, defs),
    );

    return Stack(
      children: [
        Positioned.fill(
          child: IndexedStack(index: safeTab, children: children),
        ),
        if (_showBranchFilter)
          Positioned(
            top: MediaQuery.of(context).padding.top + _overlayTopPad,
            left: 16,
            right: isMapTab ? 72 : 16,
            child: const BranchSwitcherChip(glass: true),
          ),
        if (_showBottomBar)
          Positioned(
            left: 28,
            right: 28,
            bottom: 6,
            child: FleetBottomTabBar(
              items: items,
              selected: safeTab,
              onChanged: (i) => setState(() {
                _visited.add(i);
                _tab = i;
              }),
            ),
          ),
      ],
    );
  }
}
