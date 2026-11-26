/**
 * DRIFTER P5-06｜指定日期公休封鎖（GAS 獨立模組，尚未接上正式路由）。
 *
 * 規則：只封鎖「預約開始日期」，不停止網站或當天接收其他日期的預約。
 * 在現有 GAS 專案加入本檔後，仍需由現有 availability、正式預約寫入、
 * 工作室端 AppSheet/其他寫入路徑調用本模組；僅放置檔案不會生效。
 *
 * 安全性：最後寫入前的 drifterHolidayAssertBookable_ 必須在原有 booking
 * 交易鎖內呼叫，不能只靠前端時段過濾。此檔不新增公開 doGet/doPost，
 * 不刪除或更動任何預約／公休紀錄。
 */
var DRIFTER_HOLIDAY_P506 = {
  spreadsheetId: '1HV-_S5Kg7rwo5JPdVX1OXvI8XoZK62QOrqQEqHgCbek',
  sheetName: '公休日設定',
  timezone: 'Asia/Taipei',
  headers: ['公休ID', '公休日期', '是否啟用', '公休說明', '建立時間', '更新時間', '操作者'],
  message: '本日公休，請選擇其他日期。'
};

/** 嚴格取得工作室當地 YYYY-MM-DD；不允許無效日期自動進位。 */
function drifterHolidayDateKey_(value) {
  var text;
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) throw new Error('公休日期格式錯誤');
    text = Utilities.formatDate(value, DRIFTER_HOLIDAY_P506.timezone, 'yyyy-MM-dd');
  } else {
    text = String(value == null ? '' : value).trim();
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('公休日期格式錯誤');
  var parts = text.split('-').map(Number);
  var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  // Date.UTC 對 00–99 年有特殊處理；不支援過早日期。
  if (parts[0] < 2000 || date.getUTCFullYear() !== parts[0] ||
      date.getUTCMonth() !== parts[1] - 1 || date.getUTCDate() !== parts[2]) {
    throw new Error('公休日期不是有效的日曆日期');
  }
  return text;
}

/** 僅明確的 TRUE / FALSE 與試算表核取值可接受，避免文字誤判。 */
function drifterHolidayEnabled_(value) {
  if (value === true || value === false) return value;
  var s = String(value == null ? '' : value).trim().toUpperCase();
  if (s === 'TRUE' || s === 'Y' || s === 'YES' || s === '1') return true;
  if (s === 'FALSE' || s === 'N' || s === 'NO' || s === '0' || s === '') return false;
  throw new Error('公休啟用狀態無法辨識，請檢查公休日設定');
}

function drifterHolidayReadRows_() {
  var ss = SpreadsheetApp.openById(DRIFTER_HOLIDAY_P506.spreadsheetId);
  var sheet = ss.getSheetByName(DRIFTER_HOLIDAY_P506.sheetName);
  if (!sheet) throw new Error('找不到公休日設定，預約檢查無法繼續');
  var last = sheet.getLastRow();
  var width = DRIFTER_HOLIDAY_P506.headers.length;
  var table = sheet.getRange(1, 1, Math.max(last, 1), width).getValues();
  for (var i = 0; i < width; i++) {
    if (String(table[0][i]).trim() !== DRIFTER_HOLIDAY_P506.headers[i]) {
      throw new Error('公休日設定表頭不一致，預約檢查無法繼續');
    }
  }
  return table.slice(1);
}

/** 純函式：接受不含表頭的 A:G 列陣列，便於不碰正式資料的單元測試。 */
function drifterHolidayIsClosedInRows_(bookingDate, rows) {
  var target = drifterHolidayDateKey_(bookingDate);
  var matches = [];
  rows.forEach(function (row) {
    if (!row || row.every(function (cell) { return cell === '' || cell == null; })) return;
    if (!row[1]) throw new Error('公休日設定存在缺少日期的資料列');
    var date = drifterHolidayDateKey_(row[1]);
    if (date === target) matches.push(row);
  });
  // 任何同日多筆都拒絕判定，以免跳過衝突資料造成誤開放。
  if (matches.length > 1) throw new Error('公休日設定存在重複日期，預約檢查無法繼續');
  return matches.length === 1 && drifterHolidayEnabled_(matches[0][2]);
}

