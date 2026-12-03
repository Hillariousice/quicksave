/*
  Warnings:

  - A unique constraint covering the columns `[idempotencyKey]` on the table `RotationSlot` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "SalaryPlanStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DisbursementType" AS ENUM ('SCHEDULED', 'EMERGENCY');

-- AlterEnum
ALTER TYPE "ContributionStatus" ADD VALUE 'COVERED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'SALARY_DISPENSED';
ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_ALERT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransactionType" ADD VALUE 'SALARY_LOCK';
ALTER TYPE "TransactionType" ADD VALUE 'SALARY_DISPENSE';
ALTER TYPE "TransactionType" ADD VALUE 'SALARY_EMERGENCY_WITHDRAWAL';
ALTER TYPE "TransactionType" ADD VALUE 'COLLATERAL_DEPOSIT';
ALTER TYPE "TransactionType" ADD VALUE 'COLLATERAL_RELEASE';
ALTER TYPE "TransactionType" ADD VALUE 'COLLATERAL_SEIZE';
ALTER TYPE "TransactionType" ADD VALUE 'HOLDBACK_RESERVE';
ALTER TYPE "TransactionType" ADD VALUE 'HOLDBACK_RELEASE';
ALTER TYPE "TransactionType" ADD VALUE 'RESERVE_CONTRIBUTION';
ALTER TYPE "TransactionType" ADD VALUE 'RESERVE_COVER';
ALTER TYPE "TransactionType" ADD VALUE 'LATE_FEE';

-- DropIndex
DROP INDEX "Message_groupId_idx";

-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "autoDebitEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "collateralRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "earlyHoldbackRate" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
ADD COLUMN     "gracePeriodHours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "lateFeeRate" DOUBLE PRECISION NOT NULL DEFAULT 0.05,
ADD COLUMN     "reserveBalance" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "GroupMember" ADD COLUMN     "autoDebitMandate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "collateralLocked" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "holdbackBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "isSuspended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "missedCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "trustScore" INTEGER NOT NULL DEFAULT 100;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "supportRoomId" TEXT;

-- AlterTable
ALTER TABLE "RotationSlot" ADD COLUMN     "bidDiscountRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "holdbackAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "releasedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "trustScore" INTEGER NOT NULL DEFAULT 100;

-- CreateTable
CREATE TABLE "SalaryPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Monthly Salary Plan',
    "monthlySalary" DOUBLE PRECISION NOT NULL,
    "remainingBalance" DOUBLE PRECISION NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'NGN',
    "dispenseFrequency" "Frequency" NOT NULL DEFAULT 'DAILY',
    "dispensePercentage" DOUBLE PRECISION NOT NULL,
    "dailyExpenditureLimit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "allowedWithdrawalDays" INTEGER[] DEFAULT ARRAY[1, 5]::INTEGER[],
    "emergencyOnly" BOOLEAN NOT NULL DEFAULT true,
    "status" "SalaryPlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "nextDispenseAt" TIMESTAMP(3) NOT NULL,
    "lastDispensedAt" TIMESTAMP(3),
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCategory" (
    "id" TEXT NOT NULL,
    "salaryPlanId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "percentage" DOUBLE PRECISION NOT NULL,
    "allocatedAmount" DOUBLE PRECISION NOT NULL,
    "spentAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseLog" (
    "id" TEXT NOT NULL,
    "salaryPlanId" TEXT NOT NULL,
    "categoryId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "description" TEXT,
    "spentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryDisbursement" (
    "id" TEXT NOT NULL,
    "salaryPlanId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" "Currency" NOT NULL,
    "type" "DisbursementType" NOT NULL DEFAULT 'SCHEDULED',
    "reason" TEXT,
    "reference" TEXT NOT NULL,
    "dispensedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryDisbursement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuaranteeReserve" (
    "id" TEXT NOT NULL DEFAULT 'GLOBAL',
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalFundedFromBids" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalFundedFromFees" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalClaimsPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuaranteeReserve_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalaryPlan_reference_key" ON "SalaryPlan"("reference");

-- CreateIndex
CREATE INDEX "SalaryPlan_userId_status_idx" ON "SalaryPlan"("userId", "status");

-- CreateIndex
CREATE INDEX "BudgetCategory_salaryPlanId_idx" ON "BudgetCategory"("salaryPlanId");

-- CreateIndex
CREATE INDEX "ExpenseLog_salaryPlanId_spentAt_idx" ON "ExpenseLog"("salaryPlanId", "spentAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "SalaryDisbursement_reference_key" ON "SalaryDisbursement"("reference");

-- CreateIndex
CREATE INDEX "SalaryDisbursement_salaryPlanId_dispensedAt_idx" ON "SalaryDisbursement"("salaryPlanId", "dispensedAt" DESC);

-- CreateIndex
CREATE INDEX "Message_groupId_createdAt_idx" ON "Message"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_supportRoomId_createdAt_idx" ON "Message"("supportRoomId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RotationSlot_idempotencyKey_key" ON "RotationSlot"("idempotencyKey");

-- AddForeignKey
ALTER TABLE "SalaryPlan" ADD CONSTRAINT "SalaryPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_salaryPlanId_fkey" FOREIGN KEY ("salaryPlanId") REFERENCES "SalaryPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseLog" ADD CONSTRAINT "ExpenseLog_salaryPlanId_fkey" FOREIGN KEY ("salaryPlanId") REFERENCES "SalaryPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseLog" ADD CONSTRAINT "ExpenseLog_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BudgetCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryDisbursement" ADD CONSTRAINT "SalaryDisbursement_salaryPlanId_fkey" FOREIGN KEY ("salaryPlanId") REFERENCES "SalaryPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
