import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../mechanic_practical_screen.dart';
import 'admin_walk_ins_tab.dart';
import 'admin_widgets.dart';
import '../../utils/format_text.dart';
import '../../utils/group_utils.dart';

class AdminSchedulesScreen extends StatefulWidget {
  const AdminSchedulesScreen({super.key});

  @override
  State<AdminSchedulesScreen> createState() => _AdminSchedulesScreenState();
}

class _AdminSchedulesScreenState extends State<AdminSchedulesScreen>
    with TickerProviderStateMixin {
  late TabController _tabs;
  final _walkInKey = GlobalKey<AdminWalkInsTabState>();
  bool _canWalkIn = false;
  List<Map<String, dynamic>> _practical = [];
  List<Map<String, dynamic>> _instructors = [];
  List<Map<String, dynamic>> _vehicles = [];
  List<Map<String, dynamic>> _groups = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    _tabs.dispose();
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    _load(silent: true);
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      _error = null;
    }
    _user = await AdminOrg.user();
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    // «Tashqi» tabi faqat ruxsati borlarga (web `canManageWalkIn`)
    final canWalkIn = RoleAccess.canManageWalkIn(_user);
    if (canWalkIn != _canWalkIn) {
      final old = _tabs;
      setState(() {
        _canWalkIn = canWalkIn;
        _tabs = TabController(length: canWalkIn ? 3 : 2, vsync: this);
      });
      WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
    }
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final bq = AdminOrg.branchQuery();
    final amp = AdminOrg.branchQuery(leadingAmp: true);
    final now = DateTime.now();
    final from = DateTime(
      now.year,
      now.month,
      now.day,
    ).subtract(const Duration(days: 1)).toIso8601String();
    final to = DateTime(
      now.year,
      now.month,
      now.day,
    ).add(const Duration(days: 14)).toIso8601String();
    final results = await Future.wait([
      AdminOrg.getJson(
        '/organizations/$orgId/bookings/practical?from=$from&to=$to$amp',
      ),
      AdminOrg.getJson('/app/instructors'),
      AdminOrg.getJson('/app/vehicles'),
      AdminOrg.getJson(
        // Oddiy + qayta tayyorlash guruhlari (nazariy/amaliy)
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
      _practical = AdminOrg.asList(
        results[0].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _instructors = AdminOrg.asList(
        results[1].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _vehicles = AdminOrg.asList(
        results[2].data,
      ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      // Nazariy darsga faqat o‘qishi davom etayotgan guruhlar
      _groups = AdminOrg.asList(results[3].data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .where((g) => !isGroupFinished(g))
          .toList();
      _loading = false;
    });
  }

  /// «+ → Tashqi amaliy»: «Tashqi» tabiga o‘tib, checkout formasini ochadi.
  Future<void> _createWalkIn() async {
    if (!_canWalkIn) return;
    _tabs.animateTo(1);
    for (var i = 0; i < 20 && _walkInKey.currentState == null; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
    await _walkInKey.currentState?.openForm();
  }

  Future<void> _createPractical() async {
    // To‘liq qo‘shish/tahrirlash/bekor — mexanik amaliy ekrani
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => const MechanicPracticalScreen(openFormOnStart: true),
      ),
    );
    if (mounted) await _load();
  }

  List<String> _bookingIds(Map<String, dynamic> session) {
    final raw = session['bookingIds'];
    if (raw is List) {
      return raw.map((e) => e.toString()).where((e) => e.isNotEmpty).toList();
    }
    final students = AdminOrg.asList(session['students']);
    return students
        .whereType<Map>()
        .map((e) => e['bookingId']?.toString() ?? '')
        .where((e) => e.isNotEmpty)
        .toList();
  }

  Future<void> _cancelPractical(Map<String, dynamic> session) async {
    final l10n = context.l10n;
    final ids = _bookingIds(session);
    if (ids.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.adminGenericError)));
      return;
    }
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
    final res = await AdminOrg.deleteJson(
      '/organizations/$orgId/bookings/session',
      {'bookingIds': ids},
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(l10n.mechanicDeleted)));
    await _load();
  }

  Future<void> _createTheory() async {
    final l10n = context.l10n;
    if (_groups.isEmpty || _instructors.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.adminGroupTeacherMissing)));
      return;
    }
    String? groupId = _groups.first['id']?.toString();
    String? instructorId = _instructors.first['id']?.toString();
    final title = TextEditingController(text: l10n.adminTheoryLesson);
    final startCtrl = TextEditingController(
      text: DateTime.now()
          .add(const Duration(hours: 1))
          .toIso8601String()
          .substring(0, 16),
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(l10n.adminTheoryLesson),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: title,
                  decoration: InputDecoration(labelText: l10n.adminTitleLabel),
                ),
                DropdownButtonFormField<String>(
                  initialValue: groupId,
                  decoration: InputDecoration(labelText: l10n.groups),
                  items: [
                    for (final g in _groups)
                      DropdownMenuItem(
                        value: g['id']?.toString(),
                        child: Text(
                          g['kind']?.toString() == 'RETRAINING'
                              ? '${g['name'] ?? ''} · Qayta tayyorlash'
                              : (g['name']?.toString() ?? ''),
                        ),
                      ),
                  ],
                  onChanged: (v) => setLocal(() => groupId = v),
                ),
                DropdownButtonFormField<String>(
                  initialValue: instructorId,
                  decoration: InputDecoration(labelText: l10n.adminTeacher),
                  items: [
                    for (final i in _instructors)
                      DropdownMenuItem(
                        value: i['id']?.toString(),
                        child: Text(
                          '${i['lastName'] ?? ''} ${i['firstName'] ?? ''}',
                        ),
                      ),
                  ],
                  onChanged: (v) => setLocal(() => instructorId = v),
                ),
                TextField(
                  controller: startCtrl,
                  decoration: InputDecoration(labelText: l10n.adminStartLabel),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l10n.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l10n.adminCreate),
            ),
          ],
        ),
      ),
    );
    if (ok != true || groupId == null || instructorId == null) return;
    final start = DateTime.tryParse(startCtrl.text.trim());
    if (start == null) return;
    final end = start.add(const Duration(hours: 1));
    final res = await AdminOrg.postJson('/schedules', {
      'groupId': groupId,
      'instructorId': instructorId,
      'lessonType': 'THEORY',
      'title': title.text.trim(),
      'startAt': start.toIso8601String(),
      'endAt': end.toIso8601String(),
    });
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(l10n.adminTheoryCreated)));
  }

  String _fmt(String? iso) {
    if (iso == null) return '—';
    final d = DateTime.tryParse(iso)?.toLocal();
    if (d == null) return iso;
    return '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')} '
        '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }

  String _person(Map? p) {
    if (p == null) return '—';
    final name = '${p['lastName'] ?? ''} ${p['firstName'] ?? ''}'.trim();
    return name.isEmpty ? '—' : name;
  }

  bool _canSwapSession(Map<String, dynamic> session) {
    if (!RoleAccess.canManageSchedule(_user)) return false;
    final start = DateTime.tryParse(session['startAt']?.toString() ?? '');
    if (start == null) return false;
    return start.toLocal().isAfter(DateTime.now());
  }

  Future<void> _openPracticalSession(Map<String, dynamic> session) async {
    final l10n = context.l10n;
    final students = AdminOrg.asList(
      session['students'],
    ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final canSwap = _canSwapSession(session);
    final canCancel = RoleAccess.canManageSchedule(_user);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _fmt(session['startAt']?.toString()),
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: AppColors.text,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${_person(session['instructor'] as Map?)} · ${formatPlate((session['vehicle'] as Map?)?['plateNumber']).ifEmpty('—')}',
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
                if (canSwap) ...[
                  const SizedBox(height: 8),
                  Text(
                    l10n.groupLeaderSwapCard,
                    style: TextStyle(
                      color: AppColors.accent,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                if (students.isEmpty)
                  Text(
                    l10n.adminPracticalEmpty,
                    style: TextStyle(color: AppColors.textMuted),
                  )
                else
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.of(ctx).size.height * 0.45,
                    ),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: students.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        final st = students[i];
                        final group = (st['group'] as Map?)?['name']
                            ?.toString();
                        return PremiumCard(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _person(st),
                                      style: TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.text,
                                      ),
                                    ),
                                    if (group != null && group.isNotEmpty)
                                      Text(
                                        group,
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: AppColors.textMuted,
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              if (canSwap)
                                TextButton(
                                  onPressed: () async {
                                    Navigator.pop(ctx);
                                    await _swapStudent(
                                      session: session,
                                      student: st,
                                    );
                                  },
                                  child: Text(l10n.groupLeaderSwapAction),
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                if (canCancel) ...[
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      await _cancelPractical(session);
                    },
                    icon: const Icon(Icons.delete_outline_rounded),
                    label: Text(l10n.mechanicPracticalDeleteTitle),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppColors.danger,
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

  Future<void> _swapStudent({
    required Map<String, dynamic> session,
    required Map<String, dynamic> student,
  }) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final bookingId = student['bookingId']?.toString();
    if (bookingId == null || bookingId.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.adminGenericError)));
      return;
    }
    final day = (session['startAt']?.toString() ?? '').split('T').first;
    final bq = AdminOrg.branchQuery(leadingAmp: true);
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/bookings/group-leader/swaps?date=${Uri.encodeComponent(day)}$bq',
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    final data = res.data is Map
        ? Map<String, dynamic>.from(res.data as Map)
        : <String, dynamic>{};
    final candidates = AdminOrg.asList(
      data['swapCandidates'],
    ).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final sessionStudentIds = AdminOrg.asList(session['students'])
        .whereType<Map>()
        .map((e) => e['id']?.toString())
        .whereType<String>()
        .toSet();
    final allOptions = candidates.where((c) {
      final id = c['id']?.toString();
      if (id == null || sessionStudentIds.contains(id)) return false;
      return true;
    }).toList();
    if (allOptions.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.groupLeaderNoSwapCandidates)));
      return;
    }

    final groupChoices = <MapEntry<String, String>>[];
    final seenGroups = <String>{};
    for (final c in allOptions) {
      final g = c['group'] as Map?;
      final gid = g?['id']?.toString();
      final gname = g?['name']?.toString();
      if (gid == null || gid.isEmpty || !seenGroups.add(gid)) continue;
      groupChoices.add(
        MapEntry(gid, (gname == null || gname.isEmpty) ? gid : gname),
      );
    }
    groupChoices.sort((a, b) => a.value.compareTo(b.value));

    final preferredGroup = (student['group'] as Map?)?['id']?.toString() ?? '';
    String filterGroupId = preferredGroup;
    if (filterGroupId.isEmpty ||
        !groupChoices.any((g) => g.key == filterGroupId)) {
      filterGroupId = groupChoices.isNotEmpty ? groupChoices.first.key : '';
    }

    List<Map<String, dynamic>> filtered() {
      if (filterGroupId.isEmpty) return allOptions;
      return allOptions.where((c) {
        return (c['group'] as Map?)?['id']?.toString() == filterGroupId;
      }).toList();
    }

    var options = filtered();
    String? selected = options.isNotEmpty
        ? options.first['id']?.toString()
        : allOptions.first['id']?.toString();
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
            options = filtered();
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.groupLeaderSwapTitle,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.groupLeaderSwapSubtitle(_person(student)),
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  if (groupChoices.length > 1) ...[
                    const SizedBox(height: 14),
                    Text(
                      l10n.notifyStudentsGroup,
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    DropdownButtonFormField<String>(
                      initialValue: filterGroupId.isEmpty
                          ? null
                          : filterGroupId,
                      decoration: const InputDecoration(
                        isDense: true,
                        border: OutlineInputBorder(),
                      ),
                      items: [
                        for (final g in groupChoices)
                          DropdownMenuItem(value: g.key, child: Text(g.value)),
                      ],
                      onChanged: (v) {
                        setLocal(() {
                          filterGroupId = v ?? '';
                          options = filtered();
                          selected = options.isNotEmpty
                              ? options.first['id']?.toString()
                              : null;
                        });
                      },
                    ),
                  ],
                  const SizedBox(height: 14),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.of(ctx).size.height * 0.45,
                    ),
                    child: options.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.symmetric(vertical: 16),
                            child: Text(
                              l10n.groupLeaderNoSwapCandidates,
                              style: TextStyle(color: AppColors.textMuted),
                            ),
                          )
                        : ListView.separated(
                            shrinkWrap: true,
                            itemCount: options.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(height: 6),
                            itemBuilder: (_, i) {
                              final c = options[i];
                              final id = c['id']?.toString();
                              final g = (c['group'] as Map?)?['name']
                                  ?.toString();
                              return RadioListTile<String>(
                                value: id ?? '',
                                groupValue: selected,
                                onChanged: (v) => setLocal(() => selected = v),
                                title: Text(_person(c)),
                                subtitle: g == null || g.isEmpty
                                    ? null
                                    : Text(g),
                                dense: true,
                              );
                            },
                          ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: selected == null || selected!.isEmpty
                        ? null
                        : () => Navigator.pop(ctx, true),
                    child: Text(l10n.groupLeaderSwapConfirm),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (ok != true || selected == null) return;
    final swap = await AdminOrg.postJson(
      '/organizations/$orgId/bookings/group-leader/swap-student',
      {'bookingId': bookingId, 'newStudentId': selected},
    );
    if (!mounted) return;
    if (!swap.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(swap.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(l10n.groupLeaderSwapDone)));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final canManage = RoleAccess.canManageSchedule(_user);
    return AdminPageScaffold(
      title: l10n.adminScheduleTitle,
      floatingActionButton: canManage || _canWalkIn
          ? FloatingActionButton(
              onPressed: () async {
                final choice = await showModalBottomSheet<String>(
                  context: context,
                  builder: (ctx) => SafeArea(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (canManage)
                          ListTile(
                            leading: const Icon(Icons.directions_car),
                            title: Text(l10n.adminPracticalLesson),
                            subtitle: Text(l10n.mechanicPracticalAdd),
                            onTap: () => Navigator.pop(ctx, 'practical'),
                          ),
                        if (canManage)
                          ListTile(
                            leading: const Icon(Icons.menu_book),
                            title: Text(l10n.adminTheoryLesson),
                            onTap: () => Navigator.pop(ctx, 'theory'),
                          ),
                        if (_canWalkIn)
                          ListTile(
                            leading: const Icon(Icons.point_of_sale_outlined),
                            title: Text(l10n.adminWalkInLesson),
                            onTap: () => Navigator.pop(ctx, 'walkin'),
                          ),
                      ],
                    ),
                  ),
                );
                if (choice == 'practical') await _createPractical();
                if (choice == 'theory') await _createTheory();
                if (choice == 'walkin') await _createWalkIn();
              },
              child: const Icon(Icons.add),
            )
          : null,
      body: Column(
        children: [
          TabBar(
            controller: _tabs,
            labelColor: AppColors.accent,
            unselectedLabelColor: AppColors.textMuted,
            tabs: [
              Tab(text: l10n.adminTabPractical),
              if (_canWalkIn) Tab(text: l10n.adminTabWalkIn),
              Tab(text: l10n.adminTabInfo),
            ],
          ),
          if (_error != null) AdminErrorBanner(message: _error!),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabs,
                    children: [
                      Column(
                        children: [
                          Expanded(
                            child: _practical.isEmpty
                                ? AdminEmpty(
                                    message: l10n.adminPracticalEmpty,
                                    onRetry: _load,
                                  )
                                : RefreshIndicator(
                                    onRefresh: _load,
                                    child: ListView.separated(
                                      padding: const EdgeInsets.all(16),
                                      itemCount: _practical.length,
                                      separatorBuilder: (_, _) =>
                                          const SizedBox(height: 8),
                                      itemBuilder: (_, i) {
                                        final s = _practical[i];
                                        final instructor =
                                            s['instructor'] as Map?;
                                        final vehicle = s['vehicle'] as Map?;
                                        final canSwap = _canSwapSession(s);
                                        return PremiumCard(
                                          padding: const EdgeInsets.all(14),
                                          onTap: () => _openPracticalSession(s),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                children: [
                                                  ListNo(i + 1),
                                                  Expanded(
                                                    child: Text(
                                                      _fmt(
                                                        s['startAt']
                                                            ?.toString(),
                                                      ),
                                                      style: TextStyle(
                                                        fontWeight:
                                                            FontWeight.w800,
                                                        color: AppColors.text,
                                                      ),
                                                    ),
                                                  ),
                                                  if (canManage)
                                                    IconButton(
                                                      tooltip:
                                                          l10n.deleteAction,
                                                      icon: Icon(
                                                        Icons
                                                            .delete_outline_rounded,
                                                        color: AppColors.danger,
                                                        size: 22,
                                                      ),
                                                      onPressed: () =>
                                                          _cancelPractical(s),
                                                    )
                                                  else
                                                    Icon(
                                                      Icons
                                                          .chevron_right_rounded,
                                                      color:
                                                          AppColors.textLight,
                                                      size: 20,
                                                    ),
                                                ],
                                              ),
                                              const SizedBox(height: 4),
                                              Text(
                                                '${instructor?['lastName'] ?? ''} ${instructor?['firstName'] ?? ''} · ${formatPlate(vehicle?['plateNumber']).ifEmpty('—')}',
                                                style: TextStyle(
                                                  fontSize: 12.5,
                                                  color: AppColors.textMuted,
                                                ),
                                              ),
                                              Text(
                                                l10n.adminOccupancy(
                                                  '${s['occupancy'] ?? 0}',
                                                  '${s['capacity'] ?? 1}',
                                                ),
                                                style: TextStyle(
                                                  fontSize: 12.5,
                                                  color: AppColors.textMuted,
                                                ),
                                              ),
                                              if (canSwap) ...[
                                                const SizedBox(height: 6),
                                                Text(
                                                  l10n.groupLeaderSwapAction,
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w700,
                                                    color: AppColors.accent,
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
                      ),
                      if (_canWalkIn)
                        AdminWalkInsTab(key: _walkInKey, user: _user),
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          PremiumCard(
                            padding: const EdgeInsets.all(14),
                            child: Text(
                              l10n.adminScheduleSummary(
                                '${_instructors.length}',
                                '${_vehicles.length}',
                                '${_groups.length}',
                              ),
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.text,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            l10n.adminScheduleHint,
                            style: TextStyle(color: AppColors.textMuted),
                          ),
                        ],
                      ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
