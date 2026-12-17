# PROJECT E.X.I.T. V7 — WebGL 3D × AI Quest × Base Loop

**狀態：可執行的教學／期末原型；不是完整商用遊戲。** 此版本基於 V6 WebGL 3D 原型擴充，**沒有改寫 3D 場景的 WebGL 模型、原有地圖或原本版面排版**；只在頂部新增「基地／AI 任務」按鈕與覆蓋式終端視窗，並補上遊戲機制。V6 3D 走動、敵人受擊效果、地圖探索、原本固定支線與選用 AI Director 都保留。

## 1. 啟動（Windows）

請**完全解壓縮新版 ZIP 到新資料夾**，不要只把 `index.html` 複製到 V6。關閉 V6 的伺服器（CMD `Ctrl+C`），在新版 `Project-EXIT` 目錄執行：

```bat
python backend/server.py
```

瀏覽器用 Chrome／Edge 開啟 `http://127.0.0.1:8000`，必要時 `Ctrl+F5`。上方應顯示 `V7.0 / WEBGL 3D · AI QUEST · BASE`。

**環境需求：** Python 3.10+、支援 ES Modules / WebGL 的新版瀏覽器。不需安裝 pip / npm 套件，也**不需 API Key 就能遊玩**。WebGL 不支援時沿用 V5 偽 3D 相容模式。

**若顯示舊版本：** 已有 Python server 占用 8000 埠，請先關閉，並檢查 CMD 路徑是否正確。如果 8000 無法使用，可設定 `set PORT=8765`，再執行 `python backend/server.py`，然後訪問 `http://127.0.0.1:8765`。不同埠是不同瀏覽器儲存來源，存檔不會互通。

## 2. V7 完整遊戲循環

```text
基地 2D 小場景（WASD 移動角色 ◆）
    → 靠近倉庫 W：配置出發物資
    → 靠近升級台 U：升級背包／護甲／醫療能力
    → 出發（倉庫扣除所帶物資）
    → 3D 自由探索、搜刮、戰鬥，AI 不是前置關卡
    → 後台 Quest Agent 生成多步驟任務（可完全忽略）
    → 玩家視風險/報酬選擇繼續探索或完成主線撤離
    → 成功：本局物資帶回倉庫、獲得基地資源
    → HP 歸零/倒數結束/放棄：本局背包物資損失
    → 本機記錄戰況與升級，回到基地再出發
```

基地位於**獨立互動終端內的 2D 小型場景**；它不是額外一張寫實 3D 地圖。這個取捨是為了保留 V6 現有畫面與控制。

### 主要控制

| 操作 | 功能 |
|---|---|
| WASD | 在撤離區按住連續移動；基地終端開啟時則移動基地棋子 ◆ |
| 滑鼠拖曳、← → | 在 3D 場景旋轉視角 |
| F | 在撤離區調查周圍晶片／物資；靠近補給箱時搜刮乾糧／零件／彈藥 |
| E | 站在 EX 且攜帶晶片時撤離 |
| H | 非戰鬥時使用醫療包 |
| J | 非戰鬥時食用一份乾糧，恢復最多 15 HP |
| Space | 戰鬥中的近戰攻擊 |
| 戰鬥面板「射擊」 | 使用一發彈藥，對敵人造成較高傷害，會觸發原本 3D 受擊反應 |
| R／上方「基地」 | 返回基地；行動未結束時會提示確認放棄並損失本局物資 |
| 上方「基地／AI 任務」 | 開啟基地、Quest Agent、NPC / RAG 或歷史終端 |
| ESC | 停止自動導航；終端開啟時則收起終端（出發前不能收起） |

## 3. 八大新增／擴充項目

**(1) AI Director 動態事件：** 仍為**選用**功能。當 `GROQ_API_KEY` 已設定，模型根據 HP、位置、時間、物資和過往戰況，選取合法事件類別並生成現場敘事。**事件後果與選項效果仍由固定 catalog** 驗證執行；這是刻意設定的安全界線，並非讓 LLM 任意改寫 HP。

**(2) 生成式多階段支線：** `backend/quest_agent.py` 可用 Groq 生成主題、劇情與 2–4 個可執行步驟；只允許現有場景的前往／拾取／擊倒目標；瀏覽器 `js/quest.js` 再以現時地圖、可達性與即時狀態驗證。每局至多一個 AI Quest，玩家不接也能繼續主線。無 API Key 時清楚標記為 `procedural-fallback`，**不假稱 LLM 生成**。

**(3) 背包容量／風險報酬：** 基本 9 格，晶片占 2、醫療包 2、飲水／乾糧／零件／彈藥各占 1。滿載時物資仍保留在原地或補給箱，不會憑空消失。基地升級背包，每級增加 4 格。成功帶回物資，失敗損失本局攜帶品。

**(4) 基地系統：** 基地小地圖可用 WASD 移動，靠近 W 配置倉庫物資、靠近 U 購買升級；Q 任務終端與 N NPC 站分別對應面板功能。提供容量／護甲／醫療升級、配置裝備、出發與返基地結算。倉庫、基地資源與升級跨局保留。

