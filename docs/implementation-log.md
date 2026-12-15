# Synapse 実装ログ

> CLAUDE.md から 2026-07-03 に分離。完了済み機能の記録。新規実装の記録はここに追記する（CLAUDE.md には書かない）。

### 完了済み
- **GitHub**: `chiba5/synapse` (private) 作成・push 済み
- **Cloudflare Pages**: `synapse-9dv.pages.dev` 稼働中（master push で自動ビルド）
- **CF Zero Trust / Access Application**: 設定済み（Google OAuth IdP 登録・Policy 設定含む）
- **CF Pages 環境変数**: `TEAM_DOMAIN` / `ACCESS_AUD` / `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 設定済み
- **Supabase プロジェクト**: ref `piuthseepzqggkrdsdyd`（Tokyo）、初期 schema migration 適用済み
- **Phase 0 完了**（認証・DB・プロフィール upsert・PWA 基盤）
- **Day 4 完了**（2026-05-19）: 日報 GET/POST API・cursor pagination・is_read JOIN・フィードページ・既読マーク・Nav・`lib/auth.ts`
- **Phase 1 notes 完了**（2026-05-19）: `/notes` ページ（タイトル任意・本文必須、一覧・投稿・既読）
- **本番動作確認済み**（2026-05-19）: Home・日報・ノート 全ページ稼働確認
- **Phase 2 完了**（2026-05-24）: `/morning` フィード（48件表示・既読化）・synapse-agent（collect / poll-jobs）・Task Scheduler（毎朝 06:00 collect / at logon poll-jobs）・vault/ai-digest archive
- **チャット機能（`/chat`）完成**（2026-06-01）: テーブル `channels` / `messages` / `message_reactions` / `channel_reads`（`messages.edited_at` / `reply_to` 含む）。機能: 既読（2人運用・相手の last_read_at 基準で ✓✓+時刻）・編集（edited_at ラベル）・hard delete・絵文字リアクション・Markdown/コードブロック（`ChatMarkdown`、`@mention` ハイライト remark プラグイン）・引用リプライ・全文検索（`/api/chat/search`、ILIKE。FTS は日本語トークナイザ無し）・**マルチチャンネル**（`ChatShell` + `ChannelSidebar`、Discord 風、`#general` 保護）。デザインはグラスモーフィズム + グラデ（Tailwind v4 `bg-linear-*`）
- **チャット vault 自動保存**（2026-06-01）: `synapse-agent --mode=archive-chat` → `vault/synapse-chat/<channel>/YYYY-MM.md`（JST 日付グルーピング）。冪等性は各メッセージ末尾の `<!-- mid:<id> -->` マーカーで担保（state ファイル `archive-state.json` は高速化キャッシュ）。**Task Scheduler `Synapse Archive Chat` 毎朝 06:05 登録済み**
- **チャンネル rename/削除 + Discord 風モバイル UX**（2026-06-01・commit f937537）: `PATCH /api/chat/channels/[id]`（rename、`#general` 保護、同名 409）追加。サイドバーの削除/編集アイコンは**ホバー専用 (`opacity-0 group-hover`) だと touch で永遠に出ない**ため常時表示 (`opacity-60`) に修正。モバイルは Discord 風 **peek ドロワー**（`ChatShell`：サイドバーを下層に置きチャット面を `translateX` でスライド、指追従ドラッグ＋方向ロック、`touch-action: pan-y`）＋ **メッセージ長押しボトムシート**（450ms、リアクション/返信/コピー/編集/削除）。**トレードオフ**: `touch-pan-y` によりモバイルではコードブロックの横スクロールが効かない
- **統合アーカイブページ `/archive`**（2026-06-15・merge 695e086 push 済み）: 日報・ニュース・ノートを 1 か所に集約（チャット除外）。**一覧(日付グルーピング)↔暦(月グリッド)** トグル（localStorage 記憶）＋タイプ絞り込みチップ＋横断 ILIKE 検索＋category 絞り込み(一覧のみ)。クリックは **ニュース→外部URL / 日報・ノート→インライン全文展開**（`/api/archive/item`）。**新規 DB マイグレ無し**（既存3テーブルをアプリ側でマージ、`reads.item_type` 流用）。`GET /api/archive?view=list|calendar`。純粋ロジック（JST変換・マージ・暦集計・グリッド生成）は `lib/archive.ts` に分離し **vitest で TDD（`lib/archive.test.ts`・16 tests）**。検索の `.or()` はカンマ/括弧を除去して 500 回避。設計書/計画: `docs/superpowers/{specs,plans}/2026-06-15-archive-page*.md`。**vitest 導入**（`tsconfig` exclude に `**/*.test.ts`・`vitest.config.ts` を追加して CF Pages ビルド保護）

