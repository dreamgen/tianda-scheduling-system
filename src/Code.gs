/**
 * 天達堂排班管理系統 - 主程式入口
 * 版本: 3.1
 *
 * Google Spreadsheet ID: 1YzrtJrMsPFQbo6yzacEw8FZCTWjyY9eP50MZMQKRRos
 */

// ============================================
// 全域設定
// ============================================
const CONFIG = {
  SPREADSHEET_ID: '1YzrtJrMsPFQbo6yzacEw8FZCTWjyY9eP50MZMQKRRos',
  SHEETS: {
    USERS: '人員資料',
    EVENTS: '行事曆',
    SHIFT_CONFIG: '班別設定',
    ASSIGNMENTS: '排班資料',
    GROUPS: '分組資料',
    SWAP_REQUESTS: '換班申請',
    SETTINGS: '系統設定'
  },
  // 班程資歷等級（由低到高）
  CLASS_LEVELS: ['新民班', '至善班', '講師培訓', '講師', '點傳師'],
  // 排班優先序
  PRIORITY: {
    KITCHEN: 1,
    DUTY: 2,
    SERVICE: 3,
    RITUAL: 4,
    MISC: 5
  }
};

// ============================================
// Google Sheets 選單
// ============================================

/**
 * 當試算表開啟時自動建立選單
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('🗓️ 天達排班系統')
    .addItem('📱 開啟排班系統', 'openWebApp')
    .addItem('🔗 複製系統網址', 'copyWebAppUrl')
    .addSeparator()
    .addItem('⚙️ 設定網址', 'setWebAppUrl')
    .addItem('ℹ️ 關於系統', 'showAboutDialog')
    .addToUi();
}

/**
 * 取得 Web App 網址
 */
function getWebAppUrl() {
  const props = PropertiesService.getScriptProperties();
  let url = props.getProperty('WEB_APP_URL');
  
  // 如果沒有設定，嘗試自動取得
  if (!url) {
    try {
      url = ScriptApp.getService().getUrl();
    } catch (e) {
      url = null;
    }
  }
  
  return url;
}

/**
 * 設定 Web App 網址
 */
function setWebAppUrl() {
  const ui = SpreadsheetApp.getUi();
  const currentUrl = getWebAppUrl() || '';
  
  const response = ui.prompt(
    '設定網址',
    '請輸入已部署的 Web App 網址：\n（在 Apps Script 編輯器 → 部署 → 管理部署 中可找到）',
    ui.ButtonSet.OK_CANCEL
  );
  
  if (response.getSelectedButton() === ui.Button.OK) {
    const newUrl = response.getResponseText().trim();
    if (newUrl) {
      PropertiesService.getScriptProperties().setProperty('WEB_APP_URL', newUrl);
      ui.alert('設定完成', '網址已儲存：\n' + newUrl, ui.ButtonSet.OK);
    }
  }
}

/**
 * 開啟 Web App 網頁
 */
function openWebApp() {
  const url = getWebAppUrl();
  
  if (!url) {
    SpreadsheetApp.getUi().alert(
      '尚未設定網址',
      '請先使用「設定網址」功能設定已部署的 Web App 網址。',
      SpreadsheetApp.getUi().ButtonSet.OK
    );
    return;
  }
  
  const html = HtmlService.createHtmlOutput(
    '<script>window.open("' + url + '", "_blank");google.script.host.close();</script>'
  )
    .setWidth(100)
    .setHeight(50);
  SpreadsheetApp.getUi().showModalDialog(html, '正在開啟...');
}

/**
 * 顯示 Web App 網址供複製
 */
