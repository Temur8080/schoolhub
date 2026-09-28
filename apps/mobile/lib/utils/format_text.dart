/// Display helpers for ALL-CAPS names stored in DB.
String formatPersonName(String? value) {
  if (value == null) return '';
  final parts = value.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty);
  return parts.map(_formatToken).join(' ');
}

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
