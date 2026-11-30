-- Digest：本人だけが見る朝のブリーフ（retool/night/briefing.py の brief.html）と、そのボタンの記録（2026-11-30）
-- 送り手は ~/work/retool/digest/synapse_sync.py → POST /api/digest/agent（day で upsert）
CREATE TABLE digest_days (
  day        DATE PRIMARY KEY,
  html       TEXT NOT NULL,
  saved      JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 上げた時点の保存・興味なし（x_server /api/saved の写し）
  trial      JSONB NOT NULL DEFAULT '{}'::jsonb,  -- 上げた時点の試す（x_server /api/trial の写し）
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_digest_days_updated_at
  BEFORE UPDATE ON digest_days FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ページで押した保存・試す・見た所まで。PC が取り込んだら pulled_at を入れる
CREATE TABLE digest_events (
  id         BIGSERIAL PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('save', 'trial', 'brief_seen')),
  body       JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  pulled_at  TIMESTAMPTZ
);
CREATE INDEX idx_digest_events_pending ON digest_events (id) WHERE pulled_at IS NULL;

-- service role だけが触る
ALTER TABLE digest_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE digest_events ENABLE ROW LEVEL SECURITY;