function copyWebAppUrl() {
  const url = getWebAppUrl();
  
  if (!url) {
    SpreadsheetApp.getUi().alert(
      '尚未設定網址',
      '請先使用「設定網址」功能設定已部署的 Web App 網址。',
      SpreadsheetApp.getUi().ButtonSet.OK
    );
    return;
  }
  
  const html = HtmlService.createHtmlOutput(`
    <style>
      body { font-family: Arial, sans-serif; padding: 16px; }
      .url-input { width: 100%; padding: 10px; font-size: 14px; border: 1px solid #ccc; border-radius: 4px; margin-bottom: 12px; }
      .btn { padding: 10px 20px; background: #4285f4; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; }
      .btn:hover { background: #3367d6; }
      .note { font-size: 12px; color: #666; margin-top: 12px; }
    </style>
    <p>請複製以下網址分享給其他人：</p>
    <input type="text" class="url-input" id="urlInput" value="${url}" readonly onclick="this.select();">
    <button class="btn" onclick="copyToClipboard()">📋 複製網址</button>
    <p class="note">點擊輸入框可全選網址，再按 Ctrl+C 複製</p>
    <script>
      function copyToClipboard() {
        var input = document.getElementById('urlInput');
        input.select();
        document.execCommand('copy');
        alert('網址已複製到剪貼簿！');
      }
    </script>
  `)
    .setWidth(450)
    .setHeight(200);
  SpreadsheetApp.getUi().showModalDialog(html, '排班系統網址');
}

/**
 * 顯示關於對話框
 */
function showAboutDialog() {
  const html = HtmlService.createHtmlOutput(`
    <style>
      body { font-family: Arial, sans-serif; padding: 20px; text-align: center; }
      h2 { color: #1a73e8; margin-bottom: 16px; }
      p { color: #666; line-height: 1.6; }
      .version { font-size: 14px; color: #999; margin-top: 16px; }
    </style>
    <h2>🗓️ 天達堂排班管理系統</h2>
    <p>提供行事曆管理、人員排班、分組管理等功能。</p>
    <p>支援從 Excel 匯入輪值表、廚務表、服務表等資料。</p>
    <p class="version">版本 3.1</p>
  `)
    .setWidth(350)
    .setHeight(200);
  SpreadsheetApp.getUi().showModalDialog(html, '關於排班系統');
}

// ============================================
// Web App 入口點
// ============================================

/**
 * 處理 GET 請求 - 返回網頁
 */
function doGet(e) {
  const page = e.parameter.page || 'index';
  const template = HtmlService.createTemplateFromFile(page);

  return template.evaluate()
    .setTitle('天達堂排班管理系統')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * 處理 POST 請求 - API 呼叫
 */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    let result;

    switch(action) {
      // 人員管理
      case 'getUsers':
        result = UserService.getAll();
        break;
      case 'getUser':
        result = UserService.getById(data.userId);
        break;
      case 'createUser':
        result = UserService.create(data.user);
        break;
      case 'updateUser':
        result = UserService.update(data.userId, data.user);
        break;
      case 'deleteUser':
        result = UserService.delete(data.userId);
        break;

      // 行事曆管理
      case 'getEvents':
        result = EventService.getAll();
        break;
      case 'getEventsByMonth':
        result = EventService.getByMonth(data.year, data.month);
        break;
      case 'createEvent':
        result = EventService.create(data.event);
        break;
      case 'updateEvent':
        result = EventService.update(data.eventId, data.event);
        break;
      case 'deleteEvent':
        result = EventService.delete(data.eventId);
        break;

      // 班別設定
      case 'getShiftConfigs':
        result = ShiftConfigService.getAll();
        break;
      case 'createShiftConfig':
        result = ShiftConfigService.create(data.config);
        break;
      case 'updateShiftConfig':
        result = ShiftConfigService.update(data.configId, data.config);
        break;

      // 排班作業
      case 'runScheduling':
        result = SchedulingEngine.run(data.year, data.month);
        break;
      case 'getAssignments':
        result = AssignmentService.getAll();
        break;
      case 'getAssignmentsByEvent':
        result = AssignmentService.getByEvent(data.eventId);
        break;
      case 'updateAssignment':
        result = AssignmentService.update(data.assignmentId, data.assignment);
        break;
      case 'confirmAttendance':
        result = AssignmentService.confirmAttendance(data.assignmentId);
        break;

      // 換班管理
      case 'getSwapCandidates':
        result = SwapService.getCandidates(data.assignmentId);
        break;
      case 'requestSwap':
        result = SwapService.request(data.assignmentId, data.targetUserId, data.reason);
        break;
      case 'approveSwap':
        result = SwapService.approve(data.swapId);
        break;
      case 'rejectSwap':
        result = SwapService.reject(data.swapId, data.reason);
        break;

      // 儀表板
      case 'getDashboardData':
        result = DashboardService.getData(data.year, data.month);
        break;

      // 農曆轉換
      case 'convertLunar':
        result = LunarCalendar.toSolar(data.lunarYear, data.lunarMonth, data.lunarDay, data.isLeap);
        break;

      default:
        result = { success: false, error: '未知的操作: ' + action };
    }

    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * 包含 HTML 檔案
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * 取得試算表
 */
function getSpreadsheet() {
  return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
}

/**
 * 取得特定工作表
 */
function getSheet(sheetName) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    initializeSheet(sheet, sheetName);
  }

  return sheet;
}

