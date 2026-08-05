import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

import '../l10n/l10n.dart';
import '../services/biometric_service.dart';
import '../theme/app_colors.dart';

Future<String?> showFaceIdVerifyDialog({
  required BuildContext context,
  required String checkLabel,
  bool requireDeviceUnlock = false,
}) {
  final l10n = context.l10n;
  return showGeneralDialog<String>(
    context: context,
    barrierDismissible: false,
    barrierLabel: l10n.faceBarrierLabel,
    barrierColor: Colors.black.withValues(alpha: 0.88),
    transitionDuration: const Duration(milliseconds: 280),
    pageBuilder: (ctx, anim, secondary) {
      return FaceIdVerifyDialog(
        checkLabel: checkLabel,
        requireDeviceUnlock: requireDeviceUnlock,
      );
    },
    transitionBuilder: (ctx, anim, secondary, child) {
      final curved = CurvedAnimation(parent: anim, curve: Curves.easeOutCubic);
      return FadeTransition(
        opacity: curved,
        child: ScaleTransition(
          scale: Tween<double>(begin: 0.96, end: 1).animate(curved),
          child: child,
        ),
      );
    },
  );
}

class FaceIdVerifyDialog extends StatefulWidget {
  final String checkLabel;
  final bool requireDeviceUnlock;

  const FaceIdVerifyDialog({
    super.key,
    required this.checkLabel,
    this.requireDeviceUnlock = false,
  });

  @override
  State<FaceIdVerifyDialog> createState() => _FaceIdVerifyDialogState();
}

