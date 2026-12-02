/**
 * DRIFTER P5-06-32｜預約公休防護：唯讀/合成資料測試
 *
 * 此檔專用於現有 GAS 編輯器的手動測試，不新增 doGet 或 doPost 路由。
 * 不呼叫正式 doPost、不建立預約、不新增/刪除/更新公休設定。
 * 
 * 驗證範圍：
 * - 2027-12-30 停用公休時，正式公休守衛允許繼續
 * - 虛構啟用日期可被公休日期判斷辨識
 * - 虛構停用日期不被封鎖
 * - 現有 errorHtml_ 可呈現公休專用訊息
 *
 * 尚未驗證：整個 doPost 寫入流程、正式預約資料庫與正式 /exec 部署。
 * 必須先有 HolidayClosure.gs 與 LINE預約.gs 的 errorHtml_。
 */
function drifterHolidayP506PostDryRun() {
  var date = '2027-12-30';
  var live = drifterHolidayPreflight_();
  if (!live.ok || live.rows !== 2 || live.enabled !== 0 ||
      live.disabled !== 2 || live.duplicates !== 0) {
    throw Error('公休測試資料已改變，請先核對設定；未執行寫入測試');
  }

  if (drifterHolidayAssertBookable_(date) !== true) {
    throw Error('停用中的公休日未通過正式日期守衛');
  }

  var fakeDate = '2031-01-07';
  var fakeEnabled = [['P506-FAKE-ON', fakeDate, true]];
  var fakeDisabled = [['P506-FAKE-OFF', fakeDate, false]];
  if (drifterHolidayIsClosedInRows_(fakeDate, fakeEnabled) !== true) {
    throw Error('虛構啟用公休的日期判斷失敗');
  }
  if (drifterHolidayIsClosedInRows_(fakeDate, fakeDisabled) !== false) {
    throw Error('虛構停用公休的日期判斷失敗');
  }

  if (typeof errorHtml_ !== 'function') {
    throw Error('找不到正式預約錯誤頁 errorHtml_');
  }
  var html = errorHtml_(DRIFTER_HOLIDAY_P506.message);
  if (typeof html !== 'string' ||
      html.indexOf('預約未完成') < 0 ||
      html.indexOf(DRIFTER_HOLIDAY_P506.message) < 0) {
    throw Error('公休錯誤訊息未正確放入預約錯誤頁');
  }

  var result = {
    ok: true,
    checks: 4,
    liveDisabledDate: date,
    simulatedEnabledDate: fakeDate,
    message: DRIFTER_HOLIDAY_P506.message,
    actualPostExecuted: false,
    bookingRowsWritten: 0,
    note: '通過唯讀/合成資料檢查；並未執行 doPost 或真實寫入'
  };
  Logger.log(JSON.stringify(result));
  return result;
}