/**
 * 初始化工作表欄位
 */
function initializeSheet(sheet, sheetName) {
  const headers = {
    [CONFIG.SHEETS.USERS]: [
      'UserID', '姓名', '類型', '性別', '班程資歷', '電話', 'LineID',
      '區域', '技能', '家庭ID', '狀態', '建立時間', '更新時間'
    ],
    [CONFIG.SHEETS.EVENTS]: [
      'EventID', '活動名稱', '國曆日期', '結束日期', '農曆日期',
      '活動類型', '優先級', '班別設定ID', '備註', '建立時間'
    ],
    [CONFIG.SHEETS.SHIFT_CONFIG]: [
      'ShiftConfigID', '班別代碼', '班別名稱', '連續天數',
      '最低人數', '性別需求', '資歷要求', '說明'
    ],
    [CONFIG.SHEETS.ASSIGNMENTS]: [
      'AssignmentID', 'EventID', 'UserID', '角色', '狀態',
      '鎖定來源', '確認時間', '建立時間', '更新時間'
    ],
    [CONFIG.SHEETS.GROUPS]: [
      'GroupID', '組別名稱', '區域', '負責人ID', '成員IDs', '成員角色', '說明'
    ],
    [CONFIG.SHEETS.SWAP_REQUESTS]: [
      'SwapID', 'AssignmentID', '申請人ID', '替換人ID',
      '申請原因', '狀態', '審核人ID', '審核時間', '審核備註', '申請時間'
    ]
  };

  if (headers[sheetName]) {
    sheet.getRange(1, 1, 1, headers[sheetName].length).setValues([headers[sheetName]]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers[sheetName].length).setFontWeight('bold');
  }
}

/**
 * 產生唯一 ID
 */
function generateId() {
  return Utilities.getUuid();
}

/**
 * 取得當前時間戳
 */
function getTimestamp() {
  return new Date().toISOString();
}

// ============================================
// 初始化系統（首次使用時執行）
// ============================================
function initializeSystem() {
  const ss = getSpreadsheet();

  // 建立所有必要的工作表
  Object.values(CONFIG.SHEETS).forEach(sheetName => {
    getSheet(sheetName);
  });

  // 初始化預設班別設定
  initializeDefaultShiftConfigs();

  Logger.log('系統初始化完成');
}

/**
 * 初始化預設班別設定
 */
