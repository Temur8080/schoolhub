import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';

class QrAttendanceDialog extends StatefulWidget {
  final String scheduleId;
  final String studentId;

  const QrAttendanceDialog({
    super.key,
    required this.scheduleId,
    required this.studentId,
  });

  @override
  State<QrAttendanceDialog> createState() => _QrAttendanceDialogState();
}

class _QrAttendanceDialogState extends State<QrAttendanceDialog> {
  final _controller = TextEditingController();
  bool _loading = false;

  Future<void> _submit() async {
    if (_loading) return;
    final l10n = context.l10n;
    setState(() => _loading = true);
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final res = await ApiClient.post('/attendance/qr', {
      'scheduleId': widget.scheduleId,
      'studentId': widget.studentId,
      'qrCode': _controller.text.trim().toUpperCase(),
    });
    if (!mounted) return;
    setState(() => _loading = false);
    if (res.statusCode == 200 || res.statusCode == 201) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.qrAttendanceConfirmed)),
      );
      navigator.pop(true);
    } else {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.qrCodeInvalid)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AlertDialog(
      title: Text(l10n.qrAttendanceTitle),
      content: TextField(
        controller: _controller,
        decoration: InputDecoration(
          labelText: l10n.qrCodeLabel,
          hintText: l10n.qrCodeHint,
        ),
        textCapitalization: TextCapitalization.characters,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(l10n.cancel),
        ),
        ElevatedButton(
          onPressed: _loading ? null : _submit,
          child: _loading
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Text(l10n.confirmAction),
        ),
      ],
    );
  }
}
