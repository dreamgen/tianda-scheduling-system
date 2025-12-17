/**
 * 資料遷移：為 ASSIGNMENTS 表添加「工作類型」、「負責區域」欄位，並將「角色」改為 JSON 格式
 *
 * 新增欄位：
 * - 工作類型 (workType): 廚務/輪值/服務/禮節/交通
 * - 負責區域 (assignedRegion): 該工作的主責區域
 * - 角色欄位改為 JSON 陣列格式，支援多角色
 *
 * 執行此函數可以：
 * 1. 在欄位不存在時添加到 ASSIGNMENTS 表
 * 2. 將現有的「角色」欄位值轉換為 JSON 陣列格式
 * 3. 驗證遷移結果
 */

function migrateAssignmentsColumns() {
  Logger.log('===== 開始遷移：ASSIGNMENTS 表欄位更新 =====\n');

  const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  Logger.log('1. 檢查現有表頭');
  Logger.log('現有欄位: ' + JSON.stringify(headers));

  // 找出現有欄位位置
  const roleColIndex = headers.indexOf('角色');
  const workTypeColIndex = headers.indexOf('工作類型');
  const assignedRegionColIndex = headers.indexOf('負責區域');

  let needMigration = false;
  let newWorkTypeCol = -1;
  let newRegionCol = -1;

  // 2. 添加「工作類型」欄位（在「角色」前面）
  if (workTypeColIndex === -1) {
    Logger.log('\n2. 添加「工作類型」欄位');

    if (roleColIndex === -1) {
      Logger.log('❌ 錯誤：找不到「角色」欄位');
      return { success: false, error: '找不到「角色」欄位' };
    }

    // 在「角色」前插入欄位
    sheet.insertColumnBefore(roleColIndex + 1);
    sheet.getRange(1, roleColIndex + 1).setValue('工作類型');
    newWorkTypeCol = roleColIndex + 1;
    Logger.log('✅ 已在第 ' + newWorkTypeCol + ' 欄添加「工作類型」');
    needMigration = true;
  } else {
    Logger.log('✅ 「工作類型」欄位已存在');
    newWorkTypeCol = workTypeColIndex + 1;
  }

  // 重新讀取表頭（因為可能已插入欄位）
  const updatedHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const updatedRoleColIndex = updatedHeaders.indexOf('角色');

  // 3. 添加「負責區域」欄位（在「角色」後面）
  const currentRegionIndex = updatedHeaders.indexOf('負責區域');
  if (currentRegionIndex === -1) {
    Logger.log('\n3. 添加「負責區域」欄位');

    // 在「角色」後插入欄位
    sheet.insertColumnAfter(updatedRoleColIndex + 1);
    sheet.getRange(1, updatedRoleColIndex + 2).setValue('負責區域');
    newRegionCol = updatedRoleColIndex + 2;
    Logger.log('✅ 已在第 ' + newRegionCol + ' 欄添加「負責區域」');
    needMigration = true;
  } else {
    Logger.log('✅ 「負責區域」欄位已存在');
  }

  // 4. 轉換現有「角色」欄位為 JSON 格式
  Logger.log('\n4. 檢查並轉換「角色」欄位格式');

  // 重新讀取表頭
  const finalHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const finalRoleColIndex = finalHeaders.indexOf('角色');

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const roleData = sheet.getRange(2, finalRoleColIndex + 1, lastRow - 1, 1).getValues();
    const convertedData = [];
    let convertCount = 0;

    for (let i = 0; i < roleData.length; i++) {
      const roleValue = roleData[i][0];
      let newValue = roleValue;

      if (roleValue && typeof roleValue === 'string') {
        // 檢查是否已經是 JSON 格式
        if (!roleValue.startsWith('[')) {
          // 轉換為 JSON 陣列
          newValue = JSON.stringify([roleValue]);
          convertCount++;
        }
      } else if (!roleValue) {
        newValue = '[]';
        convertCount++;
      }

      convertedData.push([newValue]);
    }

    if (convertCount > 0) {
      sheet.getRange(2, finalRoleColIndex + 1, lastRow - 1, 1).setValues(convertedData);
      Logger.log('✅ 已轉換 ' + convertCount + ' 筆「角色」欄位為 JSON 格式');
      needMigration = true;
    } else {
      Logger.log('✅ 所有「角色」欄位已是 JSON 格式');
    }
  }

  // 5. 設定預設值
  if (needMigration && lastRow > 1) {
    Logger.log('\n5. 設定預設值');

    const workTypeCol = finalHeaders.indexOf('工作類型');
    const regionCol = finalHeaders.indexOf('負責區域');

    // 為空的工作類型設定預設值
    if (workTypeCol >= 0) {
      const workTypeData = sheet.getRange(2, workTypeCol + 1, lastRow - 1, 1).getValues();
      const defaultWorkType = [];
      for (let i = 0; i < workTypeData.length; i++) {
        defaultWorkType.push([workTypeData[i][0] || '未分類']);
      }
      sheet.getRange(2, workTypeCol + 1, lastRow - 1, 1).setValues(defaultWorkType);
      Logger.log('✅ 已設定工作類型預設值');
    }

    // 負責區域保持空白（無預設值）
    Logger.log('✅ 負責區域欄位保持空白');
  }

  // 6. 驗證結果
  Logger.log('\n6. 驗證遷移結果');
  const verifyHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  Logger.log('最終表頭: ' + JSON.stringify(verifyHeaders));

  const hasWorkType = verifyHeaders.indexOf('工作類型') !== -1;
  const hasRegion = verifyHeaders.indexOf('負責區域') !== -1;
  const hasRole = verifyHeaders.indexOf('角色') !== -1;

  Logger.log('工作類型欄位: ' + (hasWorkType ? '✅' : '❌'));
  Logger.log('負責區域欄位: ' + (hasRegion ? '✅' : '❌'));
  Logger.log('角色欄位: ' + (hasRole ? '✅' : '❌'));

  if (!hasWorkType || !hasRegion || !hasRole) {
    Logger.log('❌ 驗證失敗：部分欄位未成功添加');
    return { success: false, error: '欄位添加失敗' };
  }

  Logger.log('\n===== 遷移完成 =====');
  Logger.log('✅ 成功更新 ASSIGNMENTS 表欄位結構');

  return { success: true, message: '遷移成功' };
}

