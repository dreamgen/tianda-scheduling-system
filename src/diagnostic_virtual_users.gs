/**
 * 診斷虛擬人員系統
 * 用於追蹤班別/區域虛擬人員的建立和指派過程
 */

function diagnosticVirtualUsers() {
  Logger.log('===== 診斷虛擬人員系統 =====\n');

  // 1. 檢查 USERS 表結構
  Logger.log('1. 檢查 USERS 表結構');
  const userSheet = getSheet(CONFIG.SHEETS.USERS);
  const userHeaders = userSheet.getRange(1, 1, 1, userSheet.getLastColumn()).getValues()[0];
  Logger.log('表頭: ' + JSON.stringify(userHeaders));

  const typeColIndex = userHeaders.indexOf('類型');
  if (typeColIndex === -1) {
    Logger.log('❌ 錯誤：找不到「類型」欄位！');
  } else {
    Logger.log('✅「類型」欄位在索引 ' + typeColIndex);
  }

  // 2. 測試建立虛擬人員
  Logger.log('\n2. 測試建立虛擬人員');

  const testUnits = [
    { name: '測試區域A', type: '區域' },
    { name: '測試班別A', type: '班別' }
  ];

  testUnits.forEach(unit => {
    Logger.log('\n測試建立：' + unit.name + '（' + unit.type + '）');
    const result = UserService.getOrCreateVirtualUser(unit.name, unit.type);

    if (result.success) {
      Logger.log('✅ 成功');
      Logger.log('  UserID: ' + result.data.userId);
      Logger.log('  姓名: ' + result.data.name);
      Logger.log('  類型: ' + result.data.type);
      Logger.log('  是否新建: ' + (result.created ? '是' : '否（已存在）'));
    } else {
      Logger.log('❌ 失敗: ' + result.error);
    }
  });

  // 3. 列出所有虛擬人員
  Logger.log('\n3. 列出所有虛擬人員');
  const allUsers = UserService.getAll();

  if (allUsers.success) {
    const virtualUsers = allUsers.data.filter(u => u.type === '區域' || u.type === '班別');
    Logger.log('找到 ' + virtualUsers.length + ' 個虛擬人員：');

    virtualUsers.forEach((user, index) => {
      Logger.log((index + 1) + '. ' + user.name + '（' + user.type + '）- ID: ' + user.userId);
    });

    if (virtualUsers.length === 0) {
      Logger.log('⚠️ 沒有找到任何虛擬人員');
    }
  } else {
    Logger.log('❌ 無法取得人員列表: ' + allUsers.error);
  }

  // 4. 測試 _parseAssignmentUnits 函數
  Logger.log('\n4. 測試 _parseAssignmentUnits 函數');

  const testValues = [
    '瑞芳',
    '新莊、基隆',
    '新民班',
    '明德班、至善班',
    'A',
    'A、B',
    'AB'
  ];

  testValues.forEach(value => {
    Logger.log('\n測試值: 「' + value + '」');
    const parseResult = ImportService._parseAssignmentUnits(value);
    Logger.log('  類型: ' + parseResult.type);
    Logger.log('  單位: ' + JSON.stringify(parseResult.units));
  });

  // 5. 檢查排班資料中的虛擬人員指派
  Logger.log('\n5. 檢查排班資料中的虛擬人員指派');
  const assignmentSheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
  const assignmentData = assignmentSheet.getDataRange().getValues();

  if (assignmentData.length <= 1) {
    Logger.log('⚠️ 沒有排班資料');
  } else {
    const assignmentHeaders = assignmentData[0];
    const userIdIndex = assignmentHeaders.indexOf('UserID');
    const roleIndex = assignmentHeaders.indexOf('角色');

    Logger.log('排班表頭: ' + JSON.stringify(assignmentHeaders));

    let virtualAssignments = 0;
    let emptyUserIdCount = 0;

    for (let i = 1; i < Math.min(assignmentData.length, 21); i++) {
      const row = assignmentData[i];
      const userId = row[userIdIndex];
      const role = row[roleIndex];

      if (!userId || userId === '') {
        emptyUserIdCount++;
        Logger.log((i) + '. UserID 為空 - 角色: ' + role);
      } else {
        // 檢查這個 UserID 是否為虛擬人員
        const userResult = UserService.getById(userId);
        if (userResult.success) {
          const user = userResult.data;
          if (user.type === '區域' || user.type === '班別') {
            virtualAssignments++;
            Logger.log((i) + '. 虛擬人員指派 - ' + user.name + '（' + user.type + '）- 角色: ' + role);
          }
        }
      }
    }

    Logger.log('\n統計（前20筆）:');
    Logger.log('  UserID 為空: ' + emptyUserIdCount);
    Logger.log('  虛擬人員指派: ' + virtualAssignments);
  }

  Logger.log('\n===== 診斷完成 =====');
}

