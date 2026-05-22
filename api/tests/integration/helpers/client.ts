import request from 'supertest';
import app from '../../../src/app.js';
import db from '../../../src/lib/db.js';

export const api = request(app);
export { db };
