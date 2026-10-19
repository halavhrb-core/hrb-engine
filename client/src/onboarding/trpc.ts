import { createTRPCReact } from "@trpc/react-query";
import type { OnboardingRouter } from "../../../server/onboarding/router";
export const trpc = createTRPCReact<OnboardingRouter>();
