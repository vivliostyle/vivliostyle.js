# Vivliostyle.js レイアウト回帰テスト

このスクリプトは、2つの Vivliostyle ビューワー URL 間のレンダリング結果を比較します。

- actual（デフォルト）: https://vivliostyle.vercel.app/ (canary)
- baseline（デフォルト）: https://vivliostyle.org/viewer/ (stable)

チェック内容:

- ページ数の一致
- 各ページの視覚的な一致（ピクセル差分）
- テストごとのタイムアウト・エラーを記録し、次のテストに継続

テストソースリストは `packages/core/test/files/file-list.js` です。
トリアージ決定の永続データは `scripts/layout-regression-triage.yaml` に保存されます。

`file-list.js` の各エントリには `skipLayoutRegression: true` を指定でき、
テストケースの start page には残したまま、デフォルトの
`yarn test:layout-regression` 実行から除外できます。この指定をした
エントリも、`--file` や `--title-includes` で明示指定すれば実行できます。

## セットアップ

依存パッケージと Playwright ブラウザを一度だけインストール:

```bash
yarn install
npx playwright install chromium --with-deps
# Firefox や WebKit も使う場合:
npx playwright install firefox webkit --with-deps
```

Playwrightを更新した後は、そのバージョンに対応するブラウザのバイナリを取得するため、インストールコマンドを再実行してください。

## 基本的な実行

全エントリを実行（デフォルト: canary vs stable）:

```bash
yarn test:layout-regression
```

動作確認用に1エントリだけ実行:

```bash
yarn test:layout-regression --limit 1
```

ページ数のみ確認（スクリーンショットなし）:

```bash
yarn test:layout-regression --skip-screenshots
```

## フィルター

カテゴリーで絞り込み（繰り返し指定可・大文字小文字を区別しない）:

```bash
yarn test:layout-regression --category "Footnotes" --category "Page floats"
```

タイトルの部分文字列で絞り込み（繰り返し指定可・大文字小文字を区別しない）:

```bash
yarn test:layout-regression --title-includes "Issue #1767" --title-includes "footnote"
```

`packages/core/test/files/` からの相対パスでファイル指定して絞り込み
（繰り返し指定可・大文字小文字を区別しない）:

```bash
yarn test:layout-regression \
  --file footnotes/footnote-marker-outside-style.html \
  --file table/table_colspan.html
```

`--file` と `--title-includes` では、`file-list.js` で
`skipLayoutRegression: true` が指定されたエントリも実行対象に含まれます。

同じオプションを複数指定した場合は OR 条件、
異なる種類のフィルターを併用した場合は AND 条件で評価されます。

## カスタムテスト URL

`--test-url` で任意の Web URL をテスト対象に追加できます（繰り返し指定可）。
デフォルトブラウザの Chromium では CORS 制限が無効化されているため、任意の Web コンテンツをテストできます。
ただし `--browser firefox` や `--browser webkit` では CORS の無効化に対応していないため、クロスオリジンのコンテンツはロードできない場合があります。

```bash
yarn test:layout-regression \
  --test-url "https://vivliostyle.github.io/vivliostyle_doc/samples/gon/index.html" \
  --test-url "https://example.com/another-test.html"
```

## Reftest モード

同じスクリプトで、WPT のテスト文書とその reference を同じ Vivliostyle
ビューワーで比較することもできます。これは CSS reftest の manifest ベースの
スモークチェックを想定した機能で、任意の URL ペアも比較できます。

現在の対応範囲:

- `MANIFEST.json` の `items.reftest` と `items.print-reftest`
- `==` と `!=` の reference
- 1 テストに対する複数 reference
- テスト側と reference 側で同じビューワーを使用
- WPT manifest の `page_ranges` メタデータ
- WPT の `fuzzy` メタデータ

WPT manifest ベースの実行では、ビューワーのハッシュパラメータに
`&pixelRatio=0` が自動付与されます。これにより Vivliostyle 独自の高解像度
fallback ではなく、ブラウザのネイティブな device pixel ratio で比較します。
この設定は WPT manifest テストのみに適用され、手動の `--test-url` /
`--ref-url` ペアでは通常の viewer デフォルトが使われます。