function initializeDefaultShiftConfigs() {
  const sheet = getSheet(CONFIG.SHEETS.SHIFT_CONFIG);
  const data = sheet.getDataRange().getValues();

  if (data.length <= 1) {
    const defaultConfigs = [
      ['KITCHEN_1', '廚務組', 1, 1, '', '', '廚務工作'],
      ['DUTY_HALL', '會館輪值', 3, 2, '', '', '忠恕會館連續3天輪值'],
      ['DUTY_TEMPLE', '道院輪值', 1, 2, '', '', '忠恕道院輪值'],
      ['SERVICE_1', '服務組', 1, 3, '', '', '現場服務'],
      ['RITUAL_EXEC_UP', '上執禮', 1, 2, '{"M":1,"F":1}', '講師', '禮節辦道上執禮'],
      ['RITUAL_EXEC_DOWN', '下執禮', 1, 2, '{"M":1,"F":1}', '至善班', '禮節辦道下執禮'],
      ['RITUAL_KNEE', '跪接', 1, 4, '{"M":2,"F":2}', '新民班', '禮節辦道跪接'],
      ['RITUAL_OFFER', '獻供', 1, 3, '{"M":2,"F":1}', '新民班', '禮節辦道獻供'],
      ['RITUAL_SPEAK', '三寶講述', 1, 1, '', '講師', '三寶講述'],
      ['MISC_WASH', '洗碗', 1, 2, '', '', '洗碗工作'],
      ['MISC_FLOWER', '插花', 1, 1, '', '', '插花佈置'],
      ['MISC_TRAFFIC', '交通指揮', 1, 2, '', '', '交通指揮'],
      ['MISC_DRIVER', '司機', 1, 1, '', '', '接送服務']
    ];

    defaultConfigs.forEach((config, index) => {
      const row = index + 2;
      sheet.getRange(row, 1, 1, 8).setValues([[
        generateId(),
        ...config
      ]]);
    });
  }
}

// ============================================
// 前端呼叫的全域函數 (google.script.run)
// ============================================

/**
 * 取得儀表板資料
 */
function getDashboardData(year, month) {
  return DashboardService.getData(year, month);
}

/**
 * 取得所有人員
 */
function getUsers() {
  return UserService.getAll();
}

/**
 * 取得單一人員
 */
function getUser(userId) {
  return UserService.getById(userId);
}

/**
 * 新增人員
 */
function createUser(user) {
  return UserService.create(user);
}

/**
 * 更新人員
 */
function updateUser(userId, user) {
  return UserService.update(userId, user);
}

/**
 * 取得月份活動
 */
function getEventsByMonth(year, month) {
  return EventService.getByMonth(year, month);
}

/**
 * 新增活動
 */
function createEvent(event) {
  return EventService.create(event);
}

/**
 * 更新活動
 */
function updateEvent(eventId, event) {
  return EventService.update(eventId, event);
}

/**
 * 刪除活動
 */
function deleteEvent(eventId) {
  return EventService.delete(eventId);
}

/**
 * 取得排班資料
 */
function getScheduleData(year, month) {
  const eventsResult = EventService.getByMonth(year, month);
  const assignmentsResult = AssignmentService.getAll();

  return {
    events: eventsResult.success ? eventsResult.data : [],
    assignments: assignmentsResult.success ? assignmentsResult.data : []
  };
}

/**
 * 執行自動排班
 */
function runSchedulingEngine(year, month) {
  return SchedulingEngine.run(year, month);
}

/**
 * 取得班別設定
 */
function getShiftConfigs() {
  return ShiftConfigService.getAll();
}

/**
 * 取得換班市集
 */
function getSwapMarketplace() {
  return SwapService.getMarketplace();
}

/**
 * 取得待審核換班
 */
function getPendingSwaps() {
  return SwapService.getPending();
}

/**
 * 核准換班
 */
function approveSwap(swapId) {
  return SwapService.approve(swapId, 'admin');
}

/**
 * 駁回換班
 */
function rejectSwap(swapId, reason) {
  return SwapService.reject(swapId, 'admin', reason);
}

/**
 * 認領換班
 */
function claimSwap(swapId, userId) {
  return SwapService.claim(swapId, userId);
}

/**
 * 確認出席
 */
function confirmAttendance(assignmentId) {
  return AssignmentService.confirmAttendance(assignmentId);
}

// ============================================
// 分組管理
// ============================================

/**
 * 取得所有分組
 */
function getGroups() {
  const sheet = getSheet(CONFIG.SHEETS.GROUPS);
  const data = sheet.getDataRange().getValues();
  
  if (data.length <= 1) {
    return { success: true, data: [] };
  }
  
  const headers = data[0];
  const groups = data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      let value = row[i];
      // 解析成員 IDs
      if (h === '成員IDs' && value) {
        try {
          value = typeof value === 'string' ? JSON.parse(value) : value;
        } catch (e) {
          value = value.split(',').map(s => s.trim());
        }
      }
      obj[h] = value;
    });
    return obj;
  });
  
  return { success: true, data: groups };
}

