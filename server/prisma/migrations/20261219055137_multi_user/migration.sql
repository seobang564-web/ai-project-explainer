-- 加回用户表：每个项目、每项设置、每笔花费都属于某一个用户。
-- 升级之前已有的数据全部归到固定的"本机用户"（id = 'local'）名下；本机模式（不用登录）一直用这个用户。
-- 它的密码哈希是空的，不能用来登录。

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- 本机用户
INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt") VALUES ('local', 'local@localhost', '', CURRENT_TIMESTAMP);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AiCall" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider" TEXT NOT NULL DEFAULT 'anthropic',
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "costMicros" INTEGER NOT NULL,
    "priced" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "AiCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_AiCall" ("userId", "costMicros", "createdAt", "id", "inputTokens", "model", "outputTokens", "priced", "provider") SELECT 'local', "costMicros", "createdAt", "id", "inputTokens", "model", "outputTokens", "priced", "provider" FROM "AiCall";
DROP TABLE "AiCall";
ALTER TABLE "new_AiCall" RENAME TO "AiCall";
CREATE INDEX "AiCall_userId_createdAt_idx" ON "AiCall"("userId", "createdAt");
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "contentHash" TEXT NOT NULL,
    "techStack" TEXT NOT NULL,
    "dependencies" TEXT NOT NULL,
    "skipped" TEXT NOT NULL,
    "fileCount" INTEGER NOT NULL,
    "totalLines" INTEGER NOT NULL,
    "totalTokens" INTEGER NOT NULL,
    "chunkCount" INTEGER NOT NULL,
    "skippedCount" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("userId", "chunkCount", "contentHash", "createdAt", "dependencies", "fileCount", "id", "name", "skipped", "skippedCount", "source", "sourceUrl", "techStack", "totalLines", "totalTokens") SELECT 'local', "chunkCount", "contentHash", "createdAt", "dependencies", "fileCount", "id", "name", "skipped", "skippedCount", "source", "sourceUrl", "techStack", "totalLines", "totalTokens" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_userId_contentHash_key" ON "Project"("userId", "contentHash");
CREATE TABLE "new_Setting" (
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "key"),
    CONSTRAINT "Setting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Setting" ("userId", "key", "updatedAt", "value") SELECT 'local', "key", "updatedAt", "value" FROM "Setting";
DROP TABLE "Setting";
ALTER TABLE "new_Setting" RENAME TO "Setting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