WPT manifest ベースの実行では `&userStyle=data:,body{margin:8px}` も自動付与
されます。Vivliostyle は、ページマージンがあるため `body` のデフォルトの
マージンを意図的に付けていませんが、WPT の reference にはブラウザの 8px の
マージンを前提とするものが多くあります。ユーザースタイルなので、テスト自身が
指定した `body` のマージンは上書きしません。この設定の追加前に測定した合格率は、
この違いの分だけ少し低く、そのままでは比較できません。

WPT manifest ベースの実行では browser context の device pixel ratio (DPR) を
2 にします。Chromium の起動時 scale factor は 1 に固定し、PR #2187 より前の
WPT 描画条件を維持します。通常の版間比較と手動 URL ペアでは DPR 1 を使用し、
Chromium の起動時 scale factor も 1 に固定します。スクリーンショットは引き続き
`scale: "css"`（1 CSS px あたり出力画像の1画素）で取得するため、DPR は出力画像の
解像度ではなく、ネイティブのレイアウト・描画条件に影響します。使用 DPR は JSON の
`options.deviceScaleFactor` に記録します。

このモードのデフォルト:

- 出力ディレクトリ: `artifacts/wpt-reftest`
- WPT base URL: `https://wpt.live/`
- WPT manifest path: `artifacts/wpt-reftest/MANIFEST.json`

最新の公開 WPT manifest を取得:

```bash
yarn download:wpt-manifest
```

`wpt.live` を使った基本例:

```bash
yarn test:reftest \
  --actual-viewer dev \
  --wpt-manifest ../wpt/MANIFEST.json \
  --file css/css-break/abspos-in-opacity-000.html
```

WPT の対象を path prefix で絞り込み:

```bash
yarn test:reftest \
  --actual-viewer dev \
  --wpt-manifest ../wpt/MANIFEST.json \
  --wpt-path-prefix css/css-break/ \
  --limit 20
```

manifest を使わずに任意の test/reference URL を比較することもできます:

```bash
yarn test:reftest \
  --actual-viewer dev \
  --test-url https://wpt.live/css/css-break/abspos-in-opacity-000.html \
  --ref-url https://wpt.live/css/css-break/abspos-in-opacity-000-ref.html
```

`reftest` モードでは test と reference を同じビューワーでレンダリングし、
`test` vs `reference` としてレポートします。

このモードでも `report.html` が出力されます。テスト名から元の test 文書を開けて、
各 viewer badge からそのまま viewer URL を開けます。スクリーンショット差分がある
場合は Change 列にページごとの diff 画像リンクも表示されます。

## Reftest-diff モード

`reftest-diff` は、test を 2 つのビューワーでレンダリングし、それぞれを同じ
reference セットと比較します。viewer 間の変更が regression なのか、improvement
なのか、あるいは expected-change なのかを判定するための 3-way モードです。

- `baseline` viewer: `--baseline-viewer` でレンダリングした test
- `actual` viewer: `--actual-viewer` でレンダリングした test
- 各 side はそれぞれ自身の reference rendering と比較
- WPT manifest テストと手動の `--test-url` / `--ref-url` ペアの両方に対応
- WPT の `items.manual` もこのモードで対応
- WPT manual test は `MANUAL` / `MANUAL` として扱われ、viewer 間の差分有無のみを
  `changed` / `unchanged` で報告

基本例:

```bash
yarn test:reftest-diff \
  --actual-viewer canary \
  --baseline-viewer stable \
  --file css/css-break/abspos-in-opacity-000.html
```

このモードのデフォルト出力ディレクトリ:

- `artifacts/reftest-diff`

このモードでも `report.html` が `report.json` と `report.md` と一緒に出力されます。
HTML レポートでは viewer ごとの PASS / FAIL と change classification を色付きで
表示します。テスト名は元文書へのリンク、viewer badge は各 viewer URL へのリンク、
サマリーカードは行フィルターとして機能し、スクリーンショット差分がある場合は
ページごとの diff 画像リンクも Change 列に表示されます。