/**
 * 取得分組詳情（含成員姓名）
 */
function getGroupDetail(groupId) {
  const groupsResult = getGroups();
  if (!groupsResult.success) return groupsResult;
  
  const group = groupsResult.data.find(g => g.GroupID === groupId);
  if (!group) {
    return { success: false, error: '找不到分組' };
  }
  
  // 取得成員姓名
  const usersResult = UserService.getAll();
  const users = usersResult.success ? usersResult.data : [];
  const userMap = {};
  users.forEach(u => { userMap[u.userId] = u; });
  
  const memberIds = Array.isArray(group['成員IDs']) ? group['成員IDs'] : [];
  const members = memberIds.map(id => userMap[id] || { userId: id, name: '未知' });
  
  return {
    success: true,
    data: {
      ...group,
      members: members
    }
  };
}

/**
 * 新增分組
 */
function createGroup(group) {
  const sheet = getSheet(CONFIG.SHEETS.GROUPS);
  const groupId = generateId();
  
  const memberIds = Array.isArray(group.memberIds) ? JSON.stringify(group.memberIds) : '[]';
  
  sheet.appendRow([
    groupId,
    group.name || '',
    group.region || '',
    group.leaderId || '',
    memberIds,
    group.description || ''
  ]);
  
  return { success: true, data: { groupId } };
}

/**
 * 更新分組
 */
function updateGroup(groupId, group) {
  const sheet = getSheet(CONFIG.SHEETS.GROUPS);
  const data = sheet.getDataRange().getValues();
  
  let rowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === groupId) {
      rowIndex = i;
      break;
    }
  }
  
  if (rowIndex === -1) {
    return { success: false, error: '找不到分組' };
  }
  
  if (group.name !== undefined) sheet.getRange(rowIndex + 1, 2).setValue(group.name);
  if (group.region !== undefined) sheet.getRange(rowIndex + 1, 3).setValue(group.region);
  if (group.leaderId !== undefined) sheet.getRange(rowIndex + 1, 4).setValue(group.leaderId);
  if (group.memberIds !== undefined) {
    const memberIds = Array.isArray(group.memberIds) ? JSON.stringify(group.memberIds) : '[]';
    sheet.getRange(rowIndex + 1, 5).setValue(memberIds);
  }
  if (group.description !== undefined) sheet.getRange(rowIndex + 1, 6).setValue(group.description);
  
  return { success: true };
}

/**
 * 刪除分組
 */
function deleteGroup(groupId) {
  const sheet = getSheet(CONFIG.SHEETS.GROUPS);
  const data = sheet.getDataRange().getValues();
  
  let rowIndex = -1;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === groupId) {
      rowIndex = i;
      break;
    }
  }
  
  if (rowIndex === -1) {
    return { success: false, error: '找不到分組' };
  }
  
  sheet.deleteRow(rowIndex + 1);
  return { success: true };
}

/**
 * 取得活動排班明細
 */
function getEventAssignments(eventId) {
  return AssignmentService.getByEvent(eventId);
}

/**
 * 取得活動詳情（含排班人員資訊）
 * @param {string} eventId - 活動 ID
 * @returns {Object} { success, data: { event, assignments } }
 */
function getEventDetail(eventId) {
  try {
    // 取得活動資訊
    const eventResult = EventService.getById(eventId);
    if (!eventResult.success) {
      return eventResult;
    }

    // 取得排班資料
    const assignmentsResult = AssignmentService.getByEvent(eventId);
    const assignments = assignmentsResult.success ? assignmentsResult.data : [];

    // 取得所有人員資料以查找姓名
    const usersResult = UserService.getAll();
    const users = usersResult.success ? usersResult.data : [];
    const userMap = {};
    users.forEach(u => {
      userMap[u.userId] = u;
    });

    // 豐富排班資料（加入人員姓名、性別等）
    const enrichedAssignments = assignments.map(a => ({
      ...a,
      userName: userMap[a.userId]?.name || '未知',
      userGender: userMap[a.userId]?.gender || '',
      userRegion: userMap[a.userId]?.region || ''
    }));

    return {
      success: true,
      data: {
        event: eventResult.data,
        assignments: enrichedAssignments,
        assignmentCount: enrichedAssignments.length
      }
    };
  } catch (error) {
    return {
      success: false,
      error: '取得活動詳情失敗: ' + error.message
    };
  }
}