- **Input v2（ニュース精度刷新）**（2026-06-15・`feat/input-v2`）: X をトピック別ダイジェスト化（hermes-x-search を `claude -p` 経由で呼び、`sources.ts` の `TOPICS`×高信号垢から「トピック別ダイジェストカード」を1枚生成。合成 source_url `x-digest://<topic-slug>/<jst>` で既存 UNIQUE index を再利用し冪等）＋RSS/GitHub に Haiku 関心度スコア(0-100)付与・`MIN_SCORE`(既定40)未満は入口で破棄。`feed_items` に `score`(int not null default 0)/`topic`(text) 列追加（マイグレ `20260615120000_feed_score.sql`・**要 Supabase 適用**）。`/morning` は **score 降順キーセット pagination**（cursor=`score|created_at`、`.or()` で `score.lt OR (score.eq AND created_at.lt)`）＋ topic バッジ・★score 表示・`x-digest://` は非リンク化。純粋ロジックは消費者分離で2モジュール（agent: `scripts/synapse-agent/ingest-logic.ts` / web: `lib/feed-ingest.ts`）に分け **vitest TDD**（`vitest.config` include を agent にも拡張）。env: `MIN_SCORE`/`X_DIGEST_SCORE`(既定90)。設計書/計画: `docs/superpowers/{specs,plans}/2026-06-15-input-v2-news-precision*.md`

### 齋藤蓮 CF Access 招待
完了（2026-05-19）。"Allow Team" ポリシー（chuangtaiqianye@gmail.com + anikimcrenn@gmail.com）に更新済み。

### Phase 2 実装（2026-05-20 着手）

**追加ファイル一覧**:
- `supabase/migrations/20260520000000_feed.sql` — `feed_items`, `try_jobs`, `reads` CHECK 拡張
- `app/morning/{page.tsx, MorningFeed.tsx, types.ts}` — 朝フィードページ（notes 複製）
- `app/api/morning/{route.ts, [id]/read/route.ts, [id]/try/route.ts}` — フィード API + 試行承認
- `app/api/ingest/route.ts` — ローカル agent からの収集結果受け取り（Service Token 認証）
- `app/api/jobs/pending/route.ts`, `app/api/jobs/[id]/complete/route.ts` — 試行ジョブキュー
- `lib/anthropic.ts` — 要約 + カテゴリ判定 helper（1 呼び出しで両方）
- `lib/service-auth.ts` — CF Access Service Token 認証ミドルウェア
- `scripts/synapse-agent/{package.json, index.ts, collect.ts, poll-jobs.ts}` — ローカル収集 + 試行 agent

**sources**: `vault/ai-digest/sources.md`（RSS 10 本 + WebSearch クエリ 5 個）を移植。`vault/ai-digest/` は移植完了後 archive。

---

### 時間の記録 `/timelog`（本人だけ）（2026-11-26）

凍結中だが、本人が見る機能をまとめるアプリ名を Synapse に決めた（`vault/ideas/tech-as-air.md` 11/26）ので最初の 1 枚として追加。time-log（`~/work/life/time-log/`）が毎朝 4:30 に作る前日の表・まとめ・診断を日付ごとに見る。**個人の行動記録なので本人だけ**（齋藤蓮には API でも画面でも 404・導線も出さない）。

