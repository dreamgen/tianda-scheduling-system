/**
 * 診斷服務工作彙總表結構
 */
function diagnoseServiceSummarySheet() {
  const sheetName = '天達堂服務工作彙總表2026';
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    Logger.log('找不到工作表: ' + sheetName);
    return;
  }

  const data = sheet.getDataRange().getValues();

  Logger.log('=== 工作表結構分析 ===');
  Logger.log('工作表名稱: ' + sheetName);
  Logger.log('總列數: ' + data.length);
  Logger.log('總欄數: ' + (data[0] ? data[0].length : 0));

  // 分析前 15 列的內容
  Logger.log('\n=== 前 15 列內容 ===');
  for (let i = 0; i < Math.min(15, data.length); i++) {
    const row = data[i];
    const rowInfo = [];

    for (let j = 0; j < Math.min(10, row.length); j++) {
      const cell = row[j];
      let cellInfo = '';

      if (cell === null || cell === undefined || cell === '') {
        cellInfo = '[空]';
      } else if (cell instanceof Date) {
        cellInfo = '[Date:' + Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd') + ']';
      } else {
        const str = String(cell).substring(0, 20);
        cellInfo = '"' + str + '"' + (String(cell).length > 20 ? '...' : '');
      }

      rowInfo.push('C' + j + ':' + cellInfo);
    }

    Logger.log('列 ' + (i + 1) + ': ' + rowInfo.join(' | '));
  }

  // 分析每列的資料類型
  Logger.log('\n=== 資料類型分析 ===');
  for (let i = 0; i < Math.min(10, data.length); i++) {
    const row = data[i];
    const types = [];

    for (let j = 0; j < Math.min(8, row.length); j++) {
      const cell = row[j];
      let type = '';

      if (cell === null || cell === undefined || cell === '') {
        type = 'empty';
      } else if (cell instanceof Date) {
        type = 'Date';
      } else if (typeof cell === 'number') {
        type = 'number';
      } else if (typeof cell === 'string') {
        // 檢查是否為日期字串
        if (/\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(cell)) {
          type = 'dateStr';
        } else if (/\d{1,2}月\d{1,2}日/.test(cell)) {
          type = 'dateStr(月日)';
        } else if (/^\d{1,2}[-\/]\d{1,2}$/.test(cell.trim())) {
          type = 'dateStr(M/D)';
        } else {
          type = 'string';
        }
      } else {
        type = typeof cell;
      }

      types.push('C' + j + ':' + type);
    }

    Logger.log('列 ' + (i + 1) + ' 類型: ' + types.join(' | '));
  }

  // 尋找可能的日期欄位
  Logger.log('\n=== 日期欄位分析 ===');
  for (let j = 0; j < Math.min(10, data[0].length); j++) {
    let dateCount = 0;
    let sampleDates = [];

    for (let i = 0; i < Math.min(20, data.length); i++) {
      const cell = data[i][j];

      if (cell instanceof Date) {
        dateCount++;
        if (sampleDates.length < 3) {
          sampleDates.push(Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd'));
        }
      } else if (cell && typeof cell === 'string') {
        if (/\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(cell) ||
            /\d{1,2}月\d{1,2}日/.test(cell) ||
            /^\d{1,2}[-\/]\d{1,2}$/.test(cell.trim())) {
          dateCount++;
          if (sampleDates.length < 3) {
            sampleDates.push(cell);
          }
        }
      }
    }

    if (dateCount > 0) {
      Logger.log('欄 ' + j + ' (C' + j + '): 有 ' + dateCount + ' 個日期值, 範例: ' + sampleDates.join(', '));
    }
  }

  // 分析表頭
  Logger.log('\n=== 表頭分析 ===');
  let headerRow = -1;
  for (let i = 0; i < Math.min(10, data.length); i++) {
    const row = data[i];
    const nonEmptyStrings = row.filter(cell =>
      typeof cell === 'string' && cell.trim() !== ''
    ).length;

    Logger.log('列 ' + (i + 1) + ': ' + nonEmptyStrings + ' 個非空字串');

    if (nonEmptyStrings >= 3 && headerRow === -1) {
      headerRow = i;
      Logger.log('  -> 可能是表頭列');
    }
  }

  if (headerRow >= 0) {
    Logger.log('\n推測的表頭（列 ' + (headerRow + 1) + '）:');
    const headers = data[headerRow];
    for (let j = 0; j < Math.min(15, headers.length); j++) {
      if (headers[j] && String(headers[j]).trim()) {
        Logger.log('  C' + j + ': "' + String(headers[j]).trim() + '"');
      }
    }
  }

  // 檢查是否有合併儲存格
  Logger.log('\n=== 合併儲存格檢查 ===');
  const mergedRanges = sheet.getRange(1, 1, Math.min(10, data.length), Math.min(15, data[0].length)).getMergedRanges();
  if (mergedRanges.length > 0) {
    Logger.log('發現 ' + mergedRanges.length + ' 個合併儲存格:');
    mergedRanges.forEach((range, idx) => {
      Logger.log('  ' + (idx + 1) + '. ' + range.getA1Notation());
    });
  } else {
    Logger.log('沒有發現合併儲存格');
  }

  Logger.log('\n=== 診斷完成 ===');
}

/**
 * 測試服務彙總表解析
 */
function testServiceSummaryParsing() {
  const sheetName = '天達堂服務工作彙總表2026';
  const options = { year: 2026 };

  try {
    const result = ImportService.previewImport(sheetName, 'service_summary', options);

    Logger.log('=== 解析結果 ===');
    Logger.log('成功: ' + result.success);

    if (result.success) {
      Logger.log('總筆數: ' + JSON.stringify(result.data.totalRecords));
      Logger.log('預覽筆數: ');

      if (result.data.previewRecords.events) {
        Logger.log('  活動: ' + result.data.previewRecords.events.length);
        if (result.data.previewRecords.events.length > 0) {
          Logger.log('  第一筆活動: ' + JSON.stringify(result.data.previewRecords.events[0]));
        }
      }

      if (result.data.previewRecords.assignments) {
        Logger.log('  排班: ' + result.data.previewRecords.assignments.length);
      }
    } else {
      Logger.log('錯誤: ' + result.error);
    }
  } catch (e) {
    Logger.log('例外: ' + e.message);
    Logger.log('Stack: ' + e.stack);
  }
}