// ============================================
// 匯入功能
// ============================================

/**
 * 取得所有工作表名稱
 */
function getAllSheetNames() {
  return ImportService.getAllSheetNames();
}

/**
 * 分析工作表結構
 */
function analyzeSheet(sheetName) {
  return ImportService.analyzeSheet(sheetName);
}

/**
 * 預覽匯入資料
 */
function previewImport(sheetName, templateType, options) {
  return ImportService.preview(sheetName, templateType, options);
}

/**
 * 執行匯入
 */
function executeImport(sheetName, templateType, options) {
  return ImportService.execute(sheetName, templateType, options);
}

/**
 * 執行全量匯入（依序匯入人員、群組、活動、排班）
 */
function executeFullImport(options) {
  return ImportService.executeFullImport(options);
}

/**
 * 清洗姓名
 */
function cleanName(name) {
  return ImportService.cleanName(name);
}

/**
 * 拆解姓名清單
 */
function explodeNames(nameStr) {
  return ImportService.explodeNames(nameStr);
}

/**
 * 依姓名查找人員 ID
 */
function findUserIdByName(name) {
  return ImportService.findUserIdByName(name);
}

/**
 * 取得群組成員
 */
function getGroupMemberIds(groupCode) {
  return ImportService.getGroupMemberIds(groupCode);
}

// ============================================
// 活動分類功能
// ============================================

/**
 * 取得所有活動類型
 */
function getAllEventTypes() {
  return EventService.getAllTypes();
}

/**
 * 取得未分類的活動
 */
function getUnclassifiedEvents() {
  return EventService.getUnclassified();
}

/**
 * 批次更新活動類型
 */
function batchUpdateEventType(eventIds, newType) {
  return EventService.batchUpdateType(eventIds, newType);
}

/**
 * 取得無班別的活動
 */
function getEventsWithoutVenue() {
  Logger.log('getEventsWithoutVenue 開始執行');
  
  try {
    const sheet = getSheet(CONFIG.SHEETS.EVENTS);
    if (!sheet) {
      Logger.log('getEventsWithoutVenue: 無法取得工作表');
      return { success: false, error: '無法取得行事曆工作表' };
    }
    
    const data = sheet.getDataRange().getValues();
    Logger.log('getEventsWithoutVenue: 取得 ' + data.length + ' 列資料');

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    Logger.log('getEventsWithoutVenue: 欄位 = ' + headers.join(', '));
    
    const venueIndex = headers.indexOf('班別設定ID');
    Logger.log('getEventsWithoutVenue: 班別設定ID 欄位索引 = ' + venueIndex);

    const events = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const hasVenue = venueIndex >= 0 && row[venueIndex] && String(row[venueIndex]).trim() !== '';
      
      if (!hasVenue) {
        const eventIdIndex = headers.indexOf('EventID');
        const nameIndex = headers.indexOf('活動名稱');
        const dateIndex = headers.indexOf('國曆日期');
        
        let dateValue = row[dateIndex];
        if (dateValue instanceof Date) {
          dateValue = Utilities.formatDate(dateValue, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        
        events.push({
          eventId: row[eventIdIndex] || '',
          name: row[nameIndex] || '',
          date: dateValue || ''
        });
      }
    }
    
    Logger.log('getEventsWithoutVenue: 找到 ' + events.length + ' 個無班別活動');
    return { success: true, data: events };
    
  } catch (e) {
    Logger.log('getEventsWithoutVenue 錯誤: ' + e.message + '\n' + e.stack);
    return { success: false, error: e.message };
  }
}

/**
 * 批次更新活動班別
 */
function batchUpdateEventVenue(eventIds, venueId) {
  if (!eventIds || eventIds.length === 0) {
    return { success: false, error: '請選擇要更新的活動' };
  }

  const sheet = getSheet(CONFIG.SHEETS.EVENTS);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const venueColIndex = headers.indexOf('班別設定ID') + 1;

  let updated = 0;

  eventIds.forEach(eventId => {
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === eventId) {
        sheet.getRange(i + 1, venueColIndex).setValue(venueId || '');
        updated++;
        break;
      }
    }
  });

  return { success: true, data: { updated: updated } };
}

