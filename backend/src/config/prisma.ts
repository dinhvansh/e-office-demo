import { Prisma, PrismaClient } from "@prisma/client";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export const prisma = new PrismaClient({
  // Database errors can contain row values. Surface failures at the request/worker boundary.
  log: [],
});
