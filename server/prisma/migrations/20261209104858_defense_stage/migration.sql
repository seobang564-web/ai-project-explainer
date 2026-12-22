-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DefenseSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    "plan" TEXT NOT NULL,
    "planCursor" INTEGER NOT NULL DEFAULT 0,
    "closing" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "coverage" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DefenseSession_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DefenseSession" ("closing", "coverage", "createdAt", "id", "inputTokens", "model", "outputTokens", "plan", "planCursor", "projectId", "status", "updatedAt") SELECT "closing", "coverage", "createdAt", "id", "inputTokens", "model", "outputTokens", "plan", "planCursor", "projectId", "status", "updatedAt" FROM "DefenseSession";
DROP TABLE "DefenseSession";
ALTER TABLE "new_DefenseSession" RENAME TO "DefenseSession";
CREATE INDEX "DefenseSession_projectId_idx" ON "DefenseSession"("projectId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
