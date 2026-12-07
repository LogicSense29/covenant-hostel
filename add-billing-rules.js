/**
 * Export Billing Rules from OLD database and import to NEW database
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');
const fs = require('fs');

const OLD_DB = "postgresql://postgres:VXVqQDBByIevsNsPwSWQKsnrzsFdChDl@tokaido.proxy.rlwy.net:58566/railway";
const NEW_DB = "postgresql://postgres:TkfmhHAywQrgbwjsSdzrNOQRuzCDRubt@yamabiko.proxy.rlwy.net:25990/railway";

async function migrateBillingRules() {
  console.log('═══════════════════════════════════════════════');
  console.log('  📋 BILLING RULES MIGRATION');
  console.log('═══════════════════════════════════════════════\n');

  try {
    // Step 1: Export from OLD database
    console.log('🔄 Step 1: Exporting billing rules from OLD database...\n');
    
    const oldPool = new Pool({ connectionString: OLD_DB });
    const oldAdapter = new PrismaPg(oldPool);
    const oldPrisma = new PrismaClient({ adapter: oldAdapter });
    
    await oldPrisma.$connect();
    console.log('✅ Connected to OLD database\n');
    
    const billingRules = await oldPrisma.billingRule.findMany();
    console.log(`📊 Found ${billingRules.length} billing rules\n`);
    
    if (billingRules.length > 0) {
      console.log('Sample billing rules:');
      billingRules.slice(0, 3).forEach(rule => {
        console.log(`   - ${rule.title || 'Untitled'} (ID: ${rule.id})`);
      });
      console.log('');
    }
    
    await oldPrisma.$disconnect();
    await oldPool.end();
    
    if (billingRules.length === 0) {
      console.log('⚠️  No billing rules found in old database. Nothing to migrate.');
      return;
    }
    
    // Step 2: Import to NEW database
    console.log('🔄 Step 2: Importing billing rules to NEW database...\n');
    
    const newPool = new Pool({ connectionString: NEW_DB });
    const newAdapter = new PrismaPg(newPool);
    const newPrisma = new PrismaClient({ adapter: newAdapter });
    
    await newPrisma.$connect();
    console.log('✅ Connected to NEW database\n');
    
    let imported = 0;
    let skipped = 0;
    
    for (const rule of billingRules) {
      try {
        await newPrisma.billingRule.create({ data: rule });
        imported++;
        console.log(`   ✓ Imported: ${rule.title || rule.id}`);
      } catch (e) {
        if (e.code === 'P2002') {
          skipped++;
          console.log(`   ⚠️  Skipped (already exists): ${rule.title || rule.id}`);
        } else {
          console.log(`   ✗ Failed: ${rule.title || rule.id} - ${e.message}`);
        }
      }
    }
    
    await newPrisma.$disconnect();
    await newPool.end();
    
    console.log('\n═══════════════════════════════════════════════');
    console.log('✅ BILLING RULES MIGRATION COMPLETED!');
    console.log('═══════════════════════════════════════════════\n');
    console.log(`📊 Summary:`);
    console.log(`   Imported: ${imported}`);
    console.log(`   Skipped: ${skipped}`);
    console.log(`   Total: ${billingRules.length}\n`);
    
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error(error);
    process.exit(1);
  }
}

migrateBillingRules();
