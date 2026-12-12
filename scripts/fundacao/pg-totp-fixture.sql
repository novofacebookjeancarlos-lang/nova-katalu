-- Run after phase 1 and phase 2 in disposable database only. No real factor secrets.
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS aal text;
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS not_after timestamptz;
ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS factor_id uuid;
CREATE TABLE IF NOT EXISTS auth.mfa_factors(id uuid primary key,user_id uuid not null references auth.users(id),factor_type text,status text);
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true),'session_id',current_setting('request.jwt.claim.session_id',true),'exp',current_setting('request.jwt.claim.exp',true)) $$;
INSERT INTO auth.mfa_factors(id,user_id,factor_type,status) VALUES ('80000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','totp','verified');
INSERT INTO auth.sessions(id,user_id,aal,not_after,factor_id) VALUES ('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','aal2',now()+interval '1 hour','80000000-0000-4000-8000-000000000003') ON CONFLICT(id) DO UPDATE SET aal=excluded.aal,not_after=excluded.not_after,factor_id=excluded.factor_id;
