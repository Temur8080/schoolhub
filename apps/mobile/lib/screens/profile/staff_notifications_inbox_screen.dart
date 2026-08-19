import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../services/app_preferences.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../fleet_alerts_screen.dart';
import '../mechanic_practical_screen.dart';
import '../student_documents_screen.dart';

class StaffNotificationsInboxScreen extends StatefulWidget {
  const StaffNotificationsInboxScreen({super.key});

  @override
  State<StaffNotificationsInboxScreen> createState() =>
      _StaffNotificationsInboxScreenState();
}

class _StaffNotificationsInboxScreenState
    extends State<StaffNotificationsInboxScreen> {
  bool _loading = true;
  bool _showPrefs = false;
  bool _canInbox = false;
  bool _canFleet = false;
  String? _error;
  List<Map<String, dynamic>> _items = [];
  int _unreadCount = 0;
  bool _markingAll = false;

  bool _fleet = true;
  bool _attendance = true;
  bool _tasks = true;
  bool _prefsLoaded = false;

  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    final user = await ApiClient.getUser();
    final canInbox = RoleAccess.canInAppNotifications(user);
    final canFleet = RoleAccess.canFleet(user);
    await _loadPrefs();
    if (!mounted) return;
    setState(() {
      _canInbox = canInbox;
      _canFleet = canFleet;
      _showPrefs = false;
    });
    if (canInbox) {
      await _loadInbox();
    } else if (mounted) {
      setState(() => _loading = false);
    }
  }

  Future<void> _loadPrefs() async {
    final fleet = await AppPreferences.notifyFleet();
    final attendance = await AppPreferences.notifyAttendance();
    final tasks = await AppPreferences.notifyTasks();
    if (!mounted) return;
    setState(() {
      _fleet = fleet;
      _attendance = attendance;
      _tasks = tasks;
      _prefsLoaded = true;
    });
  }

  Future<void> _loadInbox({bool silent = false}) async {
    if (!_canInbox) return;
    if (!silent) {
      setState(() {
        _loading = _items.isEmpty;
        _error = null;
      });
    }
    try {
      final results = await Future.wait([
        ApiClient.get('/app/notifications'),
        ApiClient.get('/app/notifications/unread-count'),
      ]);
      if (!mounted) return;
      final listRes = results[0];
      final countRes = results[1];

      if (listRes.statusCode == 200) {
        final raw = jsonDecode(listRes.body);
        final list = <Map<String, dynamic>>[];
        if (raw is List) {
          for (final e in raw) {
            if (e is Map<String, dynamic>) {
              list.add(e);
            } else if (e is Map) {
              list.add(Map<String, dynamic>.from(e));
            }
          }
        }
        var unread = 0;
        if (countRes.statusCode == 200) {
          final body = jsonDecode(countRes.body) as Map<String, dynamic>;
          unread = (body['count'] as num?)?.toInt() ?? 0;
        } else {
          unread = list.where((e) => e['readAt'] == null).length;
        }
        setState(() {
          _items = list;
          _unreadCount = unread;
          _loading = false;
          _error = null;
        });
      } else {
        setState(() {
          _loading = false;
          _error = listRes.statusCode == 403
              ? context.l10n.notificationsNoAccess
              : context.l10n.notificationsLoadFailed;
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.notificationsLoadFailed;
      });
    }
  }

  Future<void> _markRead(Map<String, dynamic> item) async {
    final id = item['id'] as String?;
    if (id == null) return;
    final wasUnread = item['readAt'] == null;
    if (wasUnread) {
      setState(() {
        item['readAt'] = DateTime.now().toIso8601String();
        if (_unreadCount > 0) _unreadCount -= 1;
      });
    }
    final res = await ApiClient.patch('/app/notifications/$id/read', {});
    if (!mounted) return;
    if (res.statusCode != 200 && res.statusCode != 201) {
      if (wasUnread) {
        setState(() {
          item['readAt'] = null;
          _unreadCount += 1;
        });
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.notificationsMarkFailed)),
      );
      return;
    }
    if (res.statusCode == 200 || res.statusCode == 201) {
      try {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() {
          item['readAt'] = body['readAt'] ?? item['readAt'];
        });
      } catch (_) {}
    }
  }

  Future<void> _onTapItem(Map<String, dynamic> item) async {
    HapticFeedback.selectionClick();
    await _markRead(item);
    if (!mounted) return;
    final type = item['type']?.toString().toUpperCase();
    var payload = item['payload'];
    if (payload is String && payload.isNotEmpty) {
      try {
        payload = jsonDecode(payload);
      } catch (_) {}
    }
    final isGps = type == 'GPS_ALERT' ||
        (payload is Map && payload['gpsAlertId'] != null);
    if (isGps && _canFleet) {
      await Navigator.push<void>(
        context,
        MaterialPageRoute(
          builder: (_) => PremiumScaffold(
            title: context.l10n.fleetTabAlerts,
            body: const FleetAlertsScreen(
              embedded: false,
              contentPadding: EdgeInsets.fromLTRB(12, 8, 12, 24),
            ),
          ),
        ),
      );
      if (mounted) await _loadInbox(silent: true);
      return;
    }
    final isPractical = type == 'LESSON_REMINDER' &&
        (payload is Map &&
            (payload['lessonType']?.toString() == 'PRACTICAL' ||
                payload['plateNumber'] != null ||
                payload['vehicleId'] != null));
    if (isPractical && RoleAccess.canMechanicDepartures(await ApiClient.getUser())) {
      if (!mounted) return;
      await Navigator.push<void>(
        context,
        MaterialPageRoute(
          builder: (_) => const MechanicPracticalScreen(),
        ),
      );
      if (mounted) await _loadInbox(silent: true);
    }
    if (type == 'CONTRACT' ||
        (payload is Map && payload['contractId'] != null)) {
      final user = await ApiClient.getUser();
      if (!mounted) return;
      if (user?['role']?.toString() == 'STUDENT') {
        await Navigator.push<void>(
          context,
          MaterialPageRoute(
            builder: (_) => const StudentDocumentsScreen(openContract: true),
          ),
        );
      }
      if (mounted) await _loadInbox(silent: true);
    }
  }

  Future<void> _markAllRead() async {
    if (_unreadCount <= 0 || _markingAll) return;
    setState(() => _markingAll = true);
    final res = await ApiClient.post('/app/notifications/read-all', {});
    if (!mounted) return;
    setState(() => _markingAll = false);
    if (res.statusCode == 200 || res.statusCode == 201) {
      setState(() {
        _unreadCount = 0;
        for (final item in _items) {
          item['readAt'] ??= DateTime.now().toIso8601String();
        }
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.notificationsMarkedAll)),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.notificationsMarkFailed)),
      );
    }
  }

  String _formatTime(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    try {
      final dt = DateTime.parse(iso).toLocal();
      return '${dt.day.toString().padLeft(2, '0')}.'
          '${dt.month.toString().padLeft(2, '0')}.'
          '${dt.year} '
          '${dt.hour.toString().padLeft(2, '0')}:'
          '${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return iso;
    }
  }

  IconData _iconFor(Map<String, dynamic> item) {
    final type = item['type']?.toString();
    final payload = item['payload'];
    if (payload is Map &&
        payload['kind']?.toString() == 'mechanic_departure_alert') {
      return Icons.car_crash_rounded;
    }
    if (type == 'LESSON_REMINDER') {
      if (payload is Map &&
          (payload['lessonType']?.toString() == 'PRACTICAL' ||
              payload['plateNumber'] != null ||
              payload['vehicleId'] != null)) {
        return Icons.directions_car_filled_rounded;
      }
      return Icons.school_rounded;
    }
    if (type == 'TEACHER_MESSAGE') {
      return Icons.campaign_rounded;
    }
    if (type == 'CONTRACT') {
      return Icons.description_outlined;
    }
    String? alertType;
    if (payload is Map) {
      alertType = payload['alertType']?.toString();
    }
    switch (alertType) {
      case 'OFF_ROUTE':
        return Icons.alt_route_rounded;
      case 'SPEEDING':
        return Icons.speed_rounded;
      case 'DEVICE_OFFLINE':
        return Icons.gps_off_rounded;
      case 'FUEL_VISIT':
        return Icons.local_gas_station_rounded;
      case 'GEOFENCE_EXIT':
        return Icons.fence_rounded;
      case 'PERSONAL_USE':
        return Icons.person_off_rounded;
      default:
        return Icons.notifications_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final showInbox = !_showPrefs;
    final subtitle = showInbox
        ? (_canInbox
            ? (_unreadCount > 0
                ? l10n.notificationsUnreadCount(_unreadCount)
                : l10n.notificationsInboxSubtitle)
            : l10n.notificationsInboxSubtitle)
        : l10n.notifySubtitle;

    return PremiumScaffold(
      title: l10n.notifications,
      subtitle: subtitle,
      actions: [
        if (_canInbox && showInbox && _unreadCount > 0)
          TextButton(
            onPressed: _markingAll ? null : _markAllRead,
            child: Text(
              l10n.notificationsMarkAllRead,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppColors.accent,
              ),
            ),
          ),
        IconButton(
          tooltip: showInbox ? l10n.notifyPrefsTitle : l10n.notificationsInbox,
          onPressed: () {
            setState(() => _showPrefs = !_showPrefs);
          },
          icon: Icon(
            showInbox
                ? Icons.settings_outlined
                : Icons.notifications_outlined,
            color: AppColors.text,
          ),
        ),
      ],
      body: showInbox ? _buildInbox(l10n) : _buildPrefs(l10n),
    );
  }

  Widget _buildInbox(AppLocalizations l10n) {
    if (!_canInbox) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 48, 16, 24),
        children: [
          Icon(
            Icons.notifications_none_rounded,
            size: 48,
            color: AppColors.textLight,
          ),
          const SizedBox(height: 12),
          Text(
            l10n.notificationsEmpty,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            l10n.notificationsInboxUnavailable,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              color: AppColors.textLight,
              height: 1.4,
            ),
          ),
        ],
      );
    }
    if (_loading) {
      return Center(child: CircularProgressIndicator(color: AppColors.accent));
    }
    if (_error != null && _items.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.danger),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () => _loadInbox(),
                child: Text(l10n.retry),
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () => _loadInbox(),
      color: AppColors.accent,
      child: _items.isEmpty
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 48, 16, 24),
              children: [
                Icon(
                  Icons.notifications_none_rounded,
                  size: 48,
                  color: AppColors.textLight,
                ),
                const SizedBox(height: 12),
                Text(
                  l10n.notificationsEmpty,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textMuted,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  l10n.notificationsEmptyHint,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.textLight,
                    height: 1.4,
                  ),
                ),
              ],
            )
          : ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              itemCount: _items.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final item = _items[index];
                final unread = item['readAt'] == null;
                return PremiumCard(
                  padding: EdgeInsets.zero,
                  child: Material(
                    color: unread
                        ? AppColors.accentSoft.withValues(alpha: 0.45)
                        : Colors.transparent,
                    borderRadius: BorderRadius.circular(16),
                    child: InkWell(
                      onTap: () => _onTapItem(item),
                      borderRadius: BorderRadius.circular(16),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: unread
                                    ? AppColors.warningSoft
                                    : AppColors.bg,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Icon(
                                _iconFor(item),
                                size: 20,
                                color: unread
                                    ? AppColors.warning
                                    : AppColors.textMuted,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          item['title']?.toString() ?? '',
                                          style: TextStyle(
                                            fontWeight: unread
                                                ? FontWeight.w800
                                                : FontWeight.w600,
                                            fontSize: 14,
                                            color: AppColors.text,
                                          ),
                                        ),
                                      ),
                                      if (unread)
                                        Container(
                                          width: 8,
                                          height: 8,
                                          decoration: BoxDecoration(
                                            color: AppColors.accent,
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    item['body']?.toString() ?? '',
                                    style: TextStyle(
                                      fontSize: 13,
                                      color: AppColors.textMuted,
                                      height: 1.35,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    _formatTime(item['createdAt']?.toString()),
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: AppColors.textLight,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
    );
  }

  Widget _buildPrefs(AppLocalizations l10n) {
    if (!_prefsLoaded) {
      return Center(child: CircularProgressIndicator(color: AppColors.accent));
    }
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        if (_canInbox) ...[
          Text(
            l10n.notifyPrefsTitle,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 8),
        ],
        PremiumCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _switchTile(
                l10n.notifyFleetTitle,
                l10n.notifyFleetSubtitle,
                _fleet,
                (v) async {
                  setState(() => _fleet = v);
                  await AppPreferences.setNotifyFleet(v);
                },
              ),
              Divider(height: 1, indent: 16, color: AppColors.border),
              _switchTile(
                l10n.notifyAttendanceTitle,
                l10n.notifyAttendanceSubtitle,
                _attendance,
                (v) async {
                  setState(() => _attendance = v);
                  await AppPreferences.setNotifyAttendance(v);
                },
              ),
              Divider(height: 1, indent: 16, color: AppColors.border),
              _switchTile(
                l10n.notifyTasksTitle,
                l10n.notifyTasksSubtitle,
                _tasks,
                (v) async {
                  setState(() => _tasks = v);
                  await AppPreferences.setNotifyTasks(v);
                },
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(
          l10n.notifySavedOnDevice,
          style: TextStyle(
            fontSize: 12,
            color: AppColors.textMuted,
            height: 1.4,
          ),
        ),
      ],
    );
  }

  Widget _switchTile(
    String title,
    String subtitle,
    bool value,
    ValueChanged<bool> onChanged,
  ) {
    return SwitchListTile(
      title: Text(
        title,
        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
      ),
      subtitle: Text(
        subtitle,
        style: TextStyle(fontSize: 12, color: AppColors.textMuted),
      ),
      value: value,
      activeThumbColor: AppColors.accent,
      onChanged: onChanged,
    );
  }
}