WPT manual test のみを対象にした例:

```bash
yarn test:reftest-diff \
  --actual-viewer canary \
  --baseline-viewer stable \
  --wpt-path-prefix css/CSS2/backgrounds/ \
  --file css/CSS2/backgrounds/background-012.xht
```

## ビューワー指定形式

`--actual-viewer` と `--baseline-viewer` には次の形式が使えます:

| 形式 | 例 | 説明 |
|------|-----|------|
| キーワード | `canary` | https://vivliostyle.vercel.app/ |
| キーワード | `stable` | https://vivliostyle.org/viewer/ |
| キーワード | `dev` | http://localhost:3300/viewer/lib/vivliostyle-viewer-dev.html |
| キーワード | `prod` | http://localhost:3300/viewer/lib/ |
| `git-<branch>` | `git-fix-issue1775` | Vercel PR プレビュー（ブランチ: `fix-issue1775`） |
| `git:<branch>` | `git:fix/issue-1775` | 同形式; `/` は `-` にサニタイズ（ブランチ: `fix-issue-1775`） |
| バージョン | `v2.35.0` | https://vivliostyle.github.io/viewer/v2.35.0/ |
| レガシーバージョン | `2019.11.100` | https://vivliostyle.github.io/viewer/2019.11.100/vivliostyle-viewer.html |
| URL | `https://...` | 任意のビューワー URL（レガシーの `vivliostyle-viewer.html` URL も自動判別） |

`git-<branch>` / `git:<branch>` はサニタイズしたブランチ名から URL を組み立てる。
これが確実に動作するのは、生成されるホスト名
（`vivliostyle-git-<branch>-vivliostyle`）が63文字以内に収まる場合のみで、
実質的にブランチ名として使えるのは約35文字である。それを超える場合、Vercel は
ホスト名を切り詰めた上で一意性のためのハッシュを付加するが、このハッシュは
本スクリプトからは予測できないため、長いブランチ名では生成した URL が誤った
ものになる可能性が高い。この場合スクリプトは警告を表示するので、代わりに
実際のプレビュー URL（PR の Vercel コメントなどから取得）を
`--actual-viewer <url>` で直接指定すること。CI ワークフローも同じ短いブランチ名
向けの組み立て方を使うが、長いブランチ名の場合は推測する代わりに Vercel bot の
PR コメントから実際の URL を取得する。

使用例:

```bash
# PR ブランチを stable と比較
yarn test:layout-regression \
  --actual-viewer git-fix-issue1775

# 特定の2バージョンを比較
yarn test:layout-regression \
  --actual-viewer v2.36.0 \
  --baseline-viewer v2.35.0

# レガシービューワーと現在の stable を比較
yarn test:layout-regression \
  --actual-viewer "https://vivliostyle.github.io/viewer/2019.11.100/vivliostyle-viewer.html" \
  --baseline-viewer stable
```

## 追加ビューワーパラメータ

両サイドに共通のハッシュパラメータを追加（例: カスタムスタイル）:

```bash
yarn test:layout-regression \
  --extra-viewer-params "&style=https://example.com/some-style.css"
```

サイドごとに別々のパラメータを指定:

```bash
yarn test:layout-regression \
  --actual-viewer-params "&style=https://example.com/preview.css" \
  --baseline-viewer-params "&style=https://example.com/baseline.css"
```

## テストファイルの参照URL

`file-list.js` 由来のエントリ（`--test-url` を除く）では、テストHTMLの参照URLは
`--actual-viewer` をもとに決定され、actual/baseline の両方で同じ参照URLを使います。

- `--actual-viewer` がローカル（`localhost`/`127.0.0.1`）の場合:
  - `http://localhost:3300/core/test/files/`
- `--actual-viewer` がレガシーURL（`vivliostyle-viewer.html`）の場合:
  - `https://raw.githack.com/vivliostyle/vivliostyle.js/<ref>/packages/core/test/files/`
