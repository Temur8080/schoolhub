/// API ISO vaqtlarini O‘zbekiston (qurilma) mahalliy vaqtiga o‘girish.
class AppDateTime {
  static DateTime? tryParseLocal(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    return DateTime.tryParse(raw)?.toLocal();
  }

  static String two(int n) => n.toString().padLeft(2, '0');

  static String time(DateTime value) {
    final local = value.toLocal();
    return '${two(local.hour)}:${two(local.minute)}';
  }

  static String timeWithSeconds(DateTime value) {
    final local = value.toLocal();
    return '${two(local.hour)}:${two(local.minute)}:${two(local.second)}';
  }

  static String date(DateTime value) {
    final local = value.toLocal();
    return '${two(local.day)}.${two(local.month)}.${local.year}';
  }

  static String dateTime(DateTime value) {
    final local = value.toLocal();
    return '${two(local.day)}.${two(local.month)} ${two(local.hour)}:${two(local.minute)}';
  }
}
