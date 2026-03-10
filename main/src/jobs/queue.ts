import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { redisQueue } from '../config/redis.js';
import { processDailyReport, type DailyReportJobData } from './daily-report.job.js';
import { patternDetectorService } from '../modules/pattern-detector/pattern-detector.service.js';
import { essV2Service } from '../modules/ess/ess-v2.service.js';
import { logger } from '../shared/utils/logger.js';

const DAILY_QUEUE_NAME = 'daily-report';
const PATTERN_QUEUE_NAME = 'pattern-detector';
const ESS_TRAINING_QUEUE_NAME = 'ess-model-training';

/**
 * BullMQ connection reuses the dedicated redisQueue ioredis client.
 * BullMQ accepts an ioredis instance directly.
 */
const connection: ConnectionOptions = redisQueue as unknown as ConnectionOptions;

/**
 * Daily report queue — one job per user at market close.
 */
export const dailyReportQueue = new Queue(DAILY_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    removeOnComplete: { count: 50 },
    removeOnFail: { count: 200 },
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 }
  }
});

/**
 * Pattern detector queue — weekly job on Sunday.
 */
export const patternDetectorQueue = new Queue(PATTERN_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    removeOnComplete: { count: 10 },
    removeOnFail: { count: 50 },
    attempts: 2,
    backoff: { type: 'exponential', delay: 10000 }
  }
});

/**
 * Worker that processes daily report jobs.
 * Concurrency = 5 so multiple user reports can generate in parallel.
 */
export const dailyReportWorker: Worker<DailyReportJobData> = new Worker(
  DAILY_QUEUE_NAME,
  processDailyReport,
  {
    connection,
    concurrency: 5,
    limiter: {
      max: 20,
      duration: 60_000
    }
  }
);

/**
 * Worker that processes pattern detector jobs.
 */
export const patternDetectorWorker: Worker = new Worker(
  PATTERN_QUEUE_NAME,
  async (job) => {
    job.log('Starting weekly pattern detection for all users');
    const count = await patternDetectorService.runForAllUsers();
    job.log(`Pattern detection complete: ${count} users processed`);
  },
  {
    connection,
    concurrency: 1
  }
);

/**
 * ESS model training queue — one job per user, on-demand or scheduled.
 */
export const essTrainingQueue = new Queue(ESS_TRAINING_QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
    attempts: 2,
    backoff: { type: 'exponential', delay: 30000 }
  }
});

/**
 * Worker that processes ESS model training jobs.
 * Concurrency = 2 — training is CPU/ML-intensive on the Python side.
 */
export const essTrainingWorker: Worker<{ userId: string }> = new Worker(
  ESS_TRAINING_QUEUE_NAME,
  async (job) => {
    job.log(`Starting ESS v2 model training for user ${job.data.userId}`);
    await essV2Service.triggerTraining(job.data.userId);
    job.log(`ESS v2 training submitted for user ${job.data.userId}`);
  },
  {
    connection,
    concurrency: 2
  }
);

dailyReportWorker.on('completed', (job) => {
  logger.info({ userId: job.data.userId, reportDate: job.data.reportDate }, 'Daily report completed');
});

dailyReportWorker.on('failed', (job, err) => {
  logger.error({ userId: job?.data?.userId, err: err.message }, 'Daily report failed');
});

patternDetectorWorker.on('completed', () => {
  logger.info('Weekly pattern detection completed');
});

patternDetectorWorker.on('failed', (_job, err) => {
  logger.error({ err: err.message }, 'Weekly pattern detection failed');
});

essTrainingWorker.on('completed', (job) => {
  logger.info({ userId: job.data.userId }, 'ESS v2 training submitted');
});

essTrainingWorker.on('failed', (job, err) => {
  logger.error({ userId: job?.data?.userId, err: err.message }, 'ESS v2 training failed');
});

/**
 * Enqueue an ESS model training job for a specific user.
 * De-duplicates by using a deterministic jobId so the same user
 * cannot have multiple concurrent training jobs.
 */
export const enqueueEssTraining = async (userId: string): Promise<void> => {
  await essTrainingQueue.add(
    'ess-train',
    { userId },
    { jobId: `ess-train-${userId}` }
  );
  logger.info({ userId }, 'ESS v2 training enqueued');
};

/**
 * Schedule the daily report cron for all active users.
 * 3:45 PM IST = 10:15 AM UTC (IST is UTC+5:30).
 * Runs Monday–Friday only.
 *
 * Call this once at server startup.
 */
export const scheduleDailyReportCron = async (): Promise<void> => {
  // Remove any existing repeatable job to prevent duplicates on restart
  const existing = await dailyReportQueue.getRepeatableJobs();
  for (const job of existing) {
    await dailyReportQueue.removeRepeatableByKey(job.key);
  }

  await dailyReportQueue.add(
    'daily-report-trigger',
    { trigger: true },
    {
      repeat: {
        pattern: '15 10 * * 1-5' // 10:15 UTC = 3:45 PM IST, Mon-Fri
      }
    }
  );

  logger.info('Daily report cron scheduled (3:45 PM IST, Mon-Fri)');
};

/**
 * Schedule the weekly pattern detector cron.
 * Sunday 8:00 PM IST = 2:30 PM UTC.
 *
 * Call this once at server startup.
 */
export const schedulePatternDetectorCron = async (): Promise<void> => {
  const existing = await patternDetectorQueue.getRepeatableJobs();
  for (const job of existing) {
    await patternDetectorQueue.removeRepeatableByKey(job.key);
  }

  await patternDetectorQueue.add(
    'pattern-detector-trigger',
    { trigger: true },
    {
      repeat: {
        pattern: '30 14 * * 0' // 14:30 UTC = 8:00 PM IST, Sunday
      }
    }
  );

  logger.info('Pattern detector cron scheduled (8:00 PM IST, Sunday)');
};

/**
 * Gracefully shut down all workers and close all queues.
 */
export const closeJobQueue = async (): Promise<void> => {
  await dailyReportWorker.close();
  await patternDetectorWorker.close();
  await essTrainingWorker.close();
  await dailyReportQueue.close();
  await patternDetectorQueue.close();
  await essTrainingQueue.close();
};