/** 唯讀主入口：無公休資料或指定日為 FALSE 時回傳 false。 */
function drifterHolidayIsClosed_(bookingDate) {
  return drifterHolidayIsClosedInRows_(bookingDate, drifterHolidayReadRows_());
}

/** 在原有最後寫入交易／LockService 的保護範圍內呼叫。 */
function drifterHolidayAssertBookable_(bookingDate) {
  if (drifterHolidayIsClosed_(bookingDate)) {
    throw new Error(DRIFTER_HOLIDAY_P506.message);
  }
  return true;
}

/**
 * GAS availability action 取得原本時段結果後再呼叫：
 *   result = drifterHolidayApplyToAvailability_(requestDate, result);
 * 僅作用於指定公休日；其餘日期維持原本 result。
 * 若讀取公休表失敗，必須讓例外上拋，不能當成正常可預約。
 */
function drifterHolidayApplyToAvailability_(bookingDate, availabilityResult) {
  if (!drifterHolidayIsClosed_(bookingDate)) return availabilityResult;
  var output = Object.assign({}, availabilityResult || {});
  output.ok = true;
  output.times = [];
  output.holidayClosed = true;
  output.message = DRIFTER_HOLIDAY_P506.message;
  return output;
}

/** 唯讀預檢，檢查來源、表頭及每筆日期狀態；不建立/修改任何資料。 */
function drifterHolidayPreflight_() {
  var rows = drifterHolidayReadRows_();
  var seen = {};
  var result = { ok: true, rows: 0, enabled: 0, disabled: 0, duplicates: 0 };
  rows.forEach(function (row) {
    if (!row || row.every(function (v) { return v === '' || v == null; })) return;
    var key = drifterHolidayDateKey_(row[1]);
    var enabled = drifterHolidayEnabled_(row[2]);
    result.rows++;
    if (enabled) result.enabled++; else result.disabled++;
    if (seen[key]) result.duplicates++;
    seen[key] = true;
  });
  if (result.duplicates) result.ok = false;
  return result;
}

/** 完全虛構資料測試，不讀寫真實工作表，也不建立預約。 */
function drifterHolidaySelfTest_() {
  var enabled = [['test1', '2030-12-30', true]];
  var disabled = [['test2', '2030-12-31', false]];
  var cases = [
    drifterHolidayIsClosedInRows_('2030-12-30', enabled) === true,
    drifterHolidayIsClosedInRows_('2030-12-31', disabled) === false,
    drifterHolidayIsClosedInRows_('2031-01-01', enabled) === false,
    drifterHolidayApplyToAvailability_ !== null
  ];
  var caughtDuplicate = false, caughtInvalid = false;
  try { drifterHolidayIsClosedInRows_('2030-12-30', enabled.concat(enabled)); }
  catch (e) { caughtDuplicate = true; }
  try { drifterHolidayDateKey_('2030-02-30'); }
  catch (e) { caughtInvalid = true; }
  cases.push(caughtDuplicate, caughtInvalid);
  if (cases.some(function (item) { return !item; })) {
    throw new Error('公休模組合成測試未通過');
  }
  return { ok: true, tests: cases.length, note: '未觸碰正式資料及預約' };
}

/**
 * P5-06-23 手動驗收入口：Apps Script 編輯器函式選單可直接選取。
 * 純合成資料、不讀寫 Sheets，不建立/取消預約。
 */
function drifterHolidayP506SelfTest() {
  var result = drifterHolidaySelfTest_();
  Logger.log(JSON.stringify(result));
  return result;
}

/**
 * P5-06-23 手動驗收入口：只讀取「公休日設定」資料，不修改資料。
 * 第一次執行可能需要授權讀取 Google 試算表。
 */
function drifterHolidayP506Preflight() {
  var result = drifterHolidayPreflight_();
  Logger.log(JSON.stringify(result));
  return result;
}
