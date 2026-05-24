import dotenv from 'dotenv';
import app from './app';
import logger from './lib/logger.js';

dotenv.config();

const PORT: string = process.env['PORT'] ?? '3000';

app.listen(Number(PORT), (): void => {
  logger.info({ msg: `Listening on port ${PORT}` });
});
