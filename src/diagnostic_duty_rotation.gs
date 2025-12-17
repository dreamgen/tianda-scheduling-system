/**
 * 診斷：查看輪值表的表頭結構
 */
function diagnoseDutyRotationHeaders() {
  const ss = getSpreadsheet();
  // 嘗試多種可能的名稱
  let sheet = ss.getSheetByName('「忠恕輪值2026」');
  if (!sheet) sheet = ss.getSheetByName('忠恕輪值2026');
  if (!sheet) {
    // 列出所有工作表名稱
    const allSheets = ss.getSheets();
    Logger.log('找不到輪值表，以下是所有工作表名稱：');
    allSheets.forEach((s, i) => {
      Logger.log('  [' + i + '] 「' + s.getName() + '」');
    });
    return;
  }

  if (!sheet) {
    Logger.log('找不到工作表：忠恕輪值2026');
    return;
  }

  const data = sheet.getDataRange().getValues();

  Logger.log('===== 輪值表結構診斷 =====\n');
  Logger.log('總列數: ' + data.length);
  Logger.log('總欄數: ' + (data[0] ? data[0].length : 0));

  // 顯示前 5 列的內容
  Logger.log('\n前 5 列內容：');
  for (let i = 0; i < Math.min(5, data.length); i++) {
    Logger.log('第 ' + (i + 1) + ' 列: ' + JSON.stringify(data[i]));
  }

  // 分析表頭
  const headerAnalysis = ImportService._analyzeHeaders(data);
  Logger.log('\n表頭分析結果：');
  Logger.log('表頭位於第 ' + (headerAnalysis.headerRow + 1) + ' 列');
  Logger.log('表頭內容: ' + JSON.stringify(headerAnalysis.headers));

  // 列出所有欄位
  Logger.log('\n欄位清單：');
  headerAnalysis.headers.forEach((h, idx) => {
    const header = String(h).trim();
    if (header) {
      Logger.log('  [' + idx + '] ' + header);
    }
  });

  // 顯示第一筆資料內容
  const startRow = headerAnalysis.headerRow + 1;
  if (data.length > startRow) {
    Logger.log('\n第一筆資料範例（第 ' + (startRow + 1) + ' 列）：');
    headerAnalysis.headers.forEach((h, idx) => {
      const header = String(h).trim();
      const value = data[startRow][idx];
      if (header) {
        Logger.log('  ' + header + ': 「' + value + '」');
      }
    });
  }

  // 顯示更多資料範例
  Logger.log('\n更多資料範例：');
  for (let i = startRow; i < Math.min(startRow + 5, data.length); i++) {
    const row = data[i];
    const dateVal = row[0];
    if (dateVal) {
      Logger.log('第 ' + (i + 1) + ' 列:');
      headerAnalysis.headers.forEach((h, idx) => {
        const header = String(h).trim();
        const value = String(row[idx] || '').trim();
        if (header && value) {
          Logger.log('  ' + header + ': 「' + value + '」');
        }
      });
    }
  }

  Logger.log('\n===== 診斷完成 =====');
}
