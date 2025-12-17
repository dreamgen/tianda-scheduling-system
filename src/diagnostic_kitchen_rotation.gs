/**
 * 診斷：查看輪廚表的結構
 */
function diagnoseKitchenRotationSheet() {
  const ss = getSpreadsheet();

  // 嘗試多種可能的名稱
  const possibleNames = [
    '[忠恕會館][德光][學院輪廚 ]2026',
    '[忠恕會館][德光][學院輪廚]2026',
    '輪廚2026'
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
    Logger.log('找不到輪廚表，以下是所有工作表名稱：');
    allSheets.forEach((s, i) => {
      Logger.log('  [' + i + '] 「' + s.getName() + '」');
    });
    return;
  }

  const data = sheet.getDataRange().getValues();

  Logger.log('\n===== 輪廚表結構診斷 =====\n');
  Logger.log('總列數: ' + data.length);
  Logger.log('總欄數: ' + (data[0] ? data[0].length : 0));

  // 顯示前 30 列的內容（因為有多個表格）
  Logger.log('\n前 30 列內容：');
  for (let i = 0; i < Math.min(30, data.length); i++) {
    const row = data[i];
    // 過濾掉空值，只顯示有內容的儲存格
    const nonEmpty = [];
    row.forEach((cell, idx) => {
      if (cell !== '' && cell !== null && cell !== undefined) {
        let cellStr = String(cell);
        if (cell instanceof Date) {
          cellStr = Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd');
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

  // 嘗試找出表格分隔位置
  Logger.log('\n===== 尋找表格分隔 =====');
  let tableStarts = [];
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const firstCell = String(row[0] || '').trim();

    // 檢查是否是表格標題（包含「會館」「德光」「學院」等）
    if (firstCell.includes('會館') || firstCell.includes('德光') ||
        firstCell.includes('學院') || firstCell.includes('輪廚')) {
      Logger.log('可能的表格標題在第 ' + (i + 1) + ' 列: 「' + firstCell + '」');
      tableStarts.push({ row: i, title: firstCell });
    }

    // 檢查是否是日期欄位開始
    if (firstCell === '日期' || firstCell.includes('月') || firstCell.match(/^\d{1,2}[\/\-]\d{1,2}$/)) {
      Logger.log('日期欄位開始在第 ' + (i + 1) + ' 列');
    }
  }

  // 顯示更多列（中間部分）
  Logger.log('\n===== 中間部分（第 31-60 列）=====');
  for (let i = 30; i < Math.min(60, data.length); i++) {
    const row = data[i];
    const nonEmpty = [];
    row.forEach((cell, idx) => {
      if (cell !== '' && cell !== null && cell !== undefined) {
        let cellStr = String(cell);
        if (cell instanceof Date) {
          cellStr = Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd');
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