- それ以外の場合:
  - `https://raw.githubusercontent.com/vivliostyle/vivliostyle.js/<ref>/packages/core/test/files/`

`<ref>` は次の優先順で決定されます:

1. `LAYOUT_REGRESSION_TEST_REF`
2. `GITHUB_HEAD_REF`（PR ワークフロー）
3. `GITHUB_REF_NAME`
4. `master`

## タイムアウト・エラーの扱い

テストエントリがタイムアウトまたはクラッシュした場合、エラーを記録して次のエントリに継続します。
エラーは `report.md` および `report.json` の `errors` セクションに表示されます。

## 人手によるトリアージ作業

> エージェント向けの一連の手順は `triage-layout-regression` スキル
> （`.agents/skills/triage-layout-regression/SKILL.md`）を参照してください。
> 新しいテストの `approvedViewer` の扱い、作業用トリアージファイルの整理、
> 検証、永続ファイルのコミットまでを説明しています。

実行後、トリアージテンプレートが生成されます:

- `artifacts/layout-regression/triage.yaml`

各エントリの主なフィールド:

```yaml
- id: "0001"
  category: Page floats
  title: "'Page' page floats"
  type: difference        # difference / error
  decision: ""            # regression / expected / skip
  notes: ""
  approvedViewer: ""      # このエントリ専用のベースラインビューワー指定
  actualLabel: canary
  actualUrl: https://...
  baselineLabel: stable
  baselineUrl: https://...
  diffPages:
    - 1
```

推奨ワークフロー:

1. `report.md` でサマリーを確認。
2. `viewer.html`、または `diff/`・`actual/`・`baseline/` の画像で、変化したページを確認。
3. 各エントリの `decision` を記入:
   - `regression` — 変更によって生じた本物のバグ
   - `expected` — 意図的な改善または既知の差分
   - `skip` — ノイズまたは無関係
4. 必要に応じて `approvedViewer` にビューワー指定（例: `git-fix-issue1775`、`v2.35.0`）を設定すると、このエントリの次回実行時にそのビューワーをベースラインとして比較します。比較結果が再び差分になった場合は `decision` がリセットされ、再評価が促されます。
  `reftest-diff` モードでは、`actual` 側がすでに PASS していて
  `improvement` と判定されたエントリは、トリアージ不要のため
  `triage.yaml` には出力されません。
  新しいテストや意図的な修正では、期待される描画を含む PR プレビューを
  `approvedViewer` に設定し、マージ後の変更がデプロイされた時点で実際の
  canary と一致することを確認してください。マージされた PR で追加された
  テストは、通常 PR プレビューを `approvedViewer` にして `expected` として
  記録します。
5. サマリーを確認:
   ```bash
   yarn test:layout-regression:triage
   yarn test:layout-regression:triage --show-pending  # 未トリアージのエントリも表示
   ```

### 決定の永続化

`triage.yaml` のトリアージ決定は再実行時に自動で引き継がれます（既存の `decision`/`notes` は保持）。

`artifacts/layout-regression/triage.yaml` とコミット済みの
`scripts/layout-regression-triage.yaml` の両方がある場合、新しい方を
引き継ぎ元として使用します。コミット済みファイルより古いローカルの
`triage.yaml` は無視されます。

保存する前に、作業用の `triage.yaml` に以前のローカル実行から引き継がれた
無関係なエントリが含まれていないか確認してください。特に、リリース後に
コミット済みファイルがリセットされた場合は、現在の比較に含まれない古い
エントリを復活させないでください。現在のトリアージ作業に属するエントリと、
コミット済みファイルですでに有効なエントリだけを残します。

決定をリポジトリに永続化するには（CI実行やブランチをまたいで有効）:

```bash
yarn test:layout-regression:triage:save
git add scripts/layout-regression-triage.yaml
git commit -m "chore: update layout regression triage for #<PR> [skip ci]"
```

`scripts/layout-regression-triage.yaml` はリポジトリにコミットされており、ローカルに `triage.yaml` がない場合の引き継ぎ元として使われます。

