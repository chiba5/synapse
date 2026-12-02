-- public の全テーブルで RLS を有効にする（Security Advisor の rls_disabled_in_public への対処・2026-12-02）
--
-- 前提（コードで確認済み）：Supabase に触るのは service_role だけ。
--   - アプリ：lib/supabase.ts の getServiceClient()（SUPABASE_SERVICE_ROLE_KEY）。timelog_days / digest_days / digest_events
--   - スクリプト：scripts/synapse-agent/collect.ts（feed_items）、archive-chat.ts（channels / messages）も service_role
--   - 外の送り手（life/time-log/push_synapse.py、retool/digest/synapse_sync.py）は /api/* 経由で、Supabase を直接叩かない
--   - anon キー・authenticated（Supabase Auth）はどこでも使っていない。認証は Cloudflare Access
-- service_role は RLS を素通りするので、ポリシーは 1 本も付けない＝anon / authenticated からは何も読めず書けない。

BEGIN;

-- 1) マイグレーションで作った表（timelog_days / digest_days / digest_events は有効化済みだが念のため再実行しても無害）
ALTER TABLE public.profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reports     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reads             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_items        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.try_jobs          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_reads     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timelog_days      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digest_days       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digest_events     ENABLE ROW LEVEL SECURITY;

-- 2) ダッシュボードで手作りした表など、マイグレーションに無い表も取りこぼさない（名前は NOTICE に出す）
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    RAISE NOTICE 'マイグレーション外の表にも RLS を有効化: %', r.relname;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
  END LOOP;
END $$;

-- 3) 念のため anon / authenticated の表・連番への権限も外す（RLS が効かない TRUNCATE なども塞ぐ。service_role は影響なし）
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
-- これから作る表にも既定で付かないようにする
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

COMMIT;

-- 適用後の確認（0 行なら OK）：
--   SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--   WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity;