- **DB**: `timelog_days`（day DATE PK・table_md・summary_md・diagnosis_html・created/updated_at）。RLS 有効・ポリシー無し（service role だけが触る）。マイグレ `20261126000000_timelog.sql`
- **入れ口**: `POST /api/timelog`（`checkServiceToken` = `X-Agent-Token`）。day で upsert し、**送られた列だけ更新**（診断を後から足しても表は消えない）。middleware は `POST /api/timelog` だけ JWT 検証を素通し（`/api/*` は CF Access のエッジでは素通しで、認証は middleware が担う）
- **閲覧**: `GET /api/timelog`・`GET /api/timelog/[day]`・`/timelog`・`/timelog/[day]`。本人判定は `lib/timelog-auth.ts` の `isTimelogViewer()` で **CF Access の JWT を自分で検証**してメールを取り、`TIMELOG_OWNER_EMAIL`（環境変数・未設定なら誰も見られない）と比べる。`x-user-email` ヘッダーはクライアントが付けられるので本人判定に使わない
- **導線**: `Nav` が `GET /api/timelog?check=1` で本人か聞いて出す・ホームのカードはサーバーで判定。**root layout を async にして判定しない**（`/_not-found` が動的になり next-on-pages が失敗する。`not-found.tsx` に edge を書いても直らなかった。2026-11-30）
- **公開の確認**: `POST` の状態コードでなく GitHub の check run「Cloudflare Pages」が success かで見る（Windows では next-on-pages を回せず、ローカルの `next build` では検出できない）
- **表示**: 表とまとめは `react-markdown` + `remark-gfm`（**クライアントコンポーネント必須**：サーバーで読むと `useState is not exported` でビルドが落ちる）。診断 HTML は `<iframe srcDoc sandbox="">`（スクリプト・同一オリジン扱いを止める）
- **純粋ロジック**: `lib/timelog.ts`（本人判定・day 検証・payload 検証・見出し/合計時間の抽出）を vitest（`lib/timelog.test.ts`・17 tests）
- **送り手**: `~/work/life/time-log/push_synapse.py`（`daytable.py` の最後から呼ぶ・失敗しても表づくりは止めない）。鍵は synapse-agent と同じ置き場（`scripts/synapse-agent/` の環境ファイルの `AGENT_TOKEN`）を実行時に読む。送り先は `TIMELOG_SYNAPSE_URL` > `SYNAPSE_URL`（localhost なら無視）> 本番。ログ `time-log/logs/push_synapse.log`
- **本番に要るもの**: Supabase にマイグレ適用・CF Pages に `TIMELOG_OWNER_EMAIL` 追加・push
- **既知**: `eslint.config.mjs` が eslint-config-next 15 と合わず `npm run lint` が起動しない（以前から）。今回は FlatCompat の一時設定で変更ファイルだけ検査した

---

### 作り変え：本人が見る入れ物に絞る（2026-11-30）

本人「synapseは作り変えるのでtime-logとDigestだけ残して」「Morningはいらない」（11/30）。Digest は retool の朝のブリーフ（`~/work/retool/night/briefing.py`）を指す。

- **外した**：Chat・Morning・日報・ノート・アーカイブの画面と API、`/api/ingest`・`/api/jobs`、それ専用の lib と部品。**DB の表とデータは消していない**（Supabase に残る。戻すなら git の d83bddd 以前から）
- ホームとナビは本人だけ（他の人には 404・ナビも出さない）。齋藤蓮はこれで何も見えなくなる
- `scripts/synapse-agent/` は触っていない（collect は 11/14 から止まっている。archive-chat のタスクは DB を直接読むので動く）

### Digest：朝のブリーフを /digest で見る（2026-11-30）

本人が A 案を選んだ（PC が上げ、どこからでも見られる形。B 案の Tailscale のページを開くだけは不採用）。

- **流れ**：`~/work/retool/digest/synapse_sync.py` が 30 分ごと（タスク `retool-digest-synapse`・登録は同じフォルダの `register-sync.ps1`）に ①記録の取り込み ②直近 2 日の `brief.html` のうち中身が変わった日を上げる
- **HTML**：PC の brief.html をそのまま `digest_days.html` に置き、`/digest/<日>` が素のまま返す（Synapse のナビは付かない）。PC が上げる時に動画・画像の参照を R2 の公開 URL に、`'/api/…'` を `'/api/digest/…'` に書き換える
- **動画**：`PUT /api/digest/agent/media?key=digest/<日>/m/<名前>` で `FILES_BUCKET`（R2 `synapse-files`）へ。公開 URL（r2.dev）なので URL を知っていれば誰でも開ける（中身は X で公開済みの動画）。7 日より前の分は上げる時に Synapse 側で消す
- **ボタン**：保存・興味なし・試す・見た所までは `digest_events` に貯め、PC が x_server（127.0.0.1:8790）の同じ受け口へ古い順に送り直して `pulled_at` を入れる。x_server が止まっていれば次の回に回す。ページの初期表示は「上げた時点の写し＋未取り込みの押下」（`mergeState`）
- **認証**：`/api/digest/agent*` は middleware を素通しにし、各ハンドラで X-Agent-Token（time-log と同じ AGENT_TOKEN）。それ以外は本人だけ（他は 404）
- **確認済み（11/30）**：11/30・11/29 を上げた（素材 33＋25 件）、本番で動画 16 本が読み込めた、ページの「見た所まで」が PC の `brief-seen.json` に入った。保存・試すは本物の記録が変わるので本番では押していない（単体テストのみ）