/**
 * 根據活動名稱匹配班別
 * @param {string} eventName - 活動名稱
 * @returns {string|null} - 班別 ID 或 null
 */
function matchVenueByName(eventName) {
  const venuesResult = getVenues();
  if (!venuesResult.success) return null;
  
  const venues = venuesResult.data;
  const lowerName = (eventName || '').toLowerCase();
  
  for (const venue of venues) {
    const keywords = venue.keywords || [];
    for (const keyword of keywords) {
      if (lowerName.includes(keyword.toLowerCase())) {
        return venue.id;
      }
    }
  }
  
  return null;
}

// ============================================
// 系統設定管理
// ============================================

/**
 * 取得設定
 */
function getSettings() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEETS.SETTINGS);
    
    // 若工作表不存在，建立並初始化
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEETS.SETTINGS);
      sheet.appendRow(['設定項', '值']);
      
      // 預設技能
      sheet.appendRow(['skills', JSON.stringify(['廚務', '輪值', '服務', '禮節', '洗碗', '插花', '司機', '上執禮', '下執禮', '獻供', '三寶講述'])]);
      
      // 預設班別/場所
      const defaultVenues = [
        { id: 'tianda', name: '天達堂開班', keywords: ['天達堂', '明理班', '開班'] },
        { id: 'tianda_event', name: '天達堂活動', keywords: ['天達堂', '活動', '法會'] },
        { id: 'zhongshu_duty', name: '忠恕道院輪值', keywords: ['忠恕道院', '輪值'] },
        { id: 'zhongshu_kitchen', name: '忠恕會館輪廚', keywords: ['忠恕會館', '輪廚', '廚務'] },
        { id: 'ruizhou', name: '瑞周德光佛堂', keywords: ['瑞周德光', '德光'] },
        { id: 'tianda_branch', name: '天達分部', keywords: ['分部', '天達分部'] },
        { id: 'non_scheduling', name: '非排班活動', keywords: [], isNonScheduling: true }
      ];
      sheet.appendRow(['venues', JSON.stringify(defaultVenues)]);
    }
    
    const data = sheet.getDataRange().getValues();
    const settings = {};
    
    for (let i = 1; i < data.length; i++) {
      const key = data[i][0];
      const value = data[i][1];
      if (key) {
        try {
          settings[key] = JSON.parse(value);
        } catch (e) {
          settings[key] = value;
        }
      }
    }
    
    return { success: true, data: settings };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * 儲存設定
 */
function saveSetting(key, value) {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName(CONFIG.SHEETS.SETTINGS);
    
    if (!sheet) {
      sheet = ss.insertSheet(CONFIG.SHEETS.SETTINGS);
      sheet.appendRow(['設定項', '值']);
    }
    
    const data = sheet.getDataRange().getValues();
    let rowIndex = -1;
    
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === key) {
        rowIndex = i + 1;
        break;
      }
    }
    
    const jsonValue = typeof value === 'string' ? value : JSON.stringify(value);
    
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 2).setValue(jsonValue);
    } else {
      sheet.appendRow([key, jsonValue]);
    }
    
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * 取得技能選項
 */
function getSkillOptions() {
  const settings = getSettings();
  if (settings.success) {
    return { success: true, data: settings.data.skills || [] };
  }
  return settings;
}

/**
 * 儲存技能選項
 */
function saveSkillOptions(skills) {
  return saveSetting('skills', skills);
}

/**
 * 取得班別/場所設定
 */
function getVenues() {
  const settings = getSettings();
  if (settings.success) {
    return { success: true, data: settings.data.venues || [] };
  }
  return settings;
}

