-- AUTH-4: remember the last accepted TOTP time step so a code cannot be
-- replayed inside its drift window (RFC 6238 section 5.2). Additive, nullable.
ALTER TABLE "User" ADD COLUMN "totpLastStep" INTEGER;