class _FaceIdVerifyDialogState extends State<FaceIdVerifyDialog>
    with SingleTickerProviderStateMixin {
  static const _neededGoodFrames = 5;
  /// Dumaloq oyna — ekranning qisqa tomoniga nisbatan.
  static const _circleFraction = 0.74;

  CameraController? _camera;
  CameraDescription? _cameraDesc;
  FaceDetector? _detector;
  Uint8List? _photoBytes;
  bool _busy = false;
  bool _initializing = true;
  bool _streaming = false;
  bool _detecting = false;
  int _goodFrames = 0;
  bool _faceReady = false;
  String? _error;
  String? _hint;
  late final AnimationController _pulse;

  AppLocalizations get _l10n => context.l10n;

  @override
  void initState() {
    super.initState();
    _detector = FaceDetector(
      options: FaceDetectorOptions(
        performanceMode: FaceDetectorMode.fast,
        enableClassification: false,
        enableLandmarks: false,
        enableContours: false,
        enableTracking: true,
        minFaceSize: 0.25,
      ),
    );
    _pulse = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat(reverse: true);
    WidgetsBinding.instance.addPostFrameCallback((_) => _initCamera());
  }

  @override
  void dispose() {
    _pulse.dispose();
    _stopStream();
    _camera?.dispose();
    _detector?.close();
    super.dispose();
  }

  String _hintForVerdict(_FaceVerdict verdict) {
    final l10n = _l10n;
    return switch (verdict) {
      _FaceVerdict.none => l10n.faceNotFound,
      _FaceVerdict.tooSmall => l10n.faceTooSmall,
      _FaceVerdict.notCentered => l10n.faceNotCentered,
      _FaceVerdict.turned => l10n.faceTurnToCamera,
      _FaceVerdict.multiple => l10n.faceMultiple,
      _FaceVerdict.good => _hint ?? l10n.faceHintPlaceInCircle,
    };
  }

  Future<void> _stopStream() async {
    final cam = _camera;
    if (cam != null && _streaming) {
      try {
        if (cam.value.isStreamingImages) {
          await cam.stopImageStream();
        }
      } catch (_) {}
    }
    _streaming = false;
  }

  Future<void> _initCamera() async {
    final l10n = _l10n;
    setState(() {
      _initializing = true;
      _error = null;
      _hint = l10n.faceCameraOpening;
      _goodFrames = 0;
      _faceReady = false;
      _photoBytes = null;
    });
    try {
      await _stopStream();
      await _camera?.dispose();
      _camera = null;

      final cameras = await availableCameras();
      if (cameras.isEmpty) {
        throw Exception(l10n.faceCameraNotFound);
      }
      final front = cameras.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );
      _cameraDesc = front;

      final controller = CameraController(
        front,
        ResolutionPreset.high,
        enableAudio: false,
        imageFormatGroup: Platform.isAndroid
            ? ImageFormatGroup.nv21
            : ImageFormatGroup.bgra8888,
      );
      await controller.initialize();
      if (!mounted) {
        await controller.dispose();
        return;
      }

      _camera = controller;
      setState(() {
        _initializing = false;
        _hint = l10n.faceHintAutoCapture;
      });
      await controller.startImageStream(_onCameraImage);
      _streaming = true;
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _initializing = false;
        _error = _l10n.faceCameraPermissionError;
        _hint = _l10n.faceReopenCamera;
      });
    }
  }

  Future<void> _onCameraImage(CameraImage image) async {
    if (_busy || _detecting || !mounted || _photoBytes != null) return;
    final detector = _detector;
    final desc = _cameraDesc;
    if (detector == null || desc == null) return;

    _detecting = true;
    try {
      final input = _toInputImage(image, desc);
      if (input == null) return;

      final faces = await detector.processImage(input);
      if (!mounted || _busy) return;

      final verdict = _evaluateFaces(faces, image.width, image.height);
      if (!mounted) return;

      if (verdict == _FaceVerdict.good) {
        _goodFrames++;
        final progress = (_goodFrames / _neededGoodFrames).clamp(0.0, 1.0);
        final l10n = _l10n;
        setState(() {
          _faceReady = true;
          _error = null;
          _hint = progress < 1
              ? l10n.faceDetectedProgress((progress * 100).round())
              : l10n.faceCapturingPhoto;
        });
        if (_goodFrames >= _neededGoodFrames) {
          await _autoCapture();
        }
      } else {
        _goodFrames = 0;
        setState(() {
          _faceReady = false;
          _hint = _hintForVerdict(verdict);
        });
      }
    } catch (_) {
    } finally {
      _detecting = false;
    }
  }

  _FaceVerdict _evaluateFaces(List<Face> faces, int imgW, int imgH) {
    if (faces.isEmpty) return _FaceVerdict.none;
    if (faces.length > 1) return _FaceVerdict.multiple;

    final face = faces.first;
    final box = face.boundingBox;
    final minSide = imgW < imgH ? imgW.toDouble() : imgH.toDouble();
    final faceSize = box.width < box.height ? box.width : box.height;
    final sizeRatio = faceSize / minSide;

    // Yuz dumaloq oynaning katta qismini egallashi kerak
    if (sizeRatio < 0.28) return _FaceVerdict.tooSmall;

    final cx = box.left + box.width / 2;
    final cy = box.top + box.height / 2;
    final dx = (cx - imgW / 2).abs() / imgW;
    final dy = (cy - imgH / 2).abs() / imgH;
    if (dx > 0.22 || dy > 0.22) return _FaceVerdict.notCentered;

    final yaw = face.headEulerAngleY?.abs() ?? 0;
    final pitch = face.headEulerAngleX?.abs() ?? 0;
    if (yaw > 20 || pitch > 20) return _FaceVerdict.turned;

    return _FaceVerdict.good;
  }

  Future<void> _autoCapture() async {
    if (_busy) return;
    await _captureAndFinish();
  }

  /// Markaziy dumaloq oynadagi hududni kesib oladi — faqat aniq yuz.
  Future<Uint8List> _cropClearFace(Uint8List fullJpeg) async {
    final codec = await ui.instantiateImageCodec(fullJpeg);
    final frame = await codec.getNextFrame();
    final src = frame.image;
    final w = src.width;
    final h = src.height;
    final shortSide = math.min(w, h);
    // Preview dagi dumaloq oyna bilan mos markaziy kvadrat
    final side = (shortSide * _circleFraction).round().clamp(160, shortSide);
    final left = ((w - side) / 2).round();
    final top = ((h - side) / 2).round();

    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    final dst = Rect.fromLTWH(0, 0, side.toDouble(), side.toDouble());

    canvas.drawImageRect(
      src,
      Rect.fromLTWH(
        left.toDouble(),
        top.toDouble(),
        side.toDouble(),
        side.toDouble(),
      ),
      dst,
      Paint()..filterQuality = FilterQuality.high,
    );

    final picture = recorder.endRecording();
    final out = await picture.toImage(side, side);
    src.dispose();
    final bytes = await out.toByteData(format: ui.ImageByteFormat.png);
    out.dispose();
    if (bytes == null) return fullJpeg;
    return bytes.buffer.asUint8List();
  }

  Future<void> _captureAndFinish() async {
    final cam = _camera;
    if (cam == null || !cam.value.isInitialized || _busy) return;

    setState(() {
      _busy = true;
      _error = null;
      _hint = _l10n.faceCapturingFace;
    });

    try {
      await _stopStream();

      await Future<void>.delayed(const Duration(milliseconds: 60));
      final shot = await cam.takePicture();
      final raw = await File(shot.path).readAsBytes();
      final cropped = await _cropClearFace(raw);
      if (!mounted) return;

      setState(() => _photoBytes = cropped);

      if (widget.requireDeviceUnlock) {
        setState(() => _hint = _l10n.faceConfirmUnlock);
        final readiness = await BiometricService.checkReadiness();
        if (readiness != BiometricReadiness.ready) {
          throw Exception(
            readiness == BiometricReadiness.notSupported
                ? 'NotAvailable'
                : 'NotEnrolled',
          );
        }
        final ok = await BiometricService.authenticate(
          reason: _l10n.faceVerifyReason(widget.checkLabel.toLowerCase()),
        );
        if (!ok) throw Exception(_l10n.faceVerifyCancelled);
      }

      if (!mounted) return;
      Navigator.of(context).pop(base64Encode(cropped));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _photoBytes = null;
        _goodFrames = 0;
        _faceReady = false;
        _error = BiometricService.friendlyError(e);
        _hint = _l10n.retry;
      });

      try {
        if (_camera != null &&
            _camera!.value.isInitialized &&
            !_camera!.value.isStreamingImages) {
          await _camera!.startImageStream(_onCameraImage);
          _streaming = true;
        }
      } catch (_) {}
    }
  }

  InputImage? _toInputImage(CameraImage image, CameraDescription desc) {
    final rotation =
        InputImageRotationValue.fromRawValue(desc.sensorOrientation) ??
            InputImageRotation.rotation0deg;

    if (Platform.isIOS) {
      final format = InputImageFormatValue.fromRawValue(image.format.raw);
      if (format == null) return null;
      final WriteBuffer allBytes = WriteBuffer();
      for (final plane in image.planes) {
        allBytes.putUint8List(plane.bytes);
      }
      final bytes = allBytes.done().buffer.asUint8List();
      return InputImage.fromBytes(
        bytes: bytes,
        metadata: InputImageMetadata(
          size: Size(image.width.toDouble(), image.height.toDouble()),
          rotation: rotation,
          format: format,
          bytesPerRow: image.planes.first.bytesPerRow,
        ),
      );
    }

    final bytes = _yuv420ToNv21(image);
    if (bytes == null) return null;
    return InputImage.fromBytes(
      bytes: bytes,
      metadata: InputImageMetadata(
        size: Size(image.width.toDouble(), image.height.toDouble()),
        rotation: rotation,
        format: InputImageFormat.nv21,
        bytesPerRow: image.width,
      ),
    );
  }

  Uint8List? _yuv420ToNv21(CameraImage image) {
    try {
      final width = image.width;
      final height = image.height;
      final yPlane = image.planes[0];
      final ySize = width * height;

      if (image.planes.length == 1) {
        return yPlane.bytes;
      }

      final uPlane = image.planes[1];
      final vPlane = image.planes[2];
      final nv21 = Uint8List(ySize + width * height ~/ 2);

      int yIndex = 0;
      for (int row = 0; row < height; row++) {
        final rowStart = row * yPlane.bytesPerRow;
        nv21.setRange(yIndex, yIndex + width, yPlane.bytes, rowStart);
        yIndex += width;
      }

      final uvHeight = height ~/ 2;
      final uvWidth = width ~/ 2;
      int uvIndex = ySize;
      for (int row = 0; row < uvHeight; row++) {
        for (int col = 0; col < uvWidth; col++) {
          final uPixel = uPlane.bytesPerPixel ?? 1;
          final vPixel = vPlane.bytesPerPixel ?? 1;
          final uIndex = row * uPlane.bytesPerRow + col * uPixel;
          final vIndex = row * vPlane.bytesPerRow + col * vPixel;
          nv21[uvIndex++] = vPlane.bytes[vIndex];
          nv21[uvIndex++] = uPlane.bytes[uIndex];
        }
      }
      return nv21;
    } catch (_) {
      return null;
    }
  }

  Color get _ringColor {
    if (_error != null) return AppColors.danger;
    if (_faceReady) return AppColors.success;
    return Colors.white;
  }

  Widget _buildCameraLayer(Size size) {
    final cam = _camera;
    if (_photoBytes != null) {
      return Image.memory(
        _photoBytes!,
        fit: BoxFit.cover,
        width: size.width,
        height: size.height,
      );
    }
    if (cam != null && cam.value.isInitialized) {
      final preview = cam.value.previewSize;
      final pw = preview?.height ?? size.width;
      final ph = preview?.width ?? size.height;
      return SizedBox(
        width: size.width,
        height: size.height,
        child: FittedBox(
          fit: BoxFit.cover,
          clipBehavior: Clip.hardEdge,
          child: SizedBox(
            width: pw,
            height: ph,
            child: CameraPreview(cam),
          ),
        ),
      );
    }
    return ColoredBox(
      color: const Color(0xFF0B1220),
      child: Center(
        child: _initializing
            ? const CircularProgressIndicator(color: Colors.white)
            : Icon(
                Icons.face_retouching_natural_rounded,
                size: 72,
                color: Colors.white.withValues(alpha: 0.4),
              ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = _l10n;
    final size = MediaQuery.sizeOf(context);
    final circle = (size.shortestSide * _circleFraction).clamp(260.0, 340.0);
    final canManual =
        _camera?.value.isInitialized == true && !_busy && _photoBytes == null;

    return Material(
      color: Colors.black,
      child: Stack(
        fit: StackFit.expand,
        children: [
          // 1) To'liq kamera (aniq)
          _buildCameraLayer(size),

          // 2) Orqa fon blur — dumaloq teshikdan tashqari
          if (_photoBytes == null)
            Positioned.fill(
              child: ClipPath(
                clipper: _OutsideCircleClipper(diameter: circle),
                child: BackdropFilter(
                  filter: ui.ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                  child: Container(
                    color: Colors.black.withValues(alpha: 0.42),
                  ),
                ),
              ),
            )
          else
            Positioned.fill(
              child: ClipPath(
                clipper: _OutsideCircleClipper(diameter: circle),
                child: Container(
                  color: Colors.black.withValues(alpha: 0.72),
                ),
              ),
            ),

          // 3) Dumaloq ring
          Center(
            child: AnimatedBuilder(
              animation: _pulse,
              builder: (context, child) {
                final glow = 0.2 + (_pulse.value * 0.4);
                return Container(
                  width: circle + 16,
                  height: circle + 16,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: _ringColor.withValues(alpha: glow * 0.5),
                        blurRadius: 22,
                        spreadRadius: 1,
                      ),
                    ],
                  ),
                  child: child,
                );
              },
              child: Container(
                width: circle,
                height: circle,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: _ringColor, width: 3.5),
                ),
              ),
            ),
          ),

          // 4) UI — matn yuqorida, tugmalar pastda; dumaloq markazda
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
              child: Column(
                children: [
                  Align(
                    alignment: Alignment.centerRight,
                    child: IconButton(
                      onPressed:
                          _busy ? null : () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close_rounded, color: Colors.white),
                    ),
                  ),
                  Text(
                    widget.checkLabel,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3,
                      shadows: [
                        Shadow(blurRadius: 12, color: Colors.black54),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _hint ?? l10n.faceHintPlaceInCircle,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.9),
                      fontSize: 14,
                      height: 1.4,
                      shadows: const [
                        Shadow(blurRadius: 10, color: Colors.black54),
                      ],
                    ),
                  ),
                  const Spacer(),
                  // Dumaloq joyi (Stack markazidagi ring bilan mos)
                  SizedBox(height: circle + 24),
                  const Spacer(),
                  if (_error != null) ...[
                    Text(
                      _error!,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: AppColors.danger.withValues(alpha: 0.98),
                        fontSize: 13,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  if (_busy)
                    const Padding(
                      padding: EdgeInsets.only(bottom: 12),
                      child: CircularProgressIndicator(color: Colors.white),
                    )
                  else ...[
                    Text(
                      l10n.faceAutoCaptureNote,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.65),
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: canManual
                            ? _captureAndFinish
                            : (_error != null || _camera == null
                                ? _initCamera
                                : null),
                        icon: Icon(
                          canManual
                              ? Icons.camera_alt_outlined
                              : Icons.refresh_rounded,
                          color: Colors.white,
                        ),
                        label: Text(
                          canManual
                              ? l10n.faceManualCapture
                              : l10n.faceReopenCamera,
                          style: const TextStyle(color: Colors.white),
                        ),
                        style: OutlinedButton.styleFrom(
                          side: BorderSide(
                            color: Colors.white.withValues(alpha: 0.4),
                          ),
                          backgroundColor:
                              Colors.black.withValues(alpha: 0.28),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// To'liq to'rtburchak minus markazdagi dumaloq — blur faqat orqada.
class _OutsideCircleClipper extends CustomClipper<Path> {
  final double diameter;

  const _OutsideCircleClipper({required this.diameter});

  @override
  Path getClip(Size size) {
    final path = Path()
      ..addRect(Offset.zero & size)
      ..addOval(
        Rect.fromCenter(
          center: Offset(size.width / 2, size.height / 2),
          width: diameter,
          height: diameter,
        ),
      )
      ..fillType = PathFillType.evenOdd;
    return path;
  }

  @override
  bool shouldReclip(covariant _OutsideCircleClipper oldClipper) =>
      oldClipper.diameter != diameter;
}

enum _FaceVerdict { none, tooSmall, notCentered, turned, multiple, good }
