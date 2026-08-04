import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../screens/profile/staff_notifications_inbox_screen.dart';


class NotificationsBellButton extends StatefulWidget {
  final Map<String, dynamic>? user;
  final String? roleFallback;

  const NotificationsBellButton({
    super.key,
    this.user,
    this.roleFallback,
  });

  @override
  State<NotificationsBellButton> createState() =>
      _NotificationsBellButtonState();
}

class _NotificationsBellButtonState extends State<NotificationsBellButton> {
  int _unread = 0;
  Timer? _poll;


  bool get _canServerInbox =>
      RoleAccess.canInAppNotifications(widget.user, widget.roleFallback);

  @override
  void initState() {
    super.initState();
    if (_canServerInbox) {
      _refresh();
      _poll = Timer.periodic(const Duration(seconds: 120), (_) => _refresh());
    }
  }

  @override
  void didUpdateWidget(covariant NotificationsBellButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    final now =
        RoleAccess.canInAppNotifications(widget.user, widget.roleFallback);
    final was = RoleAccess.canInAppNotifications(
      oldWidget.user,
      oldWidget.roleFallback,
    );
    if (now && !was) {
      _refresh();
      _poll?.cancel();
      _poll = Timer.periodic(const Duration(seconds: 120), (_) => _refresh());
    } else if (!now && was) {
      _poll?.cancel();
      _poll = null;
      if (_unread != 0) setState(() => _unread = 0);
    }
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    if (!_canServerInbox) return;
    try {
      final res = await ApiClient.get('/app/notifications/unread-count');
      if (!mounted || res.statusCode != 200) return;
      final body = jsonDecode(res.body);
      final count = body is Map
          ? (body['count'] as num?)?.toInt() ?? 0
          : 0;
      if (count != _unread) setState(() => _unread = count);
    } catch (_) {}
  }

  Future<void> _open() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const StaffNotificationsInboxScreen(),
      ),
    );
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;

    return Tooltip(
      message: _unread > 0
          ? l10n.notificationsUnreadCount(_unread)
          : l10n.notifications,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: _open,
          customBorder: const CircleBorder(),
          child: Badge(
            isLabelVisible: _unread > 0,
            label: Text(
              _unread > 99 ? '99+' : '$_unread',
              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800),
            ),
            backgroundColor: AppColors.danger,
            child: Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: AppColors.accentSoft,
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: Icon(
                Icons.notifications_outlined,
                size: 22,
                color: AppColors.accent,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
