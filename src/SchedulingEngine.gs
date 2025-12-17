/**
 * 天達堂排班管理系統 - 瀑布式排班演算法引擎
 *
 * 依據需求規格書 v3.1 實作：
 * 1. 第一階：行事曆鎖定
 * 2. 第二階：廚務排班（Priority 1）
 * 3. 第三階：輪值排班（Priority 2）+ 區塊鎖定
 * 4. 第四階：禮節/服務排班（Priority 3-4）+ 性別配對 + 資歷檢核
 */

const SchedulingEngine = {
  // 人員狀態追蹤（排班期間使用）
  _userStatus: {},
  // 排班結果
  _assignments: [],
  // 衝突記錄
  _conflicts: [],
  // 警告記錄
  _warnings: [],

  /**
   * 執行排班演算法
   */
  run: function(year, month) {
    try {
      // 重置狀態
      this._userStatus = {};
      this._assignments = [];
      this._conflicts = [];
      this._warnings = [];

      // 取得該月份所有活動
      const eventsResult = EventService.getByMonth(year, month);
      if (!eventsResult.success) {
        return { success: false, error: eventsResult.error };
      }

      const events = eventsResult.data;
      if (events.length === 0) {
        return {
          success: true,
          data: {
            message: '該月份無活動需排班',
            assignments: [],
            warnings: []
          }
        };
      }

      // 取得所有在職人員
      const usersResult = UserService.getAll();
      if (!usersResult.success) {
        return { success: false, error: usersResult.error };
      }

      const users = usersResult.data.filter(u => u.status === '在職');

      // 依優先級排序活動
      events.sort((a, b) => a.priority - b.priority);

      // 第一階：初始化日期狀態
      this._initializeDateStatus(year, month, users);

      // 第二階：廚務排班
      const kitchenEvents = events.filter(e => e.priority === CONFIG.PRIORITY.KITCHEN);
      this._scheduleKitchen(kitchenEvents, users);

      // 第三階：輪值排班（含區塊鎖定）
      const dutyEvents = events.filter(e => e.priority === CONFIG.PRIORITY.DUTY);
      this._scheduleDuty(dutyEvents, users);

      // 第四階：服務與禮節排班（含性別配對與資歷檢核）
      const serviceEvents = events.filter(e => e.priority === CONFIG.PRIORITY.SERVICE);
      const ritualEvents = events.filter(e => e.priority === CONFIG.PRIORITY.RITUAL);
      this._scheduleServiceAndRitual([...serviceEvents, ...ritualEvents], users);

      // 儲存排班結果
      this._saveAssignments();

      return {
        success: true,
        data: {
          totalAssignments: this._assignments.length,
          assignments: this._assignments,
          conflicts: this._conflicts,
          warnings: this._warnings
        }
      };

    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  /**
   * 初始化日期狀態
   */
  _initializeDateStatus: function(year, month, users) {
    const daysInMonth = new Date(year, month, 0).getDate();

    users.forEach(user => {
      this._userStatus[user.userId] = {};
      for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        this._userStatus[user.userId][dateKey] = {
          status: 'available',
          lockedBy: null,
          eventId: null
        };
      }
    });
  },

  /**
   * 第二階：廚務排班
   */
  _scheduleKitchen: function(events, users) {
    // 取得廚務技能人員
    const kitchenUsers = users.filter(u =>
      u.skills && u.skills.includes('廚務')
    );

    events.forEach(event => {
      const configResult = ShiftConfigService.getById(event.shiftConfigId);
      const config = configResult.success ? configResult.data : { minReq: 1, blockDays: 1 };

      // 取得活動日期範圍
      const dateRange = this._getDateRange(event.date, event.endDate || event.date);
      const blockDays = config.blockDays || 1;

      // 計算需要的人數
      const minReq = config.minReq || 1;
      let assignedCount = 0;

      // 依區域輪替
      const regions = [...new Set(kitchenUsers.map(u => u.region))];
      let regionIndex = 0;

      while (assignedCount < minReq && regionIndex < regions.length * 2) {
        const region = regions[regionIndex % regions.length];
        const regionUsers = kitchenUsers.filter(u => u.region === region);

        for (const user of regionUsers) {
          if (assignedCount >= minReq) break;

          // 檢查是否在整個區塊期間都可用
          const isAvailable = this._checkBlockAvailability(user.userId, dateRange);

          if (isAvailable) {
            // 鎖定整個區塊
            this._lockUserForBlock(user.userId, dateRange, 'Kitchen', event.eventId);

            this._assignments.push({
              eventId: event.eventId,
              userId: user.userId,
              role: '廚務',
              status: '待確認',
              lockedBy: 'Kitchen'
            });

            assignedCount++;
          }
        }

        regionIndex++;
      }

      // 檢查是否達到最低人數
      if (assignedCount < minReq) {
        this._warnings.push({
          type: 'shortage',
          eventId: event.eventId,
          eventName: event.name,
          required: minReq,
          assigned: assignedCount,
          message: `廚務人數不足：需要 ${minReq} 人，僅排到 ${assignedCount} 人`
        });
      }
    });
  },

  /**
   * 第三階：輪值排班（含區塊鎖定）
   */
  _scheduleDuty: function(events, users) {
    // 取得輪值技能人員
    const dutyUsers = users.filter(u =>
      u.skills && u.skills.includes('輪值')
    );

    events.forEach(event => {
      const configResult = ShiftConfigService.getById(event.shiftConfigId);
      const config = configResult.success ? configResult.data : { minReq: 2, blockDays: 1 };

      // 區塊天數（如：會館輪值 3 天）
      const blockDays = config.blockDays || 1;

      // 取得活動日期範圍
      const startDate = new Date(event.date);
      const endDate = event.endDate ? new Date(event.endDate) : new Date(event.date);

      // 計算需要多少個區塊
      const totalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;
      const numBlocks = Math.ceil(totalDays / blockDays);

      // 依區域分配
      const regions = [...new Set(dutyUsers.map(u => u.region))];
      let regionIndex = 0;

      for (let blockNum = 0; blockNum < numBlocks; blockNum++) {
        // 計算此區塊的日期範圍
        const blockStart = new Date(startDate);
        blockStart.setDate(blockStart.getDate() + blockNum * blockDays);
        const blockEnd = new Date(blockStart);
        blockEnd.setDate(blockEnd.getDate() + blockDays - 1);

        // 確保不超過活動結束日
        if (blockEnd > endDate) {
          blockEnd.setTime(endDate.getTime());
        }

        const blockDateRange = this._getDateRange(
          this._formatDate(blockStart),
          this._formatDate(blockEnd)
        );

        const minReq = config.minReq || 2;
        let assignedCount = 0;

        // 嘗試從各區域找可用人員
        for (let attempt = 0; attempt < regions.length && assignedCount < minReq; attempt++) {
          const region = regions[(regionIndex + attempt) % regions.length];
          const regionUsers = dutyUsers.filter(u => u.region === region);

          // 檢查整組在區塊內是否都可用
          const availableUsers = regionUsers.filter(u =>
            this._checkBlockAvailability(u.userId, blockDateRange)
          );

          // 如果該區域有足夠可用人員
          if (availableUsers.length > 0) {
            for (const user of availableUsers) {
              if (assignedCount >= minReq) break;

              this._lockUserForBlock(user.userId, blockDateRange, 'Duty', event.eventId);

              this._assignments.push({
                eventId: event.eventId,
                userId: user.userId,
                role: '輪值',
                status: '待確認',
                lockedBy: 'Duty',
                blockStart: this._formatDate(blockStart),
                blockEnd: this._formatDate(blockEnd)
              });

              assignedCount++;
            }
          }
        }

        regionIndex++;

        // 檢查是否達到最低人數
        if (assignedCount < minReq) {
          this._warnings.push({
            type: 'shortage',
            eventId: event.eventId,
            eventName: event.name,
            blockStart: this._formatDate(blockStart),
            blockEnd: this._formatDate(blockEnd),
            required: minReq,
            assigned: assignedCount,
            message: `輪值人數不足（${this._formatDate(blockStart)} ~ ${this._formatDate(blockEnd)}）：需要 ${minReq} 人，僅排到 ${assignedCount} 人`
          });
        }
      }
    });
  },

  /**
   * 第四階：服務與禮節排班（含性別配對與資歷檢核）
   */
  _scheduleServiceAndRitual: function(events, users) {
    events.forEach(event => {
      const configResult = ShiftConfigService.getById(event.shiftConfigId);
      if (!configResult.success) {
        this._warnings.push({
          type: 'config_missing',
          eventId: event.eventId,
          message: `找不到班別設定：${event.shiftConfigId}`
        });
        return;
      }

      const config = configResult.data;
      const dateRange = this._getDateRange(event.date, event.endDate || event.date);

      // 取得性別需求
      const genderReq = config.genderReq || {};
      const maleReq = genderReq.M || 0;
      const femaleReq = genderReq.F || 0;
      const totalReq = config.minReq || (maleReq + femaleReq);

      // 取得資歷需求
      const levelReq = config.levelReq || '';

      // 篩選符合資歷的人員
      let eligibleUsers = users;
      if (levelReq) {
        const levelOrder = CONFIG.CLASS_LEVELS.indexOf(levelReq);
        eligibleUsers = users.filter(u => {
          const userLevelOrder = CONFIG.CLASS_LEVELS.indexOf(u.classLevel);
          return userLevelOrder >= levelOrder;
        });
      }

      // 篩選可用人員
      const availableUsers = eligibleUsers.filter(u =>
        this._checkBlockAvailability(u.userId, dateRange)
      );

      // 分別取得乾道與坤道
      const availableMales = availableUsers.filter(u => u.gender === 'M');
      const availableFemales = availableUsers.filter(u => u.gender === 'F');

      let assignedMales = 0;
      let assignedFemales = 0;

      // 先分配乾道
      for (const user of availableMales) {
        if (assignedMales >= maleReq) break;

        this._lockUserForBlock(user.userId, dateRange, config.code, event.eventId);

        this._assignments.push({
          eventId: event.eventId,
          userId: user.userId,
          role: config.name,
          status: '待確認',
          lockedBy: config.code
        });

        assignedMales++;
      }

      // 再分配坤道
      for (const user of availableFemales) {
        if (assignedFemales >= femaleReq) break;

        this._lockUserForBlock(user.userId, dateRange, config.code, event.eventId);

        this._assignments.push({
          eventId: event.eventId,
          userId: user.userId,
          role: config.name,
          status: '待確認',
          lockedBy: config.code
        });

        assignedFemales++;
      }

      // 如果沒有性別限制，補足剩餘人數
      if (maleReq === 0 && femaleReq === 0) {
        let assignedCount = 0;
        for (const user of availableUsers) {
          if (assignedCount >= totalReq) break;

          this._lockUserForBlock(user.userId, dateRange, config.code, event.eventId);

          this._assignments.push({
            eventId: event.eventId,
            userId: user.userId,
            role: config.name,
            status: '待確認',
            lockedBy: config.code
          });

          assignedCount++;
        }

        if (assignedCount < totalReq) {
          this._warnings.push({
            type: 'shortage',
            eventId: event.eventId,
            eventName: event.name,
            required: totalReq,
            assigned: assignedCount,
            message: `${config.name}人數不足：需要 ${totalReq} 人，僅排到 ${assignedCount} 人`
          });
        }
      } else {
        // 檢查性別配對是否達標
        if (assignedMales < maleReq || assignedFemales < femaleReq) {
          this._warnings.push({
            type: 'gender_shortage',
            eventId: event.eventId,
            eventName: event.name,
            maleReq: maleReq,
            femaleReq: femaleReq,
            assignedMales: assignedMales,
            assignedFemales: assignedFemales,
            message: `${config.name}性別配對不足：需要乾道 ${maleReq} 人、坤道 ${femaleReq} 人，實際乾道 ${assignedMales} 人、坤道 ${assignedFemales} 人`
          });
        }
      }

      // 檢查資歷不足警告
      if (levelReq && eligibleUsers.length < totalReq) {
        this._warnings.push({
          type: 'level_shortage',
          eventId: event.eventId,
          eventName: event.name,
          levelReq: levelReq,
          eligibleCount: eligibleUsers.length,
          required: totalReq,
          message: `${config.name}符合資歷（${levelReq}以上）的人員不足：需要 ${totalReq} 人，僅有 ${eligibleUsers.length} 人符合`
        });
      }

      // 共乘提示
      this._checkCarpoolWarnings(event);
    });
  },

  /**
   * 檢查區塊可用性
   */
  _checkBlockAvailability: function(userId, dateRange) {
    for (const dateKey of dateRange) {
      if (!this._userStatus[userId] || !this._userStatus[userId][dateKey]) {
        continue;
      }
      if (this._userStatus[userId][dateKey].status !== 'available') {
        return false;
      }
    }
    return true;
  },

  /**
   * 鎖定使用者區塊
   */
  _lockUserForBlock: function(userId, dateRange, lockedBy, eventId) {
    dateRange.forEach(dateKey => {
      if (this._userStatus[userId] && this._userStatus[userId][dateKey]) {
        this._userStatus[userId][dateKey] = {
          status: 'busy',
          lockedBy: lockedBy,
          eventId: eventId
        };
      }
    });
  },

  /**
   * 取得日期範圍陣列
   */
  _getDateRange: function(startDate, endDate) {
    const range = [];
    const start = new Date(startDate);
    const end = new Date(endDate);

    while (start <= end) {
      range.push(this._formatDate(start));
      start.setDate(start.getDate() + 1);
    }

    return range;
  },

  /**
   * 格式化日期
   */
  _formatDate: function(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  /**
   * 檢查共乘警告
   */
  _checkCarpoolWarnings: function(event) {
    // 取得此活動的所有排班
    const eventAssignments = this._assignments.filter(a => a.eventId === event.eventId);

    // 取得所有家庭 ID
    const familyIds = new Set();
    eventAssignments.forEach(a => {
      const userResult = UserService.getById(a.userId);
      if (userResult.success && userResult.data.familyId) {
        familyIds.add(userResult.data.familyId);
      }
    });

    // 檢查每個家庭是否完整出席
    familyIds.forEach(familyId => {
      const familyResult = UserService.getFamilyMembers(familyId);
      if (familyResult.success) {
        const familyMembers = familyResult.data;
        const assignedMembers = eventAssignments.filter(a =>
          familyMembers.some(m => m.userId === a.userId)
        );

        if (assignedMembers.length > 0 && assignedMembers.length < familyMembers.length) {
          const assignedNames = assignedMembers.map(a => {
            const user = familyMembers.find(m => m.userId === a.userId);
            return user ? user.name : a.userId;
          });
          const missingMembers = familyMembers.filter(m =>
            !assignedMembers.some(a => a.userId === m.userId)
          );
          const missingNames = missingMembers.map(m => m.name);

          this._warnings.push({
            type: 'carpool_incomplete',
            eventId: event.eventId,
            eventName: event.name,
            familyId: familyId,
            assigned: assignedNames,
            missing: missingNames,
            message: `共乘家庭成員未完整出席：已排 ${assignedNames.join('、')}，未排 ${missingNames.join('、')}`
          });
        }
      }
    });
  },

  /**
   * 儲存排班結果
   */
  _saveAssignments: function() {
    const sheet = getSheet(CONFIG.SHEETS.ASSIGNMENTS);
    const timestamp = getTimestamp();

    this._assignments.forEach(assignment => {
      const assignmentId = generateId();
      const row = [
        assignmentId,
        assignment.eventId,
        assignment.userId,
        assignment.role,
        assignment.status,
        assignment.lockedBy,
        '', // 確認時間
        timestamp,
        timestamp
      ];

      sheet.appendRow(row);
    });
  },

  /**
   * 取得排班進度
   */
  getProgress: function(year, month) {
    const eventsResult = EventService.getByMonth(year, month);
    if (!eventsResult.success) {
      return { success: false, error: eventsResult.error };
    }

    const events = eventsResult.data;
    const progress = {
      total: events.length,
      completed: 0,
      partial: 0,
      pending: 0,
      byCategory: {}
    };

    events.forEach(event => {
      const assignments = AssignmentService.getByEvent(event.eventId);
      const configResult = ShiftConfigService.getById(event.shiftConfigId);
      const minReq = configResult.success ? configResult.data.minReq : 1;

      const assignedCount = assignments.success ? assignments.data.length : 0;
      const category = event.type || '其他';

      if (!progress.byCategory[category]) {
        progress.byCategory[category] = { total: 0, completed: 0, partial: 0, pending: 0 };
      }

      progress.byCategory[category].total++;

      if (assignedCount >= minReq) {
        progress.completed++;
        progress.byCategory[category].completed++;
      } else if (assignedCount > 0) {
        progress.partial++;
        progress.byCategory[category].partial++;
      } else {
        progress.pending++;
        progress.byCategory[category].pending++;
      }
    });

    return { success: true, data: progress };
  }
};
