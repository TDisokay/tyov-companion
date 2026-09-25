import { z } from "zod";

// Only small raster data URLs are accepted: no remote tracking or executable SVGs.
export const avatarPattern =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const ProfileInput = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[\p{L}\p{N}_ .-]+$/u),
    avatarUrl: z
      .string()
      .max(100000)
      .refine((value) => !value || avatarPattern.test(value)),
    pronouns: z.string().trim().max(40),
    bio: z.string().trim().max(500),
  })
  .strict();
export type ProfileInput = z.infer<typeof ProfileInput>;
