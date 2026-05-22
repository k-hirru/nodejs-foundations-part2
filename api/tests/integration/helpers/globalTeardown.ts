export default async function globalTeardown(): Promise<void> {
  // Prisma clients are disconnected per-file in afterAll
}
