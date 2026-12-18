# App Review Notes — SchoolHub (uz.schoolhub.app)

## 1. Screen recording
To be recorded on a physical iPhone running the latest iOS: launch the app → login with the demo account (section 3) → Home (statistics) → Management (classes, timetable, attendance, grades, billing) → Map → Profile.
Note: the app has no public sign-up, so account registration and deletion flows do not exist in the app. There is no user-generated content feed, and no paid content or in-app purchase inside the app.

## 2. Purpose and target audience
SchoolHub is a management app for private schools in Uzbekistan. It connects the director, teachers, staff, students and parents in one place: weekly timetable, attendance, grades, monthly tuition invoices, school statistics, notifications, and a bus location map. Accounts are created by the school administration; the app is used by school staff, students and parents. Target audience: 13+ (teens and adults who use the school's accounts).

## 3. Login credentials and setup
Demo account (Director role, full access to all sections):
- Username: admin
- Password: admin123
The app is in Uzbek. No sample files are needed. If the reviewer wants a parent or student view, please contact us at info@schoolhub.uz and we will provide the matching test account.

## 4. External services used for core functionality
- SMS delivery: Eskiz (notifications)
- Push notifications: Firebase Cloud Messaging
- Telegram Bot API: staff and admin notifications
- Maps: OpenStreetMap tiles and OSRM routing (bus map)
- Payments (tuition): Paynet, Payme, Click, Uzum (merchant APIs, used only to pay a school invoice; no payment is needed to review the app)
- Face verification for staff attendance: on-device Google ML Kit (no image leaves the device except the verification result)

## 5. Regional differences
The app functions the same in all regions. Its features are tied to a school in Uzbekistan and use Uzbek-language content. Regional differences are not applicable.

## 6. Regulated industry / protected material
Not applicable. The app is an educational administration tool. Map tiles are from OpenStreetMap (ODbL). Contact: info@schoolhub.uz.

## 7. In-App Purchase
None. The app does not sell digital goods. School tuition is paid to the school through external payment providers (Paynet, Payme, Click, Uzum) and is not an in-app purchase.
