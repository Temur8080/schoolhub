import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../services/biometric_service.dart';
import '../theme/app_colors.dart';
import 'face_id_verify_dialog.dart';

enum AttendanceVerifyMethod { password, fingerprint, faceId }

class AttendanceVerifyResult {
  final AttendanceVerifyMethod method;
  final String? password;
  final String? photoBase64;

  const AttendanceVerifyResult({
    required this.method,
    this.password,
    this.photoBase64,
  });

  String get apiMethod {
    switch (method) {
      case AttendanceVerifyMethod.password:
        return 'PASSWORD';
      case AttendanceVerifyMethod.fingerprint:
        return 'FINGERPRINT';
      case AttendanceVerifyMethod.faceId:
        return 'FACE_ID';
    }
  }
}

Future<AttendanceVerifyResult?> verifyAttendance({
  required BuildContext context,
  required bool allowPassword,
  required bool allowFingerprint,
  required bool allowFaceId,
  required bool fingerprintEnrolled,
  required bool faceIdEnrolled,
  required String checkLabel,
  String? profilePhotoBase64,
}) async {

  if (allowFaceId || faceIdEnrolled) {
    if (!context.mounted) return null;
    final photo = await showFaceIdVerifyDialog(
      context: context,
      checkLabel: checkLabel,
      requireDeviceUnlock: false,
      confirmLabel: 'Yuz bilan tasdiqlash',
    );
    if (photo != null && photo.isNotEmpty) {
      return AttendanceVerifyResult(
        method: AttendanceVerifyMethod.faceId,
        photoBase64: photo,
      );
    }

    if (!allowPassword && !allowFingerprint) return null;
  }

  final readiness = await BiometricService.checkReadiness();
  final bioReady = readiness == BiometricReadiness.ready;

  if (!allowPassword && allowFingerprint && bioReady && !allowFaceId) {
    try {
      return await _runFingerprintVerify(
        checkLabel: checkLabel,
        profilePhotoBase64: profilePhotoBase64,
      );
    } catch (e) {
      if (!context.mounted) return null;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(BiometricService.friendlyError(e))),
      );
      return null;
    }
  }

  if (!allowPassword && !allowFingerprint && !allowFaceId) {
    if (!context.mounted) return null;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text(
          'Tasdiqlash usuli yo\'q. Direktor Face ID yoki barmoq izini yoqing.',
        ),
      ),
    );
    return null;
  }

  if (!context.mounted) return null;

  return showAttendanceVerifySheet(
    context: context,
    allowPassword: allowPassword,
    allowFingerprint: allowFingerprint,
    allowFaceId: allowFaceId,
    fingerprintEnrolled: fingerprintEnrolled,
    faceIdEnrolled: faceIdEnrolled,
    checkLabel: checkLabel,
    profilePhotoBase64: profilePhotoBase64,
  );
}

Future<AttendanceVerifyResult> _runFingerprintVerify({
  required String checkLabel,
  String? profilePhotoBase64,
}) async {
  final ok = await BiometricService.authenticate(
    reason: 'Barmoq izi bilan ${checkLabel.toLowerCase()} tasdiqlang',
  );
  if (!ok) throw Exception('Tasdiqlash bekor qilindi');

  final picker = ImagePicker();
  final file = await picker.pickImage(
    source: ImageSource.camera,
    preferredCameraDevice: CameraDevice.front,
    imageQuality: 55,
    maxWidth: 720,
  );
  if (file != null) {
    final bytes = await file.readAsBytes();
    return AttendanceVerifyResult(
      method: AttendanceVerifyMethod.fingerprint,
      photoBase64: base64Encode(bytes),
    );
  }

  final photo = profilePhotoBase64?.trim();
  if (photo == null || photo.isEmpty) {
    throw Exception(
      'Yuz rasmi olinmadi. Kameraga ruxsat bering yoki profil rasmini qo\'shing.',
    );
  }
  return AttendanceVerifyResult(
    method: AttendanceVerifyMethod.fingerprint,
    photoBase64: photo,
  );
}

