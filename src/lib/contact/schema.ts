import { z } from 'zod';

export const CONTACT_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  emailMax: 200,
  subjectMax: 160,
  messageMin: 10,
  messageMax: 4000,
} as const;

export const CONTACT_SOURCES = ['privacy_policy', 'footer', 'other'] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const contactSubmissionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(CONTACT_LIMITS.nameMin, 'Please enter your full name.')
    .max(
      CONTACT_LIMITS.nameMax,
      `Name must be ${CONTACT_LIMITS.nameMax} characters or fewer.`,
    ),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(
      CONTACT_LIMITS.emailMax,
      `Email must be ${CONTACT_LIMITS.emailMax} characters or fewer.`,
    ),
  subject: z
    .string()
    .trim()
    .max(
      CONTACT_LIMITS.subjectMax,
      `Subject must be ${CONTACT_LIMITS.subjectMax} characters or fewer.`,
    )
    .optional()
    .default(''),
  message: z
    .string()
    .trim()
    .min(
      CONTACT_LIMITS.messageMin,
      `Message must be at least ${CONTACT_LIMITS.messageMin} characters.`,
    )
    .max(
      CONTACT_LIMITS.messageMax,
      `Message must be ${CONTACT_LIMITS.messageMax} characters or fewer.`,
    ),
  source: z.enum(CONTACT_SOURCES).optional().default('footer'),
  website: z.string().max(0).optional(),
});

export type ContactSubmissionInput = z.infer<typeof contactSubmissionSchema>;
