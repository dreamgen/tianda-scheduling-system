/**
 * 診斷服務表解析問題
 *
 * 使用方法：
 * 1. 在 Google Apps Script 編輯器中打開此檔案
 * 2. 選擇 diagnosticServiceSheet 函數
 * 3. 點擊「執行」
 * 4. 查看日誌輸出（Ctrl/Cmd + Enter）
 */

function diagnosticServiceSheet() {
  Logger.log('=======================================');
  Logger.log('開始診斷「服務2026」工作表');
  Logger.log('=======================================\n');

  // 1. 取得工作表
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('服務2026');

  if (!sheet) {
    Logger.log('❌ 錯誤：找不到「服務2026」工作表');
    return;
  }

  Logger.log('✅ 找到工作表：服務2026\n');

  // 2. 讀取資料
  const data = sheet.getDataRange().getValues();
  Logger.log('📊 資料範圍：' + sheet.getDataRange().getA1Notation());
  Logger.log('📊 總列數：' + data.length);
  Logger.log('📊 總欄數：' + (data[0] ? data[0].length : 0) + '\n');

  // 3. 顯示前3列的完整內容
  Logger.log('--- 前3列內容 ---');
  for (let i = 0; i < Math.min(3, data.length); i++) {
    Logger.log('第' + (i + 1) + '列:');
    const row = data[i];
    for (let j = 0; j < row.length; j++) {
      const val = row[j];
      const displayVal = val === '' ? '(空)' : String(val);
      Logger.log('  [' + j + '] = ' + displayVal);
    }
    Logger.log('');
  }

  // 4. 測試表頭解析
  Logger.log('--- 測試表頭解析 ---');
  const headerInfo = ImportService._analyzeServiceHeaders(data);
  Logger.log('yearColIndex: ' + headerInfo.yearColIndex);
  Logger.log('monthColIndex: ' + headerInfo.monthColIndex);
  Logger.log('dayColIndex: ' + headerInfo.dayColIndex);
  Logger.log('contentColIndex: ' + headerInfo.contentColIndex);
  Logger.log('dataStartRow: ' + headerInfo.dataStartRow);
  Logger.log('roleColumns: ' + JSON.stringify(headerInfo.roleColumns, null, 2));
  Logger.log('');

  // 5. 檢查是否有排班角色欄位
  if (headerInfo.roleColumns.length === 0) {
    Logger.log('❌ 問題：沒有找到任何排班角色欄位！');
    Logger.log('');
    Logger.log('第3列內容：');
    const row3 = data[2];
    for (let i = 0; i < row3.length; i++) {
      const header = String(row3[i] || '').trim();
      Logger.log('  [' + i + '] "' + header + '"');

      // 檢查為什麼被過濾掉
      if (header) {
        if (header === '星期') {
          Logger.log('    → 被過濾：星期');
        } else if (header === '農曆') {
          Logger.log('    → 被過濾：農曆');
        } else if (header.includes('備註')) {
          Logger.log('    → 被過濾：包含「備註」');
        } else if (header.includes('說明')) {
          Logger.log('    → 被過濾：包含「說明」');
        } else if (header.includes('建議不排')) {
          Logger.log('    → 被過濾：包含「建議不排」');
        } else {
          Logger.log('    → 應該被識別為排班角色！');
        }
      }
    }
    Logger.log('');
  }

  // 6. 測試第一筆資料的解析
  if (data.length > headerInfo.dataStartRow) {
    Logger.log('--- 測試第一筆資料解析 ---');
    const firstDataRow = data[headerInfo.dataStartRow];
    Logger.log('第' + (headerInfo.dataStartRow + 1) + '列（第一筆資料）:');

    for (let i = 0; i < firstDataRow.length; i++) {
      const val = firstDataRow[i];
      const displayVal = val === '' ? '(空)' : String(val);
      Logger.log('  [' + i + '] = ' + displayVal);
    }
    Logger.log('');

    // 測試日期欄位
    if (headerInfo.yearColIndex >= 0 && headerInfo.monthColIndex >= 0 && headerInfo.dayColIndex >= 0) {
      const year = firstDataRow[headerInfo.yearColIndex];
      const month = firstDataRow[headerInfo.monthColIndex];
      const day = firstDataRow[headerInfo.dayColIndex];
      Logger.log('日期欄位：');
      Logger.log('  年 [' + headerInfo.yearColIndex + '] = ' + year);
      Logger.log('  月 [' + headerInfo.monthColIndex + '] = ' + month);
      Logger.log('  日 [' + headerInfo.dayColIndex + '] = ' + day);
      Logger.log('');
    }

    // 測試內容欄位
    if (headerInfo.contentColIndex >= 0) {
      const content = firstDataRow[headerInfo.contentColIndex];
      Logger.log('內容欄位 [' + headerInfo.contentColIndex + '] = "' + content + '"');
      Logger.log('');
    }

    // 測試排班角色欄位
    Logger.log('排班角色欄位值：');
    headerInfo.roleColumns.forEach(roleCol => {
      const value = String(firstDataRow[roleCol.index] || '').trim();
      Logger.log('  ' + roleCol.role + ' [' + roleCol.index + '] = "' + value + '"');

      if (value) {
        const parseResult = ImportService._parseAssignmentUnits(value);
        Logger.log('    → 解析結果: type=' + parseResult.type + ', units=' + JSON.stringify(parseResult.units));
      } else {
        Logger.log('    → (空值，跳過)');
      }
    });
  }

  Logger.log('\n=======================================');
  Logger.log('診斷完成');
  Logger.log('=======================================');
}
