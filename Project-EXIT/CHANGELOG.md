# Project E.X.I.T. — 版本迭代

- V1：2D 地圖、行動、搜刮、HP、研究晶片與撤離流程（使用者已驗收）。
- V2：AI Director 動態事件、固定事件效果與雙層驗證。
- V3／V3.1：簡化戰鬥、支線任務、介面升級與開場遮罩修正。
- V4：場景圖片搭配 HUD、地圖導航與側邊 AI 區塊。
- V5：Canvas 2D 射線投影（偽 3D）、第一人稱移動與敵人戰鬥反應。
- **V6（本版）：**
  1. 新增 `scene3d.js`，實際由 WebGL 繪製有 3D 深度的牆、地、天花板、場景道具與敵人。
  2. 新增走廊門板、實驗室視窗、頂燈、警示區、電腦研究桌及補給箱等幾何元素。
  3. 3D 攝影機連接原有地圖座標，平滑移動且遵守原有碰撞判定。
  4. 戰鬥依 `combat.js` 的數值更新立體敵人與受擊動畫；不是另外偽造一套 HP。
  5. 移除「走幾步自動觸發 AI」與「等待 AI 回覆就暫停移動／倒數／導航」的限制。
  6. 即時規則式建議持續顯示，但 LLM／動態事件只在玩家**主動按按鈕**時請求。
  7. 玩家可忽略或收起事件；事件待決不會封鎖移動、探索或撤離。
  8. 保留 V5 2D 備援，以處理瀏覽器未支援 WebGL 的情形。
  9. 新增 3D 幾何與 AI non-blocking 測試。既有 Python 17/17、JavaScript 35/35 通過。

未完成：寫實美術資產、完整第三人稱動畫、NPC 對話、RAG、完整多層樓關卡、公開部署後端與 Windows GPU 視覺驗收。

## V7（2026-12-17）— 基地循環 × Quest Agent × RAG × Reflection

- 保留 V6 3D 主場景與 WebGL 模組；只新增「基地／AI 任務」覆蓋終端，3D 畫面沒有換版。
- 新增 `js/base.js`：可移動基地小地圖、出發前裝備配置、倉庫、永久升級、跨局結果與瀏覽器儲存。
- 新增 `js/backpack.js`：容量與重量守衛；搜刮與事件/戰鬥物資由遊戲驗證。
- 新增 `js/scavenge.js`：三處有限補給箱（乾糧、零件、彈藥），F 可搜刮。
- 新增戰鬥射擊（消耗一發彈藥）與乾糧補血；沿用 V6 的受擊視覺。
- 新增 `backend/quest_agent.py` + `js/quest.js`：2–4 步任務鏈、LLM 提案/程序式備援、雙層合法性驗證、獎勵防重領。
- Python Reflection 能對錯誤候選做一次模型修正嘗試；無效時使用可驗證的程序式備援。
- 新增 `backend/npc_agent.py` + `knowledge/world.json`：3 種 NPC 角色、8 條可追溯的本地知識、詞彙檢索與選配 Groq-RAG。
- AI Director Groq 模式新增動態事件標題與故事描述，但事件效果仍受固定 Catalog 約束。
- 遊戲結果：成功入庫/失敗掉落，歷史摘要會帶入之後的 AI Context。關閉瀏覽器後仍保存於 localStorage。
- 回歸測試：Python unittest 22 項、JavaScript node:test 45 項；API HTTP smoke tests GET /, /knowledge/world.json 與 POST /api/event, /api/quest, /api/npc 正常。GPU/瀏覽器視覺驗收仍需 Windows 目視確認。
