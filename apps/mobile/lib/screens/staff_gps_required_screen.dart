import 'dart:async';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/staff_location_service.dart';
import '../theme/app_colors.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

class StaffGpsRequiredScreen extends StatefulWidget {
  final VoidCallback onReady;

  const StaffGpsRequiredScreen({super.key, required this.onReady});

  @override
  State<StaffGpsRequiredScreen> createState() => _StaffGpsRequiredScreenState();
}

class _StaffGpsRequiredScreenState extends State<StaffGpsRequiredScreen>
    with WidgetsBindingObserver {
  StaffGpsReadyStatus? _status;
  bool _busy = false;
  Timer? _busyWatchdog;
  Timer? _autoRetry;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _activate();
    _autoRetry = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!_busy && !(_status?.isReady ?? false)) {
        _activate();
      }
    });
  }

  @override
  void dispose() {
    _busyWatchdog?.cancel();
    _autoRetry?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _activate();
    }
  }

  Future<void> _activate() async {
    if (_busy) return;
    setState(() => _busy = true);
    _busyWatchdog?.cancel();
    _busyWatchdog = Timer(const Duration(seconds: 45), () {
      if (!mounted || !_busy) return;
      setState(() {
        _busy = false;
        _status ??= StaffGpsReadyStatus.failed;
      });
    });

    StaffGpsReadyStatus status;
    try {
      status = await StaffLocationService.requireAndStart();
    } catch (_) {
      status = StaffGpsReadyStatus.failed;
    }

    _busyWatchdog?.cancel();
    if (!mounted) return;
    setState(() {
      _status = status;
      _busy = false;
    });
    if (status.isReady) {
      widget.onReady();
    }
  }

  Future<void> _openSettings() async {
    final s = _status;
    if (s == StaffGpsReadyStatus.locationServiceDisabled) {
      await StaffLocationService.openSystemLocationSettings();
    } else {
      await StaffLocationService.openAppSettings();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final status = _status;
    final message = status != null
        ? l10n.gpsReadyStatusMessage(status.name)
        : l10n.bgGpsRequiredDefault;

    return PopScope(
      canPop: false,
      child: PremiumScaffold(
        title: l10n.bgGpsRequiredTitle,
        subtitle: l10n.bgGpsEntryCondition,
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
                      color: AppColors.dangerSoft,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Icon(
                      Icons.location_off_rounded,
                      size: 30,
                      color: AppColors.danger,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    l10n.bgGpsDisabled,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    message,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: AppColors.textMuted,
                      height: 1.45,
                      fontSize: 13.5,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    l10n.bgGpsDisabledWarning,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: AppColors.textLight,
                      fontSize: 12.5,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 22),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _busy ? null : _activate,
                      icon: _busy
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.my_location_rounded, size: 18),
                      label: Text(
                        _busy ? l10n.gpsChecking : l10n.gpsEnable,
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _busy ? null : _openSettings,
                      icon: const Icon(Icons.settings_rounded, size: 18),
                      label: Text(l10n.gpsOpenSettingsLabel),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