/**
 * 測試完整的匯入流程（使用真實的服務2026工作表）
 */
function testVirtualUserImport() {
  Logger.log('===== 測試虛擬人員匯入流程 =====\n');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('服務2026');

  if (!sheet) {
    Logger.log('❌ 找不到「服務2026」工作表');
    return;
  }

  Logger.log('✅ 找到「服務2026」工作表');

  // 執行解析
  const template = ImportService.TEMPLATES['service'];
  const parseResult = ImportService._parseServiceSheet(sheet, template, false, {});

  if (!parseResult.success) {
    Logger.log('❌ 解析失敗: ' + parseResult.error);
    return;
  }

  Logger.log('✅ 解析成功');
  Logger.log('活動數量: ' + parseResult.events.length);
  Logger.log('排班數量: ' + parseResult.assignments.length);

  // 分析排班資料
  Logger.log('\n分析排班資料：');

  const serviceAssignments = parseResult.assignments.filter(a => a.groupCodes && a.groupCodes.length > 0);
  const unitAssignments = parseResult.assignments.filter(a => a.assignedUnit);

  Logger.log('服務組別指派: ' + serviceAssignments.length);
  Logger.log('單位指派（班別/區域）: ' + unitAssignments.length);

  if (unitAssignments.length > 0) {
    Logger.log('\n前5個單位指派：');
    unitAssignments.slice(0, 5).forEach((a, i) => {
      Logger.log((i + 1) + '. ' + a.eventName + ' - ' + a.role + ' - ' + a.assignedUnit + '（' + a.unitType + '）');
    });

    // 統計單位類型
    const areaUnits = unitAssignments.filter(a => a.unitType === 'area');
    const classUnits = unitAssignments.filter(a => a.unitType === 'class');
    const unknownUnits = unitAssignments.filter(a => a.unitType === 'unknown');

    Logger.log('\n單位類型統計：');
    Logger.log('  區域: ' + areaUnits.length);
    Logger.log('  班別: ' + classUnits.length);
    Logger.log('  未知: ' + unknownUnits.length);

    // 列出所有不重複的單位名稱
    const uniqueUnits = {};
    unitAssignments.forEach(a => {
      const key = a.assignedUnit + '|' + a.unitType;
      if (!uniqueUnits[key]) {
        uniqueUnits[key] = { name: a.assignedUnit, type: a.unitType, count: 0 };
      }
      uniqueUnits[key].count++;
    });

    Logger.log('\n不重複的單位清單：');
    Object.values(uniqueUnits).forEach((unit, i) => {
      Logger.log((i + 1) + '. ' + unit.name + '（' + unit.type + '）- 出現 ' + unit.count + ' 次');
    });
  } else {
    Logger.log('⚠️ 沒有找到任何單位指派！');
  }

  Logger.log('\n===== 測試完成 =====');
}

/**
 * 模擬虛擬人員建立流程
 */
