-- Signed-in password change (POST /v1/auth/password/change).
ALTER TYPE "AuthEventType" ADD VALUE IF NOT EXISTS 'PASSWORD_CHANGED';
