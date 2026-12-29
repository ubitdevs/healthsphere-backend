-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'confirmed', 'settled', 'refunded', 'waived');

-- CreateEnum
CREATE TYPE "CommissionStatus" AS ENUM ('pending', 'earned', 'settled', 'voided');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "booking_reference" TEXT,
ADD COLUMN     "clinician_payout_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "consultation_fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'PKR',
ADD COLUMN     "match_score" DOUBLE PRECISION,
ADD COLUMN     "matched_specialty" TEXT,
ADD COLUMN     "patient_location" TEXT,
ADD COLUMN     "payment_status" "PaymentStatus" NOT NULL DEFAULT 'pending',
ADD COLUMN     "platform_commission_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "platform_commission_rate" DOUBLE PRECISION NOT NULL DEFAULT 15,
ADD COLUMN     "symptoms" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "clinicians" ADD COLUMN     "address" TEXT,
ADD COLUMN     "available_days" TEXT[] DEFAULT ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri']::TEXT[],
ADD COLUMN     "city" TEXT,
ADD COLUMN     "commission_rate_override" DOUBLE PRECISION,
ADD COLUMN     "consultation_fee" DOUBLE PRECISION NOT NULL DEFAULT 2500,
ADD COLUMN     "consultation_modes" TEXT[] DEFAULT ARRAY['in_person', 'virtual']::TEXT[],
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'PKR',
ADD COLUMN     "facility_id" TEXT,
ADD COLUMN     "is_accepting_patients" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY['English', 'Urdu']::TEXT[],
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.7,
ADD COLUMN     "review_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sub_specialties" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "treated_symptoms" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "years_experience" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "facilities" ADD COLUMN     "city" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "platform_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "commission_rate_pct" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "min_consultation_fee" DOUBLE PRECISION NOT NULL DEFAULT 500,
    "max_consultation_fee" DOUBLE PRECISION NOT NULL DEFAULT 50000,
    "default_duration_min" INTEGER NOT NULL DEFAULT 30,
    "virtual_meetings_base" TEXT NOT NULL DEFAULT 'https://meet.jit.si',
    "support_email" TEXT NOT NULL DEFAULT 'contact@healthsphere.ai',
    "support_phone" TEXT NOT NULL DEFAULT '+92-21-3456-7890',
    "office_address" TEXT NOT NULL DEFAULT 'Shahrah-e-Faisal, Karachi, Pakistan',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_ledgers" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "clinician_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "gross_amount" DOUBLE PRECISION NOT NULL,
    "commission_rate" DOUBLE PRECISION NOT NULL,
    "commission_amount" DOUBLE PRECISION NOT NULL,
    "clinician_payout" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "status" "CommissionStatus" NOT NULL DEFAULT 'pending',
    "earned_at" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "settlement_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_ledgers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinician_reviews" (
    "id" TEXT NOT NULL,
    "clinician_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "appointment_id" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinician_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_messages" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "commission_ledgers_appointment_id_key" ON "commission_ledgers"("appointment_id");

-- CreateIndex
CREATE INDEX "commission_ledgers_clinician_id_idx" ON "commission_ledgers"("clinician_id");

-- CreateIndex
CREATE INDEX "commission_ledgers_status_idx" ON "commission_ledgers"("status");

-- CreateIndex
CREATE UNIQUE INDEX "clinician_reviews_appointment_id_key" ON "clinician_reviews"("appointment_id");

-- CreateIndex
CREATE INDEX "clinician_reviews_clinician_id_idx" ON "clinician_reviews"("clinician_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_booking_reference_key" ON "appointments"("booking_reference");

-- CreateIndex
CREATE INDEX "clinicians_specialty_idx" ON "clinicians"("specialty");

-- CreateIndex
CREATE INDEX "clinicians_city_idx" ON "clinicians"("city");

-- CreateIndex
CREATE INDEX "clinicians_consultation_fee_idx" ON "clinicians"("consultation_fee");

-- AddForeignKey
ALTER TABLE "clinicians" ADD CONSTRAINT "clinicians_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_ledgers" ADD CONSTRAINT "commission_ledgers_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_ledgers" ADD CONSTRAINT "commission_ledgers_clinician_id_fkey" FOREIGN KEY ("clinician_id") REFERENCES "clinicians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinician_reviews" ADD CONSTRAINT "clinician_reviews_clinician_id_fkey" FOREIGN KEY ("clinician_id") REFERENCES "clinicians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinician_reviews" ADD CONSTRAINT "clinician_reviews_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinician_reviews" ADD CONSTRAINT "clinician_reviews_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

