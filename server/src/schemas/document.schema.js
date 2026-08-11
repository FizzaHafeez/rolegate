import { z } from 'zod';

export const idParamSchema = z.object({ id: z.string().uuid('Unknown document.') });

export const createDocumentSchema = z
  .object({
    title: z.string().trim().min(2, 'Give it a title.').max(140),
    body: z.string().trim().min(1, 'Write something.').max(20000),
  })
  .strict('Unexpected field. Ownership is set from your session.');

export const updateDocumentSchema = createDocumentSchema.partial().strict()
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update.' });

export const listDocumentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    search: z.string().trim().max(120).optional(),
  })
  .strict();