/**
 * 驗證 ASSIGNMENTS 表遷移結果
 */
function verifyAssignmentsMigration() {
  Logger.log('===== 驗證 ASSIGNMENTS 表遷移 =====\n');

  const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
  const data = sheet.getDataRange().getValues();

  if (data.length === 0) {
    Logger.log('❌ ASSIGNMENTS 表為空');
    return;
  }

  const headers = data[0];
  Logger.log('1. 表頭檢查');
  Logger.log('完整表頭: ' + JSON.stringify(headers));

  const workTypeCol = headers.indexOf('工作類型');
  const roleCol = headers.indexOf('角色');
  const regionCol = headers.indexOf('負責區域');

  Logger.log('\n2. 欄位存在性');
  Logger.log('工作類型: ' + (workTypeCol !== -1 ? '✅ 索引 ' + workTypeCol : '❌ 不存在'));
  Logger.log('角色: ' + (roleCol !== -1 ? '✅ 索引 ' + roleCol : '❌ 不存在'));
  Logger.log('負責區域: ' + (regionCol !== -1 ? '✅ 索引 ' + regionCol : '❌ 不存在'));

  // 3. 統計工作類型分布
  if (workTypeCol !== -1) {
    Logger.log('\n3. 工作類型分布');
    const typeCount = {};
    for (let i = 1; i < data.length; i++) {
      const type = data[i][workTypeCol] || '空值';
      typeCount[type] = (typeCount[type] || 0) + 1;
    }
    Object.keys(typeCount).forEach(type => {
      Logger.log('  ' + type + ': ' + typeCount[type]);
    });
  }

  // 4. 檢查角色欄位格式
  if (roleCol !== -1) {
    Logger.log('\n4. 角色欄位格式檢查');
    let jsonCount = 0;
    let nonJsonCount = 0;
    let emptyCount = 0;

    for (let i = 1; i < data.length; i++) {
      const role = data[i][roleCol];
      if (!role || role === '') {
        emptyCount++;
      } else if (String(role).startsWith('[')) {
        jsonCount++;
      } else {
        nonJsonCount++;
      }
    }

    Logger.log('JSON 格式: ' + jsonCount);
    Logger.log('非 JSON 格式: ' + nonJsonCount);
    Logger.log('空值: ' + emptyCount);
  }

  // 5. 顯示範例資料
  Logger.log('\n5. 範例資料（前5筆）');
  for (let i = 1; i < Math.min(6, data.length); i++) {
    Logger.log('第 ' + i + ' 筆:');
    Logger.log('  工作類型: ' + (workTypeCol !== -1 ? data[i][workTypeCol] : 'N/A'));
    Logger.log('  角色: ' + (roleCol !== -1 ? data[i][roleCol] : 'N/A'));
    Logger.log('  負責區域: ' + (regionCol !== -1 ? data[i][regionCol] : 'N/A'));
  }

  Logger.log('\n===== 驗證完成 =====');
}

/**
 * 回滾遷移（移除新增的欄位）
 * 注意：此操作會刪除「工作類型」和「負責區域」欄位的所有資料
 */
function rollbackAssignmentsMigration() {
  Logger.log('===== 回滾 ASSIGNMENTS 表遷移 =====\n');
  Logger.log('⚠️ 警告：此操作將刪除「工作類型」和「負責區域」欄位及其資料\n');

  const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  // 先刪除「負責區域」（從後往前刪以保持索引正確）
  const regionCol = headers.indexOf('負責區域');
  if (regionCol !== -1) {
    sheet.deleteColumn(regionCol + 1);
    Logger.log('✅ 已刪除「負責區域」欄位');
  }

  // 重新讀取表頭
  const updatedHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

  // 刪除「工作類型」
  const workTypeCol = updatedHeaders.indexOf('工作類型');
  if (workTypeCol !== -1) {
    sheet.deleteColumn(workTypeCol + 1);
    Logger.log('✅ 已刪除「工作類型」欄位');
  }

  Logger.log('\n===== 回滾完成 =====');
  return { success: true, message: '回滾成功' };
}