### Digest：/digest をアプリの器にする（2026-12-05）

本人 12/5「普段使う Android アプリの水準に届いていない。UI がしょぼい。フォントが全部一緒。アニメーションが欲しい。タブやホーム画面が無いのも使いづらい」。Web のまま磨く版（ここ）と、Jetpack Compose の専用アプリ（`~/work/synapse-android/`）を両方作って本人が比べる（本人「両方作って比較したい。多めにいろいろ作って、要らない物を捨てる」）。

- **形**：`/digest` は器の HTML（`lib/digest.ts` の `digestShell`）だけを返す。中身は器の JS（`public/digest-app/app.js`）が `/api/digest/page/<inbox|YYYY-MM-DD>`（PC が上げた HTML を JSON に包んだ物。inbox が古ければいちばん新しい日を `fallback: true` で）と `/api/digest/days` から取り、`section` を描き直す。retool 側の HTML は変えていない
- **タブ**：ホーム（溜まった分・1 枚ずつ／一覧／大きな絵）・試した物・日ごと・保存・設定。日ごと・保存・一覧からは「読む画面」が右から重なり、Android の戻るで閉じる（`history.pushState`）
- **設定で選べる物**：書体 6 案（すっきり／やわらか／雑誌／理工／読みやすさ／ポップ。Google Fonts を選んだ物だけ読む）・配色 6 案（端末に合わせる／夜／紙／深い海／桜／森）・動き 3 段・文字の大きさ 3 段・振動・横に払う・興味なしで次へ。`localStorage['dg-settings']` に置き、器の HTML の先頭のスクリプトが描く前に当てる（白く光らない）
- **送る物は前と同じ**：見た印は 60% 以上・1.5 秒で `brief_seen {day, ids, max, of}`（入口では max・of は 0）、保存は `save {key, cat}`、試すは `trial {key, on}`。入口で見たスライドは `localStorage['inbox-seen']` に 3 時間覚えて外す（inbox.py の SEEN_JS と同じ）
- **起動**：前に取った中身を Cache Storage（`dg-v1`）からすぐ出し、新しい中身は裏で取る。先頭にいれば差し替え、読み進めていれば「新しい中身があります」を出す
- **前の画面**：`/digest/classic`（前の `/digest` と同じ動き）と `/digest/<日>`（素の HTML）はそのまま
- **器を変えたら** `SHELL_VERSION` を上げる（`app.js?v=`・`app.css?v=` のキャッシュよけ）
- **ローカルで試す**：dev サーバは Claude から立てると止まるので、本番と同じ API の形で手元の `media/x-feed` を返す仮サーバ（Python）と Playwright で確かめた

### Digest：PC の幅と句読点（2026-12-15）

本人 12/15「めっちゃ見ずらいけど。余白もないし。PC用になってない？あと、。が，．になってない」。

- **広い画面**（`public/digest-app/app.css` の末尾の節。スマホ幅 〜639px は変えない）：640px〜 は一覧を中央 720px に寄せる。900px〜 は下のタブを左の縦レール（96px）にし、一覧を中央 1120px の格子（カード 340px〜・大きな絵 400px〜・日ごと 440px〜）に並べ、日ごとの絵を 16:10 にする。設定は 880px・3 列。1200px〜 は 1 枚ずつの画面で絵と文を左右（58:42）に並べ、文字を一回り大きくする。マウスで指すと枠が色づく
- **句読点**：届いたブリーフは `lib/digest.ts` の `toJaPunct` で「、。」→「，．」にしてから返す（`/api/digest/page/*`・`/digest/classic`・`/digest/<日>`）。タグと属性・コメント・script / style・code / pre / kbd / samp / textarea の中・文中の URL（ASCII の範囲）は変えない。器の固定文は `app.js` の文字列を直した。retool 側は変えていない
- **確かめ方**：仮サーバを TS にし、`npx vite-node mock.ts` で本番と同じ `digestShell`・`toJaPunct` を通して返した（Claude の dev サーバは止まるため）。Playwright で 375px と 1920px を撮った