Future<AttendanceVerifyResult?> showAttendanceVerifySheet({
  required BuildContext context,
  required bool allowPassword,
  required bool allowFingerprint,
  required bool allowFaceId,
  required bool fingerprintEnrolled,
  required bool faceIdEnrolled,
  required String checkLabel,
  String? profilePhotoBase64,
}) {
  return showModalBottomSheet<AttendanceVerifyResult>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _AttendanceVerifySheet(
      allowPassword: allowPassword,
      allowFingerprint: allowFingerprint,
      allowFaceId: allowFaceId,
      fingerprintEnrolled: fingerprintEnrolled,
      faceIdEnrolled: faceIdEnrolled,
      checkLabel: checkLabel,
      profilePhotoBase64: profilePhotoBase64,
    ),
  );
}

class _AttendanceVerifySheet extends StatefulWidget {
  final bool allowPassword;
  final bool allowFingerprint;
  final bool allowFaceId;
  final bool fingerprintEnrolled;
  final bool faceIdEnrolled;
  final String checkLabel;
  final String? profilePhotoBase64;

  const _AttendanceVerifySheet({
    required this.allowPassword,
    required this.allowFingerprint,
    required this.allowFaceId,
    required this.fingerprintEnrolled,
    required this.faceIdEnrolled,
    required this.checkLabel,
    this.profilePhotoBase64,
  });

  @override
  State<_AttendanceVerifySheet> createState() => _AttendanceVerifySheetState();
}

class _AttendanceVerifySheetState extends State<_AttendanceVerifySheet> {
  final _passwordController = TextEditingController();
  bool _loading = false;
  String? _error;
  bool _obscure = true;
  BiometricReadiness _readiness = BiometricReadiness.notEnrolled;

  @override
  void initState() {
    super.initState();
    _loadBiometric();
  }

  Future<void> _loadBiometric() async {
    final r = await BiometricService.checkReadiness();
    if (mounted) setState(() => _readiness = r);
  }

  @override
  void dispose() {
    _passwordController.dispose();
    super.dispose();
  }