### リリースゲート

`yarn version:bump`、`yarn version:graduate`、`yarn version:prerelease` はいずれも実行前に `yarn test:layout-regression:triage:check` を呼び出します。これは `scripts/layout-regression-triage.yaml` を読み込み、`regression` または未決定のエントリが残っていると失敗（exit 2）します。リリース前にすべてのエントリを解決してください。

## CI 連携

`.github/workflows/layout-regression.yml` により、すべてのプルリクエストで自動的に回帰比較が実行されます（フォーク PR と Dependabot PR はスキップ）。

PR 実行時は `--actual-viewer` が自動的に `git-<branch>` に設定され、Vercel プレビューデプロイメントが actual ビューワーとして使用されます。

結果は PR コメントとして投稿され（新しいプッシュごとに更新）、Actions タブから手動でカスタムビューワー指定、カテゴリーフィルター、制限数を指定して実行することもできます。PR 実行がキャンセルされた場合や、コメント投稿ステップに到達する前に PR が close / merge された場合は、PR コメントの投稿・更新はスキップされます。

手動実行の `save-triage` ジョブは、フィルターなしの完全実行でのみトリアージ結果を保存します。`category`、`limit`、`skip_screenshots` を指定した実行ではスキップされ、部分的な結果でコミット済みベースラインを上書きしません。

## HTML レポート

3 つのモードすべてで `report.html` が `report.json` と `report.md` と一緒に出力されます。

- ヘッダーに `report.json`、`report.md`、`triage.yaml` へのリンクがあり、
  他の形式のレポートにすぐアクセスできます。
- `#` 列にエントリ ID（`report.json` と同じもの）が表示されます。
- Test 列にはカテゴリー、タイトル（元の test 文書へのリンク付き）、ファイルパス
  （タイトルと異なる場合）、リファレンスファイルのリンクが表示されます。
- 結果件数が多い場合でも、スクロール中にテーブルヘッダーが表示されたままになります。
- 全モードで、差分ありの行だけでなく unchanged / 差分なしの行も HTML テーブルに表示されます。
- viewer badge からその side の実際の viewer URL を開けます。
- `version-diff` は「差分がある」ことだけを示すモードなので、actual/baseline の badge は
  side のラベル名（例: `canary`、`stable`）で表示されます。
- `reftest` と `reftest-diff` では、意味のある場合に PASS / FAIL / ERROR badge を表示します。
- `reftest-diff` モードでは、Baseline/Actual 列の PASS/FAIL badge の横に
  リファレンスビューワーリンク（例: `v2.40.0 ref`、`canary ref`）が表示されます。
- リンクは名前付き `target` 属性（`lr-source`、`lr-baseline`、`lr-actual`、
  `lr-diff`）を使用するため、異なるエントリをクリックしても毎回新しいタブが
  開くのではなく、同じタブが再利用されます。
- サマリーカードは色分けされており、すべてのカードをクリックしてその条件で表を絞り込めます。
  `Compared` はフィルター解除として動作し、change type の各カードに加えて、
  `ERROR`、`Page count changed`、`Screenshot mismatches`、`Timeout entries`
  でも対応する行だけを表示できます。エントリ単位のエラー件数が `ERROR`
  change type の件数と異なる場合は、追加で `Entry errors` カードも表示されます。
- スクリーンショット差分がある場合は、Change 列に `p1` や `r1-p1` のようなページ単位の
  diff 画像リンクが表示されます。
- ヘッダーの `Compare images` から画像比較ビューアを開けます。

## 画像比較ビューア

3 つのモードすべてで `viewer.html` も出力され、テストごとのページ画像を比較できます。
ローカルファイルとして直接開いても動作します。

- **比較対象**: `version-diff` では baseline と actual のビューワー、`reftest` では
  リファレンスとテスト、`reftest-diff` ではビューワー同士に加えて、各ビューワーでの
  リファレンスとテストを比較できます。
