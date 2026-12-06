import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../constants/app_brand.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/auth_actions.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/invoice_list.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import 'attendance_screen.dart';
import 'grades_screen.dart';
import 'profile/staff_notifications_inbox_screen.dart';
import 'profile/staff_profile_screens.dart';
import 'timetable_screen.dart';

/// Ota-ona kabineti: farzandlar almashtirgichi, bugungi darslar, davomat, baholar, to‘lovlar.
class ParentHomeScreen extends StatefulWidget {
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;

  const ParentHomeScreen({super.key, this.onLanguageChanged, this.onThemeChanged});

  @override
  State<ParentHomeScreen> createState() => _ParentHomeScreenState();
}

class _ParentHomeScreenState extends State<ParentHomeScreen> {
  int _tab = 0;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  List<Map<String, dynamic>> _children = [];
  String? _childId;
  int _unreadCount = 0;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;

  // Tanlangan farzand bo‘yicha
  bool _childLoading = false;
  Map<String, dynamic>? _timetable;
  Map<String, dynamic>? _attendance;

  @override
  void initState() {
    super.initState();
    _loadPrefs();
    _load();
  }

  Future<void> _loadPrefs() async {
    final lang = await AppPreferences.getLanguage();
    final theme = await AppPreferences.getThemeMode();
    if (!mounted) return;
    setState(() {
      _language = lang;
      _themeMode = theme;
    });
  }

  Map<String, dynamic>? get _child {
    for (final c in _children) {
      if (c['id'] == _childId) return c;
    }
    return null;
  }

  String _childName(Map<String, dynamic>? c) =>
      c == null ? '' : '${c['firstName'] ?? ''} ${c['lastName'] ?? ''}'.trim();

  String get _base => '/app/parent/children/$_childId';

