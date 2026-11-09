import 'package:flutter/material.dart';

import '../l10n/l10n.dart';

/// Global navigator so location permission can show a disclosure
/// before the system dialog, without a screen BuildContext.
class AppNavigator {
  static final key = GlobalKey<NavigatorState>();
}

/// Play policy: a full-screen disclosure that location data is collected,
/// then the runtime permission dialog immediately after the user agrees.
class LocationDisclosure {
  static Future<bool> ask() async {
    final context = await _context();
    if (context == null || !context.mounted) return false;
    final l10n = AppLocalizations.of(context);
    final agreed = await showGeneralDialog<bool>(
      context: context,
      barrierDismissible: false,
      barrierLabel: l10n.t('locDisclosureTitle'),
      barrierColor: Colors.black54,
      transitionDuration: Duration.zero,
      pageBuilder: (dialogContext, _, _) {
        return _DisclosurePage(
          title: l10n.t('locDisclosureTitle'),
          body: l10n.t('locDisclosureBody'),
          agree: l10n.t('locDisclosureAgree'),
          decline: l10n.t('locDisclosureDecline'),
        );
      },
    );
    return agreed == true;
  }

  static Future<BuildContext?> _context() async {
    for (var i = 0; i < 30; i++) {
      final context = AppNavigator.key.currentContext;
      if (context != null && context.mounted) return context;
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
    return null;
  }
}

class _DisclosurePage extends StatelessWidget {
  const _DisclosurePage({
    required this.title,
    required this.body,
    required this.agree,
    required this.decline,
  });

  final String title;
  final String body;
  final String agree;
  final String decline;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return PopScope(
      canPop: false,
      child: Material(
        color: theme.colorScheme.surface,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(
                  Icons.location_on_rounded,
                  size: 56,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(height: 20),
                Text(
                  title,
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    height: 1.25,
                  ),
                ),
                const SizedBox(height: 16),
                Expanded(
                  child: SingleChildScrollView(
                    child: Text(
                      body,
                      style: theme.textTheme.titleMedium?.copyWith(
                        height: 1.4,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () => Navigator.of(context).pop(true),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Text(agree),
                  ),
                ),
                TextButton(
                  onPressed: () => Navigator.of(context).pop(false),
                  child: Text(decline),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
