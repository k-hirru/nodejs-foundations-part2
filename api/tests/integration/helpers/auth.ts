import { api } from './client.js';

export interface ITokenPair {
  accessToken: string;
  refreshToken: string;
}

export async function registerAndLogin(
  email: string,
  password = 'password123',
): Promise<ITokenPair> {
  await api.post('/api/v1/auth/register').send({ email, password });
  const res = await api.post('/api/v1/auth/login').send({ email, password });
  return res.body.data as ITokenPair;
}
