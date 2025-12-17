/**
 * 測試服務表解析功能
 *
 * 測試場景：
 * 1. 第1列：年份標題
 * 2. 第2列：活動分類（可忽略）
 * 3. 第3列：欄位名稱（年、月、日、內容、服務、洗碗等）
 * 4. 第4列起：實際資料
 */

function testServiceSheetParsing() {
  // 模擬的測試資料
  const testData = [
    // 第1列：標題
    ['2026', '', '', '', '', '', '', ''],

    // 第2列：活動分類（可忽略）
    ['', '', '', '', '服務', '服務', '服務', '服務'],

    // 第3列：欄位名稱
    ['年', '月', '日', '星期', '內容', '服務', '洗碗', '接駁'],

    // 第4列起：資料
    [2026, 1, 1, '三', '新春法會', 'A、B', 'C', 'D'],
    [2026, 1, 2, '四', '佛堂清潔', 'C', 'A', ''],
    [2026, 1, 3, '五', '週五共修', 'D、E', 'F、G', 'H'],
  ];

  // 測試 _analyzeServiceHeaders
  Logger.log('===== 測試 _analyzeServiceHeaders =====');
  const headerInfo = ImportService._analyzeServiceHeaders(testData);

  Logger.log('欄位標題陣列: ' + JSON.stringify(headerInfo.columnHeaders));
  Logger.log('年欄位索引: ' + headerInfo.yearColIndex);
  Logger.log('月欄位索引: ' + headerInfo.monthColIndex);
  Logger.log('日欄位索引: ' + headerInfo.dayColIndex);
  Logger.log('內容欄位索引: ' + headerInfo.contentColIndex);
  Logger.log('排班角色欄位: ' + JSON.stringify(headerInfo.roleColumns));

  // 驗證結果
  if (headerInfo.yearColIndex !== 0) {
    Logger.log('❌ 錯誤：年欄位應該在索引 0');
  } else {
    Logger.log('✅ 年欄位識別正確');
  }

  if (headerInfo.monthColIndex !== 1) {
    Logger.log('❌ 錯誤：月欄位應該在索引 1');
  } else {
    Logger.log('✅ 月欄位識別正確');
  }

  if (headerInfo.dayColIndex !== 2) {
    Logger.log('❌ 錯誤：日欄位應該在索引 2');
  } else {
    Logger.log('✅ 日欄位識別正確');
  }

  if (headerInfo.contentColIndex !== 4) {
    Logger.log('❌ 錯誤：內容欄位應該在索引 4');
  } else {
    Logger.log('✅ 內容欄位識別正確');
  }

  // 檢查排班角色欄位
  const expectedRoleColumns = [
    { index: 5, role: '服務' },
    { index: 6, role: '洗碗' },
    { index: 7, role: '接駁' }
  ];

  let roleColumnsCorrect = true;
  if (headerInfo.roleColumns.length !== expectedRoleColumns.length) {
    Logger.log('❌ 錯誤：排班角色欄位數量不正確，期望 ' + expectedRoleColumns.length + '，實際 ' + headerInfo.roleColumns.length);
    roleColumnsCorrect = false;
  } else {
    for (let i = 0; i < expectedRoleColumns.length; i++) {
      const expected = expectedRoleColumns[i];
      const actual = headerInfo.roleColumns[i];

      if (actual.index !== expected.index || actual.role !== expected.role) {
        Logger.log('❌ 錯誤：排班角色欄位 ' + i + ' 不正確');
        Logger.log('  期望: ' + JSON.stringify(expected));
        Logger.log('  實際: ' + JSON.stringify(actual));
        roleColumnsCorrect = false;
        break;
      }
    }
  }

  if (roleColumnsCorrect) {
    Logger.log('✅ 排班角色欄位識別正確');
  }

  // 測試 _parseServiceGroupCodes
  Logger.log('\n===== 測試 _parseServiceGroupCodes =====');
  const testCases = [
    { input: 'A', expected: ['SERVICE_A'] },
    { input: 'A、B', expected: ['SERVICE_A', 'SERVICE_B'] },
    { input: 'AB', expected: ['SERVICE_A', 'SERVICE_B'] },
    { input: 'D、E、F', expected: ['SERVICE_D', 'SERVICE_E', 'SERVICE_F'] },
    { input: 'a', expected: ['SERVICE_A'] },
    { input: 'abc', expected: ['SERVICE_A', 'SERVICE_B', 'SERVICE_C'] },
    { input: 'J', expected: [] }, // J 不是有效的服務組別
    { input: '王小明', expected: [] }, // 人名不是服務組別
    { input: '', expected: [] }
  ];

  let allTestsPassed = true;
  testCases.forEach(tc => {
    const result = ImportService._parseServiceGroupCodes(tc.input);
    const resultStr = JSON.stringify(result);
    const expectedStr = JSON.stringify(tc.expected);

    if (resultStr === expectedStr) {
      Logger.log('✅ "' + tc.input + '" → ' + resultStr);
    } else {
      Logger.log('❌ "' + tc.input + '" 期望 ' + expectedStr + '，實際 ' + resultStr);
      allTestsPassed = false;
    }
  });

  if (allTestsPassed) {
    Logger.log('✅ 所有組別代號解析測試通過');
  }

  Logger.log('\n===== 測試完成 =====');
}

/**
 * 測試完整的服務表解析流程
 */
function testFullServiceSheetParsing() {
  Logger.log('===== 測試完整服務表解析 =====');

  // 這裡需要實際的工作表來測試
  // 您可以手動運行這個函數來測試「服務2026」工作表

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('服務2026');

  if (!sheet) {
    Logger.log('❌ 找不到「服務2026」工作表');
    return;
  }

  const template = ImportService.TEMPLATES['service'];
  const result = ImportService._parseServiceSheet(sheet, template, false, {});

  if (result.success) {
    Logger.log('✅ 解析成功');
    Logger.log('活動數量: ' + result.events.length);
    Logger.log('排班數量: ' + result.assignments.length);

    // 顯示前5個活動
    Logger.log('\n前5個活動:');
    result.events.slice(0, 5).forEach((event, i) => {
      Logger.log((i + 1) + '. ' + event.name + ' - ' + event.date);
    });

    // 顯示前5個排班
    Logger.log('\n前5個排班:');
    result.assignments.slice(0, 5).forEach((assignment, i) => {
      Logger.log((i + 1) + '. ' + assignment.eventName + ' - ' + assignment.role +
                 (assignment.assignedName ? ' - ' + assignment.assignedName : '') +
                 (assignment.groupCodes ? ' - ' + assignment.groupCodes.join(',') : '') +
                 (assignment.rawValue ? ' - ' + assignment.rawValue : ''));
    });
  } else {
    Logger.log('❌ 解析失敗: ' + result.error);
  }

  Logger.log('\n===== 測試完成 =====');
}
