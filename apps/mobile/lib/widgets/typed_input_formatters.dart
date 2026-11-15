import 'package:flutter/services.dart';

const uzPhonePrefix = '+998';

String formatUzPhone(String raw) {
  var digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.startsWith('998')) digits = digits.substring(3);
  if (digits.length > 9) digits = digits.substring(0, 9);
  return '$uzPhonePrefix$digits';
}

/// Ko‘rsatish uchun: +998 90 123 45 67 (O‘zbekiston raqami bo‘lmasa — o‘zgarishsiz).
String displayUzPhone(String? raw) {
  final value = (raw ?? '').trim();
  var digits = value.replaceAll(RegExp(r'\D'), '');
  if (digits.length == 12 && digits.startsWith('998')) digits = digits.substring(3);
  if (digits.length != 9) return value;
  return '+998 ${digits.substring(0, 2)} ${digits.substring(2, 5)} '
      '${digits.substring(5, 7)} ${digits.substring(7)}';
}

/// Faqat prefiks qolsa bo‘sh. Saqlashda shuni yuboring.
String phonePayload(String raw) {
  final formatted = formatUzPhone(raw);
  return formatted.length > uzPhonePrefix.length ? formatted : '';
}

String groupThousands(String raw) {
  var digits = raw.replaceAll(RegExp(r'\D'), '');
  digits = digits.replaceFirst(RegExp(r'^0+(?=\d)'), '');
  if (digits.isEmpty) return '';
  final buf = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buf.write(' ');
    buf.write(digits[i]);
  }
  return buf.toString();
}

double? parseGroupedAmount(String raw) {
  final digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.isEmpty) return null;
  return double.tryParse(digits);
}

class UzPhoneFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final formatted = formatUzPhone(newValue.text);
    final before = _localDigits(newValue.text, newValue.selection.end);
    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: _caretAfterLocalDigits(formatted, before)),
    );
  }

  int _localDigits(String raw, int caret) {
    final end = caret.clamp(0, raw.length);
    var digits = raw.substring(0, end).replaceAll(RegExp(r'\D'), '');
    if (digits.startsWith('998')) digits = digits.substring(3);
    return digits.length;
  }

  int _caretAfterLocalDigits(String formatted, int count) {
    if (count <= 0) return uzPhonePrefix.length;
    var seen = 0;
    for (var i = uzPhonePrefix.length; i < formatted.length; i++) {
      final ch = formatted[i];
      if (RegExp(r'\d').hasMatch(ch)) {
        seen++;
        if (seen >= count) return i + 1;
      }
    }
    return formatted.length;
  }
}

class ThousandsSeparatorFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final formatted = groupThousands(newValue.text);
    final before = _digitsBefore(newValue.text, newValue.selection.end);
    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: _caretAfterDigits(formatted, before)),
    );
  }

  int _digitsBefore(String raw, int caret) {
    final end = caret.clamp(0, raw.length);
    return raw.substring(0, end).replaceAll(RegExp(r'\D'), '').length;
  }

  int _caretAfterDigits(String formatted, int count) {
    if (count <= 0) return 0;
    var seen = 0;
    for (var i = 0; i < formatted.length; i++) {
      if (RegExp(r'\d').hasMatch(formatted[i])) {
        seen++;
        if (seen >= count) return i + 1;
      }
    }
    return formatted.length;
  }
}
