/**
 * 診斷：查看天達行事曆的結構
 */
function diagnoseCalendarSheet() {
  const ss = getSpreadsheet();

  // 嘗試多種可能的名稱
  const possibleNames = [
    '天達行事曆2026',
    '行事曆2026',
    '2026行事曆'
  ];

  let sheet = null;
  for (const name of possibleNames) {
    sheet = ss.getSheetByName(name);
    if (sheet) {
      Logger.log('找到工作表：「' + name + '」');
      break;
    }
  }

  if (!sheet) {
    // 列出所有工作表名稱
    const allSheets = ss.getSheets();
    Logger.log('找不到行事曆，以下是所有工作表名稱：');
    allSheets.forEach((s, i) => {
      Logger.log('  [' + i + '] 「' + s.getName() + '」');
    });
    return;
  }

  const data = sheet.getDataRange().getValues();

  Logger.log('\n===== 天達行事曆結構診斷 =====\n');
  Logger.log('總列數: ' + data.length);
  Logger.log('總欄數: ' + (data[0] ? data[0].length : 0));

  // 顯示前 20 列的內容
  Logger.log('\n前 20 列內容：');
  for (let i = 0; i < Math.min(20, data.length); i++) {
    const row = data[i];
    // 過濾掉空值，只顯示有內容的儲存格
    const nonEmpty = [];
    row.forEach((cell, idx) => {
      if (cell !== '' && cell !== null && cell !== undefined) {
        let cellStr = String(cell);
        if (cell instanceof Date) {
          cellStr = Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        // 截斷過長的內容
        if (cellStr.length > 30) {
          cellStr = cellStr.substring(0, 30) + '...';
        }
        nonEmpty.push('[' + idx + ']' + cellStr);
      }
    });
    if (nonEmpty.length > 0) {
      Logger.log('第 ' + (i + 1) + ' 列: ' + nonEmpty.join(' | '));
    } else {
      Logger.log('第 ' + (i + 1) + ' 列: (空列)');
    }
  }

  // 分析表頭
  Logger.log('\n===== 表頭分析 =====');
  const headerAnalysis = ImportService._analyzeHeaders(data);
  Logger.log('表頭位於第 ' + (headerAnalysis.headerRow + 1) + ' 列');
  Logger.log('表頭內容: ' + JSON.stringify(headerAnalysis.headers));

  // 顯示更多資料範例
  Logger.log('\n===== 資料範例（第 21-40 列）=====');
  for (let i = 20; i < Math.min(40, data.length); i++) {
    const row = data[i];
    const nonEmpty = [];
    row.forEach((cell, idx) => {
      if (cell !== '' && cell !== null && cell !== undefined) {
        let cellStr = String(cell);
        if (cell instanceof Date) {
          cellStr = Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        if (cellStr.length > 30) {
          cellStr = cellStr.substring(0, 30) + '...';
        }
        nonEmpty.push('[' + idx + ']' + cellStr);
      }
    });
    if (nonEmpty.length > 0) {
      Logger.log('第 ' + (i + 1) + ' 列: ' + nonEmpty.join(' | '));
    }
  }

  Logger.log('\n===== 診斷完成 =====');
}
