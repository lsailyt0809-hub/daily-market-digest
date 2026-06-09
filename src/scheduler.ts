import cron from 'node-cron';
import { generateDigest } from './summary.js';

export async function runNow(): Promise<string> {
  console.log('Starting manual market digest run...');
  const digest = await generateDigest();
  console.log('\n=== DAILY DIGEST ===\n');
  console.log(digest);
  return digest;
}

export function startScheduler(): void {
  cron.schedule(
    '0 8 * * *',
    async () => {
      try {
        await runNow();
      } catch (error) {
        console.error('Scheduled digest failed:', error);
      }
    },
    { timezone: 'Asia/Shanghai' },
  );

  console.log('Scheduler started: daily at 08:00 Asia/Shanghai.');
}
