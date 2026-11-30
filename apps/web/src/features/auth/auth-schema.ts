import {z} from "zod";

export const authSchema = z.object({
    email: z.string().trim().email("Please enter a valid email address"),
    password: z.string().min(12, "password must contain at least 12 char"),
});

export type AuthFormValues = z.infer<typeof authSchema>;