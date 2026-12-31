-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'owner';

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Drawing" ADD COLUMN     "text" TEXT;

-- AlterTable
ALTER TABLE "Trade" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "fees" DOUBLE PRECISION,
ADD COLUMN     "gross" DOUBLE PRECISION,
ADD COLUMN     "meta" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'real',
ADD COLUMN     "net" DOUBLE PRECISION,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'open',
ADD COLUMN     "timeframe" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "memberNo" SERIAL NOT NULL,
ADD COLUMN     "plan" TEXT NOT NULL DEFAULT 'free',
ADD COLUMN     "security" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'active',
ADD COLUMN     "username" TEXT;

-- CreateTable
CREATE TABLE "Doc" (
    "id" TEXT NOT NULL,
    "collection" TEXT NOT NULL,
    "ownerId" TEXT,
    "scopeId" TEXT,
    "key" TEXT,
    "status" TEXT,
    "data" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Doc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocVersion" (
    "docId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "actorId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocVersion_pkey" PRIMARY KEY ("docId","version")
);

-- CreateTable
CREATE TABLE "File" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "scopeId" TEXT,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "mime" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "File_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Doc_collection_ownerId_updatedAt_idx" ON "Doc"("collection", "ownerId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "Doc_collection_scopeId_createdAt_idx" ON "Doc"("collection", "scopeId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Doc_collection_status_idx" ON "Doc"("collection", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Doc_collection_key_key" ON "Doc"("collection", "key");

-- CreateIndex
CREATE INDEX "File_ownerId_idx" ON "File"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_memberNo_key" ON "User"("memberNo");

-- AddForeignKey
ALTER TABLE "Doc" ADD CONSTRAINT "Doc_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocVersion" ADD CONSTRAINT "DocVersion_docId_fkey" FOREIGN KEY ("docId") REFERENCES "Doc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "File" ADD CONSTRAINT "File_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Trades recorded before this migration: a trade with an exit is closed
UPDATE "Trade" SET "status" = 'closed' WHERE "exitPrice" IS NOT NULL;
