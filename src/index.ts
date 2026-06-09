import 'dotenv/config';
import { startScheduler, runNow } from './scheduler.js';

async function main(): Promise<void> {
  if (process.argv.includes('--run-now')) {
    await runNow();
    return;
  }

  startScheduler();
  console.log('Daily market digest service is running.');
}

main().catch((error) => {
  console.error('Service failed to start:', error);
  process.exitCode = 1;
});
