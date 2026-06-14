import { getPendingJobs, markJobFailed, markJobProcessing, markJobSuccess } from './store.js';
import { grantKajabiOfferForOrderLine } from './kajabi.js';

let isRunning = false;

export async function processGrantJobs() {
  if (isRunning) return;
  isRunning = true;

  try {
    const jobs = await getPendingJobs(10);

    for (const job of jobs) {
      try {
        await markJobProcessing(job.grantKey);
        const result = await grantKajabiOfferForOrderLine(job);
        await markJobSuccess(job.grantKey, result);
      } catch (error) {
        await markJobFailed(job.grantKey, error);
      }
    }
  } finally {
    isRunning = false;
  }
}
