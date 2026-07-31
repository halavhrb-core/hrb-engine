/**
 * Auth module barrel export
 */
export { requestOtp, verifyOtp } from "./otp";
export { createSession, refreshSession, revokeSession, revokeAllUserSessions, createAccessToken, verifyAccessToken } from "./sessions";
export { googleOAuth, microsoftOAuth, appleOAuth } from "./oauth-adapters";
export { getUserPermissions, hasPermission, checkRouteAccess, getModuleForRoute } from "./rbac";