- **表示方法**: 左右並べ、スライダー、差分（薄く表示したページの上に差分を赤で表示）を
  切り替えられます。差分は `diff/` の画像を使わず、2 枚の画像からビューア上で作ります。
  そのため、レポートでは差分と判定されない小さな違いも表示されることがあります。
- **テストの絞り込み**: `report.html` と同じ条件での絞り込みと、テスト名・リファレンス名の
  検索ができます。`j` / `k` で次 / 前のテストに移動します。
- ページ画像が見つからない場合や、レポートに含まれていない場合は、その旨が表示されます。

表示状態は URL のハッシュに保存されるため、特定の絞り込みやテストに直接リンクできます:

| パラメーター | 値 |
|-------------|-----|
| `filter` | `regression`、`known-fail` などの change type、または `entry-errors`、`page-count`、`screenshot`、`timeout` |
| `q` | 検索語 |
| `test` | テスト名（WPT のパス、`version-diff` ではタイトル） |
| `compare` | `ab`（baseline と actual のビューワー）、`a1` / `b1`（actual / baseline ビューワーでのリファレンス 1 とテスト） |
| `view` | `side`、`slider`、`diff` |
| `page` | 比較対象の中でのページ番号 |
| `zoom` | `100` で原寸表示 |

例: `viewer.html#filter=regression&view=slider`

`viewer.html` はどのレポートでも同じファイルです。結果は `viewer-data.js` に入っています。
これは `report.json` をコンパクトにしたもので、URL や画像の場所を繰り返しません。
1 つのページで複数のレポートを公開するには、`viewer.html?data=<パス>` でデータファイルを
指定します。データファイルはページと同じサイトに置く必要があり、HTTP で配信する場合は
通常の `.json` ファイルも使えます。データの形式（画像を別の場所に置く方法を含む）は
`scripts/layout-regression-viewer.mjs` に記載しています。

`report.json` とページ画像が残っている既存のレポートからも、ビューアを生成できます:

```bash
node scripts/layout-regression-viewer.mjs artifacts/layout-regression
```

## npm スクリプト一覧

| スクリプト | 説明 |
|-----------|------|
| `yarn test:layout-regression` | 比較を実行 |
| `yarn test:reftest` | 1 つのビューワーで WPT / カスタム reftest を実行 |
| `yarn test:reftest-diff` | 2 つのビューワーで WPT / カスタム reftest を実行 |
| `yarn download:wpt-manifest` | 最新の公開 WPT `MANIFEST.json` を取得 |
| `yarn test:layout-regression:triage` | `artifacts/layout-regression/triage.yaml` のサマリーを表示 |
| `yarn test:layout-regression:triage --show-pending` | 未トリアージのエントリも表示 |
| `yarn test:layout-regression:triage:save` | triage.yaml を scripts/layout-regression-triage.yaml にコピー |
| `yarn test:layout-regression:triage:check` | scripts/layout-regression-triage.yaml をチェック（バージョンスクリプトで使用） |

## オプション

