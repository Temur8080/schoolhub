-- Baseline: butun sxema (schema.prisma) — eski migratsiyalar prisma/migrations_archive/ da.
-- Bo'sh bazada shu bitta migratsiya yetarli. Mavjud bazalar: prisma/upgrade-existing-db.mjs
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'SUPPORT', 'DIRECTOR', 'REGISTRAR', 'GROUP_LEADER', 'ACCOUNTANT', 'THEORY_TEACHER', 'INSTRUCTOR', 'MECHANIC', 'MARKETOLOG', 'MODERATOR', 'PRACTICE_DESK', 'STUDENT', 'PARENT');

-- CreateEnum
CREATE TYPE "PracticalWalkInStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WalkInPaymentMethod" AS ENUM ('CASH', 'CLICK');

-- CreateEnum
CREATE TYPE "WalkInBillingMode" AS ENUM ('HOURLY', 'LAP');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('LEAD', 'ENROLLED', 'ACTIVE', 'GRADUATED', 'DROPPED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "GroupKind" AS ENUM ('STANDARD', 'RETRAINING');

-- CreateEnum
CREATE TYPE "OfficialExamType" AS ENUM ('THEORY', 'AREA', 'ROAD');

-- CreateEnum
CREATE TYPE "OfficialExamStatus" AS ENUM ('PLANNED', 'ATTENDED', 'PASSED', 'FAILED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "CrmLeadStatus" AS ENUM ('LEAD', 'CONTACTED', 'QUALIFIED', 'ENROLLED', 'LOST');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('SENT', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TransmissionType" AS ENUM ('AUTOMATIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "FuelType" AS ENUM ('PETROL', 'ELECTRIC');

-- CreateEnum
CREATE TYPE "DriverGenderPreference" AS ENUM ('FEMALE', 'MALE');

-- CreateEnum
CREATE TYPE "LessonType" AS ENUM ('THEORY', 'PRACTICAL');

-- CreateEnum
CREATE TYPE "StaffOnboardingStatus" AS ENUM ('INVITED', 'PENDING_APPROVAL', 'APPROVED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

-- CreateEnum
CREATE TYPE "StaffCheckType" AS ENUM ('CHECK_IN', 'CHECK_OUT');

-- CreateEnum
CREATE TYPE "StaffVerifyMethod" AS ENUM ('PASSWORD', 'FINGERPRINT', 'FACE_ID');

-- CreateEnum
CREATE TYPE "StaffPayrollAdjustmentType" AS ENUM ('BONUS', 'FINE', 'ADVANCE');

-- CreateEnum
CREATE TYPE "StaffPayrollPayoutMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('RENT', 'UTILITIES', 'OFFICE', 'MARKETING', 'TAX', 'FUEL', 'MAINTENANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "ExpensePaymentMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "StaffSalaryPeriod" AS ENUM ('HOUR', 'DAY', 'WEEK', 'MONTH');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('CASH', 'CARD', 'PAYME', 'CLICK', 'UZUM', 'UZUM_NASIYA', 'APELSIN');

-- CreateEnum
CREATE TYPE "IntegrationSyncStatus" AS ENUM ('PENDING', 'SYNCED', 'FAILED');

-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('PENDING', 'PROCESSING', 'ISSUED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('BASIC', 'PRO', 'ENTERPRISE');

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "VehicleServiceKind" AS ENUM ('FUEL', 'MILEAGE', 'REPAIR', 'MAINTENANCE', 'INSPECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('PASSPORT', 'MEDICAL_083', 'MEDICAL_086', 'PHOTO', 'EDUCATION', 'CONTRACT', 'OTHER');

-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('TEXT', 'VIDEO', 'ANIMATION_3D', 'SIMULATOR');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GpsAlertType" AS ENUM ('OFF_ROUTE', 'PERSONAL_USE', 'SPEEDING', 'DEVICE_OFFLINE', 'GEOFENCE_EXIT', 'FUEL_VISIT', 'PRACTICE_AREA_ENTER');

-- CreateEnum
CREATE TYPE "AppNotificationType" AS ENUM ('GPS_ALERT', 'STAFF_ATTENDANCE', 'SYSTEM', 'LESSON_REMINDER', 'TEACHER_MESSAGE', 'CONTRACT', 'DISCIPLINE');

-- CreateEnum
CREATE TYPE "DisciplineEventType" AS ENUM ('ABSENCE', 'LATE_BATCH', 'LATE_PAYMENT_WARNING', 'LATE_PAYMENT', 'MANUAL_WARNING', 'MANUAL_PENALTY', 'EXPULSION');

-- CreateEnum
CREATE TYPE "VehicleEventType" AS ENUM ('OFF_ROUTE', 'FUEL_VISIT', 'SPEEDING', 'IN_VEHICLE');

-- CreateEnum
CREATE TYPE "CameraStatus" AS ENUM ('ONLINE', 'OFFLINE', 'ERROR');

-- CreateEnum
CREATE TYPE "CameraVendor" AS ENUM ('HIKVISION', 'DAHUA', 'ONVIF', 'GENERIC');

-- CreateEnum
CREATE TYPE "SmsTemplate" AS ENUM ('LESSON_REMINDER', 'PAYMENT_DUE', 'PAYMENT_RECEIVED', 'BOOKING_CONFIRMED', 'GROUP_FULL', 'GROUP_ACCEPTED', 'EXAM_REMINDER', 'GENERAL');

-- CreateTable
CREATE TABLE "Region" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "District" (
    "id" TEXT NOT NULL,
    "regionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "District_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "licenseNo" TEXT,
    "inn" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "regionId" TEXT,
    "districtId" TEXT,
    "plan" "SubscriptionPlan" NOT NULL DEFAULT 'BASIC',
    "logoUrl" TEXT,
    "primaryColor" TEXT DEFAULT '#2563EB',
    "publicPassport" JSONB,
    "lockedPermissions" JSONB NOT NULL DEFAULT '[]',
    "licenseCategories" JSONB NOT NULL DEFAULT '["A1","A","B","C","D","BE","CE","DE"]',
    "licenseCategoryPrices" JSONB NOT NULL DEFAULT '{}',
    "walkInPracticalHourlyPrices" JSONB NOT NULL DEFAULT '{}',
    "walkInPracticalLapPrices" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "subscriptionEndDate" TIMESTAMP(3),
    "subscriptionNote" TEXT,
    "paymentMerchantId" TEXT,
    "paymentUserId" TEXT,
    "paymentTerminalId" TEXT,
    "paymentSecretKey" TEXT,
    "paymentProvider" TEXT,
    "clickMerchantId" TEXT,
    "clickServiceId" TEXT,
    "clickMerchantUserId" TEXT,
    "clickSecretKey" TEXT,
    "paymeMerchantId" TEXT,
    "paymeUsername" TEXT,
    "paymePassword" TEXT,
    "uzumTerminalId" TEXT,
    "uzumApiKey" TEXT,
    "uzumBaseUrl" TEXT,
    "nasiyaToken" TEXT,
    "nasiyaBaseUrl" TEXT,
    "referralBonusAmount" DECIMAL(12,2) NOT NULL DEFAULT 100000,
    "defaultBaseSalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "defaultSalaryPeriod" "StaffSalaryPeriod" NOT NULL DEFAULT 'MONTH',
    "defaultLatePenaltyPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "defaultLateGraceMinutes" INTEGER NOT NULL DEFAULT 5,
    "defaultMaxLatePenalty" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "defaultOvertimeBonusPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "defaultOvertimeGraceMinutes" INTEGER NOT NULL DEFAULT 0,
    "overtimeBonusEnabled" BOOLEAN NOT NULL DEFAULT false,
    "positionSalaryRates" JSONB NOT NULL DEFAULT '{}',
    "salaryCalcDefaultConfig" JSONB,
    "salaryCalcConfigsByBranch" JSONB NOT NULL DEFAULT '{}',
    "salaryPolicy" JSONB,
    "salaryPolicyEmployeeOverrides" JSONB NOT NULL DEFAULT '{}',
    "terminalTimezoneOffsetHours" INTEGER NOT NULL DEFAULT 5,
    "telegramBotToken" TEXT,
    "telegramBotUsername" TEXT,
    "metaVerifyToken" TEXT,
    "metaPageAccessToken" TEXT,
    "metaAppSecret" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "branchId" TEXT,
    "phone" TEXT NOT NULL,
    "login" TEXT,
    "email" TEXT,
    "passwordHash" TEXT,
    "appPasswordPlain" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "pinfl" TEXT,
    "passportSeries" TEXT,
    "passportNumber" TEXT,
    "role" "UserRole" NOT NULL,
    "position" TEXT,
    "permissions" JSONB NOT NULL DEFAULT '[]',
    "isAccessLocked" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "onboardingStatus" "StaffOnboardingStatus" NOT NULL DEFAULT 'APPROVED',
    "authAllowPassword" BOOLEAN NOT NULL DEFAULT false,
    "authAllowFingerprint" BOOLEAN NOT NULL DEFAULT false,
    "authAllowFaceId" BOOLEAN NOT NULL DEFAULT true,
    "faceIdEnrolled" BOOLEAN NOT NULL DEFAULT false,
    "fingerprintEnrolled" BOOLEAN NOT NULL DEFAULT false,
    "profilePhotoBase64" TEXT,
    "faceDescriptor" JSONB,
    "baseSalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "salaryPeriod" "StaffSalaryPeriod" NOT NULL DEFAULT 'MONTH',
    "hasCustomSalaryRate" BOOLEAN NOT NULL DEFAULT false,
    "latePenaltyPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lateGraceMinutes" INTEGER NOT NULL DEFAULT 0,
    "maxLatePenalty" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "overtimeBonusPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "overtimeGraceMinutes" INTEGER NOT NULL DEFAULT 0,
    "overtimeBonusEnabled" BOOLEAN NOT NULL DEFAULT false,
    "profileCompletedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "oneIdSub" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "phone" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Student" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "userId" TEXT,
    "groupId" TEXT,
    "referredByUserId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "phone" TEXT,
    "pinfl" TEXT,
    "birthDate" TIMESTAMP(3),
    "category" TEXT NOT NULL DEFAULT 'B',
    "preferredTransmission" "TransmissionType",
    "preferredFuelType" "FuelType",
    "preferredDriverGender" "DriverGenderPreference",
    "status" "StudentStatus" NOT NULL DEFAULT 'LEAD',
    "address" TEXT,
    "enrolledAt" TIMESTAMP(3),
    "graduatedAt" TIMESTAMP(3),
    "totalFee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payToken" TEXT NOT NULL,
    "notes" TEXT,
    "disciplineScore" INTEGER NOT NULL DEFAULT 0,
    "expelledAt" TIMESTAMP(3),
    "expelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "DocumentType" NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "groupId" TEXT,
    "sentByUserId" TEXT,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'O''qish shartnomasi',
    "body" TEXT NOT NULL DEFAULT '',
    "status" "ContractStatus" NOT NULL DEFAULT 'SENT',
    "signedAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "studentNote" TEXT,
    "fileUrl" TEXT,
    "eImzoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "theoryHours" INTEGER NOT NULL DEFAULT 40,
    "practicalHours" INTEGER NOT NULL DEFAULT 20,
    "price" DECIMAL(12,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseModule" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleRu" TEXT,
    "titleEn" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "contentType" "ContentType" NOT NULL DEFAULT 'TEXT',
    "content" TEXT,
    "videoUrl" TEXT,
    "durationMin" INTEGER NOT NULL DEFAULT 0,
    "isSimulator" BOOLEAN NOT NULL DEFAULT false,
    "dyhxxStandard" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "courseId" TEXT,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "kind" "GroupKind" NOT NULL DEFAULT 'STANDARD',
    "theoryTeacherId" TEXT,
    "leaderId" TEXT,
    "maxStudents" INTEGER NOT NULL DEFAULT 24,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupInstructor" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,

    CONSTRAINT "GroupInstructor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "plateNumber" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "year" INTEGER,
    "status" "VehicleStatus" NOT NULL DEFAULT 'ACTIVE',
    "fuelLevel" INTEGER,
    "mileage" INTEGER,
    "fuelRefillIntervalKm" INTEGER,
    "fuelRefillBaselineKm" INTEGER,
    "fuelRefillDrivenM" INTEGER NOT NULL DEFAULT 0,
    "fuelRefillNotifiedAt" TIMESTAMP(3),
    "defaultRouteId" TEXT,
    "assignedInstructorId" TEXT,
    "studentCapacity" INTEGER NOT NULL DEFAULT 3,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Schedule" (
    "id" TEXT NOT NULL,
    "branchId" TEXT,
    "groupId" TEXT,
    "studentId" TEXT,
    "instructorId" TEXT,
    "vehicleId" TEXT,
    "lessonType" "LessonType" NOT NULL,
    "title" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "route" TEXT,
    "routeId" TEXT,
    "bookingStatus" "BookingStatus",
    "qrCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "practiceAreaId" TEXT,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "markedById" TEXT,
    "gpsLat" DOUBLE PRECISION,
    "gpsLng" DOUBLE PRECISION,
    "notes" TEXT,
    "checkedInAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3),
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffWorkSchedule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "branchId" TEXT,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "locationName" TEXT NOT NULL,
    "locationLat" DOUBLE PRECISION NOT NULL,
    "locationLng" DOUBLE PRECISION NOT NULL,
    "radiusMeters" INTEGER NOT NULL DEFAULT 50,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffWorkSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAttendanceRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "checkType" "StaffCheckType" NOT NULL,
    "verifyMethod" "StaffVerifyMethod",
    "gpsLat" DOUBLE PRECISION NOT NULL,
    "gpsLng" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "isMockLocation" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "rejectReason" TEXT,
    "photoBase64" TEXT,
    "scheduleDeltaMinutes" INTEGER,
    "summaryText" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffAttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPayrollAdjustment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "StaffPayrollAdjustmentType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPayrollAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "category" "ExpenseCategory" NOT NULL DEFAULT 'OTHER',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "paymentMethod" "ExpensePaymentMethod" NOT NULL DEFAULT 'CASH',
    "spentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelPrepaidLot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "expenseId" TEXT NOT NULL,
    "fuelLocationId" TEXT,
    "purchasedM3" DOUBLE PRECISION NOT NULL,
    "usedM3" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amount" DECIMAL(14,2) NOT NULL,
    "notifiedEmptyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FuelPrepaidLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPayrollPayout" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "StaffPayrollPayoutMethod" NOT NULL DEFAULT 'CASH',
    "note" TEXT,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPayrollPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonProgress" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "progressPct" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestQuestion" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'B',
    "topic" TEXT NOT NULL,
    "textUz" TEXT NOT NULL,
    "textRu" TEXT,
    "textKaa" TEXT,
    "textEn" TEXT,
    "options" JSONB NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "explanationUz" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestAttempt" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "durationSec" INTEGER,
    "answers" JSONB,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamResult" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "groupId" TEXT,
    "examType" "OfficialExamType" NOT NULL,
    "status" "OfficialExamStatus" NOT NULL DEFAULT 'PLANNED',
    "score" DOUBLE PRECISION,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "protocolNo" TEXT,
    "examinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "examResultId" TEXT,
    "status" "CertificateStatus" NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "issuedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT,
    "walkInId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "provider" "PaymentProvider" NOT NULL DEFAULT 'CASH',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "description" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentClickTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "clickTransId" TEXT NOT NULL,
    "clickPaydocId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" INTEGER NOT NULL DEFAULT 0,
    "prepareTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completeTime" TIMESTAMP(3),

    CONSTRAINT "PaymentClickTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentPaymeTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "paymeId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "state" INTEGER NOT NULL DEFAULT 1,
    "reason" INTEGER,
    "createTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performTime" TIMESTAMP(3),
    "cancelTime" TIMESTAMP(3),

    CONSTRAINT "PaymentPaymeTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentUzumTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "uzumOrderId" TEXT,
    "orderNumber" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REGISTERED',
    "redirectUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentUzumTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentNasiyaTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "buyerId" INTEGER,
    "contractId" INTEGER,
    "orderId" INTEGER,
    "period" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "webviewPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentNasiyaTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentInstallment" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "studentId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationSync" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "IntegrationSyncStatus" NOT NULL DEFAULT 'PENDING',
    "externalRef" TEXT,
    "errorMessage" TEXT,
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationSync_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformMetric" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'PLATFORM',
    "scopeId" TEXT NOT NULL DEFAULT '',
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorLiveLocation" (
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstructorLiveLocation_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "StudentLiveLocation" (
    "studentId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sharingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracyMeters" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentLiveLocation_pkey" PRIMARY KEY ("studentId")
);

-- CreateTable
CREATE TABLE "StaffMonitoringSettings" (
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "inVehicleSpeedKmh" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "speedLimitKmh" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "trackDuringWorkHoursOnly" BOOLEAN NOT NULL DEFAULT false,
    "notifyOnSpeeding" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnFuelVisit" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnOffRoute" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffMonitoringSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "StaffDailyActivity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "distanceM" INTEGER NOT NULL DEFAULT 0,
    "inVehicleDistanceM" INTEGER NOT NULL DEFAULT 0,
    "inVehicleSeconds" INTEGER NOT NULL DEFAULT 0,
    "maxSpeedKmh" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgSpeedKmh" DOUBLE PRECISION,
    "pointCount" INTEGER NOT NULL DEFAULT 0,
    "fuelVisitCount" INTEGER NOT NULL DEFAULT 0,
    "speedingCount" INTEGER NOT NULL DEFAULT 0,
    "offRouteCount" INTEGER NOT NULL DEFAULT 0,
    "routeIds" JSONB NOT NULL DEFAULT '[]',
    "routeNames" JSONB NOT NULL DEFAULT '[]',
    "lastLat" DOUBLE PRECISION,
    "lastLng" DOUBLE PRECISION,
    "lastVehicleId" TEXT,
    "lastSpeedKmh" DOUBLE PRECISION,
    "inVehicleNow" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffDailyActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsDevice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "imei" TEXT NOT NULL,
    "provider" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLat" DOUBLE PRECISION,
    "lastLng" DOUBLE PRECISION,
    "lastSpeed" DOUBLE PRECISION,
    "lastSeenAt" TIMESTAMP(3),
    "lastInsideFuelLocationId" TEXT,
    "lastInsidePracticeAreaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GpsDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsTrackPoint" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "speed" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GpsTrackPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsAlert" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "userId" TEXT,
    "scheduleId" TEXT,
    "alertType" "GpsAlertType" NOT NULL,
    "message" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GpsAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppNotification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AppNotificationType" NOT NULL DEFAULT 'GPS_ALERT',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "payload" JSONB,
    "gpsAlertId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelLocation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "radiusMeters" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FuelLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticeArea" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalLessonMetric" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "instructorId" TEXT,
    "totalDistanceM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticalLessonMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalVisit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "practiceAreaId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "instructorId" TEXT,
    "enteredAt" TIMESTAMP(3),
    "exitedAt" TIMESTAMP(3),
    "dwellSeconds" INTEGER NOT NULL DEFAULT 0,
    "inAreaDistanceM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticalVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "userId" TEXT,
    "eventType" "VehicleEventType" NOT NULL,
    "message" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "routeId" TEXT,
    "fuelLocationId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleServiceRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "kind" "VehicleServiceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "cost" DECIMAL(14,2),
    "liters" DOUBLE PRECISION,
    "odometerKm" INTEGER,
    "fuelLevel" INTEGER,
    "fuelPrepaidLotId" TEXT,
    "prepaidAllocations" JSONB,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleServiceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingRoute" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "waypoints" JSONB NOT NULL,
    "geofenceRadius" INTEGER NOT NULL DEFAULT 500,
    "practiceAreaId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonBooking" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "scheduleId" TEXT,
    "routeId" TEXT,
    "practiceAreaId" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "departureClearedAt" TIMESTAMP(3),
    "departureClearedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorAvailability" (
    "id" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "InstructorAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentDisciplineEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "DisciplineEventType" NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "scheduleId" TEXT,
    "installmentId" TEXT,
    "issuedById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDisciplineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonReview" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "bookingId" TEXT,
    "scheduleId" TEXT,
    "studentId" TEXT NOT NULL,
    "instructorId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffRating" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subjectUserId" TEXT NOT NULL,
    "raterUserId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffRating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLead" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "source" TEXT,
    "externalId" TEXT,
    "category" TEXT,
    "status" "CrmLeadStatus" NOT NULL DEFAULT 'LEAD',
    "notes" TEXT,
    "assignedToId" TEXT,
    "convertedStudentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "phone" TEXT NOT NULL,
    "template" "SmsTemplate" NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CameraAgent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "wgIp" TEXT,
    "streamPort" INTEGER NOT NULL DEFAULT 9191,
    "hostname" TEXT,
    "version" TEXT,
    "publicUrl" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CameraAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityCamera" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "agentId" TEXT,
    "externalId" TEXT,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "ipAddress" TEXT,
    "port" INTEGER NOT NULL DEFAULT 554,
    "username" TEXT,
    "passwordEnc" TEXT,
    "vendor" "CameraVendor" NOT NULL DEFAULT 'GENERIC',
    "macAddress" TEXT,
    "channel" INTEGER NOT NULL DEFAULT 1,
    "isDiscovered" BOOLEAN NOT NULL DEFAULT false,
    "credentialsSet" BOOLEAN NOT NULL DEFAULT false,
    "rtspUrl" TEXT,
    "streamPath" TEXT,
    "status" "CameraStatus" NOT NULL DEFAULT 'OFFLINE',
    "lastSeenAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityCamera_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CameraRoom" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "cameraId" TEXT,
    "responsibleStaffId" TEXT,
    "equipment" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CameraRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalWalkIn" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT,
    "category" TEXT NOT NULL,
    "billingMode" "WalkInBillingMode" NOT NULL DEFAULT 'HOURLY',
    "durationMinutes" INTEGER NOT NULL,
    "laps" INTEGER NOT NULL DEFAULT 0,
    "hourlyRate" DECIMAL(12,2) NOT NULL,
    "lapRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amount" DECIMAL(12,2) NOT NULL,
    "instructorId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "scheduleId" TEXT,
    "receiptNumber" TEXT NOT NULL,
    "payToken" TEXT NOT NULL,
    "paymentMethod" "WalkInPaymentMethod" NOT NULL DEFAULT 'CASH',
    "paidAt" TIMESTAMP(3),
    "status" "PracticalWalkInStatus" NOT NULL DEFAULT 'PAID',
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticalWalkIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Region_code_key" ON "Region"("code");

-- CreateIndex
CREATE INDEX "District_regionId_idx" ON "District"("regionId");

-- CreateIndex
CREATE UNIQUE INDEX "District_regionId_name_key" ON "District"("regionId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "User_login_key" ON "User"("login");

-- CreateIndex
CREATE INDEX "User_organizationId_role_idx" ON "User"("organizationId", "role");

-- CreateIndex
CREATE INDEX "User_organizationId_branchId_idx" ON "User"("organizationId", "branchId");

-- CreateIndex
CREATE INDEX "User_organizationId_isActive_onboardingStatus_idx" ON "User"("organizationId", "isActive", "onboardingStatus");

-- CreateIndex
CREATE INDEX "OtpCode_phone_code_idx" ON "OtpCode"("phone", "code");

-- CreateIndex
CREATE INDEX "OtpCode_phone_createdAt_idx" ON "OtpCode"("phone", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Student_userId_key" ON "Student"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_payToken_key" ON "Student"("payToken");

-- CreateIndex
CREATE INDEX "Student_organizationId_pinfl_idx" ON "Student"("organizationId", "pinfl");

-- CreateIndex
CREATE INDEX "Student_organizationId_status_idx" ON "Student"("organizationId", "status");

-- CreateIndex
CREATE INDEX "Student_referredByUserId_idx" ON "Student"("referredByUserId");

-- CreateIndex
CREATE INDEX "Student_groupId_idx" ON "Student"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_organizationId_phone_key" ON "Student"("organizationId", "phone");

-- CreateIndex
CREATE INDEX "Document_studentId_type_uploadedAt_idx" ON "Document"("studentId", "type", "uploadedAt");

-- CreateIndex
CREATE INDEX "Contract_organizationId_status_idx" ON "Contract"("organizationId", "status");

-- CreateIndex
CREATE INDEX "Contract_studentId_status_idx" ON "Contract"("studentId", "status");

-- CreateIndex
CREATE INDEX "Group_leaderId_idx" ON "Group"("leaderId");

-- CreateIndex
CREATE INDEX "Group_confirmedAt_idx" ON "Group"("confirmedAt");

-- CreateIndex
CREATE INDEX "Group_kind_idx" ON "Group"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "GroupInstructor_groupId_instructorId_key" ON "GroupInstructor"("groupId", "instructorId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_scheduleId_studentId_key" ON "Attendance"("scheduleId", "studentId");

-- CreateIndex
CREATE INDEX "StaffWorkSchedule_organizationId_userId_idx" ON "StaffWorkSchedule"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "StaffWorkSchedule_userId_dayOfWeek_idx" ON "StaffWorkSchedule"("userId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_organizationId_userId_checkedAt_idx" ON "StaffAttendanceRecord"("organizationId", "userId", "checkedAt");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_scheduleId_checkType_idx" ON "StaffAttendanceRecord"("scheduleId", "checkType");

-- CreateIndex
CREATE INDEX "StaffPayrollAdjustment_organizationId_userId_periodYear_per_idx" ON "StaffPayrollAdjustment"("organizationId", "userId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "StaffPayrollAdjustment_userId_periodYear_periodMonth_idx" ON "StaffPayrollAdjustment"("userId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "Expense_organizationId_spentAt_idx" ON "Expense"("organizationId", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_organizationId_category_spentAt_idx" ON "Expense"("organizationId", "category", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_organizationId_branchId_spentAt_idx" ON "Expense"("organizationId", "branchId", "spentAt");

-- CreateIndex
CREATE UNIQUE INDEX "FuelPrepaidLot_expenseId_key" ON "FuelPrepaidLot"("expenseId");

-- CreateIndex
CREATE INDEX "FuelPrepaidLot_organizationId_createdAt_idx" ON "FuelPrepaidLot"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "FuelPrepaidLot_organizationId_branchId_createdAt_idx" ON "FuelPrepaidLot"("organizationId", "branchId", "createdAt");

-- CreateIndex
CREATE INDEX "FuelPrepaidLot_organizationId_usedM3_purchasedM3_idx" ON "FuelPrepaidLot"("organizationId", "usedM3", "purchasedM3");

-- CreateIndex
CREATE INDEX "StaffPayrollPayout_organizationId_userId_periodYear_periodM_idx" ON "StaffPayrollPayout"("organizationId", "userId", "periodYear", "periodMonth");

-- CreateIndex
CREATE INDEX "StaffPayrollPayout_userId_periodYear_periodMonth_idx" ON "StaffPayrollPayout"("userId", "periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "LessonProgress_studentId_moduleId_key" ON "LessonProgress"("studentId", "moduleId");

-- CreateIndex
CREATE INDEX "ExamResult_organizationId_examinedAt_idx" ON "ExamResult"("organizationId", "examinedAt");

-- CreateIndex
CREATE INDEX "ExamResult_organizationId_status_idx" ON "ExamResult"("organizationId", "status");

-- CreateIndex
CREATE INDEX "ExamResult_organizationId_examType_idx" ON "ExamResult"("organizationId", "examType");

-- CreateIndex
CREATE INDEX "ExamResult_studentId_examType_examinedAt_idx" ON "ExamResult"("studentId", "examType", "examinedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_examResultId_key" ON "Certificate"("examResultId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_walkInId_key" ON "Payment"("walkInId");

-- CreateIndex
CREATE INDEX "Payment_organizationId_createdAt_idx" ON "Payment"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_studentId_status_idx" ON "Payment"("studentId", "status");

-- CreateIndex
CREATE INDEX "PaymentClickTxn_paymentId_status_idx" ON "PaymentClickTxn"("paymentId", "status");

-- CreateIndex
CREATE INDEX "PaymentClickTxn_clickTransId_idx" ON "PaymentClickTxn"("clickTransId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentPaymeTxn_paymeId_key" ON "PaymentPaymeTxn"("paymeId");

-- CreateIndex
CREATE INDEX "PaymentPaymeTxn_paymentId_state_idx" ON "PaymentPaymeTxn"("paymentId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentUzumTxn_orderNumber_key" ON "PaymentUzumTxn"("orderNumber");

-- CreateIndex
CREATE INDEX "PaymentUzumTxn_uzumOrderId_idx" ON "PaymentUzumTxn"("uzumOrderId");

-- CreateIndex
CREATE INDEX "PaymentUzumTxn_paymentId_status_idx" ON "PaymentUzumTxn"("paymentId", "status");

-- CreateIndex
CREATE INDEX "PaymentNasiyaTxn_paymentId_status_idx" ON "PaymentNasiyaTxn"("paymentId", "status");

-- CreateIndex
CREATE INDEX "PaymentNasiyaTxn_contractId_idx" ON "PaymentNasiyaTxn"("contractId");

-- CreateIndex
CREATE INDEX "IntegrationSync_status_createdAt_idx" ON "IntegrationSync"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformMetric_date_metric_key" ON "PlatformMetric"("date", "metric");

-- CreateIndex
CREATE INDEX "PlatformSetting_scope_scopeId_idx" ON "PlatformSetting"("scope", "scopeId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformSetting_scope_scopeId_key_key" ON "PlatformSetting"("scope", "scopeId", "key");

-- CreateIndex
CREATE INDEX "InstructorLiveLocation_organizationId_updatedAt_idx" ON "InstructorLiveLocation"("organizationId", "updatedAt");

-- CreateIndex
CREATE INDEX "StudentLiveLocation_organizationId_updatedAt_idx" ON "StudentLiveLocation"("organizationId", "updatedAt");

-- CreateIndex
CREATE INDEX "StaffMonitoringSettings_organizationId_idx" ON "StaffMonitoringSettings"("organizationId");

-- CreateIndex
CREATE INDEX "StaffDailyActivity_organizationId_date_idx" ON "StaffDailyActivity"("organizationId", "date");

-- CreateIndex
CREATE INDEX "StaffDailyActivity_organizationId_userId_date_idx" ON "StaffDailyActivity"("organizationId", "userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "StaffDailyActivity_userId_date_key" ON "StaffDailyActivity"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "GpsDevice_vehicleId_key" ON "GpsDevice"("vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "GpsDevice_imei_key" ON "GpsDevice"("imei");

-- CreateIndex
CREATE INDEX "GpsTrackPoint_deviceId_recordedAt_idx" ON "GpsTrackPoint"("deviceId", "recordedAt");

-- CreateIndex
CREATE INDEX "GpsAlert_deviceId_resolved_idx" ON "GpsAlert"("deviceId", "resolved");

-- CreateIndex
CREATE INDEX "GpsAlert_vehicleId_createdAt_idx" ON "GpsAlert"("vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "GpsAlert_userId_createdAt_idx" ON "GpsAlert"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AppNotification_userId_readAt_createdAt_idx" ON "AppNotification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "AppNotification_organizationId_createdAt_idx" ON "AppNotification"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AppNotification_userId_gpsAlertId_key" ON "AppNotification"("userId", "gpsAlertId");

-- CreateIndex
CREATE INDEX "FuelLocation_organizationId_isActive_idx" ON "FuelLocation"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "PracticeArea_organizationId_isActive_idx" ON "PracticeArea"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalLessonMetric_scheduleId_key" ON "PracticalLessonMetric"("scheduleId");

-- CreateIndex
CREATE INDEX "PracticalLessonMetric_organizationId_updatedAt_idx" ON "PracticalLessonMetric"("organizationId", "updatedAt");

-- CreateIndex
CREATE INDEX "PracticalVisit_organizationId_scheduleId_idx" ON "PracticalVisit"("organizationId", "scheduleId");

-- CreateIndex
CREATE INDEX "PracticalVisit_vehicleId_createdAt_idx" ON "PracticalVisit"("vehicleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalVisit_scheduleId_practiceAreaId_key" ON "PracticalVisit"("scheduleId", "practiceAreaId");

-- CreateIndex
CREATE INDEX "VehicleEvent_organizationId_vehicleId_createdAt_idx" ON "VehicleEvent"("organizationId", "vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "VehicleEvent_organizationId_userId_createdAt_idx" ON "VehicleEvent"("organizationId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "VehicleEvent_eventType_createdAt_idx" ON "VehicleEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "VehicleServiceRecord_organizationId_vehicleId_performedAt_idx" ON "VehicleServiceRecord"("organizationId", "vehicleId", "performedAt");

-- CreateIndex
CREATE INDEX "VehicleServiceRecord_organizationId_kind_performedAt_idx" ON "VehicleServiceRecord"("organizationId", "kind", "performedAt");

-- CreateIndex
CREATE INDEX "VehicleServiceRecord_fuelPrepaidLotId_idx" ON "VehicleServiceRecord"("fuelPrepaidLotId");

-- CreateIndex
CREATE INDEX "TrainingRoute_organizationId_practiceAreaId_idx" ON "TrainingRoute"("organizationId", "practiceAreaId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonBooking_scheduleId_key" ON "LessonBooking"("scheduleId");

-- CreateIndex
CREATE INDEX "LessonBooking_instructorId_startAt_idx" ON "LessonBooking"("instructorId", "startAt");

-- CreateIndex
CREATE INDEX "LessonBooking_studentId_status_idx" ON "LessonBooking"("studentId", "status");

-- CreateIndex
CREATE INDEX "LessonBooking_organizationId_startAt_idx" ON "LessonBooking"("organizationId", "startAt");

-- CreateIndex
CREATE INDEX "LessonBooking_createdById_idx" ON "LessonBooking"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "InstructorAvailability_instructorId_dayOfWeek_key" ON "InstructorAvailability"("instructorId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "StudentDisciplineEvent_organizationId_createdAt_idx" ON "StudentDisciplineEvent"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentDisciplineEvent_studentId_revokedAt_idx" ON "StudentDisciplineEvent"("studentId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentDisciplineEvent_studentId_sourceKey_key" ON "StudentDisciplineEvent"("studentId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "LessonReview_bookingId_key" ON "LessonReview"("bookingId");

-- CreateIndex
CREATE INDEX "LessonReview_instructorId_createdAt_idx" ON "LessonReview"("instructorId", "createdAt");

-- CreateIndex
CREATE INDEX "LessonReview_studentId_createdAt_idx" ON "LessonReview"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "LessonReview_scheduleId_idx" ON "LessonReview"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonReview_studentId_scheduleId_key" ON "LessonReview"("studentId", "scheduleId");

-- CreateIndex
CREATE INDEX "StaffRating_organizationId_subjectUserId_idx" ON "StaffRating"("organizationId", "subjectUserId");

-- CreateIndex
CREATE INDEX "StaffRating_raterUserId_idx" ON "StaffRating"("raterUserId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffRating_subjectUserId_raterUserId_key" ON "StaffRating"("subjectUserId", "raterUserId");

-- CreateIndex
CREATE INDEX "CrmLead_organizationId_status_idx" ON "CrmLead"("organizationId", "status");

-- CreateIndex
CREATE INDEX "CrmLead_organizationId_phone_idx" ON "CrmLead"("organizationId", "phone");

-- CreateIndex
CREATE INDEX "CrmLead_organizationId_source_externalId_idx" ON "CrmLead"("organizationId", "source", "externalId");

-- CreateIndex
CREATE INDEX "SmsLog_organizationId_sentAt_idx" ON "SmsLog"("organizationId", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "CameraAgent_token_key" ON "CameraAgent"("token");

-- CreateIndex
CREATE UNIQUE INDEX "CameraAgent_wgIp_key" ON "CameraAgent"("wgIp");

-- CreateIndex
CREATE INDEX "CameraAgent_organizationId_isActive_idx" ON "CameraAgent"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "SecurityCamera_organizationId_isActive_idx" ON "SecurityCamera"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "SecurityCamera_branchId_idx" ON "SecurityCamera"("branchId");

-- CreateIndex
CREATE INDEX "SecurityCamera_organizationId_isDiscovered_idx" ON "SecurityCamera"("organizationId", "isDiscovered");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityCamera_agentId_externalId_key" ON "SecurityCamera"("agentId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "CameraRoom_cameraId_key" ON "CameraRoom"("cameraId");

-- CreateIndex
CREATE INDEX "CameraRoom_organizationId_isActive_idx" ON "CameraRoom"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "CameraRoom_responsibleStaffId_idx" ON "CameraRoom"("responsibleStaffId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalWalkIn_scheduleId_key" ON "PracticalWalkIn"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalWalkIn_payToken_key" ON "PracticalWalkIn"("payToken");

-- CreateIndex
CREATE INDEX "PracticalWalkIn_organizationId_paidAt_idx" ON "PracticalWalkIn"("organizationId", "paidAt");

-- CreateIndex
CREATE INDEX "PracticalWalkIn_organizationId_status_idx" ON "PracticalWalkIn"("organizationId", "status");

-- CreateIndex
CREATE INDEX "PracticalWalkIn_instructorId_paidAt_idx" ON "PracticalWalkIn"("instructorId", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalWalkIn_organizationId_receiptNumber_key" ON "PracticalWalkIn"("organizationId", "receiptNumber");

-- AddForeignKey
ALTER TABLE "District" ADD CONSTRAINT "District_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES "District"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtpCode" ADD CONSTRAINT "OtpCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_referredByUserId_fkey" FOREIGN KEY ("referredByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_sentByUserId_fkey" FOREIGN KEY ("sentByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseModule" ADD CONSTRAINT "CourseModule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_theoryTeacherId_fkey" FOREIGN KEY ("theoryTeacherId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupInstructor" ADD CONSTRAINT "GroupInstructor_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupInstructor" ADD CONSTRAINT "GroupInstructor_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_defaultRouteId_fkey" FOREIGN KEY ("defaultRouteId") REFERENCES "TrainingRoute"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_assignedInstructorId_fkey" FOREIGN KEY ("assignedInstructorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "TrainingRoute"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffWorkSchedule" ADD CONSTRAINT "StaffWorkSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffWorkSchedule" ADD CONSTRAINT "StaffWorkSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "StaffWorkSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollAdjustment" ADD CONSTRAINT "StaffPayrollAdjustment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollAdjustment" ADD CONSTRAINT "StaffPayrollAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollAdjustment" ADD CONSTRAINT "StaffPayrollAdjustment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_fuelLocationId_fkey" FOREIGN KEY ("fuelLocationId") REFERENCES "FuelLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollPayout" ADD CONSTRAINT "StaffPayrollPayout_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollPayout" ADD CONSTRAINT "StaffPayrollPayout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayrollPayout" ADD CONSTRAINT "StaffPayrollPayout_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonProgress" ADD CONSTRAINT "LessonProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonProgress" ADD CONSTRAINT "LessonProgress_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "CourseModule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestAttempt" ADD CONSTRAINT "TestAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_examResultId_fkey" FOREIGN KEY ("examResultId") REFERENCES "ExamResult"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_walkInId_fkey" FOREIGN KEY ("walkInId") REFERENCES "PracticalWalkIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentClickTxn" ADD CONSTRAINT "PaymentClickTxn_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPaymeTxn" ADD CONSTRAINT "PaymentPaymeTxn_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentUzumTxn" ADD CONSTRAINT "PaymentUzumTxn_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentNasiyaTxn" ADD CONSTRAINT "PaymentNasiyaTxn_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstallment" ADD CONSTRAINT "PaymentInstallment_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationSync" ADD CONSTRAINT "IntegrationSync_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorLiveLocation" ADD CONSTRAINT "InstructorLiveLocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentLiveLocation" ADD CONSTRAINT "StudentLiveLocation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentLiveLocation" ADD CONSTRAINT "StudentLiveLocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMonitoringSettings" ADD CONSTRAINT "StaffMonitoringSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMonitoringSettings" ADD CONSTRAINT "StaffMonitoringSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDailyActivity" ADD CONSTRAINT "StaffDailyActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDailyActivity" ADD CONSTRAINT "StaffDailyActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsDevice" ADD CONSTRAINT "GpsDevice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsDevice" ADD CONSTRAINT "GpsDevice_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsTrackPoint" ADD CONSTRAINT "GpsTrackPoint_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "GpsDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsAlert" ADD CONSTRAINT "GpsAlert_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "GpsDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsAlert" ADD CONSTRAINT "GpsAlert_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppNotification" ADD CONSTRAINT "AppNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FuelLocation" ADD CONSTRAINT "FuelLocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeArea" ADD CONSTRAINT "PracticeArea_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalLessonMetric" ADD CONSTRAINT "PracticalLessonMetric_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalLessonMetric" ADD CONSTRAINT "PracticalLessonMetric_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleEvent" ADD CONSTRAINT "VehicleEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleEvent" ADD CONSTRAINT "VehicleEvent_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleEvent" ADD CONSTRAINT "VehicleEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleEvent" ADD CONSTRAINT "VehicleEvent_fuelLocationId_fkey" FOREIGN KEY ("fuelLocationId") REFERENCES "FuelLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_fuelPrepaidLotId_fkey" FOREIGN KEY ("fuelPrepaidLotId") REFERENCES "FuelPrepaidLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingRoute" ADD CONSTRAINT "TrainingRoute_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingRoute" ADD CONSTRAINT "TrainingRoute_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "TrainingRoute"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_departureClearedById_fkey" FOREIGN KEY ("departureClearedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorAvailability" ADD CONSTRAINT "InstructorAvailability_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReview" ADD CONSTRAINT "LessonReview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReview" ADD CONSTRAINT "LessonReview_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "LessonBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReview" ADD CONSTRAINT "LessonReview_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReview" ADD CONSTRAINT "LessonReview_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReview" ADD CONSTRAINT "LessonReview_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffRating" ADD CONSTRAINT "StaffRating_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffRating" ADD CONSTRAINT "StaffRating_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffRating" ADD CONSTRAINT "StaffRating_raterUserId_fkey" FOREIGN KEY ("raterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsLog" ADD CONSTRAINT "SmsLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraAgent" ADD CONSTRAINT "CameraAgent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraAgent" ADD CONSTRAINT "CameraAgent_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityCamera" ADD CONSTRAINT "SecurityCamera_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityCamera" ADD CONSTRAINT "SecurityCamera_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityCamera" ADD CONSTRAINT "SecurityCamera_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "CameraAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraRoom" ADD CONSTRAINT "CameraRoom_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraRoom" ADD CONSTRAINT "CameraRoom_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraRoom" ADD CONSTRAINT "CameraRoom_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraRoom" ADD CONSTRAINT "CameraRoom_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "SecurityCamera"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CameraRoom" ADD CONSTRAINT "CameraRoom_responsibleStaffId_fkey" FOREIGN KEY ("responsibleStaffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