**(5) NPC Agent + RAG：** `knowledge/world.json` 內建 8 則研究設施世界觀資料。`backend/npc_agent.py` 進行**TF-IDF 類型的詞彙／中文字串檢索**，取回有來源 ID 的知識，再選擇性呼叫 Groq 生成角色化回答；無 Key 時直接以可追溯來源作答。這是**輕量檢索版 RAG，不是 FAISS／Embedding 資料庫**。

**(6) Planning：** Quest 由 2–4 個具前置條件的遊戲動作構成；每步完成須符合**實際 Game State**，才解鎖下一步。獎勵由遊戲系統發放，且不可重複領取。

**(7) Reflection：** Python 對 LLM 任務先查核步驟是否在允許清單、有無重複／錯誤排序、報酬界線；錯誤時最多讓模型修正一次，仍失敗則回退。瀏覽器再用**當前** Game State 檢查一遍，避免模型等待期間地圖條件已變。終端顯示 `Reflection` / 備援紀錄。此機制是**規則驗證 + 一次模型修正回合**，尚不能保證所有自然語言敘事都完全沒有幻覺。

**(8) 玩家歷史：** 使用瀏覽器 `localStorage` 存基地物資、升級、每局結果、擊敗數、移動步數、帶回物資與 AI Quest 是否完成；精簡統計會進入後續 AI context。**沒有跨裝置同步**；清除網站資料會刪除這份本機存檔。存檔不包含 API Key。

## 4. 讓 Groq 真正參與生成式 AI（重要）

預設無 Key 時：事件是離線規則；Quest 是**程序式備援**；NPC 使用**本地檢索原文**。如果期末要證明模型真正生成任務，必須在 CMD 啟動前先設定 Key：

```bat
set GROQ_API_KEY=你的_Groq_API_Key
python backend/server.py
```

PowerShell：

```powershell
$env:GROQ_API_KEY="你的_Groq_API_Key"
python backend/server.py
```

預設模型 `openai/gpt-oss-120b`，可用 `GROQ_MODEL` 環境變數調整。Key 僅留在本機 Python 環境中，**不要**放到 HTML/JS/GitHub 截圖。模型服務失敗時會退回離線規則，以免遊戲被 API 故障中斷。

**AI 功能不是玩家的操作前置條件**。即使模型仍在生成 Quest／事件，玩家也能持續探索與戰鬥。Python 服務只綁定 `127.0.0.1`，不可原封不動對外部署。

## 5. 新的程式檔案

```text
Project-EXIT/
├── index.html                       # V6 主場景保持，新增加入終端入口
├── css/style.css                    # 僅附加 V7 終端樣式
├── js/
│   ├── scene3d.js                   # 與 V6 完全相同
│   ├── firstperson.js               # 與 V6 完全相同，WebGL fallback
│   ├── game.js                      # V7 遊戲循環接線
│   ├── base.js                      # 基地、倉庫、跨局紀錄、loadout
│   ├── backpack.js                  # 容量與合法發放
│   ├── scavenge.js                  # 乾糧、零件、彈藥的有限補給箱
│   ├── quest.js                     # 多步驟任務驗證、進度與獎勵
│   ├── v7ui.js                      # 基地 / Quest / NPC / 歷史終端
│   └── [V6 其他模組保留]
├── backend/
│   ├── server.py                    # /api/event, /api/quest, /api/npc
│   ├── quest_agent.py              # 生成 / Reflection / 修正 / 備援
│   ├── npc_agent.py                # 本地檢索 + 選用 Groq
│   └── [V6 事件模組保留]
├── knowledge/world.json            # 8 則世界觀知識
├── tests/test_v7_core.mjs
├── tests/test_v7_agents.py
├── DEMO_CHECKLIST.md
├── V7_FEATURE_MATRIX.md
└── README.md
```

## 6. 執行測試

```bat
python -m unittest discover -s tests -v
node --test tests/*.mjs
```

Node.js 只用於測試，不是玩家啟動遊戲的必要條件。當前測試範圍涵蓋既有 V6 邏輯、UI 初始化模擬、V7 物資、跨局存檔、基地方向操作、Quest 執行、Reflection、NPC 檢索及三個本機 HTTP API。

**測試不是 GPU 視覺驗收。** 此執行環境的 Chromium 開啟本機網頁時得到 `ERR_BLOCKED_BY_ADMINISTRATOR`，因此無法在此確認實際 Chrome/Edge 截圖。請參照 `DEMO_CHECKLIST.md` 在 Windows 驗收。

## 7. 與原始期末發想相比的取捨

- 原提案規劃 **2D 俯視角**，V6 已改成 **WebGL 3D**；V7 遵照要求不再修改主場景。
- 原構想的基地是小型可探索 2D 場景，V7 用**終端內的簡化 2D 網格**實現，不是額外的美術關卡。
- 原構想使用向量資料庫／FAISS；本版改為**本地 TF-IDF 風格搜尋**以確保免依賴套件、可離線演示。
- 原構想的生成式事件可有非常多新選項；本版**生成故事與任務鏈**，但數值效果限制於安全允許的動作與事件 catalog，避免無法完成或重複領獎。
- 生成式內容只有在**成功呼叫真實 Groq LLM**後才可在期末簡報中描述為模型生成；離線備援必須明確標示。
