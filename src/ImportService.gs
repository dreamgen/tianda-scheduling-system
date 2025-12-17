/**
 * 天達堂排班管理系統 - 匯入服務
 *
 * 支援從現有工作表匯入資料至以下目標資料表：
 * - USERS: 人員資料
 * - EVENTS: 行事曆
 * - SHIFT_CONFIG: 班別設定
 * - ASSIGNMENTS: 排班資料
 * - GROUPS: 分組資料
 *
 * 核心轉換順序：
 * 1. 建立人員庫 (USERS) - 從分組名單萃取
 * 2. 建立群組 (GROUPS) - 廚務1-7組、服務A-I組
 * 3. 建立班別 (SHIFT_CONFIG) - 系統預設
 * 4. 建立活動 (EVENTS) - 優先級處理
 * 5. 建立指派 (ASSIGNMENTS) - 直接指派與群組指派
 */

const ImportService = {

  // ============================================
  // 目標資料表類型
  // ============================================

  TARGET_TYPES: {
    USERS: 'users',
    EVENTS: 'events',
    GROUPS: 'groups',
    ASSIGNMENTS: 'assignments',
    SHIFT_CONFIG: 'shift_config'
  },

  // ============================================
  // 匯入範本定義
  // ============================================

  TEMPLATES: {
    // 天達行事曆格式 (優先級 0 - 基礎架構)
    'calendar': {
      name: '天達行事曆',
      description: '標準行事曆格式，建立全年度時間軸骨架',
      detectPatterns: ['行事曆', '活動'],
      targetTable: 'events',
      requiredColumns: ['日期'],
      columnMapping: {
        '日期': 'date',
        '國曆日期': 'date',
        '活動': 'name',
        '活動名稱': 'name',
        '名稱': 'name',
        '內容': 'name',
        '行事內容': 'name',
        '農曆': 'lunarDate',
        '農曆日期': 'lunarDate',
        '備註': 'notes',
        '說明': 'notes',
        '負責單位（地點）': 'notes',
        '負責單位': 'notes',
        '地點': 'notes'
      },
      defaultValues: {
        type: '未分類',
        priority: 0
      },
      parser: '_parseCalendarSheet'
    },

    // 廚務分組表 (人員+群組來源)
    'kitchen_group': {
      name: '廚務分組表',
      description: '廚務1-7組分組名單（含主廚、大廚、二廚）',
      detectPatterns: ['廚務分組'],
      targetTable: 'users_and_groups',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {},
      parser: '_parseKitchenGroupSheet'
    },

    // 服務分組表 (人員+群組來源)
    'service_group': {
      name: '服務分組表',
      description: '服務A-I組分組名單（含小組長、組員）',
      detectPatterns: ['服務分組'],
      targetTable: 'users_and_groups',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {},
      parser: '_parseServiceGroupSheet'
    },

    // 輪值人員表 (人員來源)
    'duty_members': {
      name: '輪值人員表',
      description: '輪值組長、組員名單',
      detectPatterns: ['輪值人員'],
      targetTable: 'users',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {},
      parser: '_parseDutyMembersSheet'
    },

    // 服務工作彙總表格式 (排班來源 - 群組指派)
    'service_summary': {
      name: '服務工作彙總表',
      description: '服務工作彙總，透過組別代號進行群組指派（需指定年份）',
      detectPatterns: ['服務工作彙總', '服務彙總', '天達堂服務工作彙總'],
      targetTable: 'events_and_assignments',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {
        type: '服務',
        priority: 3
      },
      requiresYear: true,
      parser: '_parseServiceSummarySheet'
    },

    // 輪值表格式 (排班來源 - 直接指派)
    'duty_rotation': {
      name: '輪值表',
      description: '忠恕輪值表（需指定年份，支援跨年推斷）',
      detectPatterns: ['忠恕輪值', '輪值2026', '輪值2025'],
      targetTable: 'events_and_assignments',
      requiredColumns: [],
      columnMapping: {
        '日期': 'date',
        '國曆': 'date',
        '星期': 'weekday',
        '乾': 'maleAssigned',
        '坤': 'femaleAssigned',
        '乾道': 'maleAssigned',
        '坤道': 'femaleAssigned'
      },
      defaultValues: {
        type: '輪值',
        priority: 2
      },
      requiresYear: true,
      parser: '_parseDutyRotationSheet'
    },

    // 輪廚表格式 (排班來源 - 群組指派)
    'kitchen_rotation': {
      name: '輪廚表',
      description: '會館、德光、學院輪廚表（群組指派）',
      detectPatterns: ['輪廚', '廚務'],
      targetTable: 'events_and_assignments',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {
        type: '廚務',
        priority: 1
      },
      parser: '_parseKitchenRotationSheet'
    },

    // 禮節辦道格式 (排班來源 - 直接指派)
    'ritual': {
      name: '禮節辦道',
      description: '禮節辦道活動（含上執禮、下執禮等角色指派）',
      detectPatterns: ['禮節', '辦道'],
      targetTable: 'events_and_assignments',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {
        type: '禮節辦道',
        priority: 4
      },
      parser: '_parseRitualSheet'
    },

    // 一般服務格式
    'service': {
      name: '服務表',
      description: '一般服務活動',
      detectPatterns: ['服務'],
      targetTable: 'events_and_assignments',
      requiredColumns: [],
      columnMapping: {},
      defaultValues: {
        type: '服務',
        priority: 3
      },
      parser: '_parseServiceSheet'
    }
  },

  // ============================================
  // 名稱清洗工具
  // ============================================

  /**
   * 清洗人員姓名 - 移除特殊標記和備註
   *
   * 處理項目：
   * - 圓括號標記: (接駁), (建議不排), (乾), (坤), (男), (女) 等
   * - 方括號標記: [備註], [新] 等
   * - 特殊符號: ★, ☆, ●, ○, ◎, ※, #, ＊, * 等
   * - 數字編號: 1., 2., (1), ① 等
   * - 空白字元: 半形空白, 全形空白, Tab 等
   */
  cleanName: function(name) {
    if (!name) return '';

    let cleaned = String(name).trim();

    // 移除圓括號標記 (接駁), (建議不排), (乾), (坤) 等
    cleaned = cleaned.replace(/\([^)]*\)/g, '');

    // 移除方括號標記 [備註] 等
    cleaned = cleaned.replace(/\[[^\]]*\]/g, '');

    // 移除全形圓括號標記
    cleaned = cleaned.replace(/（[^）]*）/g, '');

    // 移除全形方括號標記
    cleaned = cleaned.replace(/【[^】]*】/g, '');

    // 移除特殊符號
    cleaned = cleaned.replace(/[★☆●○◎※#＊*→←↑↓△▽◇□■▲▼◆]/g, '');

    // 移除數字編號 (1., 2., 1、 2、 等)
    cleaned = cleaned.replace(/^\d+[\.、]/g, '');

    // 移除圈圈數字 ①②③④⑤⑥⑦⑧⑨⑩
    cleaned = cleaned.replace(/[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮]/g, '');

    // 移除所有空白字元（包括全形空白、半形空白、Tab等）
    cleaned = cleaned.replace(/[\s\u3000]+/g, '');

    // 移除前後的標點符號
    cleaned = cleaned.replace(/^[,，.。、:：;；]+|[,，.。、:：;；]+$/g, '');

    return cleaned;
  },

  /**
   * 將多值字串拆解為單一姓名陣列
   *
   * 處理分隔符：
   * - 頓號 (、)
   * - 換行符 (\n, \r\n)
   * - 逗號 (,, ，)
   * - 斜線 (/, ／)
   * - 分號 (;, ；)
   * - 加號 (+)
   * - 空格分隔的多個姓名
   */
  explodeNames: function(nameStr) {
    if (!nameStr) return [];

    const str = String(nameStr).trim();
    if (!str) return [];

    // 統一分隔符號為逗號
    // 注意：不將單個空白當作分隔符，只處理多個連續空白或特定分隔符
    let normalized = str
      .replace(/\r\n/g, ',')   // Windows 換行
      .replace(/\n/g, ',')     // Unix 換行
      .replace(/、/g, ',')     // 頓號
      .replace(/[\/／]/g, ',') // 斜線（半形和全形）
      .replace(/[;；]/g, ',')  // 分號（半形和全形）
      .replace(/，/g, ',')     // 全形逗號
      .replace(/\+/g, ',');    // 加號
    
    // 多個連續空白可能是分隔符，但單個空白可能是姓名的一部分
    // 只處理兩個或以上的連續空白
    normalized = normalized.replace(/\s{2,}/g, ',');

    // 拆解並清洗每個姓名
    const names = normalized.split(',')
      .map(n => this.cleanName(n))
      .filter(n => {
        // 過濾無效姓名
        if (!n) return false;
        // 合理的姓名長度（2-10個字）
        if (n.length < 2 || n.length > 10) return false;
        // 過濾純數字
        if (/^\d+$/.test(n)) return false;
        // 過濾常見的非姓名詞彙
        const invalidNames = ['待定', '未定', '空缺', '暫缺', 'TBD', 'N/A', '無'];
        if (invalidNames.includes(n)) return false;
        return true;
      });

    // 去除重複姓名
    return [...new Set(names)];
  },

  /**
   * 解析組別代號
   * 例如: "廚務: 1、6" -> [{type: 'KITCHEN', codes: ['KITCHEN_1', 'KITCHEN_6']}]
   * 例如: "服務: E" -> [{type: 'SERVICE', codes: ['SERVICE_E']}]
   */
  parseGroupCodes: function(groupStr) {
    if (!groupStr) return [];

    const results = [];
    const str = String(groupStr).trim();

    // 匹配 "廚務: 1、2" 或 "廚務1、2" 格式
    const kitchenMatch = str.match(/廚務[:：]?\s*([0-9、,\s]+)/);
    if (kitchenMatch) {
      const numbers = kitchenMatch[1].match(/\d+/g);
      if (numbers) {
        results.push({
          type: 'KITCHEN',
          codes: numbers.map(n => 'KITCHEN_' + n)
        });
      }
    }

    // 匹配 "服務: A、B" 或 "服務A、B" 格式
    const serviceMatch = str.match(/服務[:：]?\s*([A-I、,\s]+)/i);
    if (serviceMatch) {
      const letters = serviceMatch[1].match(/[A-I]/gi);
      if (letters) {
        results.push({
          type: 'SERVICE',
          codes: letters.map(l => 'SERVICE_' + l.toUpperCase())
        });
      }
    }

    return results;
  },

  /**
   * 解析純數字組別代號（用於輪值表的廚務欄位）
   * 例如: "6" -> ['KITCHEN_6']
   * 例如: "2、3" -> ['KITCHEN_2', 'KITCHEN_3']
   * 例如: "1,6" -> ['KITCHEN_1', 'KITCHEN_6']
   */
  parseKitchenGroupNumbers: function(value) {
    if (!value) return [];

    const str = String(value).trim();
    // 提取所有數字
    const numbers = str.match(/\d+/g);
    if (!numbers) return [];

    return numbers.map(n => 'KITCHEN_' + n);
  },

  // ============================================
  // 人員庫與群組快取（用於匯入時查找）
  // ============================================

  _userCache: null,
  _groupCache: null,

  /**
   * 建立人員名稱到 UserID 的查找表
   */
  buildUserMap: function() {
    if (this._userCache) return this._userCache;

    const result = UserService.getAll();
    const userMap = new Map();

    if (result.success) {
      result.data.forEach(user => {
        userMap.set(user.name, user.userId);
      });
    }

    this._userCache = userMap;
    return userMap;
  },

  /**
   * 清除人員快取
   */
  clearUserCache: function() {
    this._userCache = null;
  },

  /**
   * 依姓名查找 UserID
   */
  findUserIdByName: function(name) {
    const cleanedName = this.cleanName(name);
    if (!cleanedName) return null;

    const userMap = this.buildUserMap();
    return userMap.get(cleanedName) || null;
  },

  /**
   * 建立群組代碼到成員清單的查找表
   */
  buildGroupMap: function() {
    if (this._groupCache) return this._groupCache;

    const groupMap = new Map();
    const sheet = getSheet(CONFIG.SHEETS.GROUPS);
    const data = sheet.getDataRange().getValues();

    if (data.length > 1) {
      const headers = data[0];
      const groupIdIdx = headers.indexOf('GroupID');
      const nameIdx = headers.indexOf('組別名稱');

      // 支援兩種欄位名稱：「成員IDs」或「負責人ID」
      let membersIdx = headers.indexOf('成員IDs');
      if (membersIdx === -1) {
        membersIdx = headers.indexOf('負責人ID');
      }
      
      // 成員角色欄位
      const memberRolesIdx = headers.indexOf('成員角色');

      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        const groupId = row[groupIdIdx];
        const groupName = row[nameIdx];

        // 從群組名稱推斷代碼
        let code = groupId;

        // 解析成員IDs (JSON 陣列)
        let memberIds = [];
        if (membersIdx >= 0) {
          try {
            const rawValue = row[membersIdx];
            // 處理可能的資料格式
            if (typeof rawValue === 'string') {
              memberIds = JSON.parse(rawValue || '[]');
            } else if (Array.isArray(rawValue)) {
              memberIds = rawValue;
            }
          } catch (e) {
            // JSON 解析失敗，記錄錯誤但繼續處理
            Logger.log('群組 ' + groupId + ' 的成員IDs解析失敗: ' + e.message);
            memberIds = [];
          }
        }
        
        // 解析成員角色 (JSON 陣列 [{userId, role}, ...])
        let memberRoles = [];
        if (memberRolesIdx >= 0) {
          try {
            const rawRoles = row[memberRolesIdx];
            if (typeof rawRoles === 'string' && rawRoles) {
              memberRoles = JSON.parse(rawRoles);
            } else if (Array.isArray(rawRoles)) {
              memberRoles = rawRoles;
            }
          } catch (e) {
            Logger.log('群組 ' + groupId + ' 的成員角色解析失敗: ' + e.message);
          }
        }

        groupMap.set(code, {
          groupId: groupId,
          name: groupName,
          memberIds: memberIds,
          memberRoles: memberRoles
        });
      }
    }

    this._groupCache = groupMap;
    return groupMap;
  },

  /**
   * 清除群組快取
   */
  clearGroupCache: function() {
    this._groupCache = null;
  },

  /**
   * 依群組代碼查找成員 UserID 清單
   */
  getGroupMemberIds: function(groupCode) {
    const groupMap = this.buildGroupMap();
    const group = groupMap.get(groupCode);
    return group ? group.memberIds : [];
  },

  /**
   * 依群組代碼查找成員及其角色
   * @returns {Array} [{userId, role}, ...]
   */
  getGroupMembersWithRoles: function(groupCode) {
    const groupMap = this.buildGroupMap();
    const group = groupMap.get(groupCode);
    if (!group) return [];
    
    // 檢查是否有角色資訊（新格式）
    if (group.memberRoles && Array.isArray(group.memberRoles)) {
      return group.memberRoles;
    }
    
    // 如果沒有角色資訊，返回僅 userId 的陣列
    const memberIds = group.memberIds || [];
    return memberIds.map(id => ({ userId: id, role: null }));
  },

  // ============================================
  // 公開方法
  // ============================================

  /**
   * 取得所有工作表名稱
   */
  getAllSheetNames: function() {
    try {
      const ss = getSpreadsheet();
      const sheets = ss.getSheets();
      const names = sheets.map(sheet => sheet.getName());

      // 排除系統工作表
      const systemSheets = Object.values(CONFIG.SHEETS);
      const availableSheets = names.filter(name => !systemSheets.includes(name));

      return {
        success: true,
        data: {
          all: names,
          available: availableSheets,
          system: systemSheets
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  /**
   * 分析工作表結構
   */
  analyzeSheet: function(sheetName) {
    try {
      const ss = getSpreadsheet();
      const sheet = ss.getSheetByName(sheetName);

      if (!sheet) {
        return { success: false, error: '找不到工作表: ' + sheetName };
      }

      const data = sheet.getDataRange().getValues();

      if (data.length === 0) {
        return { success: false, error: '工作表是空的' };
      }

      // 分析表頭
      const headerAnalysis = this._analyzeHeaders(data);

      // 偵測合適的範本
      const suggestedTemplate = this._detectTemplate(sheetName, headerAnalysis.headers);

      // 取得範例資料
      const sampleData = data.slice(headerAnalysis.headerRow, headerAnalysis.headerRow + 11)
        .map(row => row.map(cell => {
          if (cell instanceof Date) {
            return Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd');
          }
          return cell;
        }));

      return {
        success: true,
        data: {
          sheetName: sheetName,
          totalRows: data.length,
          totalCols: data[0].length,
          headerRow: headerAnalysis.headerRow,
          headers: headerAnalysis.headers,
          suggestedTemplate: suggestedTemplate,
          availableTemplates: Object.keys(this.TEMPLATES).map(key => ({
            key: key,
            name: this.TEMPLATES[key].name,
            description: this.TEMPLATES[key].description,
            targetTable: this.TEMPLATES[key].targetTable,
            requiresYear: this.TEMPLATES[key].requiresYear || false
          })),
          sampleData: sampleData
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  /**
   * 預覽匯入資料
   */
  preview: function(sheetName, templateType, options) {
    try {
      const template = this.TEMPLATES[templateType];
      if (!template) {
        return { success: false, error: '未知的範本類型: ' + templateType };
      }

      options = options || {};

      const ss = getSpreadsheet();
      const sheet = ss.getSheetByName(sheetName);

      if (!sheet) {
        return { success: false, error: '找不到工作表: ' + sheetName };
      }

      // 呼叫對應的解析器
      const parseResult = this[template.parser](sheet, template, true, options);

      if (!parseResult.success) {
        return parseResult;
      }

      // 根據目標資料表類型處理預覽資料
      let previewData = {};
      let totalRecords = {};

      // 處理人員資料
      if (parseResult.users && parseResult.users.length > 0) {
        previewData.users = parseResult.users.slice(0, 20);
        totalRecords.users = parseResult.users.length;
      }

      // 處理群組資料
      if (parseResult.groups && parseResult.groups.length > 0) {
        previewData.groups = parseResult.groups.slice(0, 10);
        totalRecords.groups = parseResult.groups.length;
      }

      // 處理活動資料
      if (parseResult.events && parseResult.events.length > 0) {
        previewData.events = parseResult.events.slice(0, 20);
        totalRecords.events = parseResult.events.length;
      }

      // 處理排班資料
      if (parseResult.assignments && parseResult.assignments.length > 0) {
        previewData.assignments = parseResult.assignments.slice(0, 20);
        totalRecords.assignments = parseResult.assignments.length;
      }

      // 處理通用資料
      if (parseResult.data && parseResult.data.length > 0) {
        previewData.data = parseResult.data.slice(0, 20);
        totalRecords.data = parseResult.data.length;
      }

      // 如果都沒有資料，回傳空結果
      if (Object.keys(previewData).length === 0) {
        return { success: false, error: '解析結果中沒有任何資料' };
      }

      return {
        success: true,
        data: {
          totalRecords: totalRecords,
          previewRecords: previewData,
          template: {
            key: templateType,
            name: template.name,
            targetTable: template.targetTable,
            requiresYear: template.requiresYear || false
          }
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  /**
   * 執行匯入
   */
  execute: function(sheetName, templateType, options) {
    try {
      const template = this.TEMPLATES[templateType];
      if (!template) {
        return { success: false, error: '未知的範本類型: ' + templateType };
      }

      options = options || {};
      const skipDuplicates = options.skipDuplicates !== false;
      const dryRun = options.dryRun === true;

      const ss = getSpreadsheet();
      const sheet = ss.getSheetByName(sheetName);

      if (!sheet) {
        return { success: false, error: '找不到工作表: ' + sheetName };
      }

      // 解析資料
      const parseResult = this[template.parser](sheet, template, false, options);

      if (!parseResult.success) {
        return parseResult;
      }

      if (dryRun) {
        return {
          success: true,
          data: {
            mode: 'dryRun',
            parseResult: parseResult
          }
        };
      }

      // 根據目標資料表類型執行不同的匯入邏輯
      const targetTable = template.targetTable;
      let importResult;

      switch (targetTable) {
        case 'users':
          importResult = this._importUsers(parseResult.users || parseResult.data, skipDuplicates);
          break;

        case 'users_and_groups':
          importResult = this._importUsersAndGroups(parseResult, skipDuplicates);
          break;

        case 'events':
          // 支援 parseResult.events 或 parseResult.data
          importResult = this._importEvents(parseResult.events || parseResult.data, skipDuplicates);
          break;

        case 'events_and_assignments':
          importResult = this._importEventsAndAssignments(parseResult, skipDuplicates);
          break;

        default:
          importResult = this._importEvents(parseResult.events || parseResult.data, skipDuplicates);
      }

      // 清除快取
      this.clearUserCache();
      this.clearGroupCache();

      return {
        success: true,
        data: importResult
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },

  /**
   * 全量匯入 - 依序執行所有來源的匯入
   * 執行順序: 人員 -> 群組 -> 行事曆 -> 排班
   */
  executeFullImport: function(options) {
    options = options || {};
    const year = options.year || 2026;

    const results = {
      users: { success: 0, skipped: 0, failed: 0 },
      groups: { success: 0, skipped: 0, failed: 0 },
      events: { success: 0, skipped: 0, failed: 0 },
      assignments: { success: 0, skipped: 0, failed: 0 },
      errors: []
    };

    try {
      // 1. 匯入廚務分組
      const kitchenResult = this._tryImportSheet('廚務分組' + year, 'kitchen_group', options);
      if (kitchenResult) {
        this._mergeResults(results, kitchenResult);
      }

      // 2. 匯入服務分組
      const serviceResult = this._tryImportSheet('服務分組' + year, 'service_group', options);
      if (serviceResult) {
        this._mergeResults(results, serviceResult);
      }

      // 3. 匯入輪值人員
      const dutyMembersResult = this._tryImportSheet('輪值人員', 'duty_members', options);
      if (dutyMembersResult) {
        this._mergeResults(results, dutyMembersResult);
      }

      // 清除快取以使用新匯入的人員資料
      this.clearUserCache();
      this.clearGroupCache();

      // 4. 匯入天達行事曆 (優先級 0)
      const calendarResult = this._tryImportSheet('天達行事曆' + year, 'calendar', options);
      if (calendarResult) {
        this._mergeResults(results, calendarResult);
      }

      // 5. 匯入輪廚表 (優先級 1)
      const kitchenRotResult = this._tryImportSheet('[忠恕會館]' + year + '年輪廚', 'kitchen_rotation', options);
      if (kitchenRotResult) {
        this._mergeResults(results, kitchenRotResult);
      }

      // 6. 匯入輪值表 (優先級 2)
      const dutyResult = this._tryImportSheet('忠恕輪值' + year, 'duty_rotation', { ...options, year: year });
      if (dutyResult) {
        this._mergeResults(results, dutyResult);
      }

      // 7. 匯入服務彙總表 (優先級 3)
      const serviceSummaryResult = this._tryImportSheet('天達堂服務工作彙總表' + year, 'service_summary', options);
      if (serviceSummaryResult) {
        this._mergeResults(results, serviceSummaryResult);
      }

      // 8. 匯入禮節辦道表 (優先級 4)
      const ritualResult = this._tryImportSheet('禮節辦道' + year, 'ritual', options);
      if (ritualResult) {
        this._mergeResults(results, ritualResult);
      }

      return { success: true, data: results };

    } catch (error) {
      results.errors.push({ stage: 'fullImport', error: error.message });
      return { success: false, error: error.message, data: results };
    }
  },

  /**
   * 嘗試匯入特定工作表（若不存在則跳過）
   */
  _tryImportSheet: function(sheetName, templateType, options) {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(sheetName);

    if (!sheet) {
      Logger.log('工作表不存在，跳過: ' + sheetName);
      return null;
    }

    return this.execute(sheetName, templateType, options);
  },

  /**
   * 合併匯入結果
   */
  _mergeResults: function(target, source) {
    if (!source || !source.success || !source.data) return;

    const data = source.data;
    if (data.users) {
      target.users.success += data.users.success || 0;
      target.users.skipped += data.users.skipped || 0;
      target.users.failed += data.users.failed || 0;
    }
    if (data.groups) {
      target.groups.success += data.groups.success || 0;
      target.groups.skipped += data.groups.skipped || 0;
      target.groups.failed += data.groups.failed || 0;
    }
    if (data.events) {
      target.events.success += data.events.success || 0;
      target.events.skipped += data.events.skipped || 0;
      target.events.failed += data.events.failed || 0;
    }
    if (data.assignments) {
      target.assignments.success += data.assignments.success || 0;
      target.assignments.skipped += data.assignments.skipped || 0;
      target.assignments.failed += data.assignments.failed || 0;
    }
    if (data.errors) {
      target.errors = target.errors.concat(data.errors);
    }
  },

  // ============================================
  // 匯入執行方法
  // ============================================

  /**
   * 匯入人員資料
   */
  _importUsers: function(users, skipDuplicates) {
    const results = {
      success: 0,
      skipped: 0,
      failed: 0,
      updated: 0,
      errors: [],
      imported: []
    };

    // 取得現有人員以檢查重複（建立姓名到人員資料的映射）
    const existingUsers = UserService.getAll();
    const existingUserMap = new Map(); // name -> user data

    if (existingUsers.success) {
      existingUsers.data.forEach(u => {
        existingUserMap.set(u.name, u);
      });
    }

    users.forEach((user, index) => {
      const cleanedName = this.cleanName(user.name);
      if (!cleanedName) {
        results.failed++;
        results.errors.push({ row: index + 1, error: '姓名為空' });
        return;
      }

      // 檢查是否已存在
      const existingUser = existingUserMap.get(cleanedName);

      if (existingUser) {
        // 人員已存在 - 合併技能
        const existingSkills = existingUser.skills || [];
        const newSkills = user.skills || [];

        // 合併技能並去重
        const mergedSkills = [...new Set([...existingSkills, ...newSkills])];

        // 檢查是否有新增技能
        const hasNewSkills = newSkills.some(skill => !existingSkills.includes(skill));

        if (hasNewSkills) {
          // 更新人員技能
          const updateResult = UserService.update(existingUser.userId, {
            skills: mergedSkills
          });

          if (updateResult.success) {
            results.updated++;
            results.imported.push({
              userId: existingUser.userId,
              name: cleanedName,
              action: 'updated',
              addedSkills: newSkills.filter(skill => !existingSkills.includes(skill))
            });
          } else {
            results.failed++;
            results.errors.push({
              row: index + 1,
              name: cleanedName,
              error: '更新技能失敗: ' + updateResult.error
            });
          }
        } else {
          // 技能已存在，跳過
          results.skipped++;
        }
      } else {
        // 人員不存在 - 建立新人員
        const createResult = UserService.create({
          name: cleanedName,
          gender: user.gender || 'M',
          classLevel: user.classLevel || '新民班',
          region: user.region || '',
          skills: user.skills || [],
          status: '在職'
        });

        if (createResult.success) {
          results.success++;
          results.imported.push({
            userId: createResult.data.userId,
            name: cleanedName,
            action: 'created'
          });

          // 更新映射表
          existingUserMap.set(cleanedName, {
            userId: createResult.data.userId,
            name: cleanedName,
            skills: user.skills || []
          });
        } else {
          results.failed++;
          results.errors.push({
            row: index + 1,
            name: cleanedName,
            error: createResult.error
          });
        }
      }
    });

    return { users: results };
  },

  /**
   * 匯入人員和群組資料
   */
  _importUsersAndGroups: function(parseResult, skipDuplicates) {
    const results = {
      users: { success: 0, skipped: 0, failed: 0, errors: [] },
      groups: { success: 0, skipped: 0, failed: 0, errors: [] }
    };

    // 先匯入人員
    if (parseResult.users) {
      const userResults = this._importUsers(parseResult.users, skipDuplicates);
      results.users = userResults.users;
    }

    // 清除快取以取得最新人員資料
    this.clearUserCache();

    // 匯入群組
    if (parseResult.groups) {
      const groupSheet = getSheet(CONFIG.SHEETS.GROUPS);
      const existingData = groupSheet.getDataRange().getValues();
      const existingGroupIds = new Set();

      if (existingData.length > 1) {
        for (let i = 1; i < existingData.length; i++) {
          existingGroupIds.add(existingData[i][0]);
        }
      }

      parseResult.groups.forEach((group, index) => {
        // 檢查重複
        if (skipDuplicates && existingGroupIds.has(group.groupId)) {
          results.groups.skipped++;
          return;
        }

        // 將成員轉換為 UserID 和角色
        const memberIds = [];
        const memberRoles = [];
        
        if (group.members) {
          group.members.forEach(member => {
            // 支援新格式（物件）和舊格式（字串）
            const memberName = typeof member === 'object' ? member.name : member;
            const memberRole = typeof member === 'object' ? member.role : null;
            
            const userId = this.findUserIdByName(memberName);
            if (userId) {
              memberIds.push(userId);
              if (memberRole) {
                memberRoles.push({ userId: userId, role: memberRole });
              }
            }
          });
        }

        // 查找負責人 ID
        let leaderId = '';
        if (group.leader) {
          leaderId = this.findUserIdByName(group.leader) || '';
        }

        // 寫入群組（新格式包含成員角色）
        try {
          const newRow = [
            group.groupId,
            group.name,
            group.region || '',
            leaderId,
            JSON.stringify(memberIds),
            JSON.stringify(memberRoles),
            group.description || ''
          ];
          groupSheet.appendRow(newRow);
          results.groups.success++;
          existingGroupIds.add(group.groupId);
        } catch (e) {
          results.groups.failed++;
          results.groups.errors.push({
            row: index + 1,
            group: group.name,
            error: e.message
          });
        }
      });
    }

    return results;
  },

  /**
   * 匯入活動資料
   */
  _importEvents: function(events, skipDuplicates) {
    const results = {
      success: 0,
      skipped: 0,
      failed: 0,
      errors: [],
      imported: []
    };

    // 取得現有活動以檢查重複
    const existingEvents = EventService.getAll();
    const existingKeys = new Set();

    if (existingEvents.success) {
      existingEvents.data.forEach(e => {
        existingKeys.add(e.date + '|' + e.name);
      });
    }

    events.forEach((event, index) => {
      const key = event.date + '|' + event.name;

      // 檢查重複
      if (skipDuplicates && existingKeys.has(key)) {
        results.skipped++;
        return;
      }

      // 自動匹配班別（如果尚未設定）
      if (!event.shiftConfigId) {
        const matchedVenue = matchVenueByName(event.name);
        if (matchedVenue) {
          event.shiftConfigId = matchedVenue;
        }
      }

      // 建立活動
      const createResult = EventService.create(event);

      if (createResult.success) {
        results.success++;
        results.imported.push({
          eventId: createResult.data.eventId,
          name: event.name,
          date: event.date
        });
        existingKeys.add(key);
      } else {
        results.failed++;
        results.errors.push({
          row: index + 1,
          event: event,
          error: createResult.error
        });
      }
    });

    return { events: results };
  },

  /**
   * 匯入活動和排班資料
   * 支援同時匯入人員資料（如禮節辦道表）
   */
  _importEventsAndAssignments: function(parseResult, skipDuplicates) {
    const results = {
      users: { success: 0, skipped: 0, failed: 0, updated: 0, errors: [] },
      events: { success: 0, skipped: 0, failed: 0, errors: [] },
      assignments: { success: 0, skipped: 0, failed: 0, errors: [] }
    };

    // 如果有人員資料，先匯入人員
    if (parseResult.users && parseResult.users.length > 0) {
      const userResults = this._importUsers(parseResult.users, skipDuplicates);
      results.users = userResults.users;

      // 清除人員快取以取得最新資料
      this.clearUserCache();
    }

    // 使用批次方式建立活動（同時取得 eventIdMap）
    let eventIdMap = new Map();
    if (parseResult.events && parseResult.events.length > 0) {
      const batchResult = EventService.createBatch(parseResult.events, skipDuplicates);
      results.events.success = batchResult.created;
      results.events.skipped = batchResult.skipped;
      eventIdMap = batchResult.eventIdMap;
    } else {
      // 沒有新活動，但仍需載入現有活動的 eventIdMap
      const existingEvents = EventService.getAll();
      if (existingEvents.success) {
        existingEvents.data.forEach(e => {
          eventIdMap.set(e.date + '|' + e.name, e.eventId);
        });
      }
    }

    // 匯入排班（使用批次處理以提升效能）
    if (parseResult.assignments && parseResult.assignments.length > 0) {
      // 先收集所有要建立的排班資料
      const assignmentsToCreate = [];
      let notFoundUserCount = 0;

      parseResult.assignments.forEach((assignment, index) => {
        // 查找對應的 EventID
        const eventKey = assignment.date + '|' + assignment.eventName;
        let eventId = eventIdMap.get(eventKey);

        // 如果找不到完全匹配，嘗試多種匹配策略
        if (!eventId) {
          const assignmentName = assignment.eventName || '';
          
          // 策略1：嘗試用日期 + 關鍵字匹配（明理班/禮節）
          for (const [key, id] of eventIdMap.entries()) {
            if (key.startsWith(assignment.date + '|')) {
              const eventName = key.split('|')[1] || '';
              // 檢查名稱是否有交集（部分匹配）
              if ((assignmentName.includes('明理班') && eventName.includes('明理班')) ||
                  (assignmentName.includes('禮節') && eventName.includes('禮節'))) {
                eventId = id;
                break;
              }
            }
          }
        }

        // 策略2：如果排班來自禮節辦道，且活動名稱包含"開班"，嘗試匹配
        if (!eventId && assignment.eventName) {
          for (const [key, id] of eventIdMap.entries()) {
            if (key.startsWith(assignment.date + '|')) {
              const eventName = key.split('|')[1] || '';
              // 任一方包含"開班"或"明理"時視為匹配
              if ((assignment.eventName.includes('開班') && eventName.includes('明理')) ||
                  (assignment.eventName.includes('明理') && eventName.includes('開班')) ||
                  (assignment.eventName.includes('明理班') && eventName.includes('明理班'))) {
                eventId = id;
                break;
              }
            }
          }
        }

        // 策略3：同日期任意活動（最後手段，僅限禮節類型）
        if (!eventId && (assignment.eventName?.includes('禮節') || assignment.eventName?.includes('明理'))) {
          for (const [key, id] of eventIdMap.entries()) {
            if (key.startsWith(assignment.date + '|')) {
              eventId = id;
              break;
            }
          }
        }

        if (!eventId) {
          results.assignments.failed++;
          // 顯示更多除錯資訊
          const sameDate = [];
          for (const [key, id] of eventIdMap.entries()) {
            if (key.startsWith(assignment.date + '|')) {
              sameDate.push(key.split('|')[1]);
            }
          }
          results.assignments.errors.push({
            row: index + 1,
            error: '找不到對應的活動: ' + eventKey + (sameDate.length > 0 ? ' (同日期活動: ' + sameDate.join(', ') + ')' : ' (該日期無活動)')
          });
          return;
        }

        // 新格式：使用 userName（單一人員）
        if (assignment.userName) {
          let userId = this.findUserIdByName(assignment.userName);
          
          // 如果找不到使用者，自動建立一般人員
          if (!userId) {
            const createResult = UserService.create({
              name: assignment.userName,
              gender: 'M',  // 預設乾道，之後可手動修改
              status: '在職'
            });
            if (createResult.success) {
              userId = createResult.data.userId;
              Logger.log('自動建立人員: ' + assignment.userName + ' -> ' + userId);
              // 清除快取讓下次能找到
              this.clearUserCache();
            }
          }
          
          if (userId) {
            assignmentsToCreate.push({
              eventId: eventId,
              userId: userId,
              workType: assignment.workType || '未分類',
              roles: assignment.roles || [],
              assignedRegion: assignment.assignedRegion || '',
              status: '待確認',
              lockedBy: 'IMPORT'
            });
          } else {
            notFoundUserCount++;
            Logger.log('無法建立排班，無法建立使用者: ' + assignment.userName);
          }
        }
        // 舊格式：使用 userNames（多人名字串）
        else if (assignment.userNames) {
          const names = this.explodeNames(assignment.userNames);
          names.forEach(name => {
            let userId = this.findUserIdByName(name);
            
            // 如果找不到使用者，自動建立一般人員
            if (!userId) {
              const createResult = UserService.create({
                name: name,
                gender: 'M',  // 預設乾道，之後可手動修改
                status: '在職'
              });
              if (createResult.success) {
                userId = createResult.data.userId;
                Logger.log('自動建立人員: ' + name + ' -> ' + userId);
                // 清除快取讓下次能找到
                this.clearUserCache();
              }
            }
            
            if (userId) {
              assignmentsToCreate.push({
                eventId: eventId,
                userId: userId,
                workType: assignment.workType || '未分類',
                roles: assignment.roles || (assignment.role ? [assignment.role] : []),
                assignedRegion: assignment.assignedRegion || '',
                status: '待確認',
                lockedBy: 'MANUAL_IMPORT'
              });
            } else {
              notFoundUserCount++;
            }
          });
        }
        // 群組指派
        else if (assignment.groupCodes) {
          assignment.groupCodes.forEach(groupCode => {
            // 使用新方法取得成員及其角色
            const membersWithRoles = this.getGroupMembersWithRoles(groupCode);
            
            if (membersWithRoles.length > 0) {
              membersWithRoles.forEach(member => {
                // 基礎角色列表
                const baseRoles = assignment.roles || (assignment.role ? [assignment.role] : []);
                
                // 如果成員有特定角色，加入角色列表
                const memberRoles = [...baseRoles];
                if (member.role && !memberRoles.includes(member.role)) {
                  memberRoles.push(member.role);
                }
                
                assignmentsToCreate.push({
                  eventId: eventId,
                  userId: member.userId,
                  workType: assignment.workType || '未分類',
                  roles: memberRoles,
                  assignedRegion: assignment.assignedRegion || '',
                  status: '待確認',
                  lockedBy: 'GROUP_IMPORT'
                });
              });
            } else {
              // 嘗試用舊方法取得
              const memberIds = this.getGroupMemberIds(groupCode);
              if (memberIds.length > 0) {
                memberIds.forEach(userId => {
                  assignmentsToCreate.push({
                    eventId: eventId,
                    userId: userId,
                    workType: assignment.workType || '未分類',
                    roles: assignment.roles || (assignment.role ? [assignment.role] : []),
                    assignedRegion: assignment.assignedRegion || '',
                    status: '待確認',
                    lockedBy: 'GROUP_IMPORT'
                  });
                });
              } else {
                // 建立虛擬人員
                const virtualUserResult = UserService.getOrCreateVirtualUser(groupCode, '班別');
                if (virtualUserResult.success) {
                  assignmentsToCreate.push({
                    eventId: eventId,
                    userId: virtualUserResult.data.userId,
                    workType: assignment.workType || '未分類',
                    roles: assignment.roles || (assignment.role ? [assignment.role] : []),
                    assignedRegion: assignment.assignedRegion || '',
                    status: '待確認',
                    lockedBy: 'IMPORT'
                  });
                }
              }
            }
          });
        }
        // 班別/區域指派
        else if (assignment.assignedUnit) {
          const unitType = assignment.unitType === 'class' ? '班別' : '區域';
          const virtualUserResult = UserService.getOrCreateVirtualUser(assignment.assignedUnit, unitType);
          if (virtualUserResult.success) {
            assignmentsToCreate.push({
              eventId: eventId,
              userId: virtualUserResult.data.userId,
              workType: assignment.workType || '未分類',
              roles: assignment.roles || (assignment.role ? [assignment.role] : []),
              assignedRegion: assignment.assignedRegion || '',
              status: '待確認',
              lockedBy: 'IMPORT'
            });
          }
        }
      });

      // 批次建立排班
      if (assignmentsToCreate.length > 0) {
        const batchResult = AssignmentService.createBatch(assignmentsToCreate, skipDuplicates);
        results.assignments.success = batchResult.created;
        results.assignments.skipped = batchResult.skipped;
        if (batchResult.errors.length > 0) {
          results.assignments.failed += batchResult.errors.length;
          results.assignments.errors = results.assignments.errors.concat(batchResult.errors);
        }
      }

      if (notFoundUserCount > 0) {
        Logger.log('有 ' + notFoundUserCount + ' 筆排班因找不到人員而跳過');
      }
    }

    return results;
  },

  // ============================================
  // 私有方法 - 分析工具
  // ============================================

  /**
   * 分析表頭
   */
  _analyzeHeaders: function(data) {
    let headerRow = 0;

    for (let i = 0; i < Math.min(10, data.length); i++) {
      const row = data[i];
      const nonEmptyStrings = row.filter(cell =>
        typeof cell === 'string' && cell.trim() !== ''
      ).length;

      if (nonEmptyStrings >= 2) {
        headerRow = i;
        break;
      }
    }

    return {
      headerRow: headerRow,
      headers: data[headerRow] || []
    };
  },

  /**
   * 偵測適合的範本
   */
  _detectTemplate: function(sheetName, headers) {
    const lowerName = sheetName.toLowerCase();
    const headerStr = headers.join(' ').toLowerCase();

    for (const [key, template] of Object.entries(this.TEMPLATES)) {
      for (const pattern of template.detectPatterns) {
        if (lowerName.includes(pattern.toLowerCase()) ||
            headerStr.includes(pattern.toLowerCase())) {
          return key;
        }
      }
    }

    return 'calendar';
  },

  // ============================================
  // 私有方法 - 各種解析器
  // ============================================

  /**
   * 解析行事曆格式工作表
   */
  _parseCalendarSheet: function(sheet, template, isPreview) {
    const data = sheet.getDataRange().getValues();
    const headerAnalysis = this._analyzeHeaders(data);
    const headers = headerAnalysis.headers;
    const startRow = headerAnalysis.headerRow + 1;

    const events = [];
    const mapping = template.columnMapping;

    // 檢測是否為天達行事曆格式
    const tiandaDetect = this._detectTiandaCalendarFormat(headers, data, startRow);

    if (tiandaDetect.isTianda) {
      return this._parseTiandaCalendarSheet(data, tiandaDetect.dataStartRow, template, tiandaDetect.columnIndices);
    }

    // 建立欄位索引
    const colIndex = {};
    headers.forEach((header, index) => {
      const normalized = String(header).trim();
      if (mapping[normalized]) {
        colIndex[mapping[normalized]] = index;
      }
      colIndex[normalized] = index;
    });

    // 解析資料列
    for (let i = startRow; i < data.length; i++) {
      const row = data[i];

      let dateValue = null;

      if (colIndex.date !== undefined) {
        dateValue = row[colIndex.date];
      }

      if (!dateValue) {
        for (let j = 0; j < row.length; j++) {
          if (row[j] instanceof Date) {
            dateValue = row[j];
            break;
          }
        }
      }

      if (!dateValue || (!(dateValue instanceof Date) && !this._isValidDateString(dateValue))) {
        continue;
      }

      let formattedDate;
      if (dateValue instanceof Date) {
        formattedDate = Utilities.formatDate(dateValue, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      } else {
        formattedDate = this._parseDate(dateValue);
      }

      if (!formattedDate) continue;

      let eventName = '';
      if (colIndex.name !== undefined) {
        eventName = String(row[colIndex.name] || '').trim();
      }

      if (!eventName) {
        const textCols = row.filter((cell, idx) =>
          idx !== colIndex.date &&
          typeof cell === 'string' &&
          cell.trim() !== ''
        );
        eventName = textCols.join(' - ').trim();
      }

      if (!eventName) {
        eventName = '未命名活動';
      }

      const event = {
        name: eventName,
        date: formattedDate,
        type: template.defaultValues.type,
        priority: template.defaultValues.priority,
        notes: colIndex.notes !== undefined ? String(row[colIndex.notes] || '') : '',
        lunarDate: colIndex.lunarDate !== undefined ? String(row[colIndex.lunarDate] || '') : ''
      };

      events.push(event);
    }

    // 返回格式與其他解析器一致，使用 events 而非 data
    return { success: true, events: events };
  },

  /**
   * 檢測是否為天達行事曆格式
   */
  _detectTiandaCalendarFormat: function(headers, data, startRow) {
    let headerRowIndex = -1;
    let columnIndices = {
      year: -1,
      month: -1,
      day: -1,
      eventName: -1,
      notes: -1
    };

    for (let i = 0; i < Math.min(20, data.length); i++) {
      const row = data[i];
      if (!row) continue;

      let foundYear = false;
      let foundMonth = false;
      let foundDay = false;

      for (let j = 0; j < row.length; j++) {
        const cellValue = String(row[j] || '').trim();

        if (cellValue === '年' || cellValue.includes('民國') || cellValue === '西元年') {
          columnIndices.year = j;
          foundYear = true;
        } else if (cellValue === '月') {
          columnIndices.month = j;
          foundMonth = true;
        } else if (cellValue === '日') {
          columnIndices.day = j;
          foundDay = true;
        } else if (cellValue === '行事內容' || cellValue.includes('行事') || cellValue === '活動內容' || cellValue === '內容') {
          columnIndices.eventName = j;
        } else if (cellValue.includes('負責單位') || cellValue.includes('地點') || cellValue === '負責單位（地點）') {
          columnIndices.notes = j;
        }
      }

      if (foundYear && foundMonth && foundDay) {
        headerRowIndex = i;
        break;
      }
    }

    if (headerRowIndex === -1) {
      return { isTianda: false, dataStartRow: startRow, columnIndices: null };
    }

    const dataStartRow = headerRowIndex + 1;

    for (let i = dataStartRow; i < Math.min(dataStartRow + 5, data.length); i++) {
      const row = data[i];
      if (!row) continue;

      const yearValue = row[columnIndices.year];
      const monthValue = row[columnIndices.month];
      const dayValue = row[columnIndices.day];

      const yearNum = parseInt(yearValue);
      if (yearNum >= 100 && yearNum <= 150) {
        const monthNum = parseInt(monthValue);
        if (monthNum >= 1 && monthNum <= 12) {
          const dayStr = String(dayValue || '');
          if (/^\d+/.test(dayStr)) {
            return {
              isTianda: true,
              dataStartRow: dataStartRow,
              columnIndices: columnIndices
            };
          }
        }
      }
    }

    return { isTianda: false, dataStartRow: startRow, columnIndices: null };
  },

  /**
   * 解析天達行事曆特殊格式
   */
  _parseTiandaCalendarSheet: function(data, dataStartRow, template, columnIndices) {
    const events = [];

    if (!columnIndices) {
      const detect = this._detectTiandaCalendarFormat([], data, 0);
      if (!detect.isTianda || !detect.columnIndices) {
        return { success: false, error: '無法偵測天達行事曆格式的欄位配置' };
      }
      columnIndices = detect.columnIndices;
      dataStartRow = detect.dataStartRow;
    }

    const yearCol = columnIndices.year;
    const monthCol = columnIndices.month;
    const dayCol = columnIndices.day;
    const eventNameCol = columnIndices.eventName;
    const notesCol = columnIndices.notes;

    for (let i = dataStartRow; i < data.length; i++) {
      const row = data[i];
      if (!row) continue;

      const yearValue = row[yearCol];
      const monthValue = row[monthCol];
      const dayValue = row[dayCol];

      const rocYear = parseInt(yearValue);
      const month = parseInt(monthValue);
      const dayStr = String(dayValue || '').trim();

      if (isNaN(rocYear) || isNaN(month)) continue;
      if (rocYear < 100 || rocYear > 150) continue;
      if (month < 1 || month > 12) continue;
      if (!dayStr || !/^\d+/.test(dayStr)) continue;

      const westernYear = rocYear + 1911;
      const dayRange = this._parseDayRange(dayStr);

      if (!dayRange) continue;

      let eventName = '';
      if (eventNameCol >= 0) {
        eventName = String(row[eventNameCol] || '').trim();
      }

      if (!eventName) {
        for (let j = 0; j < row.length; j++) {
          if (j === yearCol || j === monthCol || j === dayCol || j === notesCol) continue;
          const cellValue = String(row[j] || '').trim();
          if (cellValue && cellValue.length > 0) {
            eventName = cellValue;
            break;
          }
        }
      }

      if (!eventName) {
        eventName = '未命名活動';
      }

      let notes = '';
      if (notesCol >= 0) {
        notes = String(row[notesCol] || '').trim();
      }

      const startDay = dayRange.start;
      const endDay = dayRange.end;

      const startDate = this._formatDateString(westernYear, month, startDay);
      const endDate = dayRange.isRange ? this._formatDateString(westernYear, month, endDay) : startDate;

      if (!startDate) continue;

      const event = {
        name: eventName,
        date: startDate,
        endDate: endDate,
        type: template.defaultValues.type,
        priority: template.defaultValues.priority,
        notes: notes
      };

      events.push(event);
    }

    // 返回格式與其他解析器一致，使用 events 而非 data
    return { success: true, events: events };
  },

  /**
   * 解析廚務分組表
   */
  _parseKitchenGroupSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const users = [];
    const groups = [];
    const userSet = new Set();

    // 廚務分組表格式：區域 | 組別 | 主廚 | 大廚 | 二廚
    const headerAnalysis = this._analyzeHeaders(data);
    const headers = headerAnalysis.headers;
    const startRow = headerAnalysis.headerRow + 1;

    // 找出欄位索引
    const colIndex = {};
    headers.forEach((header, index) => {
      const h = String(header).trim();
      colIndex[h] = index;
    });

    let currentRegion = '';
    let groupNumber = 0;

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];

      // 取得區域（如果有）
      const regionCol = colIndex['區域'] !== undefined ? colIndex['區域'] : 0;
      if (row[regionCol] && String(row[regionCol]).trim()) {
        currentRegion = String(row[regionCol]).trim();
      }

      // 取得組別
      const groupCol = colIndex['組別'] !== undefined ? colIndex['組別'] : colIndex['廚務組'] !== undefined ? colIndex['廚務組'] : 1;
      const groupValue = String(row[groupCol] || '').trim();

      // 解析組別號碼
      const groupMatch = groupValue.match(/(\d+)/);
      if (groupMatch) {
        groupNumber = parseInt(groupMatch[1]);
      } else if (!groupValue && groupNumber > 0) {
        // 空的組別欄位，使用前一個組別
      } else {
        continue;
      }

      const groupId = 'KITCHEN_' + groupNumber;
      const groupName = '廚務第' + groupNumber + '組';

      const groupMembers = [];
      let groupLeader = '';

      // 解析主廚
      const chefCol = colIndex['主廚'] !== undefined ? colIndex['主廚'] : -1;
      if (chefCol >= 0) {
        const chefNames = this.explodeNames(row[chefCol]);
        chefNames.forEach(name => {
          if (!userSet.has(name)) {
            users.push({
              name: name,
              gender: 'M',
              region: currentRegion,
              skills: ['廚務', '主廚']
            });
            userSet.add(name);
          }
          groupMembers.push({ name: name, role: '主廚' });
          if (!groupLeader) groupLeader = name;
        });
      }

      // 解析大廚
      const headChefCol = colIndex['大廚'] !== undefined ? colIndex['大廚'] : -1;
      if (headChefCol >= 0) {
        const headChefNames = this.explodeNames(row[headChefCol]);
        headChefNames.forEach(name => {
          if (!userSet.has(name)) {
            users.push({
              name: name,
              gender: 'M',
              region: currentRegion,
              skills: ['廚務', '大廚']
            });
            userSet.add(name);
          }
          groupMembers.push({ name: name, role: '大廚' });
        });
      }

      // 解析二廚
      const sousChefCol = colIndex['二廚'] !== undefined ? colIndex['二廚'] : -1;
      if (sousChefCol >= 0) {
        const sousChefNames = this.explodeNames(row[sousChefCol]);
        sousChefNames.forEach(name => {
          if (!userSet.has(name)) {
            users.push({
              name: name,
              gender: 'M',
              region: currentRegion,
              skills: ['廚務', '二廚']
            });
            userSet.add(name);
          }
          groupMembers.push({ name: name, role: '二廚' });
        });
      }

      // 建立或更新群組
      const existingGroupIndex = groups.findIndex(g => g.groupId === groupId);
      if (existingGroupIndex >= 0) {
        groups[existingGroupIndex].members = groups[existingGroupIndex].members.concat(groupMembers);
        if (!groups[existingGroupIndex].leader && groupLeader) {
          groups[existingGroupIndex].leader = groupLeader;
        }
      } else if (groupMembers.length > 0) {
        groups.push({
          groupId: groupId,
          name: groupName,
          region: currentRegion,
          leader: groupLeader,
          members: groupMembers,
          description: '廚務組'
        });
      }
    }

    return { success: true, users: users, groups: groups };
  },

  /**
   * 解析服務分組表
   */
  _parseServiceGroupSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const users = [];
    const groups = [];
    const userSet = new Set();

    // 服務分組表格式：區域 | 組別 | 小組長 | 組員
    const headerAnalysis = this._analyzeHeaders(data);
    const headers = headerAnalysis.headers;
    const startRow = headerAnalysis.headerRow + 1;

    // 找出欄位索引
    const colIndex = {};
    headers.forEach((header, index) => {
      const h = String(header).trim();
      colIndex[h] = index;
    });

    let currentRegion = '';

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];

      // 取得區域
      const regionCol = colIndex['區域'] !== undefined ? colIndex['區域'] : 0;
      if (row[regionCol] && String(row[regionCol]).trim()) {
        currentRegion = String(row[regionCol]).trim();
      }

      // 取得組別
      const groupCol = colIndex['組別'] !== undefined ? colIndex['組別'] : colIndex['服務組'] !== undefined ? colIndex['服務組'] : 1;
      const groupValue = String(row[groupCol] || '').trim();

      // 解析組別代碼 (A-I)
      const groupMatch = groupValue.match(/([A-I])/i);
      if (!groupMatch) continue;

      const groupLetter = groupMatch[1].toUpperCase();
      const groupId = 'SERVICE_' + groupLetter;
      const groupName = '服務' + groupLetter + '組';

      const groupMembers = [];
      let groupLeader = '';

      // 解析小組長
      const leaderCol = colIndex['小組長'] !== undefined ? colIndex['小組長'] : colIndex['組長'] !== undefined ? colIndex['組長'] : -1;
      if (leaderCol >= 0) {
        const leaderNames = this.explodeNames(row[leaderCol]);
        leaderNames.forEach(name => {
          if (!userSet.has(name)) {
            users.push({
              name: name,
              gender: 'M',
              region: currentRegion,
              skills: ['服務', '小組長']
            });
            userSet.add(name);
          }
          groupMembers.push({ name: name, role: '小組長' });
          if (!groupLeader) groupLeader = name;
        });
      }

      // 解析組員
      const memberCol = colIndex['組員'] !== undefined ? colIndex['組員'] : colIndex['成員'] !== undefined ? colIndex['成員'] : -1;
      if (memberCol >= 0) {
        const memberNames = this.explodeNames(row[memberCol]);
        memberNames.forEach(name => {
          if (!userSet.has(name)) {
            users.push({
              name: name,
              gender: 'M',
              region: currentRegion,
              skills: ['服務']
            });
            userSet.add(name);
          }
          groupMembers.push({ name: name, role: '組員' });
        });
      }

      // 建立或更新群組
      const existingGroupIndex = groups.findIndex(g => g.groupId === groupId);
      if (existingGroupIndex >= 0) {
        groups[existingGroupIndex].members = groups[existingGroupIndex].members.concat(groupMembers);
        if (!groups[existingGroupIndex].leader && groupLeader) {
          groups[existingGroupIndex].leader = groupLeader;
        }
      } else if (groupMembers.length > 0) {
        groups.push({
          groupId: groupId,
          name: groupName,
          region: currentRegion,
          leader: groupLeader,
          members: groupMembers,
          description: '服務組'
        });
      }
    }

    return { success: true, users: users, groups: groups };
  },

  /**
   * 解析輪值人員表
   */
  _parseDutyMembersSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const users = [];
    const userSet = new Set();

    // 輪值人員表格式：組長/組員 在各欄位
    const headerAnalysis = this._analyzeHeaders(data);
    const headers = headerAnalysis.headers;
    const startRow = headerAnalysis.headerRow + 1;

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];

      for (let j = 0; j < row.length; j++) {
        const cellValue = String(row[j] || '').trim();
        if (!cellValue) continue;

        const names = this.explodeNames(cellValue);
        const header = String(headers[j] || '').trim();
        const isLeader = header.includes('組長') || header.includes('負責');

        names.forEach(name => {
          if (!userSet.has(name)) {
            const skills = ['輪值'];
            if (isLeader) skills.push('輪值組長');

            users.push({
              name: name,
              gender: 'M',
              region: '',
              skills: skills
            });
            userSet.add(name);
          }
        });
      }
    }

    return { success: true, users: users };
  },

  /**
   * 解析服務工作彙總表
   *
   * 支援天達堂特殊格式：
   * - 雙層表頭：第一列是大分類（日期合併儲存格、內容、廚務、服務...），第二列是細項（年、月、日、星期、農曆）
   * - 日期分成三欄：年（民國年）、月、日
   * - 日期可能包含範圍，如 "3~4"、"24~25"
   */
  _parseServiceSummarySheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const events = [];
    const assignments = [];

    if (data.length === 0) {
      return { success: true, events: [], assignments: [] };
    }

    // 分析表頭結構
    const headerInfo = this._analyzeServiceSummaryHeaders(data);

    Logger.log('服務彙總表解析 - 表頭分析結果:');
    Logger.log('  表頭列: ' + (headerInfo.headerRow + 1));
    Logger.log('  資料起始列: ' + (headerInfo.dataStartRow + 1));
    Logger.log('  日期格式: ' + headerInfo.dateFormat);
    Logger.log('  表頭: ' + JSON.stringify(headerInfo.headers.slice(0, 12)));

    const headers = headerInfo.headers;
    const startRow = headerInfo.dataStartRow;

    // 資料欄位起始索引（跳過日期相關欄位）
    const dataColStart = headerInfo.dateFormat === 'split' ? 5 : 1;

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];

      // 解析日期
      let formattedDates = [];

      if (headerInfo.dateFormat === 'split') {
        // 分離格式：年(C0)、月(C1)、日(C2)
        formattedDates = this._parseServiceSummarySplitDate(row[0], row[1], row[2]);
      } else {
        // 單一欄位格式
        const dateValue = row[headerInfo.dateColIndex];
        const parsed = this._parseServiceSummaryDate(dateValue, options?.year || new Date().getFullYear());
        if (parsed) {
          formattedDates = Array.isArray(parsed) ? parsed : [parsed];
        }
      }

      if (formattedDates.length === 0) continue;

      // 取得活動內容（如果有內容欄）
      const contentColIndex = headerInfo.contentColIndex;
      const eventContent = contentColIndex >= 0 ? String(row[contentColIndex] || '').trim() : '';

      // 處理每個工作項目欄位
      for (let j = dataColStart; j < headers.length; j++) {
        const cellValue = row[j];
        const columnName = String(headers[j] || '').trim();

        // 跳過空白欄位名稱或特殊欄位
        if (!columnName) continue;
        if (['日期', '年', '月', '日', '星期', '農曆', '內容'].includes(columnName)) continue;
        if (columnName.startsWith('日期_')) continue;

        if (cellValue && String(cellValue).trim() !== '') {
          const cellStr = String(cellValue).trim();

          // 跳過斜線（表示無）或錯誤引用
          if (cellStr === '/' || cellStr === '-' || cellStr.startsWith('#REF')) continue;

          // 為每個日期建立活動和排班
          formattedDates.forEach(formattedDate => {
            // 使用內容欄的值作為活動名稱
            const activityName = eventContent || columnName;

            events.push({
              name: activityName,
              date: formattedDate,
              type: template.defaultValues.type,
              priority: template.defaultValues.priority,
              notes: columnName + ': ' + cellStr,
              workType: '服務'
            });

            // 根據欄位名稱判斷工作類型
            const workTypeMap = {
              '廚務': '廚務',
              '服務': '服務',
              '洗碗': '服務',
              '插花': '服務',
              '交通指揮': '交通',
              '司機': '交通',
              '接駁': '交通'
            };
            const workType = workTypeMap[columnName] || '服務';

            // 解析指派
            if (columnName === '廚務') {
              const groupCodes = this.parseKitchenGroupNumbers(cellStr);
              if (groupCodes.length > 0) {
                assignments.push({
                  date: formattedDate,
                  eventName: activityName,
                  workType: '廚務',
                  role: '廚務',
                  groupCodes: groupCodes
                });
              }
            } else if (columnName === '服務') {
              const groupCodes = this.parseGroupCodes(cellStr);
              if (groupCodes.length > 0) {
                groupCodes.forEach(gc => {
                  assignments.push({
                    date: formattedDate,
                    eventName: activityName,
                    workType: '服務',
                    role: '服務',
                    groupCodes: gc.codes
                  });
                });
              }
            } else {
              const names = this.explodeNames(cellStr);
              if (names.length > 0 && !['機動', '/'].includes(cellStr)) {
                assignments.push({
                  date: formattedDate,
                  eventName: activityName,
                  workType: workType,
                  role: columnName,
                  userNames: cellStr
                });
              }
            }
          });
        }
      }
    }

    Logger.log('服務彙總表解析完成 - 活動: ' + events.length + ', 排班: ' + assignments.length);

    return { success: true, events: events, assignments: assignments };
  },

  /**
   * 分析服務工作彙總表的表頭結構
   */
  _analyzeServiceSummaryHeaders: function(data) {
    if (data.length === 0) {
      return { headers: [], dataStartRow: 0, dateColIndex: 0, headerRow: 0, dateFormat: 'single', contentColIndex: -1 };
    }

    const row1 = data[0];
    const row2 = data.length > 1 ? data[1] : [];

    // 檢查是否為天達堂特殊格式（日期分離：年、月、日）
    const row2Str = row2.map(c => String(c || '').trim());
    const isSplitDateFormat = row2Str[0] === '年' && row2Str[1] === '月' && row2Str[2] === '日';

    let headers = [];
    let dataStartRow = 2;
    let dateFormat = 'single';
    let contentColIndex = -1;

    if (isSplitDateFormat) {
      dateFormat = 'split';

      for (let j = 0; j < row1.length; j++) {
        const r1 = String(row1[j] || '').trim();
        const r2 = String(row2[j] || '').trim();

        if (j < 5) {
          headers.push(r2 || r1 || '');
        } else {
          headers.push(r1 || r2 || '');
        }
      }

      contentColIndex = headers.indexOf('內容');
      if (contentColIndex === -1) {
        contentColIndex = 5;
      }
    } else {
      const row1HasMerge = row1[0] === '日期' && (!row1[1] || row1[1] === '');
      const row2HasSubHeaders = row2Str.some(h => ['年', '月', '日', '星期'].includes(h));

      if (row1HasMerge || row2HasSubHeaders) {
        for (let j = 0; j < row1.length; j++) {
          const r1 = String(row1[j] || '').trim();
          const r2 = String(row2[j] || '').trim();
          headers.push(r1 || r2 || '');
        }
        dataStartRow = 2;
      } else {
        headers = row1.map(c => String(c || '').trim());
        dataStartRow = 1;
      }
    }

    return {
      headers: headers,
      dataStartRow: dataStartRow,
      dateColIndex: 0,
      headerRow: 0,
      dateFormat: dateFormat,
      contentColIndex: contentColIndex
    };
  },

  /**
   * 解析分離格式的日期（年、月、日分開的欄位）
   * @param {any} yearVal - 民國年或西元年
   * @param {any} monthVal - 月份
   * @param {any} dayVal - 日期（可能包含範圍如 "3~4"）
   * @returns {string[]} 格式化的日期陣列
   */
  _parseServiceSummarySplitDate: function(yearVal, monthVal, dayVal) {
    if (!yearVal && !monthVal && !dayVal) return [];

    // 解析年份（支援民國年）
    let year = 0;
    const yearStr = String(yearVal || '').trim();
    const yearNum = parseInt(yearStr);

    if (!isNaN(yearNum)) {
      if (yearNum < 200) {
        year = yearNum + 1911;
      } else {
        year = yearNum;
      }
    }

    if (year === 0) return [];

    // 解析月份
    const monthStr = String(monthVal || '').trim();
    const month = parseInt(monthStr);
    if (isNaN(month) || month < 1 || month > 12) return [];

    // 解析日期（支援範圍格式如 "3~4"）
    const dayStr = String(dayVal || '').trim();

    const rangeMatch = dayStr.match(/^(\d{1,2})\s*[~\-～]\s*(\d{1,2})$/);
    if (rangeMatch) {
      const startDay = parseInt(rangeMatch[1]);
      const endDay = parseInt(rangeMatch[2]);
      const dates = [];

      for (let d = startDay; d <= endDay; d++) {
        if (d >= 1 && d <= 31) {
          dates.push(this._formatDateString(year, month, d));
        }
      }
      return dates;
    }

    const day = parseInt(dayStr);
    if (isNaN(day) || day < 1 || day > 31) return [];

    return [this._formatDateString(year, month, day)];
  },

  /**
   * 解析服務彙總表的日期值（單一欄位格式）
   */
  _parseServiceSummaryDate: function(dateValue, defaultYear) {
    if (!dateValue) return null;

    if (dateValue instanceof Date) {
      return Utilities.formatDate(dateValue, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }

    const str = String(dateValue).trim();
    if (!str) return null;

    let match = str.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
    if (match) {
      return this._formatDateString(parseInt(match[1]), parseInt(match[2]), parseInt(match[3]));
    }

    match = str.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
    if (match) {
      return this._formatDateString(parseInt(match[3]), parseInt(match[1]), parseInt(match[2]));
    }

    match = str.match(/(\d{1,2})月(\d{1,2})日/);
    if (match) {
      return this._formatDateString(defaultYear, parseInt(match[1]), parseInt(match[2]));
    }

    match = str.match(/^(\d{1,2})[-\/](\d{1,2})$/);
    if (match) {
      const month = parseInt(match[1]);
      const day = parseInt(match[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return this._formatDateString(defaultYear, month, day);
      }
    }

    return null;
  },

  /**
   * 解析輪值表（含跨年邏輯）
   *
   * 欄位對應：
   * - 國曆/日期：活動日期
   * - 農曆：跳過不匯入
   * - 區域：寫入活動 notes，並設為排班的 assignedRegion
   * - 乾/坤：工作類型=輪值，不視為角色
   * - 廚務：工作類型=廚務
   * - 接駁：工作類型=交通，角色=接駁
   * - 導覽：工作類型=服務，角色=導覽
   * - 小組長：工作類型=輪值，角色=小組長
   *
   * 同一人多職時合併角色（同工作類型內）
   */
  _parseDutyRotationSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const events = [];
    const assignments = [];

    // 取得起始年份（預設為 2026）
    let currentYear = (options && options.year) ? parseInt(options.year) : 2026;
    let lastMonth = 0;

    const headerAnalysis = this._analyzeHeaders(data);
    const headers = headerAnalysis.headers;
    const startRow = headerAnalysis.headerRow + 1;

    // 建立欄位索引
    const colIndex = {};
    headers.forEach((header, index) => {
      const normalized = String(header).trim();
      colIndex[normalized] = index;
    });

    // 找出日期欄位
    let dateColIndex = -1;
    const dateKeywords = ['國曆', '日期', '日', 'Date'];
    for (const keyword of dateKeywords) {
      if (colIndex[keyword] !== undefined) {
        dateColIndex = colIndex[keyword];
        break;
      }
    }
    if (dateColIndex === -1) dateColIndex = 0;

    // 找出區域欄位
    let regionColIndex = -1;
    if (colIndex['區域'] !== undefined) {
      regionColIndex = colIndex['區域'];
    }

    // 定義要跳過的欄位（不匯入排班）
    const skipColumns = ['星期', '週別', '農曆', '內容'];

    // 定義欄位名稱到工作類型和角色的映射
    // valueType: 'names' = 人名清單, 'groups' = 廚務組別編號
    const columnMapping = {
      // 輪值相關（工作類型=輪值）- 值為人名
      '輪值': { workType: '輪值', role: null, valueType: 'names' },
      '乾': { workType: '輪值', role: null, valueType: 'names' },
      '坤': { workType: '輪值', role: null, valueType: 'names' },
      '乾道': { workType: '輪值', role: null, valueType: 'names' },
      '坤道': { workType: '輪值', role: null, valueType: 'names' },
      '小組長': { workType: '輪值', role: '小組長', valueType: 'names' },
      '組長': { workType: '輪值', role: '小組長', valueType: 'names' },
      '導覽': { workType: '輪值', role: '導覽', valueType: 'names' }, // 導覽是輪值的角色

      // 廚務相關（工作類型=廚務）- 值為組別編號
      '廚務': { workType: '廚務', role: null, valueType: 'groups' },

      // 交通相關（工作類型=交通）- 值為人名
      '接駁': { workType: '交通', role: '接駁', valueType: 'names' },
      '司機': { workType: '交通', role: '司機', valueType: 'names' }
    };

    // 追蹤當前區域（用於向下繼承）
    let currentRegion = '';
    // 追蹤當前日期（用於處理合併儲存格）
    let lastFormattedDate = null;
    let lastEventIndex = -1;

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];
      const dateValue = row[dateColIndex];

      // 更新區域值
      if (regionColIndex >= 0) {
        const regionValue = String(row[regionColIndex] || '').trim();
        if (regionValue) {
          currentRegion = regionValue;
        }
      }

      // 處理日期 - 支援合併儲存格（日期為空時使用上一個日期）
      let formattedDate = null;
      let isNewEvent = false;
      
      if (dateValue) {
        // 跳過年度標題列（例如：「116年度」、「115年度」）
        const dateStr = String(dateValue).trim();
        if (/^\d{2,3}年度?$/.test(dateStr)) {
          continue;
        }

        let currentMonth;

        if (dateValue instanceof Date) {
          currentMonth = dateValue.getMonth() + 1;
          // 跨年邏輯：月份下降表示跨年
          if (currentMonth < lastMonth) {
            currentYear++;
          }
          lastMonth = currentMonth;
          formattedDate = this._formatDateString(currentYear, currentMonth, dateValue.getDate());
        } else {
          // 嘗試解析「國曆」格式

          // 格式: "4月1日" 或 "4月1日(三)"
          const mdMatch = dateStr.match(/(\d{1,2})月(\d{1,2})日/);
          if (mdMatch) {
            currentMonth = parseInt(mdMatch[1]);
            const day = parseInt(mdMatch[2]);

            // 跨年邏輯
            if (currentMonth < lastMonth) {
              currentYear++;
            }
            lastMonth = currentMonth;

            if (currentMonth >= 1 && currentMonth <= 12 && day >= 1 && day <= 31) {
              formattedDate = this._formatDateString(currentYear, currentMonth, day);
            }
          } else {
            // 格式: "1/5" 或 "2/15"
            const slashMatch = dateStr.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
            if (slashMatch) {
              currentMonth = parseInt(slashMatch[1]);
              const day = parseInt(slashMatch[2]);

              // 跨年邏輯
              if (currentMonth < lastMonth) {
                currentYear++;
              }
              lastMonth = currentMonth;

              if (currentMonth >= 1 && currentMonth <= 12 && day >= 1 && day <= 31) {
                formattedDate = this._formatDateString(currentYear, currentMonth, day);
              }
            }
          }
        }
        
        if (formattedDate) {
          lastFormattedDate = formattedDate;
          isNewEvent = true;
        }
      } else {
        // 日期為空 - 使用上一個日期（合併儲存格情況）
        formattedDate = lastFormattedDate;
      }

      if (!formattedDate) continue;

      // 只有新日期才建立活動
      if (isNewEvent) {
        // 建立活動（區域寫入 notes）
        events.push({
          name: '忠恕輪值',
          date: formattedDate,
          type: template.defaultValues.type,
          priority: template.defaultValues.priority,
          notes: currentRegion ? '負責區域：' + currentRegion : ''
        });
        lastEventIndex = events.length - 1;
      }

      // 用於合併同一人的多個角色（按工作類型分組）
      // 結構: { userName: { workType: { roles: [], assignedRegion: '' } } }
      const userAssignments = {};

      // 用於收集廚務組別指派（非個人指派）
      const groupAssignments = [];

      // 收集人員指派
      for (let j = 0; j < headers.length; j++) {
        if (j === dateColIndex || j === regionColIndex) continue;

        const header = String(headers[j] || '').trim();
        const value = String(row[j] || '').trim();

        // 跳過不需匯入的欄位
        if (!header || !value) continue;
        if (skipColumns.some(skip => header.includes(skip))) continue;

        // 判斷工作類型、角色和值類型
        let workType = '輪值'; // 預設工作類型
        let role = null;
        let valueType = 'names'; // 預設為人名清單

        // 先嘗試精確匹配
        if (columnMapping[header]) {
          workType = columnMapping[header].workType;
          role = columnMapping[header].role;
          valueType = columnMapping[header].valueType || 'names';
        } else {
          // 嘗試部分匹配
          for (const [key, mapping] of Object.entries(columnMapping)) {
            if (header.includes(key)) {
              workType = mapping.workType;
              role = mapping.role;
              valueType = mapping.valueType || 'names';
              break;
            }
          }
        }

        // 根據值類型處理
        if (valueType === 'groups') {
          // 廚務組別：解析組別編號，而非人名
          const groupCodes = this.parseKitchenGroupNumbers(value);
          if (groupCodes.length > 0) {
            groupAssignments.push({
              date: formattedDate,
              eventName: '忠恕輪值',
              workType: workType,
              roles: role ? [role] : [],
              assignedRegion: '',  // 輪值表不記錄負責區域
              groupCodes: groupCodes // 組別代號列表，如 ['KITCHEN_2', 'KITCHEN_3']
            });
          }
        } else {
          // 人名清單：解析人員並分配角色
          const names = this.explodeNames(value);
          names.forEach(name => {
            if (!userAssignments[name]) {
              userAssignments[name] = {};
            }
            if (!userAssignments[name][workType]) {
              userAssignments[name][workType] = {
                roles: [],
                assignedRegion: ''  // 輪值表不記錄負責區域
              };
            }
            // 添加角色（如果有且不重複）
            if (role && !userAssignments[name][workType].roles.includes(role)) {
              userAssignments[name][workType].roles.push(role);
            }
          });
        }
      }

      // 加入廚務組別指派
      groupAssignments.forEach(ga => {
        assignments.push(ga);
      });

      // 將合併後的指派加入 assignments
      for (const [userName, workTypes] of Object.entries(userAssignments)) {
        for (const [workType, data] of Object.entries(workTypes)) {
          assignments.push({
            date: formattedDate,
            eventName: '忠恕輪值',
            workType: workType,
            roles: data.roles,
            assignedRegion: data.assignedRegion,
            userName: userName
          });
        }
      }
    }

    return { success: true, events: events, assignments: assignments };
  },

  /**
   * 解析輪廚表（支援多表格結構）
   *
   * 處理同一工作表中包含多個垂直排列的表格：
   * - 忠恕道院廚務輪值表
   * - 德光廚務/打掃輪值表
   * - 忠恕學院輪廚表
   */
  _parseKitchenRotationSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const events = [];
    const assignments = [];

    // 先分割成多個子表格
    const subTables = this._splitKitchenSubTables(data);

    if (subTables.length === 0) {
      Logger.log('未找到任何子表格');
      return { success: true, events: [], assignments: [] };
    }

    Logger.log('找到 ' + subTables.length + ' 個子表格');

    // 處理每個子表格
    subTables.forEach((table, tableIndex) => {
      Logger.log('處理子表格 ' + (tableIndex + 1) + ': ' + table.title);

      const tableResult = this._parseKitchenSubTable(table, template);
      events.push(...tableResult.events);
      assignments.push(...tableResult.assignments);
    });

    Logger.log('總計: ' + events.length + ' 個活動, ' + assignments.length + ' 筆排班');
    return { success: true, events: events, assignments: assignments };
  },

  /**
   * 分割輪廚表的子表格
   */
  _splitKitchenSubTables: function(data) {
    const subTables = [];
    let currentTable = null;

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const firstCell = String(row[0] || '').trim();

      // 檢測表格標題（包含「年度」和特定關鍵字）
      if (firstCell.match(/^\d{2,3}年度/) &&
          (firstCell.includes('廚務') || firstCell.includes('輪廚') || firstCell.includes('輪值'))) {

        // 保存前一個表格
        if (currentTable && currentTable.dataRows.length > 0) {
          subTables.push(currentTable);
        }

        // 開始新表格
        currentTable = {
          title: firstCell,
          titleRow: i,
          headers: null,
          headerRow: -1,
          dataRows: [],
          location: this._extractLocationFromTitle(firstCell)
        };
        continue;
      }

      // 如果還沒有表格，跳過
      if (!currentTable) continue;

      // 檢測表頭列（包含「年」「月」「日」或「周次」）
      if (currentTable.headers === null) {
        if ((firstCell === '年' || firstCell === '周次') ||
            (row[1] && String(row[1]).trim() === '月')) {
          currentTable.headers = row.map(c => String(c || '').trim());
          currentTable.headerRow = i;
          continue;
        }
      }

      // 已有表頭，收集資料列
      if (currentTable.headers) {
        // 檢查是否是資料列（第一格是數字或「每月」開頭）
        const isDataRow = /^\d+$/.test(firstCell) ||
                          firstCell.startsWith('每月') ||
                          (row[1] && /^\d+$/.test(String(row[1]).trim()));

        // 檢查是否是備註/結束標記
        const isEndMarker = firstCell.startsWith('備註') ||
                           firstCell.match(/^\d+、/) ||  // 如 "1、輪值單位..."
                           firstCell === '';

        if (isDataRow) {
          currentTable.dataRows.push({ rowIndex: i, data: row });
        } else if (isEndMarker && currentTable.dataRows.length > 0) {
          // 遇到備註或空列，結束當前表格資料收集
          // 但不結束表格本身，因為可能還有更多資料
        }
      }
    }

    // 保存最後一個表格
    if (currentTable && currentTable.dataRows.length > 0) {
      subTables.push(currentTable);
    }

    return subTables;
  },

  /**
   * 從標題提取地點名稱
   */
  _extractLocationFromTitle: function(title) {
    if (title.includes('忠恕道院') || title.includes('忠恕會館')) {
      return '忠恕會館';
    }
    if (title.includes('德光')) {
      return '德光';
    }
    if (title.includes('學院') || title.includes('天達分部')) {
      return '忠恕學院';
    }
    return '輪廚';
  },

  /**
   * 解析單個輪廚子表格
   */
  _parseKitchenSubTable: function(table, template) {
    const events = [];
    const assignments = [];
    const headers = table.headers;
    const location = table.location;

    // 確定欄位索引
    const colMap = {};
    headers.forEach((h, idx) => {
      const header = String(h).trim();
      if (header === '年') colMap.year = idx;
      if (header === '月') colMap.month = idx;
      if (header === '日') colMap.day = idx;
      if (header === '周次') colMap.weekCycle = idx;
      if (header === '內容') colMap.content = idx;
      if (header === '廚務' || header.includes('廚務')) colMap.kitchen = idx;
      if (header === '整理環境' || header.includes('服務') || header.includes('打掃')) colMap.cleaning = idx;
      if (header === '廚務負責人') colMap.kitchenPerson = idx;
      if (header === '備註') colMap.notes = idx;
    });

    // 判斷表格類型
    const isWeeklyCycle = colMap.weekCycle !== undefined;  // 學院的「每月第X週」格式
    const hasYearMonthDay = colMap.year !== undefined && colMap.month !== undefined;

    // 取得年份（從資料中推斷或使用預設）
    let baseYear = new Date().getFullYear();
    if (table.title.match(/(\d{2,3})年度/)) {
      const rocYear = parseInt(RegExp.$1);
      baseYear = rocYear + 1911;  // 民國轉西元
    }

    // 處理每列資料
    table.dataRows.forEach(rowInfo => {
      const row = rowInfo.data;

      if (isWeeklyCycle) {
        // 學院格式：每月第X週
        const weekCycle = String(row[colMap.weekCycle] || '').trim();
        const content = String(row[colMap.content] || '').trim();
        const personName = String(row[colMap.kitchenPerson] || '').trim();
        const notes = colMap.notes !== undefined ? String(row[colMap.notes] || '').trim() : '';

        if (weekCycle && personName) {
          // 建立週期性活動
          events.push({
            name: location + '輪廚',
            date: weekCycle,  // 特殊格式，用週期表示
            type: template.defaultValues.type,
            priority: template.defaultValues.priority,
            notes: content + (notes ? ' / ' + notes : ''),
            isRecurring: true,
            recurringPattern: weekCycle
          });

          // 建立排班
          assignments.push({
            date: weekCycle,
            eventName: location + '輪廚',
            workType: '廚務',
            roles: [],
            userName: personName,
            assignedRegion: location
          });

          // 如果備註欄有第二位負責人
          if (notes && !notes.includes('備註')) {
            assignments.push({
              date: weekCycle,
              eventName: location + '輪廚',
              workType: '廚務',
              roles: [],
              userName: notes,
              assignedRegion: location
            });
          }
        }
      } else if (hasYearMonthDay) {
        // 忠恕會館/德光格式：年/月/日
        const year = parseInt(row[colMap.year]) || 0;
        const monthStr = String(row[colMap.month] || '').trim();
        const dayStr = String(row[colMap.day] || '').trim();
        const content = colMap.content !== undefined ? String(row[colMap.content] || '').trim() : '';
        const kitchenValue = colMap.kitchen !== undefined ? String(row[colMap.kitchen] || '').trim() : '';
        const cleaningValue = colMap.cleaning !== undefined ? String(row[colMap.cleaning] || '').trim() : '';

        if (!year || !monthStr || !dayStr) return;

        // 處理民國年
        const westernYear = year > 1900 ? year : year + 1911;

        // 解析日期範圍（如 "22⁓24" 或 "29⁓01"）
        const dates = this._parseKitchenDateRange(westernYear, monthStr, dayStr);

        dates.forEach(dateStr => {
          // 建立活動
          events.push({
            name: location + '輪廚',
            date: dateStr,
            type: template.defaultValues.type,
            priority: template.defaultValues.priority,
            notes: content
          });

          // 廚務組別指派
          if (kitchenValue) {
            const groupCodes = this.parseKitchenGroupNumbers(kitchenValue);
            if (groupCodes.length > 0) {
              assignments.push({
                date: dateStr,
                eventName: location + '輪廚',
                workType: '廚務',
                roles: [],
                groupCodes: groupCodes,
                assignedRegion: location
              });
            }
          }

          // 整理環境/服務組別指派
          if (cleaningValue) {
            // 解析服務區域（如「新莊I」「三重D」）
            assignments.push({
              date: dateStr,
              eventName: location + '輪廚',
              workType: '服務',
              roles: ['環境整理'],
              assignedUnit: cleaningValue,
              unitType: 'area',
              assignedRegion: location
            });
          }
        });
      }
    });

    return { events, assignments };
  },

  /**
   * 解析輪廚日期範圍
   * 處理如 "22⁓24" 或月跨月 "29⁓01"（月份 "4⁓5"）的格式
   */
  _parseKitchenDateRange: function(year, monthStr, dayStr) {
    const dates = [];

    // 解析月份（可能是範圍如 "4⁓5"）
    const monthParts = String(monthStr).split(/[⁓~\-～]/);
    const startMonth = parseInt(monthParts[0]);
    const endMonth = monthParts.length > 1 ? parseInt(monthParts[1]) : startMonth;

    // 解析日期（可能是範圍如 "22⁓24"）
    const dayParts = String(dayStr).split(/[⁓~\-～]/);
    const startDay = parseInt(dayParts[0]);
    const endDay = dayParts.length > 1 ? parseInt(dayParts[1]) : startDay;

    // 生成日期列表
    let currentMonth = startMonth;
    let currentDay = startDay;
    let currentYear = year;

    // 簡單處理：如果結束日小於起始日，表示跨月
    if (endDay < startDay && endMonth > startMonth) {
      // 生成起始月的日期
      const daysInStartMonth = new Date(year, startMonth, 0).getDate();
      for (let d = startDay; d <= daysInStartMonth; d++) {
        dates.push(this._formatDateString(year, startMonth, d));
      }
      // 生成結束月的日期
      for (let d = 1; d <= endDay; d++) {
        dates.push(this._formatDateString(year, endMonth, d));
      }
    } else {
      // 同一個月內的範圍
      for (let d = startDay; d <= endDay; d++) {
        dates.push(this._formatDateString(year, startMonth, d));
      }
    }

    return dates;
  },

  /**
   * 解析禮節辦道表
   *
   * 功能：
   * 1. 匯入人員資料（含技能標記、區域）
   * 2. 查找明理班活動進行合併（禮節會與明理班同一天）
   * 3. 建立排班指派
   *
   * 表頭結構（雙層）：
   * - 第1列：大分類（獻供人員、壇辦人員 等）
   * - 第2列：細項（燒香禮、獻供人員、道義開釋、填表/掛號 等）
   * - 若第2列為空，則使用第1列作為欄位名稱
   */
  _parseRitualSheet: function(sheet, template, isPreview, options) {
    const data = sheet.getDataRange().getValues();
    const events = [];
    const assignments = [];
    const users = [];
    const userSet = new Set(); // 用於追蹤已加入的人員

    // 分析雙層表頭
    const headerInfo = this._analyzeRitualHeaders(data);
    const mergedHeaders = headerInfo.mergedHeaders;
    const dataStartRow = headerInfo.dataStartRow;

    let dateColIndex = 0;
    let locationColIndex = -1;
    let regionColIndex = -1;

    // 從合併後的表頭找出特殊欄位
    for (let i = 0; i < mergedHeaders.length; i++) {
      const header = mergedHeaders[i];
      if (header.includes('日期') || header === '日') {
        dateColIndex = i;
      }
      if (header.includes('地點') || header.includes('場地') || header.includes('場所')) {
        locationColIndex = i;
      }
      if (header === '區域' || header.includes('區域')) {
        regionColIndex = i;
      }
    }

    // 識別角色欄位及其對應技能（使用合併後的表頭）
    const roleColumns = [];
    const roleSkillMap = {
      '上執禮': ['禮節辦道', '上執禮'],
      '下執禮': ['禮節辦道', '下執禮'],
      '跪接': ['禮節辦道', '跪接'],
      '獻供': ['禮節辦道', '獻供'],
      '燒香禮': ['禮節辦道', '獻供', '燒香禮'],
      '獻供人員': ['禮節辦道', '獻供'],
      '三寶講述': ['禮節辦道', '三寶講述'],
      '道義開釋': ['禮節辦道', '壇辦', '道義開釋'],
      '填表': ['禮節辦道', '壇辦', '填表'],
      '掛號': ['禮節辦道', '壇辦', '掛號'],
      '請壇禮': ['禮節辦道', '壇辦', '請壇禮'],
      '辦道禮': ['禮節辦道', '壇辦', '辦道禮'],
      '壇辦': ['禮節辦道', '壇辦'],
      '主禮': ['禮節辦道', '主禮'],
      '禮節': ['禮節辦道']
    };
    const roleKeywords = Object.keys(roleSkillMap);

    mergedHeaders.forEach((header, index) => {
      const h = String(header).trim();
      // 跳過日期、區域等非角色欄位
      if (index === dateColIndex || index === locationColIndex || index === regionColIndex) {
        return;
      }
      // 跳過空白欄位
      if (!h) return;

      // 嘗試匹配角色關鍵字
      for (const keyword of roleKeywords) {
        if (h.includes(keyword)) {
          roleColumns.push({
            index: index,
            role: h,
            skills: roleSkillMap[keyword] || ['禮節辦道']
          });
          return; // 找到就跳出
        }
      }

      // 如果沒有匹配到已知關鍵字，但欄位有值，也當作角色欄位
      // 這樣可以處理未預期的角色名稱
      if (h && !h.includes('日期') && !h.includes('區域') && !h.includes('地點') &&
          !h.includes('備註') && !h.includes('說明')) {
        roleColumns.push({
          index: index,
          role: h,
          skills: ['禮節辦道', h]
        });
      }
    });

    // 預先取得明理班活動（用於查找合併）
    let mingliEvents = [];
    if (!isPreview) {
      try {
        const existingEvents = EventService.getAll();
        if (existingEvents.success) {
          mingliEvents = existingEvents.data.filter(e =>
            e.name && (e.name.includes('明理班') || e.name.includes('禮節'))
          );
        }
      } catch (e) {
        Logger.log('取得明理班活動失敗: ' + e.message);
      }
    }

    // 建立日期到明理班活動的映射
    const mingliEventsByDate = new Map();
    mingliEvents.forEach(e => {
      if (e.date) {
        mingliEventsByDate.set(e.date, e);
      }
    });

    // 追蹤每一列的區域值（用於向下繼承）
    let currentRegion = '';

    for (let i = dataStartRow; i < data.length; i++) {
      const row = data[i];
      const dateValue = row[dateColIndex];

      // 更新區域值（如果有區域欄位且有值）
      if (regionColIndex >= 0) {
        const regionValue = String(row[regionColIndex] || '').trim();
        if (regionValue) {
          currentRegion = regionValue;
        }
      }

      if (!dateValue) continue;

      let formattedDate;
      if (dateValue instanceof Date) {
        formattedDate = Utilities.formatDate(dateValue, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      } else {
        formattedDate = this._parseDate(dateValue);
      }

      if (!formattedDate) continue;

      const location = locationColIndex >= 0 ? String(row[locationColIndex] || '').trim() : '';

      // 檢查是否有對應的明理班活動
      const existingMingliEvent = mingliEventsByDate.get(formattedDate);
      let eventName;
      let shouldCreateEvent = true;

      if (existingMingliEvent) {
        // 使用現有明理班活動，不需要新建活動
        eventName = existingMingliEvent.name;
        shouldCreateEvent = false;
      } else {
        eventName = '禮節辦道' + (location ? ' - ' + location : '');
      }

      // 只有在需要時才建立活動
      if (shouldCreateEvent) {
        events.push({
          name: eventName,
          date: formattedDate,
          type: template.defaultValues.type,
          priority: template.defaultValues.priority,
          notes: location
        });
      }

      // 收集人員並建立角色指派
      roleColumns.forEach(rc => {
        const value = String(row[rc.index] || '').trim();
        if (value) {
          // 拆解姓名並清洗
          const names = this.explodeNames(value);

          // 收集人員資料
          names.forEach(name => {
            if (!userSet.has(name)) {
              users.push({
                name: name,
                gender: 'M', // 預設性別，可能需要後續調整
                region: currentRegion, // 加入區域欄位
                skills: [...rc.skills] // 複製技能陣列避免共用參照
              });
              userSet.add(name);
            } else {
              // 如果人員已存在，合併技能（區域不更新，保留首次匯入的值）
              const existingUser = users.find(u => u.name === name);
              if (existingUser) {
                rc.skills.forEach(skill => {
                  if (!existingUser.skills.includes(skill)) {
                    existingUser.skills.push(skill);
                  }
                });
              }
            }
          });

          // 建立排班指派
          assignments.push({
            date: formattedDate,
            eventName: eventName,
            workType: '禮節',
            role: rc.role,
            roles: [rc.role],
            userNames: value
          });
        }
      });
    }

    return {
      success: true,
      events: events,
      assignments: assignments,
      users: users
    };
  },

  /**
   * 解析服務表（服務2026格式）
   *
   * 表格結構：
   * - 第1列：可能為標題列或合併儲存格
   * - 第2列：活動名稱（各欄對應不同活動）
   * - 第3列：欄位標題（年、月、日、服務、洗碗 等）
   * - 第4列起：資料列
   *
   * 特殊欄位處理：
   * - 年、月、日：組合成日期
   * - 服務：服務組別代號（如 A、B、C）
   * - 洗碗：班別或區域名稱（需要多人）
   */
  _parseServiceSheet: function(sheet, template, isPreview, options) {
    Logger.log('===== 開始解析服務表 =====');
    const data = sheet.getDataRange().getValues();
    const events = [];
    const assignments = [];

    if (data.length < 4) {
      return { success: false, error: '資料列數不足，至少需要4列（標題+活動名稱+欄位名稱+資料）' };
    }

    // 分析表頭結構
    const headerInfo = this._analyzeServiceHeaders(data);
    const {
      columnHeaders,   // 第3列：欄位標題
      dataStartRow,    // 資料起始列
      yearColIndex,
      monthColIndex,
      dayColIndex,
      contentColIndex, // 內容欄位（活動名稱）
      roleColumns      // 排班角色欄位（服務、洗碗等）
    } = headerInfo;

    Logger.log('表頭分析結果：');
    Logger.log('  年欄位索引: ' + yearColIndex);
    Logger.log('  月欄位索引: ' + monthColIndex);
    Logger.log('  日欄位索引: ' + dayColIndex);
    Logger.log('  內容欄位索引: ' + contentColIndex);
    Logger.log('  排班角色欄位: ' + JSON.stringify(roleColumns));

    // 如果沒有找到日期欄位，嘗試其他解析方式
    if (yearColIndex === -1 || monthColIndex === -1 || dayColIndex === -1) {
      // 嘗試使用預設解析
      return this._parseCalendarSheet(sheet, template, isPreview, options);
    }

    // 如果沒有找到內容欄位，返回錯誤
    if (contentColIndex === -1) {
      return { success: false, error: '找不到「內容」欄位，無法識別活動名稱' };
    }

    // 取得預設年份（如果年欄位是固定值）
    let defaultYear = new Date().getFullYear();

    // 解析資料列
    for (let i = dataStartRow; i < data.length; i++) {
      const row = data[i];

      // 取得日期
      let year = row[yearColIndex];
      let month = row[monthColIndex];
      let day = row[dayColIndex];

      // 處理年份（可能是民國年或西元年）
      if (year) {
        year = parseInt(year);
        if (year >= 100 && year <= 200) {
          // 民國年轉西元年
          year = year + 1911;
        } else if (year < 100) {
          // 可能是只有後兩位
          year = 2000 + year;
        }
        defaultYear = year;
      } else {
        year = defaultYear;
      }

      month = parseInt(month);
      day = parseInt(day);

      // 驗證日期
      if (!month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
        continue;
      }

      const formattedDate = this._formatDateString(year, month, day);
      if (!formattedDate) continue;

      // 取得活動名稱（從「內容」欄位）
      const eventName = String(row[contentColIndex] || '').trim();
      if (!eventName) {
        continue; // 沒有活動名稱，跳過此列
      }

      // 建立活動（如果尚未存在）
      const existingEvent = events.find(e => e.date === formattedDate && e.name === eventName);
      if (!existingEvent) {
        events.push({
          name: eventName,
          date: formattedDate,
          type: template.defaultValues.type,
          priority: template.defaultValues.priority,
          notes: ''
        });
      }

      // 處理所有排班角色欄位（服務、洗碗等）
      roleColumns.forEach(roleCol => {
        const value = String(row[roleCol.index] || '').trim();
        if (!value) return; // 沒有值，跳過

        Logger.log('處理排班角色：' + roleCol.role + '，欄位索引：' + roleCol.index + '，值：「' + value + '」');

        // 解析排班單位（服務組別、班別、區域）
        const parseResult = this._parseAssignmentUnits(value);

        if (parseResult.type === 'service') {
          // 服務組別（A-I）
          Logger.log('  → 解析為服務組別：' + JSON.stringify(parseResult.units));
          assignments.push({
            date: formattedDate,
            eventName: eventName,
            role: roleCol.role,
            groupCodes: parseResult.units
          });
        } else if (parseResult.units.length > 0) {
          // 班別或區域
          Logger.log('  → 解析為' + parseResult.type + '：' + JSON.stringify(parseResult.units));
          parseResult.units.forEach(unit => {
            assignments.push({
              date: formattedDate,
              eventName: eventName,
              role: roleCol.role,
              assignedUnit: unit.name,
              unitType: unit.type  // 'class' 或 'area'
            });
          });
        } else {
          // 無法解析
          Logger.log('  → 警告：無法解析「' + value + '」');
        }
      });
    }

    Logger.log('===== 解析完成 =====');
    Logger.log('活動數量: ' + events.length);
    Logger.log('排班數量: ' + assignments.length);

    return { success: true, events: events, assignments: assignments };
  },

  /**
   * 解析服務組別代號（僅接受 A-I）
   *
   * @param {string} value - 欄位值，如「A」、「A、B」、「AB」等
   * @return {Array<string>} - 服務組別代號陣列，如 ['SERVICE_A', 'SERVICE_B']
   */
  _parseServiceGroupCodes: function(value) {
    if (!value) return [];

    const codes = [];
    const str = String(value).trim().toUpperCase();

    // 嘗試匹配 A-I 字母
    const matches = str.match(/[A-I]/g);
    if (matches) {
      matches.forEach(letter => {
        const code = 'SERVICE_' + letter;
        if (!codes.includes(code)) {
          codes.push(code);
        }
      });
    }

    return codes;
  },

  /**
   * 解析排班單位（支援服務組別、班別、區域）
   *
   * @param {string} value - 欄位值
   * @return {Object} - 解析結果 { type: 'service'|'class'|'area'|'mixed', units: [...] }
   */
  _parseAssignmentUnits: function(value) {
    if (!value) return { type: 'unknown', units: [] };

    const str = String(value).trim();

    // 1. 先嘗試解析為服務組別 (A-I)
    const serviceCodes = this._parseServiceGroupCodes(str);
    if (serviceCodes.length > 0) {
      return { type: 'service', units: serviceCodes };
    }

    // 2. 定義已知的區域
    const knownAreas = ['基隆', '瑞芳', '內湖', '松山', '三重', '新莊'];

    // 3. 定義已知的班別關鍵字
    const classKeywords = ['班', '明理', '新民', '明德'];

    // 4. 拆解多個單位（用逗號、頓號等分隔）
    const parts = str.split(/[,，、\/\s]+/).map(s => s.trim()).filter(s => s);

    const units = [];
    let detectedType = 'unknown';

    parts.forEach(part => {
      // 檢查是否為區域
      if (knownAreas.some(area => part.includes(area))) {
        units.push({ name: part, type: 'area' });
        if (detectedType === 'unknown') detectedType = 'area';
      }
      // 檢查是否為班別
      else if (classKeywords.some(keyword => part.includes(keyword))) {
        units.push({ name: part, type: 'class' });
        if (detectedType === 'unknown') detectedType = 'class';
      }
      // 其他未知類型
      else if (part.length >= 2) {
        units.push({ name: part, type: 'unknown' });
      }
    });

    return { type: detectedType, units: units };
  },

  /**
   * 分析服務表的表頭結構
   */
  _analyzeServiceHeaders: function(data) {
    const result = {
      columnHeaders: [],   // 第3列的欄位標題
      dataStartRow: 3,     // 預設從第4列開始（索引3）
      yearColIndex: -1,
      monthColIndex: -1,
      dayColIndex: -1,
      contentColIndex: -1, // 內容欄位（活動名稱）
      roleColumns: []      // 排班角色欄位（服務、洗碗等）
    };

    if (data.length < 3) {
      return result;
    }

    // 先檢查第2列，尋找「內容」標題（可能在合併儲存格中）
    const row2 = data[1];
    let contentHeaderIndex = -1;
    for (let i = 0; i < row2.length; i++) {
      const header = String(row2[i] || '').trim();
      if (header === '內容' || header === '活動內容' || header === '活動名稱') {
        contentHeaderIndex = i;
        break;
      }
    }

    // 第3列：欄位標題
    const row3 = data[2];
    for (let i = 0; i < row3.length; i++) {
      const header3 = String(row3[i] || '').trim();
      const header2 = String(row2[i] || '').trim();

      // 優先使用第3列的標題，如果第3列是空白則使用第2列
      const header = header3 || header2;
      result.columnHeaders[i] = header;

      // 識別特殊欄位
      // 精確匹配日期欄位，避免誤判（如「星期日」中的「日」）
      if (header === '年' || header === 'YEAR' || header === 'Year') {
        result.yearColIndex = i;
      } else if (header === '月' || header === 'MONTH' || header === 'Month') {
        result.monthColIndex = i;
      } else if (header === '日' || header === 'DAY' || header === 'Day' || header === '日期') {
        result.dayColIndex = i;
      } else if (header === '內容' || header === '活動內容' || header === '活動名稱') {
        result.contentColIndex = i;
      } else if (header && header !== '星期' && header !== '農曆' && header !== '日期' && !header.includes('備註') && !header.includes('說明') && !header.includes('建議不排')) {
        // 其他有標題的欄位視為排班角色（如「服務」、「洗碗」等）
        result.roleColumns.push({
          index: i,
          role: header  // 角色名稱
        });
      }
    }

    // 如果第3列沒有找到「內容」欄位，但第2列有，使用第2列的位置
    if (result.contentColIndex === -1 && contentHeaderIndex >= 0) {
      result.contentColIndex = contentHeaderIndex;
      Logger.log('從第2列找到內容欄位，索引: ' + contentHeaderIndex);

      // 移除內容欄位索引位置的排班角色（如果被誤判）
      result.roleColumns = result.roleColumns.filter(col => col.index !== contentHeaderIndex);
    }

    return result;
  },

  /**
   * 分析禮節辦道表的雙層表頭
   *
   * 表頭結構：
   * - 第1列：大分類（獻供人員、壇辦人員 等），可能跨多欄
   * - 第2列：細項（燒香禮、獻供人員、道義開釋、填表/掛號 等）
   * - 若第2列為空，則使用第1列作為欄位名稱
   *
   * 回傳：
   * - mergedHeaders: 合併後的欄位名稱陣列
   * - dataStartRow: 資料起始列索引
   */
  _analyzeRitualHeaders: function(data) {
    if (!data || data.length < 2) {
      return { mergedHeaders: [], dataStartRow: 1 };
    }

    const row1 = data[0]; // 第1列（大分類）
    const row2 = data[1]; // 第2列（細項）

    // 檢測第2列是否為表頭列（透過檢查是否有日期格式的值）
    let row2IsHeader = true;
    for (let i = 0; i < row2.length; i++) {
      const val = row2[i];
      // 如果第2列有日期值，表示第2列已經是資料列
      if (val instanceof Date) {
        row2IsHeader = false;
        break;
      }
      // 檢查是否為日期字串格式
      if (val && this._isValidDateString(val)) {
        row2IsHeader = false;
        break;
      }
    }

    // 如果第2列不是表頭，直接使用第1列
    if (!row2IsHeader) {
      const headers = row1.map(cell => String(cell || '').trim());
      return { mergedHeaders: headers, dataStartRow: 1 };
    }

    // 合併雙層表頭
    const mergedHeaders = [];
    let lastParentHeader = '';

    for (let i = 0; i < Math.max(row1.length, row2.length); i++) {
      const parent = String(row1[i] || '').trim();
      const child = String(row2[i] || '').trim();

      // 更新父層表頭（用於跨欄合併）
      if (parent) {
        lastParentHeader = parent;
      }

      // 決定最終欄位名稱
      let finalHeader = '';
      if (child) {
        // 如果有子層表頭，使用子層
        // 特殊處理：如果子層與父層相同，直接使用子層
        if (child === lastParentHeader) {
          finalHeader = child;
        } else if (lastParentHeader && lastParentHeader !== child) {
          // 如果父子層不同，可選擇合併或只用子層
          // 這裡選擇只用子層，因為子層更具體
          finalHeader = child;
        } else {
          finalHeader = child;
        }
      } else if (parent) {
        // 沒有子層，使用父層
        finalHeader = parent;
      } else if (lastParentHeader) {
        // 都沒有，但有上一個父層（跨欄情況），保持空白讓後續處理
        finalHeader = '';
      }

      mergedHeaders.push(finalHeader);
    }

    return { mergedHeaders: mergedHeaders, dataStartRow: 2 };
  },

  // ============================================
  // 工具方法
  // ============================================

  /**
   * 解析日期範圍字串
   */
  _parseDayRange: function(dayStr) {
    if (!dayStr) return null;

    const str = String(dayStr).trim();
    const rangeMatch = str.match(/^(\d+)\s*[~～\-到]\s*(\d+)$/);

    if (rangeMatch) {
      const start = parseInt(rangeMatch[1]);
      const end = parseInt(rangeMatch[2]);

      if (start >= 1 && start <= 31 && end >= 1 && end <= 31) {
        return { start: start, end: end, isRange: true };
      }
    }

    const singleMatch = str.match(/^(\d+)/);
    if (singleMatch) {
      const day = parseInt(singleMatch[1]);
      if (day >= 1 && day <= 31) {
        return { start: day, end: day, isRange: false };
      }
    }

    return null;
  },

  /**
   * 格式化日期字串
   */
  _formatDateString: function(year, month, day) {
    try {
      const m = String(month).padStart(2, '0');
      const d = String(day).padStart(2, '0');
      return `${year}-${m}-${d}`;
    } catch (e) {
      return null;
    }
  },

  /**
   * 檢查是否為有效的日期字串
   */
  _isValidDateString: function(value) {
    if (typeof value !== 'string' && typeof value !== 'number') {
      return false;
    }
    const str = String(value);
    return /\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(str) ||
           /\d{1,2}[-\/]\d{1,2}[-\/]\d{4}/.test(str) ||
           /\d{1,2}月\d{1,2}日/.test(str);
  },

  /**
   * 解析日期字串
   */
  _parseDate: function(value) {
    if (!value) return null;

    const str = String(value).trim();

    // yyyy-MM-dd 或 yyyy/MM/dd
    let match = str.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
    if (match) {
      const year = parseInt(match[1]);
      const month = String(parseInt(match[2])).padStart(2, '0');
      const day = String(parseInt(match[3])).padStart(2, '0');
      return year + '-' + month + '-' + day;
    }

    // MM/dd/yyyy
    match = str.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
    if (match) {
      const month = String(parseInt(match[1])).padStart(2, '0');
      const day = String(parseInt(match[2])).padStart(2, '0');
      const year = parseInt(match[3]);
      return year + '-' + month + '-' + day;
    }

    // 民國年格式 115/4/22
    match = str.match(/(\d{2,3})[-\/](\d{1,2})[-\/](\d{1,2})/);
    if (match) {
      let year = parseInt(match[1]);
      if (year >= 100 && year <= 150) {
        year += 1911;
      }
      const month = String(parseInt(match[2])).padStart(2, '0');
      const day = String(parseInt(match[3])).padStart(2, '0');
      return year + '-' + month + '-' + day;
    }

    // 中文格式 X月X日
    match = str.match(/(\d{1,2})月(\d{1,2})日/);
    if (match) {
      const month = String(parseInt(match[1])).padStart(2, '0');
      const day = String(parseInt(match[2])).padStart(2, '0');
      const year = new Date().getFullYear();
      return year + '-' + month + '-' + day;
    }

    return null;
  }
};
