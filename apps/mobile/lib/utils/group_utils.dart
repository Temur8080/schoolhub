/// Guruh o‘qishi tugaganmi — yopilgan yoki tugash kuni o‘tgan (Toshkent, UTC+5).
/// API `isGroupFinished` bilan bir xil: bunday guruhga yangi dars qo‘yilmaydi.
bool isGroupFinished(Map<String, dynamic> group, {DateTime? now}) {
  if (group['isActive'] == false) return true;
  final end = DateTime.tryParse(group['endDate']?.toString() ?? '');
  if (end == null) return false;
  const tz = Duration(hours: 5);
  final local = end.toUtc().add(tz);
  final dayEndUtc = DateTime.utc(local.year, local.month, local.day, 23, 59, 59, 999).subtract(tz);
  return (now ?? DateTime.now()).toUtc().isAfter(dayEndUtc);
}
