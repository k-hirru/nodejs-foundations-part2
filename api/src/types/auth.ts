export interface IUserPayload {
  userId: string;
  email: string;
  iat: number;
  exp: number;
}

export interface IRefreshPayload {
  userId:  string;
  email:   string;
  tokenId: string;
  iat:     number;
  exp:     number;
}
