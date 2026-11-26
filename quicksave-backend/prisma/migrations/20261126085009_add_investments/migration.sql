-- CreateEnum
CREATE TYPE "InvestmentCategory" AS ENUM ('FIXED_YIELD', 'TREASURY', 'MONEY_MARKET');

-- CreateEnum
CREATE TYPE "InvestmentPositionStatus" AS ENUM ('ACTIVE', 'MATURED', 'REDEEMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BrokerageOrderSide" AS ENUM ('BUY', 'SELL');

-- CreateEnum
CREATE TYPE "BrokerageOrderType" AS ENUM ('MARKET', 'LIMIT');

-- CreateEnum
CREATE TYPE "BrokerageOrderStatus" AS ENUM ('PENDING', 'SUBMITTED', 'FILLED', 'PARTIALLY_FILLED', 'CANCELLED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'INVESTMENT_MATURED';
ALTER TYPE "NotificationType" ADD VALUE 'INVESTMENT_YIELD_PAID';
ALTER TYPE "NotificationType" ADD VALUE 'BROKERAGE_ORDER_FILLED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransactionType" ADD VALUE 'INVESTMENT_DEPOSIT';
ALTER TYPE "TransactionType" ADD VALUE 'INVESTMENT_WITHDRAWAL';
ALTER TYPE "TransactionType" ADD VALUE 'INVESTMENT_YIELD';
ALTER TYPE "TransactionType" ADD VALUE 'BROKERAGE_BUY';
ALTER TYPE "TransactionType" ADD VALUE 'BROKERAGE_SELL';
ALTER TYPE "TransactionType" ADD VALUE 'DIVIDEND';

-- CreateTable
CREATE TABLE "InvestmentPlan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "InvestmentCategory" NOT NULL DEFAULT 'FIXED_YIELD',
    "currency" "Currency" NOT NULL DEFAULT 'NGN',
    "annualYieldRate" DOUBLE PRECISION NOT NULL,
    "minAmount" DOUBLE PRECISION NOT NULL DEFAULT 1000,
    "maxAmount" DOUBLE PRECISION,
    "lockDays" INTEGER NOT NULL DEFAULT 30,
    "earlyWithdrawalPenaltyRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentPosition" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "principal" DOUBLE PRECISION NOT NULL,
    "accruedYield" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" "Currency" NOT NULL DEFAULT 'NGN',
    "status" "InvestmentPositionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "maturesAt" TIMESTAMP(3),
    "redeemedAt" TIMESTAMP(3),
    "lastAccruedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YieldPayout" (
    "id" TEXT NOT NULL,
    "positionId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" "Currency" NOT NULL,
    "payoutDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "YieldPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerageAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'MOCK',
    "externalAccountId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "cashBalanceUSD" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "kycApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerageAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerageHolding" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "assetName" TEXT NOT NULL,
    "assetClass" TEXT NOT NULL DEFAULT 'US_EQUITY',
    "quantity" DOUBLE PRECISION NOT NULL,
    "avgEntryPrice" DOUBLE PRECISION NOT NULL,
    "currentPrice" DOUBLE PRECISION NOT NULL,
    "marketValue" DOUBLE PRECISION NOT NULL,
    "unrealizedPl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerageHolding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrokerageOrder" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "externalOrderId" TEXT,
    "symbol" TEXT NOT NULL,
    "side" "BrokerageOrderSide" NOT NULL,
    "orderType" "BrokerageOrderType" NOT NULL DEFAULT 'MARKET',
    "quantity" DOUBLE PRECISION,
    "notionalUSD" DOUBLE PRECISION,
    "limitPrice" DOUBLE PRECISION,
    "filledQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "filledAvgPrice" DOUBLE PRECISION,
    "status" "BrokerageOrderStatus" NOT NULL DEFAULT 'PENDING',
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerageOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentPlan_name_key" ON "InvestmentPlan"("name");

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentPosition_reference_key" ON "InvestmentPosition"("reference");

-- CreateIndex
CREATE INDEX "InvestmentPosition_userId_status_idx" ON "InvestmentPosition"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "YieldPayout_reference_key" ON "YieldPayout"("reference");

-- CreateIndex
CREATE INDEX "YieldPayout_positionId_idx" ON "YieldPayout"("positionId");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerageAccount_userId_key" ON "BrokerageAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerageAccount_externalAccountId_key" ON "BrokerageAccount"("externalAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerageHolding_accountId_symbol_key" ON "BrokerageHolding"("accountId", "symbol");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerageOrder_reference_key" ON "BrokerageOrder"("reference");

-- CreateIndex
CREATE INDEX "BrokerageOrder_accountId_createdAt_idx" ON "BrokerageOrder"("accountId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "InvestmentPosition" ADD CONSTRAINT "InvestmentPosition_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentPosition" ADD CONSTRAINT "InvestmentPosition_planId_fkey" FOREIGN KEY ("planId") REFERENCES "InvestmentPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YieldPayout" ADD CONSTRAINT "YieldPayout_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "InvestmentPosition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerageAccount" ADD CONSTRAINT "BrokerageAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerageHolding" ADD CONSTRAINT "BrokerageHolding_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BrokerageAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerageOrder" ADD CONSTRAINT "BrokerageOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BrokerageAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
