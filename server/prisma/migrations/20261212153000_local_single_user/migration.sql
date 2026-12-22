-- 改成本地运行的工具：去掉用户和每日用量，项目不再属于某个用户。

-- 以前不同账号可以各自导入同一份代码；现在只有一个项目列表，同一份代码只留最新导入的那一份。
-- （外键开着，被删项目的文件、讲解、题目等会跟着一起删掉。）
PRAGMA foreign_keys=ON;
DELETE FROM "Project"
WHERE "id" NOT IN (
    SELECT "id" FROM (
        SELECT "id", ROW_NUMBER() OVER (PARTITION BY "contentHash" ORDER BY "createdAt" DESC, "id" DESC) AS "rn"
        FROM "Project"
    )
    WHERE "rn" = 1
);

-- DropIndex
DROP INDEX "UsageEvent_userId_kind_day_idx";

-- DropIndex
DROP INDEX "User_email_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "UsageEvent";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "User";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Project" ("chunkCount", "contentHash", "createdAt", "dependencies", "fileCount", "id", "name", "skipped", "skippedCount", "source", "sourceUrl", "techStack", "totalLines", "totalTokens") SELECT "chunkCount", "contentHash", "createdAt", "dependencies", "fileCount", "id", "name", "skipped", "skippedCount", "source", "sourceUrl", "techStack", "totalLines", "totalTokens" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_contentHash_key" ON "Project"("contentHash");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
