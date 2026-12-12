-- Remove the unused historical video quota module. No cascade, no data loss.
-- Official inspection: all three tables are empty; no function referenced them.
-- Abort if any records or other application dependencies appear before cutover.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.personalized_video_usage,public.personalized_video_cycles,public.personalized_videos IN ACCESS EXCLUSIVE MODE;
DO $retire$
BEGIN
 IF EXISTS(SELECT 1 FROM public.personalized_video_usage)
 OR EXISTS(SELECT 1 FROM public.personalized_video_cycles)
 OR EXISTS(SELECT 1 FROM public.personalized_videos)
 THEN RAISE EXCEPTION 'RETIRED_VIDEO_TABLE_NOT_EMPTY'; END IF;
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','personalized_private','commercial_private','billing_private','control_private','ai_private')
 AND p.prosrc ~ '\m(personalized_video_usage|personalized_video_cycles|personalized_videos)\M')
 THEN RAISE EXCEPTION 'RETIRED_VIDEO_TABLE_HAS_ROUTINE_REFERENCE'; END IF;
END $retire$;
DROP TABLE public.personalized_video_usage RESTRICT;
DROP TABLE public.personalized_video_cycles RESTRICT;
DROP TABLE public.personalized_videos RESTRICT;
COMMIT;
