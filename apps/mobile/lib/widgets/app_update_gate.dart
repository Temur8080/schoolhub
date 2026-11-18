import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/app_preferences.dart';
import '../services/app_update_service.dart';

/// Ilova yangilanishi:
///  • yangi versiya chiqsa — kirgan foydalanuvchiga tepada yopiladigan banner;
///  • `forceUpdate` (build < minBuild) bo‘lsa — hamma narsani yopuvchi majburiy ekran.
///
/// `MaterialApp.builder` ichiga o‘raladi. Daraxt tuzilmasi doim bir xil —
/// banner chiqib-yo‘qolganda Navigator holati yo‘qolmaydi.
class AppUpdateGate extends StatefulWidget {
  final Widget child;

  /// Banner faqat kirgan (login + PIN) foydalanuvchiga ko‘rsatiladi.
  /// Majburiy yangilash esa har doim ishlaydi.
  final bool showBanner;

  const AppUpdateGate({
    super.key,
    required this.child,
    required this.showBanner,
  });

  @override
  State<AppUpdateGate> createState() => _AppUpdateGateState();
}

class _AppUpdateGateState extends State<AppUpdateGate>
    with WidgetsBindingObserver {
  static const _recheckAfter = Duration(minutes: 10);

  AppVersionInfo? _info;
  int _dismissedBuild = 0;
  DateTime? _lastCheck;
  bool _checking = false;
  bool _openFailed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_refresh());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    final last = _lastCheck;
    // Majburiy ekran ochiq bo‘lsa — har qaytishda, aks holda kamida 10 daqiqada bir
    final forced = _info?.forceUpdate ?? false;
    if (forced || last == null || DateTime.now().difference(last) > _recheckAfter) {
      unawaited(_refresh());
    }
  }

  Future<void> _refresh() async {
    if (_checking) return;
    _checking = true;
    try {
      final info = await AppUpdateService.check();
      final dismissed = await AppPreferences.updateBannerDismissedBuild();
      if (!mounted) return;
      setState(() {
        _info = info;
        _dismissedBuild = dismissed;
        _lastCheck = DateTime.now();
      });
    } catch (_) {
      // Tarmoq xatosi — hech narsa ko‘rsatmaymiz (majburiy ekran ham chiqmaydi)
    } finally {
      _checking = false;
    }
  }

  Future<void> _openStore() async {
    final info = _info;
    if (info == null) return;
    bool ok;
    try {
      ok = await AppUpdateService.openStore(info);
    } catch (_) {
      ok = false;
    }
    if (mounted) setState(() => _openFailed = !ok);
  }

  Future<void> _dismiss() async {
    final info = _info;
    if (info == null) return;
    setState(() => _dismissedBuild = info.latestBuild);
    await AppPreferences.setUpdateBannerDismissedBuild(info.latestBuild);
  }

  @override
  Widget build(BuildContext context) {
    final info = _info;
    final forced = info?.forceUpdate ?? false;
    final bannerVisible = !forced &&
        widget.showBanner &&
        info != null &&
        info.updateAvailable &&
        _dismissedBuild < info.latestBuild;

    final mq = MediaQuery.of(context);
    return Stack(
      fit: StackFit.expand,
      children: [
        Column(
          children: [
            if (bannerVisible)
              _UpdateBanner(
                topInset: mq.padding.top,
                version: info.latestVersion,
                onUpdate: _openStore,
                onClose: _dismiss,
              )
            else
              const SizedBox.shrink(),
            Expanded(
              child: MediaQuery(
                // Banner status bar o‘rnini egallaydi — ichki ekran yana qo‘shmasin
                data: bannerVisible ? mq.removePadding(removeTop: true) : mq,
                child: widget.child,
              ),
            ),
          ],
        ),
        if (forced)
          Positioned.fill(
            child: _ForceUpdateView(
              failed: _openFailed,
              onUpdate: _openStore,
            ),
          ),
      ],
    );
  }
}

class _UpdateBanner extends StatelessWidget {
  final double topInset;
  final String version;
  final VoidCallback onUpdate;
  final VoidCallback onClose;

  const _UpdateBanner({
    required this.topInset,
    required this.version,
    required this.onUpdate,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scheme = Theme.of(context).colorScheme;
    final fg = scheme.onPrimary;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      // Rangli fon ustida status bar belgilari o‘qilsin
      value: SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness:
            ThemeData.estimateBrightnessForColor(scheme.primary) ==
                    Brightness.dark
                ? Brightness.light
                : Brightness.dark,
        statusBarBrightness: ThemeData.estimateBrightnessForColor(scheme.primary),
      ),
      child: Material(
        color: scheme.primary,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, topInset + 6, 4, 6),
          child: Row(
            children: [
              Icon(Icons.system_update_rounded, color: fg, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  l10n.appUpdateAvailable(version),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: fg,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              TextButton(
                onPressed: onUpdate,
                style: TextButton.styleFrom(
                  foregroundColor: fg,
                  backgroundColor: fg.withValues(alpha: 0.18),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  minimumSize: const Size(0, 34),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                child: Text(
                  l10n.appUpdateNow,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                onPressed: onClose,
                icon: Icon(Icons.close_rounded, color: fg, size: 20),
                visualDensity: VisualDensity.compact,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ForceUpdateView extends StatelessWidget {
  final bool failed;
  final VoidCallback onUpdate;

  const _ForceUpdateView({required this.failed, required this.onUpdate});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Material(
      color: theme.scaffoldBackgroundColor,
      child: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.system_update_rounded,
                  size: 72,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(height: 20),
                Text(
                  l10n.appUpdateRequiredTitle,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  l10n.appUpdateRequiredBody,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium,
                ),
                const SizedBox(height: 28),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: onUpdate,
                    icon: const Icon(Icons.open_in_new_rounded),
                    label: Text(l10n.appUpdateOpenStore),
                  ),
                ),
                if (failed) ...[
                  const SizedBox(height: 12),
                  Text(
                    l10n.appUpdateFailed,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