  Future<void> _load() async {
    final failMsg = context.l10n.lessonLoadFailed;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        ApiClient.get('/app/me'),
        ApiClient.get('/app/parent/children'),
      ]);
      if (results[1].statusCode != 200) {
        throw Exception(ApiClient.messageFromBody(results[1].body) ?? failMsg);
      }
      final me = results[0].statusCode == 200
          ? jsonDecode(results[0].body) as Map<String, dynamic>
          : null;
      final list = (jsonDecode(results[1].body) as List<dynamic>).cast<Map<String, dynamic>>();
      if (!mounted) return;
      setState(() {
        _user = me;
        _children = list;
        if (_childId == null || !list.any((c) => c['id'] == _childId)) {
          _childId = list.isEmpty ? null : list.first['id']?.toString();
        }
      });
      await _loadChild();
    } catch (e) {
      if (mounted) _error = e.toString().replaceFirst('Exception: ', '');
    }
    if (mounted) setState(() => _loading = false);
    unawaited(_loadUnreadCount());
  }

  Future<void> _loadChild() async {
    if (_childId == null) return;
    setState(() => _childLoading = true);
    final results = await Future.wait([
      ApiClient.get('$_base/timetable'),
      ApiClient.get('$_base/attendance'),
    ]);
    if (!mounted) return;
    setState(() {
      _timetable = results[0].statusCode == 200
          ? jsonDecode(results[0].body) as Map<String, dynamic>
          : null;
      _attendance = results[1].statusCode == 200
          ? jsonDecode(results[1].body) as Map<String, dynamic>
          : null;
      _childLoading = false;
    });
  }

  Future<void> _loadUnreadCount() async {
    try {
      final res = await ApiClient.get('/app/notifications/unread-count');
      if (res.statusCode != 200 || !mounted) return;
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() => _unreadCount = (body['count'] as num?)?.toInt() ?? 0);
    } catch (_) {}
  }

  Future<void> _openPage(Widget page) async {
    await Navigator.push<void>(context, MaterialPageRoute(builder: (_) => page));
    if (mounted) unawaited(_loadUnreadCount());
  }

  void _selectChild(String id) {
    if (id == _childId) return;
    setState(() {
      _childId = id;
      _timetable = null;
      _attendance = null;
    });
    unawaited(_loadChild());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumTabShell(
      title: _tab == 0 ? AppBrand.name : l10n.tabProfile,
      subtitle: _tab == 0 ? l10n.parentHomeSubtitle : l10n.roleLabel('PARENT'),
      headerTrailing: _tab == 0
          ? IconButton(
              tooltip: l10n.notificationsInbox,
              onPressed: () => _openPage(const StaffNotificationsInboxScreen()),
              icon: Badge(
                isLabelVisible: _unreadCount > 0,
                label: Text(_unreadCount > 99 ? '99+' : '$_unreadCount'),
                child: const Icon(Icons.notifications_outlined),
              ),
            )
          : null,
      tabIndex: _tab,
      onTabChanged: (i) => setState(() => _tab = i),
      destinations: [
        NavigationDestination(
          icon: const Icon(Icons.family_restroom_outlined),
          selectedIcon: const Icon(Icons.family_restroom_rounded),
          label: l10n.studentTabHome,
        ),
        NavigationDestination(
          icon: const Icon(Icons.person_outline),
          selectedIcon: const Icon(Icons.person_rounded),
          label: l10n.tabProfile,
        ),
      ],
      body: _loading && _children.isEmpty
          ? LoadingView(message: l10n.loading)
          : _error != null && _children.isEmpty
              ? ErrorState(subtitle: _error, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.accent,
                  child: _tab == 0 ? _buildHome() : _buildProfile(),
                ),
    );
  }

  Widget _buildHome() {
    final l10n = context.l10n;
    if (_children.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        children: [
          PremiumCard(
            child: EmptyState(
              icon: Icons.family_restroom_outlined,
              title: l10n.parentNoChildren,
              subtitle: l10n.parentNoChildrenHint,
            ),
          ),
        ],
      );
    }
    final child = _child;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        if (_children.length > 1) ...[
          SizedBox(
            height: 40,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _children.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final c = _children[i];
                final id = c['id']?.toString() ?? '';
                return ChoiceChip(
                  label: Text('${c['firstName'] ?? ''}'),
                  selected: id == _childId,
                  onSelected: (_) => _selectChild(id),
                );
              },
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (child != null) _childHeader(child),
        const SizedBox(height: 12),
        _statsRow(child),
        const SizedBox(height: 12),
        _todayLessons(),
        const SizedBox(height: 12),
        _menu(child),
      ],
    );
  }

  Widget _childHeader(Map<String, dynamic> c) {
    final first = '${c['firstName'] ?? ''}';
    final group = (c['group'] as Map?)?['name']?.toString();
    return ProfileHeader(
      name: _childName(c),
      subtitle: group ?? '',
      initial: first.isNotEmpty ? first.substring(0, 1) : '?',
      trailing: StatusChip(
        label: context.l10n.roleLabel('STUDENT'),
        color: AppColors.accent,
        bg: AppColors.accentSoft,
      ),
    );
  }

  Widget _statsRow(Map<String, dynamic>? child) {
    final l10n = context.l10n;
    final year = _attendance?['year'] as Map<String, dynamic>?;
    final rate = year?['attendanceRate'];
    final absent = (year?['absent'] as num?)?.toInt() ?? 0;
    final debt = (child?['debt'] as num?) ?? 0;
    Widget tile(String label, String value, Color color) => Expanded(
          child: PremiumCard(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
                const SizedBox(height: 4),
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: color),
                ),
              ],
            ),
          ),
        );
    return Row(
      children: [
        tile(
          l10n.parentAttendanceYear,
          rate == null ? '—' : '$rate%',
          rate is num && rate < 75 ? AppColors.danger : AppColors.success,
        ),
        const SizedBox(width: 8),
        tile(l10n.parentAbsences, '$absent', absent > 0 ? AppColors.danger : AppColors.textMuted),
        const SizedBox(width: 8),
        tile(
          l10n.debt,
          debt > 0 ? l10n.formatMoney(debt) : l10n.parentNoDebt,
          debt > 0 ? AppColors.danger : AppColors.success,
        ),
      ],
    );
  }

  Widget _todayLessons() {
    final l10n = context.l10n;
    if (_childLoading && _timetable == null) {
      return const PremiumCard(child: SizedBox(height: 60, child: LoadingView()));
    }
    final today = DateTime.now().weekday;
    final periods = {
      for (final p in (_timetable?['periods'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>())
        (p['number'] as num?)?.toInt(): p,
    };
    final entries = (_timetable?['entries'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>()
        .where((e) => e['dayOfWeek'] == today)
        .toList();
    return PremiumCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.parentTodayLessons, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
          const SizedBox(height: 8),
          if (entries.isEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(l10n.parentNoLessonsToday, style: TextStyle(color: AppColors.textMuted)),
            )
          else
            ...entries.map((e) {
              final n = (e['periodNumber'] as num?)?.toInt();
              final p = periods[n];
              final teacher = e['teacher'] as Map?;
              final room = (e['room'] as Map?)?['name'];
              final sub = [
                if (p != null) '${p['startTime']}–${p['endTime']}',
                if (teacher != null) '${teacher['lastName'] ?? ''} ${teacher['firstName'] ?? ''}'.trim(),
                if (room != null) '$room',
              ].join(' · ');
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 14,
                      backgroundColor: AppColors.primarySoft,
                      child: Text('${n ?? ''}', style: TextStyle(fontSize: 12, color: AppColors.primary, fontWeight: FontWeight.w700)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${(e['subject'] as Map?)?['name'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          if (sub.isNotEmpty)
                            Text(sub, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _menu(Map<String, dynamic>? child) {
    final l10n = context.l10n;
    final name = _childName(child);
    return PremiumCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Column(
        children: [
          SettingsTile(
            icon: Icons.fact_check_outlined,
            iconColor: AppColors.success,
            iconBg: AppColors.successSoft,
            title: l10n.attTitle,
            subtitle: l10n.attLast30,
            onTap: () => _openPage(AttendanceScreen(apiPath: '$_base/attendance', subtitleOverride: name)),
          ),
          Divider(height: 1, indent: 56, color: AppColors.border),
          SettingsTile(
            icon: Icons.grade_outlined,
            iconColor: AppColors.primary,
            iconBg: AppColors.primarySoft,
            title: l10n.gradesTitle,
            subtitle: l10n.gradesSubtitle,
            onTap: () => _openPage(GradesScreen(apiPath: '$_base/grades', subtitleOverride: name)),
          ),
          Divider(height: 1, indent: 56, color: AppColors.border),
          SettingsTile(
            icon: Icons.calendar_view_week_rounded,
            iconColor: AppColors.accent,
            iconBg: AppColors.accentSoft,
            title: l10n.timetableTitle,
            subtitle: l10n.timetableSubtitle,
            onTap: () => _openPage(TimetableScreen(apiPath: '$_base/timetable')),
          ),
          Divider(height: 1, indent: 56, color: AppColors.border),
          SettingsTile(
            icon: Icons.payments_outlined,
            iconColor: AppColors.warning,
            iconBg: AppColors.warningSoft,
            title: l10n.studentPayments,
            subtitle: l10n.parentFinanceSubtitle,
            onTap: () => _openPage(ParentFinanceScreen(apiPath: '$_base/finance', childName: name)),
          ),
        ],
      ),
    );
  }

  Widget _buildProfile() {
    final l10n = context.l10n;
    final first = (_user?['firstName'] as String?)?.trim() ?? '';
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        ProfileHeader(
          name: '${_user?['firstName'] ?? ''} ${_user?['lastName'] ?? ''}'.trim(),
          subtitle: _user?['phone']?.toString() ?? '',
          initial: first.isNotEmpty ? first.substring(0, 1) : 'O',
          trailing: StatusChip(
            label: l10n.roleLabel('PARENT'),
            color: AppColors.accent,
            bg: AppColors.accentSoft,
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Column(
            children: [
              SettingsTile(
                icon: Icons.language_rounded,
                iconColor: AppColors.sky,
                iconBg: AppColors.primarySoft,
                title: l10n.language,
                subtitle: _language.label,
                onTap: () async {
                  await Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StaffProfileLanguageScreen(
                        onChanged: (lang) {
                          widget.onLanguageChanged?.call(lang);
                          if (mounted) setState(() => _language = lang);
                        },
                      ),
                    ),
                  );
                },
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.dark_mode_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.theme,
                subtitle: _themeMode.label(l10n),
                onTap: () async {
                  await Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StaffProfileThemeScreen(
                        onChanged: (mode) {
                          widget.onThemeChanged?.call(mode);
                          if (mounted) setState(() => _themeMode = mode);
                        },
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.logout_rounded,
            iconColor: AppColors.danger,
            iconBg: AppColors.dangerSoft,
            title: l10n.logout,
            subtitle: l10n.studentLogoutSubtitle,
            trailing: const SizedBox.shrink(),
            onTap: () => AuthActions.logout(),
          ),
        ),
      ],
    );
  }
}

/// Farzandning oylik to‘lovlari va qarzi (faqat ko‘rish).
class ParentFinanceScreen extends StatefulWidget {
  final String apiPath;
  final String childName;

  const ParentFinanceScreen({super.key, required this.apiPath, required this.childName});

  @override
  State<ParentFinanceScreen> createState() => _ParentFinanceScreenState();
}

class _ParentFinanceScreenState extends State<ParentFinanceScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _data;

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
    final res = await ApiClient.get(widget.apiPath);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.statusCode == 200) {
        _data = jsonDecode(res.body) as Map<String, dynamic>;
      } else {
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.lessonLoadFailed;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final payments = (_data?['payments'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final debt = (_data?['debt'] as num?) ?? 0;
    Widget row(String label, String value, {Color? color}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            children: [
              Expanded(child: Text(label, style: TextStyle(color: AppColors.textMuted))),
              Text(value, style: TextStyle(fontWeight: FontWeight.w700, color: color)),
            ],
          ),
        );
    return PremiumScaffold(
      title: l10n.studentPayments,
      subtitle: widget.childName,
      body: _loading
          ? const LoadingView()
          : _error != null
              ? ErrorState(subtitle: _error, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                    children: [
                      PremiumCard(
                        child: Column(
                          children: [
                            if (_data?['monthlyFee'] != null) row(l10n.coursePrice, l10n.formatMoney(_data?['monthlyFee'])),
                            row(l10n.t('billedTotal'), l10n.formatMoney(_data?['totalFee'])),
                            row(l10n.paid, l10n.formatMoney(_data?['paidAmount']), color: AppColors.success),
                            row(
                              l10n.debt,
                              debt > 0 ? l10n.formatMoney(debt) : l10n.parentNoDebt,
                              color: debt > 0 ? AppColors.danger : AppColors.success,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(l10n.t('monthlyInvoices'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      const SizedBox(height: 8),
                      InvoiceList(invoices: InvoiceList.parse(_data?['invoices'])),
                      const SizedBox(height: 16),
                      Text(l10n.parentPaymentsHistory, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      const SizedBox(height: 8),
                      if (payments.isEmpty)
                        PremiumCard(
                          child: EmptyState(icon: Icons.payments_outlined, title: l10n.noPayments),
                        )
                      else
                        ...payments.map((p) {
                          final at = AppDateTime.tryParseLocal('${p['paidAt'] ?? p['createdAt'] ?? ''}');
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: PremiumCard(
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(l10n.formatMoney(p['amount']), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                                  const SizedBox(height: 2),
                                  Text(
                                    [
                                      l10n.paymentStatusLabel('${p['status']}'),
                                      if (at != null) AppDateTime.date(at),
                                      if ((p['description'] ?? '').toString().isNotEmpty) '${p['description']}',
                                    ].join(' · '),
                                    style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                                  ),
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