/**
 * 儲存班別/場所設定
 */
function saveVenues(venues) {
  return saveSetting('venues', venues);
}

// ============================================
// 活動合併功能
// ============================================

/**
 * 取得可合併的活動（同日期且名稱相似）
 */
function getMergeableEvents() {
  try {
    const eventsResult = EventService.getAll();
    if (!eventsResult.success) return eventsResult;
    
    const events = eventsResult.data;
    const venuesResult = getVenues();
    const venues = venuesResult.success ? venuesResult.data : [];
    
    // 建立日期 -> 活動列表的映射
    const eventsByDate = {};
    events.forEach(e => {
      const date = e.date;
      if (!eventsByDate[date]) {
        eventsByDate[date] = [];
      }
      eventsByDate[date].push(e);
    });
    
    // 找出重複項目（同日期 + 同班別）
    const mergeGroups = [];
    
    for (const [date, dateEvents] of Object.entries(eventsByDate)) {
      if (dateEvents.length < 2) continue;
      
      // 依班別（shiftConfigId）分組
      const byVenue = {};
      
      dateEvents.forEach(e => {
        // 直接使用活動的班別設定
        const venueId = e.shiftConfigId || 'unknown';
        
        if (!byVenue[venueId]) {
          byVenue[venueId] = [];
        }
        byVenue[venueId].push(e);
      });
      
      // 只保留有多個活動的班別
      for (const [venueId, venueEvents] of Object.entries(byVenue)) {
        if (venueEvents.length >= 2) {
          const venue = venues.find(v => v.id === venueId);
          mergeGroups.push({
            date: date,
            venueId: venueId,
            venueName: venue?.name || '未設定班別',
            events: venueEvents
          });
        }
      }
    }
    
    return { success: true, data: mergeGroups };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * 合併活動
 * @param {string} keepEventId - 保留的活動 ID
 * @param {string[]} deleteEventIds - 要刪除的活動 IDs
 * @param {string} keepEventName - 保留的活動名稱（用於比對）
 * @param {string[]} deleteEventNames - 被刪除活動的名稱
 */
function mergeEvents(keepEventId, deleteEventIds, keepEventName, deleteEventNames) {
  try {
    // 取得要刪除活動的排班資料
    const assignmentsToUpdate = [];
    
    for (const eventId of deleteEventIds) {
      const assignments = AssignmentService.getByEvent(eventId);
      if (assignments.success) {
        assignments.data.forEach(a => {
          assignmentsToUpdate.push({
            assignmentId: a.assignmentId,
            newEventId: keepEventId
          });
        });
      }
    }
    
    // 更新排班的 EventID
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const eventIdIndex = headers.indexOf('EventID');
    const assignmentIdIndex = headers.indexOf('AssignmentID');
    
    assignmentsToUpdate.forEach(update => {
      for (let i = 1; i < data.length; i++) {
        if (data[i][assignmentIdIndex] === update.assignmentId) {
          sheet.getRange(i + 1, eventIdIndex + 1).setValue(update.newEventId);
          break;
        }
      }
    });
    
    // 收集不同的名稱，加入保留活動的備註
    const differentNames = (deleteEventNames || []).filter(name => 
      name && name !== keepEventName
    );
    
    if (differentNames.length > 0) {
      // 取得保留活動的現有備註
      const keepEvent = EventService.getById(keepEventId);
      if (keepEvent.success) {
        const currentNotes = keepEvent.data.notes || '';
        const mergedNotes = currentNotes 
          ? currentNotes + '\n【已合併】' + differentNames.join('、')
          : '【已合併】' + differentNames.join('、');
        
        EventService.update(keepEventId, { notes: mergedNotes });
      }
    }
    
    // 刪除活動
    let deletedCount = 0;
    for (const eventId of deleteEventIds) {
      const result = EventService.delete(eventId);
      if (result.success) deletedCount++;
    }
    
    return { 
      success: true, 
      data: { 
        assignmentsUpdated: assignmentsToUpdate.length,
        eventsDeleted: deletedCount
      }
    };
  } catch (e) {
    return { success: false, error: e.message };
  }
}
