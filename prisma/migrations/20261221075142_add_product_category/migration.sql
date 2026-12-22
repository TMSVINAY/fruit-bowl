-- CreateEnum
CREATE TYPE "ProductCategory" AS ENUM ('FRUITS', 'SPROUTS', 'DATES', 'DRY_FRUITS');

-- AlterTable
ALTER TABLE "Fruit" ADD COLUMN     "category" "ProductCategory" NOT NULL DEFAULT 'FRUITS';

-- CreateIndex
CREATE INDEX "Fruit_category_isActive_idx" ON "Fruit"("category", "isActive");
