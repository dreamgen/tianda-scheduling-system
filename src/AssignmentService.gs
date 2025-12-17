/**
 * 天達堂排班管理系統 - 排班資料服務
 */

const AssignmentService = {
  /**
   * 取得所有排班資料
   */
  getAll: function() {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const assignments = data.slice(1).map(row => this._rowToObject(headers, row));

    return { success: true, data: assignments };
  },

  /**
   * 依 ID 取得排班
   */
  getById: function(assignmentId) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到排班資料' };
    }

    const headers = data[0];
    const row = data.find((r, index) => index > 0 && r[0] === assignmentId);

    if (!row) {
      return { success: false, error: '找不到排班: ' + assignmentId };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 依活動取得排班
   */
  getByEvent: function(eventId) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const eventIdIndex = headers.indexOf('EventID');

    const assignments = data.slice(1)
      .filter(row => row[eventIdIndex] === eventId)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: assignments };
  },

  /**
   * 依人員取得排班
   */
  getByUser: function(userId) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const userIdIndex = headers.indexOf('UserID');

    const assignments = data.slice(1)
      .filter(row => row[userIdIndex] === userId)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: assignments };
  },

  /**
   * 依日期範圍取得排班
   */
  getByDateRange: function(startDate, endDate) {
    const allAssignments = this.getAll();
    if (!allAssignments.success) {
      return allAssignments;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    const filteredAssignments = allAssignments.data.filter(assignment => {
      const eventResult = EventService.getById(assignment.eventId);
      if (!eventResult.success) return false;

      const eventDate = new Date(eventResult.data.date);
      return eventDate >= start && eventDate <= end;
    });

    return { success: true, data: filteredAssignments };
  },

  /**
   * 新增排班
   *
   * @param {Object} assignment - 排班資料
   * @param {string} assignment.eventId - 活動ID（必填）
   * @param {string} assignment.userId - 人員ID（必填）
   * @param {string} assignment.workType - 工作類型（廚務/輪值/服務/禮節/交通）
   * @param {string|string[]} assignment.roles - 角色（可為字串或陣列）
   * @param {string} assignment.assignedRegion - 負責區域
   * @param {string} assignment.status - 狀態
   * @param {string} assignment.lockedBy - 鎖定來源
   */
  create: function(assignment) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const assignmentId = generateId();
    const timestamp = getTimestamp();

    // 驗證必填欄位
    if (!assignment.eventId) {
      return { success: false, error: '活動ID為必填欄位' };
    }
    if (!assignment.userId) {
      return { success: false, error: '人員ID為必填欄位' };
    }

    // 檢查是否重複排班（同一活動、同一人、同一工作類型）
    const existingResult = this.getByEvent(assignment.eventId);
    if (existingResult.success) {
      const duplicate = existingResult.data.find(a =>
        a.userId === assignment.userId &&
        a.workType === (assignment.workType || '未分類')
      );
      if (duplicate) {
        return { success: false, error: '該人員已在此活動的此工作類型中排班' };
      }
    }

    // 處理角色欄位 - 確保為 JSON 陣列格式
    let rolesJson = '[]';
    if (assignment.roles) {
      if (Array.isArray(assignment.roles)) {
        rolesJson = JSON.stringify(assignment.roles);
      } else if (typeof assignment.roles === 'string') {
        // 如果已是 JSON 格式則保留，否則轉為陣列
        if (assignment.roles.startsWith('[')) {
          rolesJson = assignment.roles;
        } else {
          rolesJson = JSON.stringify([assignment.roles]);
        }
      }
    } else if (assignment.role) {
      // 相容舊的 role 欄位
      rolesJson = JSON.stringify([assignment.role]);
    }

    const newRow = [
      assignmentId,
      assignment.eventId,
      assignment.userId,
      assignment.workType || '未分類',
      rolesJson,
      assignment.assignedRegion || '',
      assignment.status || '待確認',
      assignment.lockedBy || '',
      '', // 確認時間
      timestamp,
      timestamp
    ];

    sheet.appendRow(newRow);

    return { success: true, data: { assignmentId: assignmentId } };
  },

  /**
   * 批次建立排班（高效能匯入用）
   * 直接批次寫入試算表，跳過重複檢查以提升效能
   *
   * @param {Array} assignments - 排班資料陣列
   * @param {boolean} checkDuplicates - 是否檢查重複（預設 false 以提升效能）
   * @returns {Object} { success, created, skipped, errors }
   */
  createBatch: function(assignments, checkDuplicates = false) {
    if (!assignments || assignments.length === 0) {
      return { success: true, created: 0, skipped: 0, errors: [] };
    }

    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const timestamp = getTimestamp();
    const errors = [];
    let skipped = 0;

    // 如果需要檢查重複，先載入現有資料
    let existingSet = new Set();
    if (checkDuplicates) {
      const existingData = sheet.getDataRange().getValues();
      if (existingData.length > 1) {
        const headers = existingData[0];
        const eventIdCol = headers.indexOf('EventID');
        const userIdCol = headers.indexOf('UserID');
        const workTypeCol = headers.indexOf('工作類型');

        for (let i = 1; i < existingData.length; i++) {
          const key = existingData[i][eventIdCol] + '|' + existingData[i][userIdCol] + '|' + existingData[i][workTypeCol];
          existingSet.add(key);
        }
      }
    }

    // 準備批次寫入的資料
    const newRows = [];

    assignments.forEach((assignment, index) => {
      // 驗證必填欄位
      if (!assignment.eventId) {
        errors.push({ index, error: '活動ID為必填欄位' });
        return;
      }
      if (!assignment.userId) {
        errors.push({ index, error: '人員ID為必填欄位' });
        return;
      }

      // 重複檢查
      if (checkDuplicates) {
        const key = assignment.eventId + '|' + assignment.userId + '|' + (assignment.workType || '未分類');
        if (existingSet.has(key)) {
          skipped++;
          return;
        }
        existingSet.add(key); // 避免同批次重複
      }

      // 處理角色欄位
      let rolesJson = '[]';
      if (assignment.roles) {
        if (Array.isArray(assignment.roles)) {
          rolesJson = JSON.stringify(assignment.roles);
        } else if (typeof assignment.roles === 'string') {
          if (assignment.roles.startsWith('[')) {
            rolesJson = assignment.roles;
          } else {
            rolesJson = JSON.stringify([assignment.roles]);
          }
        }
      } else if (assignment.role) {
        rolesJson = JSON.stringify([assignment.role]);
      }

      newRows.push([
        generateId(),
        assignment.eventId,
        assignment.userId,
        assignment.workType || '未分類',
        rolesJson,
        assignment.assignedRegion || '',
        assignment.status || '待確認',
        assignment.lockedBy || '',
        '', // 確認時間
        timestamp,
        timestamp
      ]);
    });

    // 批次寫入
    if (newRows.length > 0) {
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
    }

    return {
      success: true,
      created: newRows.length,
      skipped: skipped,
      errors: errors
    };
  },

  /**
   * 更新排班
   */
  update: function(assignmentId, assignment) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === assignmentId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到排班: ' + assignmentId };
    }

    const timestamp = getTimestamp();

    // 找出欄位索引
    const workTypeCol = headers.indexOf('工作類型');
    const rolesCol = headers.indexOf('角色');
    const regionCol = headers.indexOf('負責區域');
    const statusCol = headers.indexOf('狀態');
    const lockedByCol = headers.indexOf('鎖定來源');
    const updatedAtCol = headers.indexOf('更新時間');

    // 更新各欄位
    if (assignment.workType !== undefined && workTypeCol !== -1) {
      sheet.getRange(rowIndex + 1, workTypeCol + 1).setValue(assignment.workType);
    }
    if (assignment.roles !== undefined && rolesCol !== -1) {
      let rolesJson = '[]';
      if (Array.isArray(assignment.roles)) {
        rolesJson = JSON.stringify(assignment.roles);
      } else if (typeof assignment.roles === 'string') {
        if (assignment.roles.startsWith('[')) {
          rolesJson = assignment.roles;
        } else {
          rolesJson = JSON.stringify([assignment.roles]);
        }
      }
      sheet.getRange(rowIndex + 1, rolesCol + 1).setValue(rolesJson);
    }
    if (assignment.role !== undefined && rolesCol !== -1) {
      // 相容舊的 role 欄位
      const rolesJson = JSON.stringify([assignment.role]);
      sheet.getRange(rowIndex + 1, rolesCol + 1).setValue(rolesJson);
    }
    if (assignment.assignedRegion !== undefined && regionCol !== -1) {
      sheet.getRange(rowIndex + 1, regionCol + 1).setValue(assignment.assignedRegion);
    }
    if (assignment.status !== undefined && statusCol !== -1) {
      sheet.getRange(rowIndex + 1, statusCol + 1).setValue(assignment.status);
    }
    if (assignment.lockedBy !== undefined && lockedByCol !== -1) {
      sheet.getRange(rowIndex + 1, lockedByCol + 1).setValue(assignment.lockedBy);
    }

    // 更新時間戳
    if (updatedAtCol !== -1) {
      sheet.getRange(rowIndex + 1, updatedAtCol + 1).setValue(timestamp);
    }

    return { success: true };
  },

  /**
   * 刪除排班
   */
  delete: function(assignmentId) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === assignmentId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到排班: ' + assignmentId };
    }

    sheet.deleteRow(rowIndex + 1);
    return { success: true };
  },

  /**
   * 確認出席
   */
  confirmAttendance: function(assignmentId) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === assignmentId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) {
      return { success: false, error: '找不到排班: ' + assignmentId };
    }

    const timestamp = getTimestamp();

    // 更新狀態為已確認
    sheet.getRange(rowIndex + 1, 5).setValue('已確認');
    // 記錄確認時間
    sheet.getRange(rowIndex + 1, 7).setValue(timestamp);
    // 更新時間戳
    sheet.getRange(rowIndex + 1, 9).setValue(timestamp);

    return { success: true };
  },

  /**
   * 取得待確認的排班
   */
  getPendingConfirmation: function() {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const statusIndex = headers.indexOf('狀態');

    const pending = data.slice(1)
      .filter(row => row[statusIndex] === '待確認')
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: pending };
  },

  /**
   * 取得人員某日的所有排班
   */
  getUserAssignmentsOnDate: function(userId, date) {
    const allAssignments = this.getByUser(userId);
    if (!allAssignments.success) {
      return allAssignments;
    }

    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);

    const dayAssignments = allAssignments.data.filter(assignment => {
      const eventResult = EventService.getById(assignment.eventId);
      if (!eventResult.success) return false;

      const event = eventResult.data;
      const eventStart = new Date(event.date);
      eventStart.setHours(0, 0, 0, 0);
      const eventEnd = event.endDate ? new Date(event.endDate) : eventStart;
      eventEnd.setHours(0, 0, 0, 0);

      return targetDate >= eventStart && targetDate <= eventEnd;
    });

    return { success: true, data: dayAssignments };
  },

  /**
   * 檢查人員在日期範圍是否有衝突
   */
  checkConflict: function(userId, startDate, endDate) {
    const assignments = this.getByUser(userId);
    if (!assignments.success) {
      return { success: false, error: assignments.error };
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);

    for (const assignment of assignments.data) {
      const eventResult = EventService.getById(assignment.eventId);
      if (!eventResult.success) continue;

      const event = eventResult.data;
      const eventStart = new Date(event.date);
      eventStart.setHours(0, 0, 0, 0);
      const eventEnd = event.endDate ? new Date(event.endDate) : eventStart;
      eventEnd.setHours(0, 0, 0, 0);

      // 檢查日期範圍是否重疊
      if (start <= eventEnd && end >= eventStart) {
        return {
          success: true,
          hasConflict: true,
          conflictWith: {
            assignmentId: assignment.assignmentId,
            eventId: event.eventId,
            eventName: event.name,
            date: event.date
          }
        };
      }
    }

    return { success: true, hasConflict: false };
  },

  /**
   * 取得排班統計
   */
  getStatistics: function(year, month) {
    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const events = eventsResult.data;
    const stats = {
      totalEvents: events.length,
      totalAssignments: 0,
      confirmed: 0,
      pending: 0,
      swapRequested: 0,
      byRole: {},
      byUser: {}
    };

    events.forEach(event => {
      const assignmentsResult = this.getByEvent(event.eventId);
      if (assignmentsResult.success) {
        const assignments = assignmentsResult.data;
        stats.totalAssignments += assignments.length;

        assignments.forEach(a => {
          // 按狀態統計
          if (a.status === '已確認') stats.confirmed++;
          else if (a.status === '待確認') stats.pending++;
          else if (a.status === '待換班') stats.swapRequested++;

          // 按角色統計
          if (!stats.byRole[a.role]) stats.byRole[a.role] = 0;
          stats.byRole[a.role]++;

          // 按人員統計
          if (!stats.byUser[a.userId]) stats.byUser[a.userId] = 0;
          stats.byUser[a.userId]++;
        });
      }
    });

    return { success: true, data: stats };
  },

  /**
   * 將資料列轉換為物件
   */
  _rowToObject: function(headers, row) {
    const obj = {};

    const fieldMap = {
      'AssignmentID': 'assignmentId',
      'EventID': 'eventId',
      'UserID': 'userId',
      '工作類型': 'workType',
      '角色': 'roles',
      '負責區域': 'assignedRegion',
      '狀態': 'status',
      '鎖定來源': 'lockedBy',
      '確認時間': 'confirmedAt',
      '建立時間': 'createdAt',
      '更新時間': 'updatedAt'
    };

    headers.forEach((header, index) => {
      let value = row[index];

      // 格式化時間
      if ((header === '確認時間' || header === '建立時間' || header === '更新時間') && value instanceof Date) {
        value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      }

      // 解析角色 JSON 陣列
      if (header === '角色' && value) {
        try {
          if (typeof value === 'string' && value.startsWith('[')) {
            value = JSON.parse(value);
          } else if (typeof value === 'string') {
            value = [value];
          }
        } catch (e) {
          value = value ? [value] : [];
        }
      }

      obj[fieldMap[header] || header] = value;
    });

    // 相容性：提供 role 屬性（取第一個角色）
    if (obj.roles && Array.isArray(obj.roles) && obj.roles.length > 0) {
      obj.role = obj.roles[0];
    } else {
      obj.role = '';
    }

    return obj;
  },

  /**
   * 依工作類型取得排班
   */
  getByWorkType: function(workType) {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const workTypeIndex = headers.indexOf('工作類型');

    if (workTypeIndex === -1) {
      return { success: false, error: '找不到工作類型欄位，請先執行遷移' };
    }

    const assignments = data.slice(1)
      .filter(row => row[workTypeIndex] === workType)
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: assignments };
  },

  /**
   * 為現有排班添加角色（合併到角色陣列）
   */
  addRole: function(assignmentId, newRole) {
    const existing = this.getById(assignmentId);
    if (!existing.success) {
      return existing;
    }

    const currentRoles = existing.data.roles || [];
    if (!currentRoles.includes(newRole)) {
      currentRoles.push(newRole);
      return this.update(assignmentId, { roles: currentRoles });
    }

    return { success: true, message: '角色已存在' };
  },

  /**
   * 從現有排班移除角色
   */
  removeRole: function(assignmentId, roleToRemove) {
    const existing = this.getById(assignmentId);
    if (!existing.success) {
      return existing;
    }

    const currentRoles = existing.data.roles || [];
    const newRoles = currentRoles.filter(r => r !== roleToRemove);

    return this.update(assignmentId, { roles: newRoles });
  }
};