function simulateVirtualUserCreation() {
  Logger.log('===== 模擬虛擬人員建立流程 =====\n');

  // 模擬從服務表解析出來的排班資料
  const mockAssignment = {
    date: '2026-01-15',
    eventName: '測試活動',
    role: '洗碗',
    assignedUnit: '瑞芳',
    unitType: 'area'
  };

  Logger.log('1. 模擬排班資料：');
  Logger.log('   活動: ' + mockAssignment.eventName);
  Logger.log('   角色: ' + mockAssignment.role);
  Logger.log('   指派單位: ' + mockAssignment.assignedUnit);
  Logger.log('   單位類型: ' + mockAssignment.unitType);

  // 步驟1：建立虛擬人員
  Logger.log('\n2. 建立或取得虛擬人員');
  const unitType = mockAssignment.unitType === 'class' ? '班別' : '區域';
  Logger.log('   轉換為人員類型: ' + unitType);

  const virtualUserResult = UserService.getOrCreateVirtualUser(mockAssignment.assignedUnit, unitType);

  if (virtualUserResult.success) {
    Logger.log('✅ 虛擬人員建立成功');
    Logger.log('   UserID: ' + virtualUserResult.data.userId);
    Logger.log('   姓名: ' + virtualUserResult.data.name);
    Logger.log('   類型: ' + virtualUserResult.data.type);
    Logger.log('   是否新建: ' + (virtualUserResult.created ? '是' : '否'));

    // 步驟2：建立測試活動
    Logger.log('\n3. 建立測試活動');
    const eventResult = EventService.create({
      name: mockAssignment.eventName,
      date: mockAssignment.date,
      type: '服務',
      priority: 3
    });

    if (eventResult.success) {
      Logger.log('✅ 活動建立成功');
      Logger.log('   EventID: ' + eventResult.data.eventId);

      // 步驟3：建立排班
      Logger.log('\n4. 建立排班');
      const assignmentResult = AssignmentService.create({
        eventId: eventResult.data.eventId,
        userId: virtualUserResult.data.userId,
        role: mockAssignment.role,
        status: '待確認',
        lockedBy: 'TEST'
      });

      if (assignmentResult.success) {
        Logger.log('✅ 排班建立成功');
        Logger.log('   AssignmentID: ' + assignmentResult.data.assignmentId);

        // 步驟4：查詢排班並顯示人員名稱
        Logger.log('\n5. 查詢排班資料');
        const getAssignmentResult = AssignmentService.getByEvent(eventResult.data.eventId);

        if (getAssignmentResult.success && getAssignmentResult.data.length > 0) {
          const assignment = getAssignmentResult.data[0];
          Logger.log('✅ 查詢成功');
          Logger.log('   UserID: ' + assignment.userId);
          Logger.log('   角色: ' + assignment.role);

          // 查詢人員名稱
          const userResult = UserService.getById(assignment.userId);
          if (userResult.success) {
            Logger.log('   人員姓名: ' + userResult.data.name);
            Logger.log('   人員類型: ' + userResult.data.type);
            Logger.log('\n✅ 完整流程測試成功！虛擬人員可以正常顯示姓名');
          } else {
            Logger.log('❌ 無法查詢到人員: ' + userResult.error);
          }
        } else {
          Logger.log('❌ 無法查詢到排班');
        }

        // 清理測試資料
        Logger.log('\n6. 清理測試資料');
        EventService.delete(eventResult.data.eventId);
        Logger.log('✅ 測試活動已刪除');
      } else {
        Logger.log('❌ 排班建立失敗: ' + assignmentResult.error);
      }
    } else {
      Logger.log('❌ 活動建立失敗: ' + eventResult.error);
    }
  } else {
    Logger.log('❌ 虛擬人員建立失敗: ' + virtualUserResult.error);
  }

  Logger.log('\n===== 模擬完成 =====');
}

/**
 * 檢查排班資料中的服務組別指派
 */
function checkServiceGroupAssignments() {
  Logger.log('===== 檢查服務組別排班 =====\n');

  const assignmentSheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
  const assignmentData = assignmentSheet.getDataRange().getValues();

  if (assignmentData.length <= 1) {
    Logger.log('⚠️ 排班表為空');
    return;
  }

  const headers = assignmentData[0];
  Logger.log('排班表欄位: ' + JSON.stringify(headers));

  const userIdIndex = headers.indexOf('UserID');
  const roleIndex = headers.indexOf('角色');
  const eventIdIndex = headers.indexOf('EventID');

  // 統計
  let serviceGroupAssignments = 0;
  let areaAssignments = 0;
  let classAssignments = 0;
  let regularAssignments = 0;

  Logger.log('\n前20筆排班資料：');
  for (let i = 1; i < Math.min(21, assignmentData.length); i++) {
    const row = assignmentData[i];
    const userId = row[userIdIndex];
    const role = row[roleIndex];
    const eventId = row[eventIdIndex];

    if (!userId) {
      Logger.log((i) + '. [空UserID] 角色: ' + role);
      continue;
    }

    // 查詢人員資料
    const userResult = UserService.getById(userId);
    if (userResult.success) {
      const user = userResult.data;
      const type = user.type || '未知';

      let displayInfo = (i) + '. ' + user.name + '（' + type + '）- 角色: ' + role;

      if (type === '班別' && user.name.startsWith('SERVICE_')) {
        serviceGroupAssignments++;
        displayInfo += ' [服務組別]';
      } else if (type === '區域') {
        areaAssignments++;
        displayInfo += ' [區域]';
      } else if (type === '班別') {
        classAssignments++;
        displayInfo += ' [班別]';
      } else {
        regularAssignments++;
      }

      Logger.log(displayInfo);
    } else {
      Logger.log((i) + '. [查無此人] UserID: ' + userId + ' - 角色: ' + role);
    }
  }

  Logger.log('\n統計（全部 ' + (assignmentData.length - 1) + ' 筆）：');
  Logger.log('服務組別排班: ' + serviceGroupAssignments);
  Logger.log('區域排班: ' + areaAssignments);
  Logger.log('班別排班: ' + classAssignments);
  Logger.log('一般人員排班: ' + regularAssignments);

  // 檢查服務組別虛擬人員是否存在
  Logger.log('\n檢查服務組別虛擬人員：');
  const allUsers = UserService.getAll();
  if (allUsers.success) {
    const serviceGroupUsers = allUsers.data.filter(u =>
      u.name && u.name.startsWith('SERVICE_')
    );

    if (serviceGroupUsers.length > 0) {
      Logger.log('找到 ' + serviceGroupUsers.length + ' 個服務組別虛擬人員：');
      serviceGroupUsers.forEach((u, i) => {
        Logger.log((i + 1) + '. ' + u.name + '（' + u.type + '）- ID: ' + u.userId);
      });
    } else {
      Logger.log('⚠️ 沒有找到任何 SERVICE_* 虛擬人員');
    }
  }

  Logger.log('\n===== 檢查完成 =====');
}

