import { z } from 'zod';

export const chatRequestSchema = z.object({
  question: z.string().trim().min(1).max(500),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
