/// Display helpers for ALL-CAPS names stored in DB.
String formatPersonName(String? value) {
  if (value == null) return '';
  final parts = value.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty);
  return parts.map(_formatToken).join(' ');
}

/// Familiya Ism (Sharif) tartibida.
String personDisplayName(dynamic person) {
  if (person is! Map) return '';
  final parts = [
    person['lastName'],
    person['firstName'],
    person['middleName'],
  ].map((e) => e?.toString().trim() ?? '').where((e) => e.isNotEmpty);
  return parts.join(' ');
}

String formatPersonDisplay(dynamic person) => formatPersonName(personDisplayName(person));

String formatLabel(String? value) => formatPersonName(value);

String _formatToken(String token) {
  if (RegExp(r'^\d+$').hasMatch(token)) return token;
  // Short codes: B, BC, A1, BE
  if (RegExp(r'^[A-Za-z]{1,3}\d{0,2}$').hasMatch(token)) {
    return token.toUpperCase();
  }
  return token
      .split('-')
      .map((part) {
        if (part.isEmpty) return part;
        final lower = part.toLowerCase();
        return '${lower[0].toUpperCase()}${lower.substring(1)}';
      })
      .join('-');
}

/// Avtomobil davlat raqami (web `formatPlate` bilan bir xil):
/// 01A123BC → «01 A 123 BC», 01123ABC → «01 123 ABC», 01123AB → «01 123 AB».
String formatPlate(dynamic raw) {
  final value = (raw ?? '').toString().trim();
  if (value.isEmpty) return '';
  final s = value.toUpperCase().replaceAll(RegExp(r'[\s-]+'), '');
  var m = RegExp(r'^(\d{2})(\d{3})([A-Z]{3})$').firstMatch(s);
  if (m != null) return '${m[1]} ${m[2]} ${m[3]}';
  m = RegExp(r'^(\d{2})([A-Z])(\d{3})([A-Z]{2})$').firstMatch(s);
  if (m != null) return '${m[1]} ${m[2]} ${m[3]} ${m[4]}';
  m = RegExp(r'^(\d{2})(\d{3,4})([A-Z]{2})$').firstMatch(s);
  if (m != null) return '${m[1]} ${m[2]} ${m[3]}';
  return value.replaceAll(RegExp(r'\s+'), ' ').toUpperCase();
}

extension EmptyFallback on String {
  /// Bo‘sh bo‘lsa — [fallback].
  String ifEmpty(String fallback) => isEmpty ? fallback : this;
}
