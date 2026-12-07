import { app } from './app.js';
import dotenv from 'dotenv';
import { scheduleUploadCleanup } from './jobs/cleanupUploads.js';
import { scheduleAccountPurge } from './jobs/purgeDeletedAccounts.js';

dotenv.config();

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`SoundClaude API server running on port ${PORT}`);
});

if (process.env.DISABLE_BACKGROUND_JOBS !== 'true') {
  scheduleUploadCleanup();
  scheduleAccountPurge();
}
