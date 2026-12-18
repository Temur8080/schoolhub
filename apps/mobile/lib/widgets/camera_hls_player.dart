import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../theme/app_colors.dart';

class CameraHlsPlayer extends StatefulWidget {
  final String url;

  const CameraHlsPlayer({super.key, required this.url});

  @override
  State<CameraHlsPlayer> createState() => _CameraHlsPlayerState();
}

class _CameraHlsPlayerState extends State<CameraHlsPlayer> {
  /// Kadr shuncha vaqt siljimasa — oqim qotgan deb hisoblab qayta ulanamiz.
  static const _stallLimit = Duration(seconds: 8);
  static const _watchdogTick = Duration(seconds: 2);
  static const _maxQuickRetries = 5;

  VideoPlayerController? _controller;
  Timer? _watchdog;
  bool _error = false;

  Duration _lastPosition = Duration.zero;
  DateTime _lastProgressAt = DateTime.now();
  int _retries = 0;

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void didUpdateWidget(covariant CameraHlsPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) {
      _retries = 0;
      _restart();
    }
  }

  @override
  void dispose() {
    _watchdog?.cancel();
    _disposeController();
    super.dispose();
  }

  void _disposeController() {
    _controller?.dispose();
    _controller = null;
  }

  Future<void> _restart() async {
    _disposeController();
    if (mounted) setState(() => _error = false);
    await _init();
  }

  Future<void> _init() async {
    final controller = VideoPlayerController.networkUrl(
      Uri.parse(widget.url),
      videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
    );
    _controller = controller;
    try {
      await controller.initialize();
      await controller.setVolume(1.0); // Kamera ovozi eshitilsin
      // Jonli oqim tugamaydi — looping kerak emas, u pleyerni qayta boshlab yuboradi.
      await controller.play();
      if (!mounted || _controller != controller) return;
      _lastPosition = Duration.zero;
      _lastProgressAt = DateTime.now();
      setState(() => _error = false);
      _startWatchdog();
    } catch (_) {
      if (!mounted || _controller != controller) return;
      _scheduleRetry();
    }
  }

  void _startWatchdog() {
    _watchdog?.cancel();
    _watchdog = Timer.periodic(_watchdogTick, (_) => _checkStall());
  }

  void _checkStall() {
    final controller = _controller;
    if (!mounted || controller == null || !controller.value.isInitialized) {
      return;
    }
    final value = controller.value;
    final now = DateTime.now();
    if (value.hasError) {
      _scheduleRetry();
      return;
    }
    if (value.position != _lastPosition) {
      _lastPosition = value.position;
      _lastProgressAt = now;
      _retries = 0;
      return;
    }
    if (now.difference(_lastProgressAt) >= _stallLimit) {
      _scheduleRetry();
    }
  }

  /// Oqimni yangidan ulaydi. Bir necha marta ketma-ket uddalay olmasa — xato holati.
  void _scheduleRetry() {
    _watchdog?.cancel();
    if (_retries >= _maxQuickRetries) {
      _disposeController();
      if (mounted) setState(() => _error = true);
      return;
    }
    _retries += 1;
    _restart();
  }

  void _manualRetry() {
    _retries = 0;
    _restart();
  }

  @override
  Widget build(BuildContext context) {
    if (_error) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'RTSP oqim yo\'q',
            style: TextStyle(color: AppColors.textMuted, fontSize: 13),
          ),
          const SizedBox(height: 8),
          TextButton(onPressed: _manualRetry, child: const Text('Qayta urinish')),
        ],
      );
    }
    final controller = _controller;
    if (controller == null || !controller.value.isInitialized) {
      return Center(
        child: CircularProgressIndicator(
          color: AppColors.accent,
          strokeWidth: 2,
        ),
      );
    }
    return FittedBox(
      fit: BoxFit.cover,
      clipBehavior: Clip.hardEdge,
      child: SizedBox(
        width: controller.value.size.width,
        height: controller.value.size.height,
        child: VideoPlayer(controller),
      ),
    );
  }
}
