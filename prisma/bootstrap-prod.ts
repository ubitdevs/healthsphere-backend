import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';

const prisma = new PrismaClient();

async function main() {
  const userCount = await prisma.user.count();
  if (userCount === 0) {
    console.log('🚀 Empty production database detected — running initial demo + real-world seed...');
    execSync('npx ts-node prisma/seed.ts', { stdio: 'inherit' });
    execSync('npx ts-node prisma/seed-realworld.ts', { stdio: 'inherit' });
    console.log('✅ Initial production dataset bootstrapped.');
  } else {
    console.log(`✅ Database already initialized with ${userCount} live users — skipping destructive seed.`);
  }
}

main()
  .catch((err) => {
    console.error('❌ Production bootstrap failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
