DO $proof$
BEGIN
 IF to_regclass('public.personalized_video_usage') IS NOT NULL
 OR to_regclass('public.personalized_video_cycles') IS NOT NULL
 OR to_regclass('public.personalized_videos') IS NOT NULL
 THEN RAISE EXCEPTION 'RETIRED_VIDEO_TABLES_REMAIN'; END IF;
 RAISE NOTICE 'PASS historical video tables absent';
END $proof$;
