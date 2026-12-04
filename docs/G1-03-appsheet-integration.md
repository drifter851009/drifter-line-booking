# G1-03｜AppSheet 成交與會員單一案件配置

> 2026/12/04：僅供開發與管理設定；**未部署 G1，未完成 AppSheet View／Bot／Security Filter 調整**。

## 單一管理入口

主畫面只新增 **「成交與會員」**，來源「2027交易主檔」。在一筆案件裡完成建立草稿、核發審閱、付款確認、等待簽署、查看開通。禁止把交易、契約、付款、會員、事件各做一張底部導航。

- 唯一鍵「交易編號」：Text + Key + Initial value `UNIQUEID()`，不可編輯。
- 新案件可輸入：交易類型、姓名、手機、電子信箱、方案代碼、交易用途；交易狀態預設「草稿」，付款狀態預設「待付款」。
- 交易完成核發後，原交易資料不可人工修改。敏感 SHA、LINE ID、契約快照檔 ID 等全部從一般詳情頁隱藏。
- 事件表「2027交易事件紀錄」只讀、管理者權限，不顯示為頂部或底部主選單。

## 資料權限（安全門檻）

兩張新表都要 Require user sign-in，並採用 **Security Filter**（只限在職管理者）：

```appsheet
IN(
  USEREMAIL(),
  SELECT(服務人員主檔[電子信箱],
    AND([服務狀態] = "在職", [權限角色] = "管理者"))
)
```

`Show_If` / `Editable_If` 只影響表單顯示與能否修改，**不是**資料存取安全控制。底層 Google Sheets 直接共享權限需要另外核對。不能只做隱藏 Views。

## 兩個 Bot：只有完成 GAS 路由及安全條件後才能啟動

- **G1｜核發交易**：監看新「2027交易主檔」Adds 且狀態草稿；Apps Script 函式 `drifterG1PrepareFromAppSheet([交易編號])`。
- **G1｜付款確認**：監看新表 Updates，前提審閱確認時間存在、狀態「待收款」、付款狀態有效變化、付款方式非空；Apps Script `drifterG1ConfirmPaymentFromAppSheet([交易編號])`。
- **不要**把新交易接到現有「會員付款確認與方案開通」Bot，避免付款時提前開通舊流程。
- AppSheet 執行 Apps Script 是以 app owner 權限執行；即使前端限管理者，仍須後端檢查交易資料完整性、付款用途與防重複。

## G1 開發現況

- 正式試算表已新增「2027交易主檔」（42 欄）及「2027交易事件紀錄」（12 欄），均無交易資料。
- 正式試算表 B、H、P、Q、T 五組欄位的下拉驗證已加入並讀回核實。
- GitHub 分支 `g1-2027-simplified-20261204` 保留不影響 main 的「我的 DRIFTER」入口。
- 現有 G1 候選 GAS `DRIFTER_G1_STAGE.ready=false`，尚未合併或部署。
- **AppSheet Data/View/Bots/Security Filter 仍未更新**。正式系統驗收必須在上述配置完成後，透過真人操作及正式 Google Sheets 紀錄證實。

完整欄位設定與檢查步驟：本對話交付 `DRIFTER_G1-03_AppSheet_單一成交案件_部署配置_20261204.md`。
