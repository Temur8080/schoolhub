import 'package:flutter/material.dart';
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
    setState(() => _loading = true);
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final res = await ApiClient.post('/attendance/qr', {
      'scheduleId': widget.scheduleId,
      'studentId': widget.studentId,
      'qrCode': _controller.text.trim().toUpperCase(),
    });
    setState(() => _loading = false);
    if (!mounted) return;
    if (res.statusCode == 200 || res.statusCode == 201) {
      messenger.showSnackBar(
        const SnackBar(content: Text('QR davomat tasdiqlandi')),
      );
      navigator.pop(true);
    } else {
      messenger.showSnackBar(
        const SnackBar(content: Text('Noto\'g\'ri QR kod')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('QR kod orqali davomat'),
      content: TextField(
        controller: _controller,
        decoration: const InputDecoration(
          labelText: 'QR kod',
          hintText: 'Masalan: A1B2C3D4',
        ),
        textCapitalization: TextCapitalization.characters,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Bekor'),
        ),
        ElevatedButton(
          onPressed: _loading ? null : _submit,
          child: _loading
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Tasdiqlash'),
        ),
      ],
    );
  }
}
