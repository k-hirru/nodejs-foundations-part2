import * as dotenv from 'dotenv';
import path from 'path';

// Runs in the Jest worker process before any test modules are imported.
// Override is required because Docker injects DATABASE_URL pointing at the main DB.
dotenv.config({ path: path.resolve(__dirname, '../../../.env.test'), override: true });