```
--mode <name>                version-diff（デフォルト）, reftest, reftest-diff
--browser <name>             使用するブラウザ: chromium（デフォルト）, firefox, webkit
--category <name>            カテゴリーで絞り込み（繰り返し指定可・大文字小文字を区別しない）
--title-includes <text>      タイトルの部分文字列で絞り込み（繰り返し指定可・大文字小文字を区別しない）
--file <path>                packages/core/test/files/ からの相対パスで絞り込み
                             （繰り返し指定可・大文字小文字を区別しない）
--limit <number>             N エントリで停止
--out-dir <path>             出力ディレクトリ
--timeout <seconds>          ページあたりのタイムアウト秒数（デフォルト: 30）
--max-diff-ratio <number>    許容する差分ピクセル比率（デフォルト: 0.00002）
--pixel-threshold <0..1>     ピクセルごとの色差感度（デフォルト: 0.1）
--viewport-width <number>    ブラウザのビューポート幅（デフォルト: 1800）
--viewport-height <number>   ブラウザのビューポート高さ（デフォルト: 1800）
--skip-screenshots           スクリーンショットをスキップしてページ数のみ確認
--concurrency <number>       並列キャプチャ数（デフォルト: os.availableParallelism()）
--export-html                各エントリのレンダリング済み HTML スナップショットを出力
--export-html-diff           整形済み HTML を比較して差分を出力
--actual-viewer <spec>       actual ビューワー指定（デフォルト: canary）
--baseline-viewer <spec>     baseline ビューワー指定（デフォルト: stable）
--actual-label <name>        レポートでの actual のラベル
--baseline-label <name>      レポートでの baseline のラベル
--extra-viewer-params <s>    両サイド共通の追加ハッシュパラメータ
--actual-viewer-params <s>   actual サイドのみの追加ハッシュパラメータ
--baseline-viewer-params <s> baseline サイドのみの追加ハッシュパラメータ
--test-url <url>             追加テスト URL（繰り返し指定可）
--ref-url <url>              --test-url に対応する reference URL（繰り返し指定可）
--wpt-manifest <path>        WPT MANIFEST.json のパス
--wpt-base-url <url>         WPT テストの base URL（デフォルト: https://wpt.live/）
--wpt-path-prefix <path>     WPT path prefix で絞り込み（繰り返し指定可）
-h, --help                   ヘルプを表示
```

## 出力

デフォルトの出力ディレクトリはモードごとに異なります:

- `version-diff`: `artifacts/layout-regression`
- `reftest`: `artifacts/wpt-reftest`
- `reftest-diff`: `artifacts/reftest-diff`

全モード共通で次のレポートファイルを出力します:

- `report.json` — JSON 形式のフル結果（各項目の triage 情報と triage 集計を含む）。
  ファイルパス（`diffImage`）はレポートディレクトリからのスラッシュ区切り相対パスで保存され、
  `options.outDir` / `options.wptManifestPath` はワーキングディレクトリからの相対パスに
  なるため、マシン間でレポートを持ち運べます。
  `entries` 配列がある場合（entries なしのレガシー version-diff を除く全モード）、
  差分やエラーの詳細は各エントリにマージされ、トップレベルの
  `differences` / `errors` 配列は JSON から省略されます。
- `report.md` — 人が読みやすいサマリー
- `report.html` — source / viewer link、行フィルター、ページ単位 diff link を持つ HTML サマリー
- `viewer.html`、`viewer-data.js` — 画像比較ビューアとそのデータ
- `triage.yaml` — トリアージテンプレート（前回の決定を引き継ぎ済み）

スクリーンショット出力ディレクトリはモードごとに異なります:

- `version-diff`: `baseline/*.png`, `actual/*.png`, `diff/*.png`
- `reftest`: `reference/*.png`, `test/*.png`, `diff/*.png`
- `reftest-diff`: `baseline/*.png`, `actual/*.png`, `diff/*.png`,
  `baseline-reference/*.png`, `actual-reference/*.png`,
  `baseline-reference-diff/*.png`, `actual-reference-diff/*.png`

差分ありと判定される条件:

- 両サイドのページ数が異なる
- ページごとのピクセル差分比率が `--max-diff-ratio`（デフォルト `0.00002`）を超える

エラーとして記録される条件:

- どちらかのサイドがレンダリングを完了できない

`reftest-diff` モードでは、両サイドともに失敗（outcome `error`）のエントリは
Errors セクションのみに出力され、Differences セクションには含まれません。
`Entries with differences` サマリー行では、improvement がある場合に件数が表示されます（例: `(improvement: 20, pending: 14, triaged: 0)`）。

実行中ログには、色付きで検出した差分・エラーの triage 状態も表示されます（例）:

```text
-> outcome=changed (pageCountMismatch=false, pageDiffs=4, triage=triaged/regression)
```

実行の最後には、未トリアージ件数も表示されます:

```text
N entry/entries need triage (decision is empty)
```

## 終了コード

- `0`: 差分なし・エラーなし
- `2`: 差分またはエラーあり
- `1`: 実行エラー（スクリプトのクラッシュ）
