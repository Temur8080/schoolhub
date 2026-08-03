import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/auth_actions.dart';
import '../theme/app_colors.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

class PendingApprovalScreen extends StatefulWidget {
  final VoidCallback? onApproved;

  const PendingApprovalScreen({super.key, this.onApproved});

  @override
  State<PendingApprovalScreen> createState() => _PendingApprovalScreenState();
}

class _PendingApprovalScreenState extends State<PendingApprovalScreen> {
  Timer? _timer;
  bool _checking = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _checkStatus();
    _timer = Timer.periodic(const Duration(seconds: 12), (_) => _checkStatus());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _checkStatus() async {
    if (_checking) return;
    setState(() {
      _checking = true;
      _error = null;
    });
    try {
      final res = await ApiClient.get('/app/me');
      if (res.statusCode == 200) {
        final me = jsonDecode(res.body) as Map<String, dynamic>;
        final status = me['onboardingStatus'] as String? ?? 'PENDING_APPROVAL';
        final token = await ApiClient.getToken();
        final user = await ApiClient.getUser();
        if (token != null && user != null) {
          await ApiClient.setToken(token, {...user, ...me});
        }
        if (status == 'APPROVED') {
          _timer?.cancel();
          if (mounted) widget.onApproved?.call();
          return;
        }
        if (status == 'REJECTED') {
          if (mounted) {
            final rejected = context.l10n.pendingRejected;
            setState(() {
              _error = rejected;
            });
          }
        }
      } else if (res.statusCode == 401 || res.statusCode == 403) {
        await AuthActions.logout();
      }
    } catch (_) {
      if (mounted) {
        final msg = context.l10n.statusCheckFailed;
        setState(() => _error = msg);
      }
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.pendingTitle,
      subtitle: l10n.pendingSubtitle,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: PremiumCard(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    color: AppColors.warningSoft,
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Icon(
                    Icons.hourglass_top_rounded,
                    size: 30,
                    color: AppColors.warning,
                  ),
                ),
                const SizedBox(height: 18),
                Text(
                  l10n.pendingTitle,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(height: 8),
                Text(
                  l10n.pendingSentBody,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: AppColors.textMuted,
                    height: 1.45,
                    fontSize: 13.5,
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 14),
                  PremiumAlert(message: _error!),
                ],
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: _checking ? null : _checkStatus,
                    icon: _checking
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.refresh_rounded, size: 18),
                    label: Text(
                      _checking ? l10n.statusChecking : l10n.refresh,
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: TextButton(
                    onPressed: () => AuthActions.logout(),
                    child: Text(
                      l10n.logout,
                      style: TextStyle(color: AppColors.danger),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
