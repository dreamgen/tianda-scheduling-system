/**
 * 資料遷移：為 USERS 表添加「類型」欄位
 *
 * 執行此函數可以：
 * 1. 在「類型」欄位不存在時添加到 USERS 表
 * 2. 為所有現有人員設定類型為「一般人員」
 * 3. 驗證遷移結果
 */

function migrateAddTypeColumn() {
  Logger.log('===== 開始遷移：添加「類型」欄位 =====\n');

  const sheet = getSheet(CONFIG.SHEETS.USERS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  Logger.log('1. 檢查現有表頭');
  Logger.log('現有欄位: ' + JSON.stringify(headers));

  // 檢查是否已有「類型」欄位
  const typeColIndex = headers.indexOf('類型');

  if (typeColIndex !== -1) {
    Logger.log('✅ 「類型」欄位已存在於索引 ' + typeColIndex);
    Logger.log('無需遷移');
    return { success: true, message: '欄位已存在，無需遷移' };
  }

  Logger.log('⚠️ 「類型」欄位不存在，開始遷移...\n');

  // 2. 在「姓名」欄位後插入「類型」欄位
  Logger.log('2. 插入「類型」欄位');

  const nameColIndex = headers.indexOf('姓名');
  if (nameColIndex === -1) {
    Logger.log('❌ 錯誤：找不到「姓名」欄位');
    return { success: false, error: '找不到「姓名」欄位' };
  }

  const insertPosition = nameColIndex + 2; // 在「姓名」後面插入（+2 因為欄位索引從1開始）
  Logger.log('在第 ' + insertPosition + ' 欄插入「類型」欄位');

  sheet.insertColumnAfter(nameColIndex + 1);

  // 3. 設定表頭
  Logger.log('\n3. 設定表頭');
  sheet.getRange(1, insertPosition).setValue('類型');
  Logger.log('✅ 已設定表頭「類型」');

  // 4. 為所有現有人員設定類型為「一般人員」
  Logger.log('\n4. 更新現有資料');
  const lastRow = sheet.getLastRow();

  if (lastRow > 1) {
    const rowCount = lastRow - 1;
    Logger.log('找到 ' + rowCount + ' 筆人員資料');

    // 建立預設值陣列
    const defaultValues = [];
    for (let i = 0; i < rowCount; i++) {
      defaultValues.push(['一般人員']);
    }

    // 批次更新
    sheet.getRange(2, insertPosition, rowCount, 1).setValues(defaultValues);
    Logger.log('✅ 已將所有現有人員設定為「一般人員」');
  } else {
    Logger.log('⚠️ 沒有現有人員資料');
  }

  // 5. 驗證結果
  Logger.log('\n5. 驗證遷移結果');
  const newHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  Logger.log('新表頭: ' + JSON.stringify(newHeaders));

  const newTypeColIndex = newHeaders.indexOf('類型');
  if (newTypeColIndex === -1) {
    Logger.log('❌ 驗證失敗：「類型」欄位未成功添加');
    return { success: false, error: '欄位添加失敗' };
  }

  Logger.log('✅ 驗證成功：「類型」欄位在索引 ' + newTypeColIndex);

  // 檢查第一筆資料
  if (lastRow > 1) {
    const firstDataRow = sheet.getRange(2, 1, 1, sheet.getLastColumn()).getValues()[0];
    Logger.log('第一筆資料範例:');
    Logger.log('  姓名: ' + firstDataRow[nameColIndex]);
    Logger.log('  類型: ' + firstDataRow[newTypeColIndex]);
  }

  Logger.log('\n===== 遷移完成 =====');
  Logger.log('✅ 成功添加「類型」欄位並設定預設值');

  return { success: true, message: '遷移成功' };
}

/**
 * 驗證遷移結果
 */
function verifyTypeMigration() {
  Logger.log('===== 驗證「類型」欄位遷移 =====\n');

  const sheet = getSheet(CONFIG.SHEETS.USERS);
  const data = sheet.getDataRange().getValues();

  if (data.length === 0) {
    Logger.log('❌ USERS 表為空');
    return;
  }

  const headers = data[0];
  const typeColIndex = headers.indexOf('類型');

  Logger.log('1. 表頭檢查');
  Logger.log('完整表頭: ' + JSON.stringify(headers));

  if (typeColIndex === -1) {
    Logger.log('❌ 「類型」欄位不存在');
    return;
  }

  Logger.log('✅ 「類型」欄位存在於索引 ' + typeColIndex);

  // 2. 統計類型分布
  Logger.log('\n2. 類型分布統計');
  const typeCount = {
    '一般人員': 0,
    '區域': 0,
    '班別': 0,
    '空值': 0,
    '其他': 0
  };

  for (let i = 1; i < data.length; i++) {
    const type = data[i][typeColIndex];
    if (!type || type === '') {
      typeCount['空值']++;
    } else if (typeCount.hasOwnProperty(type)) {
      typeCount[type]++;
    } else {
      typeCount['其他']++;
    }
  }

  Logger.log('總人數: ' + (data.length - 1));
  Logger.log('一般人員: ' + typeCount['一般人員']);
  Logger.log('區域: ' + typeCount['區域']);
  Logger.log('班別: ' + typeCount['班別']);
  Logger.log('空值: ' + typeCount['空值']);
  Logger.log('其他: ' + typeCount['其他']);

  // 3. 顯示虛擬人員清單
  Logger.log('\n3. 虛擬人員清單');
  const virtualUsers = [];
  const nameIndex = headers.indexOf('姓名');

  for (let i = 1; i < data.length; i++) {
    const type = data[i][typeColIndex];
    if (type === '區域' || type === '班別') {
      virtualUsers.push({
        name: data[i][nameIndex],
        type: type
      });
    }
  }

  if (virtualUsers.length > 0) {
    Logger.log('找到 ' + virtualUsers.length + ' 個虛擬人員：');
    virtualUsers.forEach((u, i) => {
      Logger.log((i + 1) + '. ' + u.name + '（' + u.type + '）');
    });
  } else {
    Logger.log('⚠️ 沒有虛擬人員');
  }

  Logger.log('\n===== 驗證完成 =====');
}
