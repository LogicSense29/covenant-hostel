/**
 * COMPREHENSIVE DATA SYNC
 * Syncs all missing data from OLD database to NEW database
 * Smart: Only migrates what's missing, won't duplicate
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

const OLD_DB = "postgresql://postgres:VXVqQDBByIevsNsPwSWQKsnrzsFdChDl@tokaido.proxy.rlwy.net:58566/railway";
const NEW_DB = "postgresql://postgres:TkfmhHAywQrgbwjsSdzrNOQRuzCDRubt@yamabiko.proxy.rlwy.net:25990/railway";

// All models to check and sync
const MODELS = [
  'user',
  'block',
  'room',
  'tenantProfile',
  'landlordProfile',
  'adminProfile',
  'payment',
  'installmentPlan',
  'installment',
  'maintenanceTicket',
  'serviceProvider',
  'recurringCharge',
  'stayHistory',
  'notification',
  'registrationDraft',
  'guestInspection',
  'systemSetting',
  'setupToken',
  'whatsAppConversation',
  'whatsAppMessage',
  'billingRule',
];

async function syncData() {
  console.log('═══════════════════════════════════════════════');
  console.log('  🔄 COMPREHENSIVE DATA SYNC');
  console.log('═══════════════════════════════════════════════\n');

  try {
    // Connect to OLD database
    console.log('📡 Connecting to databases...\n');
    const oldPool = new Pool({ connectionString: OLD_DB });
    const oldAdapter = new PrismaPg(oldPool);
    const oldPrisma = new PrismaClient({ adapter: oldAdapter });
    await oldPrisma.$connect();
    console.log('✅ Connected to OLD database');

    // Connect to NEW database
    const newPool = new Pool({ connectionString: NEW_DB });
    const newAdapter = new PrismaPg(newPool);
    const newPrisma = new PrismaClient({ adapter: newAdapter });
    await newPrisma.$connect();
    console.log('✅ Connected to NEW database\n');

    console.log('═══════════════════════════════════════════════');
    console.log('📊 ANALYSIS: Comparing databases...\n');

    const summary = {
      total: 0,
      toMigrate: [],
      upToDate: [],
      errors: []
    };

    // Check each model
    for (const modelName of MODELS) {
      try {
        const oldCount = await oldPrisma[modelName].count();
        const newCount = await newPrisma[modelName].count();
        
        const status = oldCount === newCount ? '✅' : oldCount > newCount ? '⚠️' : '➖';
        const diff = oldCount - newCount;
        
        console.log(`${status} ${modelName.padEnd(25)} Old: ${oldCount.toString().padStart(4)}  New: ${newCount.toString().padStart(4)}  Diff: ${diff > 0 ? '+' + diff : diff}`);
        
        if (diff > 0) {
          summary.toMigrate.push({ model: modelName, count: diff, oldCount, newCount });
        } else if (oldCount === newCount) {
          summary.upToDate.push(modelName);
        }
        
        summary.total += oldCount;
      } catch (error) {
        console.log(`❌ ${modelName.padEnd(25)} Error: ${error.message}`);
        summary.errors.push({ model: modelName, error: error.message });
      }
    }

    console.log('\n═══════════════════════════════════════════════');
    console.log('📋 SUMMARY:\n');
    console.log(`Total records in OLD database: ${summary.total}`);
    console.log(`Models up to date: ${summary.upToDate.length}`);
    console.log(`Models needing sync: ${summary.toMigrate.length}\n`);

    if (summary.toMigrate.length === 0) {
      console.log('🎉 All data is already synced! Nothing to migrate.\n');
      await cleanup(oldPrisma, newPrisma, oldPool, newPool);
      return;
    }

    console.log('Models to sync:');
    summary.toMigrate.forEach(item => {
      console.log(`   • ${item.model}: ${item.count} records missing`);
    });

    console.log('\n═══════════════════════════════════════════════');
    console.log('🔄 MIGRATION: Syncing missing data...\n');

    const migrationResults = {
      imported: 0,
      skipped: 0,
      failed: 0
    };

    // Migrate each model that needs syncing
    for (const item of summary.toMigrate) {
      const { model } = item;
      console.log(`\n📦 Syncing ${model}...`);

      try {
        // Get all records from old database
        const oldRecords = await oldPrisma[model].findMany();
        console.log(`   Found ${oldRecords.length} records in OLD database`);

        // Get existing IDs in new database to avoid duplicates
        const newRecords = await newPrisma[model].findMany({ select: { id: true } });
        const existingIds = new Set(newRecords.map(r => r.id));
        console.log(`   Found ${existingIds.size} existing records in NEW database`);

        // Filter out records that already exist
        const toImport = oldRecords.filter(r => !existingIds.has(r.id));
        console.log(`   ${toImport.length} new records to import`);

        if (toImport.length === 0) {
          console.log(`   ℹ️  All records already exist (by ID)`);
          migrationResults.skipped += oldRecords.length;
          continue;
        }

        // Import records one by one
        let imported = 0;
        let skipped = 0;
        let failed = 0;

        for (const record of toImport) {
          try {
            await newPrisma[model].create({ data: record });
            imported++;
            if (imported % 10 === 0 || imported === toImport.length) {
              process.stdout.write(`\r   Importing... ${imported}/${toImport.length}`);
            }
          } catch (e) {
            if (e.code === 'P2002') {
              skipped++;
            } else {
              failed++;
              if (failed <= 3) {
                console.log(`\n   ⚠️  Failed to import record: ${e.message}`);
              }
            }
          }
        }

        console.log(`\n   ✅ Imported: ${imported}, Skipped: ${skipped}, Failed: ${failed}`);
        migrationResults.imported += imported;
        migrationResults.skipped += skipped;
        migrationResults.failed += failed;

      } catch (error) {
        console.log(`   ❌ Error syncing ${model}: ${error.message}`);
        migrationResults.failed++;
      }
    }

    console.log('\n═══════════════════════════════════════════════');
    console.log('✅ SYNC COMPLETED!');
    console.log('═══════════════════════════════════════════════\n');
    console.log('📊 Final Results:');
    console.log(`   ✓ Records imported: ${migrationResults.imported}`);
    console.log(`   ⊘ Records skipped: ${migrationResults.skipped}`);
    console.log(`   ✗ Records failed: ${migrationResults.failed}\n`);

    if (migrationResults.imported > 0) {
      console.log('💡 Your NEW database is now fully synced with the OLD database!\n');
    }

    await cleanup(oldPrisma, newPrisma, oldPool, newPool);

  } catch (error) {
    console.error('\n❌ Sync failed:', error.message);
    console.error(error);
    process.exit(1);
  }
}

async function cleanup(oldPrisma, newPrisma, oldPool, newPool) {
  console.log('🧹 Cleaning up connections...');
  try {
    await oldPrisma.$disconnect();
    await newPrisma.$disconnect();
    await oldPool.end();
    await newPool.end();
    console.log('✅ All connections closed\n');
  } catch (e) {
    console.log('⚠️  Error during cleanup:', e.message);
  }
}

syncData();