  Future<String?> _captureSelfie() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.camera,
      preferredCameraDevice: CameraDevice.front,
      imageQuality: 55,
      maxWidth: 720,
    );
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    return base64Encode(bytes);
  }

  Future<void> _complete(
    AttendanceVerifyMethod method, {
    String? password,
  }) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (method == AttendanceVerifyMethod.faceId) {
        if (!mounted) return;
        final photo = await showFaceIdVerifyDialog(
          context: context,
          checkLabel: widget.checkLabel,
          requireDeviceUnlock: false,
          confirmLabel: 'Yuz bilan tasdiqlash',
        );
        if (!mounted) return;
        if (photo != null && photo.isNotEmpty) {
          Navigator.pop(
            context,
            AttendanceVerifyResult(
              method: AttendanceVerifyMethod.faceId,
              photoBase64: photo,
            ),
          );
          return;
        }
        setState(() => _loading = false);
        return;
      }

      if (method == AttendanceVerifyMethod.fingerprint) {
        final result = await _runFingerprintVerify(
          checkLabel: widget.checkLabel,
          profilePhotoBase64: widget.profilePhotoBase64,
        );
        if (!mounted) return;
        Navigator.pop(context, result);
        return;
      }

      final photo = await _captureSelfie();
      if (photo == null) {
        throw Exception('Selfie olinmadi — kamera ruxsatini tekshiring');
      }

      if (!mounted) return;
      Navigator.pop(
        context,
        AttendanceVerifyResult(
          method: method,
          password: password,
          photoBase64: photo,
        ),
      );
    } catch (e) {
      setState(() {
        _error = e is Exception
            ? BiometricService.friendlyError(e)
            : e.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  Widget _methodTile({
    required IconData icon,
    required String title,
    required String subtitle,
    required Color color,
    required Color bg,
    required VoidCallback onTap,
    bool enabled = true,
  }) {
    return Opacity(
      opacity: enabled ? 1 : 0.45,
      child: ListTile(
        enabled: enabled && !_loading,
        leading: Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Icon(icon, color: color),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(
          subtitle,
          style: TextStyle(fontSize: 12, color: AppColors.textMuted),
        ),
        trailing: Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
        onTap: enabled && !_loading ? onTap : null,
      ),
    );
  }

  bool get _hasProfilePhoto =>
      widget.profilePhotoBase64 != null &&
      widget.profilePhotoBase64!.trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final bioReady = _readiness == BiometricReadiness.ready;
    final showBio = widget.allowFaceId || widget.allowFingerprint;

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(
        20,
        12,
        20,
        20 + MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: AppColors.border,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          Text(
            widget.checkLabel,
            style: Theme.of(context).textTheme.titleLarge,
          ),
          SizedBox(height: 4),
          Text(
            showBio && !widget.allowPassword
                ? 'Face ID ochiladi — yuzingiz olinadi va direktorga yuboriladi.'
                : 'Face ID tavsiya etiladi: dumaloq oynada yuz olinadi va webga yuboriladi.',
            style: TextStyle(
              color: AppColors.textMuted,
              fontSize: 13,
              height: 1.4,
            ),
          ),
          if (showBio && !widget.allowFaceId && !_hasProfilePhoto) ...[
            SizedBox(height: 10),
            Text(
              '⚠ Barmoq izi uchun profil rasmi kerak bo\'lishi mumkin.',
              style: TextStyle(
                color: AppColors.warning,
                fontSize: 12,
                height: 1.4,
              ),
            ),
          ],
          if (_error != null) ...[
            SizedBox(height: 12),
            Text(
              _error!,
              style: TextStyle(color: AppColors.danger, fontSize: 13),
            ),
          ],
          const SizedBox(height: 8),
          if (widget.allowFaceId)
            _methodTile(
              icon: Icons.face_rounded,
              title: 'Face ID',
              subtitle: 'Dumaloq oyna · jonli yuz webga yuboriladi',
              color: AppColors.primary,
              bg: AppColors.primarySoft,
              enabled: true,
              onTap: () => _complete(AttendanceVerifyMethod.faceId),
            ),
          if (widget.allowFingerprint)
            _methodTile(
              icon: Icons.fingerprint,
              title: 'Barmoq izi',
              subtitle: bioReady
                  ? 'Barmoq izi + yuz rasmi yuboriladi'
                  : 'Telefonda biometrik qulf yoqing',
              color: AppColors.success,
              bg: AppColors.successSoft,
              enabled: bioReady,
              onTap: () => _complete(AttendanceVerifyMethod.fingerprint),
            ),
          if (widget.allowPassword) ...[
            if (showBio) const Divider(height: 24),
            TextField(
              controller: _passwordController,
              obscureText: _obscure,
              enabled: !_loading,
              decoration: InputDecoration(
                labelText: 'Parol (zaxira usul)',
                prefixIcon: Icon(
                  Icons.lock_outline,
                  color: AppColors.textMuted,
                ),
                suffixIcon: IconButton(
                  icon: Icon(
                    _obscure ? Icons.visibility_off : Icons.visibility,
                  ),
                  onPressed: () => setState(() => _obscure = !_obscure),
                ),
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _loading
                    ? null
                    : () => _complete(
                        AttendanceVerifyMethod.password,
                        password: _passwordController.text,
                      ),
                icon: const Icon(Icons.password_rounded),
                label: const Text('Parol va selfie bilan'),
              ),
            ),
          ],
          if (_loading)
            const Padding(
              padding: EdgeInsets.only(top: 16),
              child: Center(child: CircularProgressIndicator()),
            ),
          const SizedBox(height: 8),
        ],
      ),
    );
  }
}