/**
 * 測試服務組別的群組成員查詢
 */
function testServiceGroupMembers() {
  Logger.log('===== 測試服務組別成員查詢 =====\n');

  // 清除快取以確保讀取最新資料
  ImportService.clearGroupCache();
  Logger.log('✅ 已清除群組快取\n');

  const testGroupCodes = ['SERVICE_A', 'SERVICE_B', 'SERVICE_C'];

  testGroupCodes.forEach(groupCode => {
    Logger.log('\n測試: ' + groupCode);
    const memberIds = ImportService.getGroupMemberIds(groupCode);
    Logger.log('  成員數量: ' + memberIds.length);

    if (memberIds.length > 0) {
      Logger.log('  前5個成員:');
      memberIds.slice(0, 5).forEach((userId, i) => {
        const userResult = UserService.getById(userId);
        if (userResult.success) {
          Logger.log('    ' + (i + 1) + '. ' + userResult.data.name + ' (' + userId + ')');
        } else {
          Logger.log('    ' + (i + 1) + '. [查無此人] (' + userId + ')');
        }
      });
    } else {
      Logger.log('  ⚠️ 沒有成員');
    }
  });

  Logger.log('\n===== 測試完成 =====');
}

/**
 * 檢查分組資料表的原始資料
 */
function inspectGroupData() {
  Logger.log('===== 檢查分組資料表 =====\n');

  const sheet = getSheet(CONFIG.SHEETS.GROUPS);
  const data = sheet.getDataRange().getValues();

  if (data.length <= 1) {
    Logger.log('⚠️ 分組資料表為空');
    return;
  }

  const headers = data[0];
  Logger.log('表頭: ' + JSON.stringify(headers));

  const groupIdIdx = headers.indexOf('GroupID');
  const nameIdx = headers.indexOf('組別名稱');
  const membersIdx = headers.indexOf('成員IDs');

  Logger.log('\n欄位索引:');
  Logger.log('  GroupID: ' + groupIdIdx);
  Logger.log('  組別名稱: ' + nameIdx);
  Logger.log('  成員IDs: ' + membersIdx);

  Logger.log('\n前3筆分組資料（SERVICE_A/B/C）:');

  for (let i = 1; i <= Math.min(3, data.length - 1); i++) {
    const row = data[i];
    const groupId = row[groupIdIdx];
    const name = row[nameIdx];
    const membersRaw = row[membersIdx];

    Logger.log('\n' + i + '. ' + groupId + ' - ' + name);
    Logger.log('   成員IDs（原始）: ' + membersRaw);
    Logger.log('   資料類型: ' + typeof membersRaw);
    Logger.log('   字串長度: ' + (membersRaw ? String(membersRaw).length : 0));

    // 嘗試解析
    try {
      const memberIds = JSON.parse(membersRaw || '[]');
      Logger.log('   ✅ JSON 解析成功');
      Logger.log('   成員數量: ' + memberIds.length);
      if (memberIds.length > 0) {
        Logger.log('   第一個成員ID: ' + memberIds[0]);
        Logger.log('   第一個ID長度: ' + memberIds[0].length);
      }
    } catch (e) {
      Logger.log('   ❌ JSON 解析失敗: ' + e.message);

      // 檢查是否有特殊字元
      if (membersRaw) {
        const str = String(membersRaw);
        Logger.log('   前50個字元: ' + str.substring(0, 50));
        Logger.log('   後50個字元: ' + str.substring(str.length - 50));
      }
    }
  }

  Logger.log('\n===== 檢查完成 =====');
}
