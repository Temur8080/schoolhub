import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import 'mechanic_departure_screen.dart';
import 'mechanic_practical_screen.dart';

class MechanicWorkHub extends StatefulWidget {
  final bool embedded;
  final int initialTab;

  const MechanicWorkHub({
    super.key,
    this.embedded = true,
    this.initialTab = 0,
  });

  @override
  State<MechanicWorkHub> createState() => _MechanicWorkHubState();
}

class _MechanicWorkHubState extends State<MechanicWorkHub>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(
      length: 2,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, 1),
    );
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Column(
      children: [
        TabBar(
          controller: _tabs,
          labelColor: AppColors.accent,
          unselectedLabelColor: AppColors.textMuted,
          indicatorColor: AppColors.accent,
          tabs: [
            Tab(text: l10n.mechanicTabDepartures),
            Tab(text: l10n.mechanicTabPractical),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: const [
              MechanicDepartureScreen(embedded: true),
              MechanicPracticalScreen(embedded: true),
            ],
          ),
        ),
      ],
    );
  }
}
