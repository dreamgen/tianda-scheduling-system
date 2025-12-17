/**
 * 天達堂排班管理系統 - 換班服務
 *
 * 實作換班市集與審核流程
 * - 智慧推薦：自動列出當日有空且具備相同技能的候選人
 * - 資格檢核：檢查替補者的資歷是否符合原職位要求
 * - 性別檢核：檢查替補者的性別是否符合原職位要求
 * - 人數門檻檢核：確保換班後不低於最低人數
 */

const SwapService = {
  /**
   * 取得所有換班申請
   */
  getAll: function() {
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const requests = data.slice(1).map(row => this._rowToObject(headers, row));

    return { success: true, data: requests };
  },

  /**
   * 依 ID 取得換班申請
   */
  getById: function(swapId) {
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: false, error: '找不到換班申請' };
    }

    const headers = data[0];
    const row = data.find((r, index) => index > 0 && r[0] === swapId);

    if (!row) {
      return { success: false, error: '找不到換班申請: ' + swapId };
    }

    return { success: true, data: this._rowToObject(headers, row) };
  },

  /**
   * 取得待審核的換班申請
   */
  getPending: function() {
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const data = sheet.getDataRange().getValues();

    if (data.length <= 1) {
      return { success: true, data: [] };
    }

    const headers = data[0];
    const statusIndex = headers.indexOf('狀態');

    const pending = data.slice(1)
      .filter(row => row[statusIndex] === '待審核')
      .map(row => this._rowToObject(headers, row));

    return { success: true, data: pending };
  },

  /**
   * 取得可替換的候選人
   * 智慧推薦功能：自動篩選符合條件的人員
   */
  getCandidates: function(assignmentId) {
    // 取得原排班資料
    const assignmentResult = AssignmentService.getById(assignmentId);
    if (!assignmentResult.success) {
      return { success: false, error: assignmentResult.error };
    }

    const assignment = assignmentResult.data;

    // 取得活動資料
    const eventResult = EventService.getById(assignment.eventId);
    if (!eventResult.success) {
      return { success: false, error: eventResult.error };
    }

    const event = eventResult.data;

    // 取得班別設定
    const configResult = ShiftConfigService.getById(event.shiftConfigId);
    const config = configResult.success ? configResult.data : null;

    // 取得原人員資料
    const originalUserResult = UserService.getById(assignment.userId);
    if (!originalUserResult.success) {
      return { success: false, error: originalUserResult.error };
    }

    const originalUser = originalUserResult.data;

    // 取得所有在職人員
    const usersResult = UserService.getAll();
    if (!usersResult.success) {
      return { success: false, error: usersResult.error };
    }

    const allUsers = usersResult.data.filter(u =>
      u.status === '在職' && u.userId !== assignment.userId
    );

    // 篩選候選人
    const candidates = [];

    for (const user of allUsers) {
      const eligibility = {
        userId: user.userId,
        name: user.name,
        gender: user.gender,
        classLevel: user.classLevel,
        region: user.region,
        eligible: true,
        issues: []
      };

      // 1. 檢查時間衝突
      const conflictResult = AssignmentService.checkConflict(
        user.userId,
        event.date,
        event.endDate || event.date
      );

      if (conflictResult.success && conflictResult.hasConflict) {
        eligibility.eligible = false;
        eligibility.issues.push({
          type: 'conflict',
          message: `時間衝突：已有其他排班（${conflictResult.conflictWith.eventName}）`
        });
      }

      // 2. 檢查性別要求
      if (config && config.genderReq) {
        const genderReq = config.genderReq;
        // 如果原人員是乾道，替補也需要是乾道
        if (originalUser.gender !== user.gender) {
          // 需要檢查是否可以換不同性別
          const currentAssignments = AssignmentService.getByEvent(event.eventId);
          if (currentAssignments.success) {
            const maleCount = currentAssignments.data.filter(a => {
              const u = UserService.getById(a.userId);
              return u.success && u.data.gender === 'M';
            }).length;
            const femaleCount = currentAssignments.data.filter(a => {
              const u = UserService.getById(a.userId);
              return u.success && u.data.gender === 'F';
            }).length;

            const maleReq = genderReq.M || 0;
            const femaleReq = genderReq.F || 0;

            // 計算換班後是否仍符合性別需求
            let newMaleCount = maleCount;
            let newFemaleCount = femaleCount;

            if (originalUser.gender === 'M') newMaleCount--;
            else newFemaleCount--;

            if (user.gender === 'M') newMaleCount++;
            else newFemaleCount++;

            if (newMaleCount < maleReq || newFemaleCount < femaleReq) {
              eligibility.eligible = false;
              eligibility.issues.push({
                type: 'gender',
                message: `性別不符：需要乾道 ${maleReq} 人、坤道 ${femaleReq} 人`
              });
            }
          }
        }
      }

      // 3. 檢查資歷要求
      if (config && config.levelReq) {
        const levelCheck = UserService.checkClassLevel(user.userId, config.levelReq);
        if (!levelCheck.eligible) {
          eligibility.eligible = false;
          eligibility.issues.push({
            type: 'level',
            message: `資歷不足：需要 ${config.levelReq}，使用者為 ${user.classLevel}`
          });
        }
      }

      // 4. 優先推薦同技能人員
      if (originalUser.skills && originalUser.skills.length > 0) {
        const hasMatchingSkill = originalUser.skills.some(skill =>
          user.skills && user.skills.includes(skill)
        );
        eligibility.skillMatch = hasMatchingSkill;
      }

      // 5. 優先推薦同區域人員
      eligibility.sameRegion = user.region === originalUser.region;

      candidates.push(eligibility);
    }

    // 排序：符合資格的優先、同技能優先、同區域優先
    candidates.sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (a.skillMatch !== b.skillMatch) return a.skillMatch ? -1 : 1;
      if (a.sameRegion !== b.sameRegion) return a.sameRegion ? -1 : 1;
      return 0;
    });

    return {
      success: true,
      data: {
        assignment: assignment,
        event: event,
        config: config,
        originalUser: originalUser,
        candidates: candidates
      }
    };
  },

  /**
   * 提出換班申請
   */
  request: function(assignmentId, targetUserId, reason) {
    // 取得排班資料
    const assignmentResult = AssignmentService.getById(assignmentId);
    if (!assignmentResult.success) {
      return { success: false, error: assignmentResult.error };
    }

    const assignment = assignmentResult.data;

    // 如果有指定替換人，檢查資格
    if (targetUserId) {
      const candidatesResult = this.getCandidates(assignmentId);
      if (!candidatesResult.success) {
        return { success: false, error: candidatesResult.error };
      }

      const candidate = candidatesResult.data.candidates.find(c => c.userId === targetUserId);
      if (!candidate) {
        return { success: false, error: '找不到候選人' };
      }

      if (!candidate.eligible) {
        return {
          success: false,
          error: '候選人不符合資格',
          issues: candidate.issues
        };
      }
    }

    // 建立換班申請
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const swapId = generateId();
    const timestamp = getTimestamp();

    const newRow = [
      swapId,
      assignmentId,
      assignment.userId,
      targetUserId || '',
      reason || '',
      '待審核',
      '', // 審核人
      '', // 審核時間
      '', // 審核備註
      timestamp
    ];

    sheet.appendRow(newRow);

    // 更新排班狀態
    AssignmentService.update(assignmentId, { status: '待換班' });

    return { success: true, data: { swapId: swapId } };
  },

  /**
   * 核准換班申請
   */
  approve: function(swapId, approverId) {
    const swapResult = this.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    if (swap.status !== '待審核') {
      return { success: false, error: '此申請已處理' };
    }

    // 取得原排班
    const assignmentResult = AssignmentService.getById(swap.assignmentId);
    if (!assignmentResult.success) {
      return { success: false, error: assignmentResult.error };
    }

    const assignment = assignmentResult.data;

    // 如果有替換人，建立新排班
    if (swap.targetUserId) {
      // 刪除原排班
      AssignmentService.delete(swap.assignmentId);

      // 建立新排班
      AssignmentService.create({
        eventId: assignment.eventId,
        userId: swap.targetUserId,
        role: assignment.role,
        status: '待確認',
        lockedBy: assignment.lockedBy
      });
    } else {
      // 僅取消原排班
      AssignmentService.delete(swap.assignmentId);
    }

    // 更新換班申請狀態
    this._updateSwapStatus(swapId, '已核准', approverId, '');

    return { success: true };
  },

  /**
   * 駁回換班申請
   */
  reject: function(swapId, approverId, rejectReason) {
    const swapResult = this.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    if (swap.status !== '待審核') {
      return { success: false, error: '此申請已處理' };
    }

    // 恢復排班狀態
    AssignmentService.update(swap.assignmentId, { status: '待確認' });

    // 更新換班申請狀態
    this._updateSwapStatus(swapId, '已駁回', approverId, rejectReason || '');

    return { success: true };
  },

  /**
   * 取消換班申請
   */
  cancel: function(swapId) {
    const swapResult = this.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    if (swap.status !== '待審核') {
      return { success: false, error: '此申請已處理' };
    }

    // 恢復排班狀態
    AssignmentService.update(swap.assignmentId, { status: '待確認' });

    // 更新換班申請狀態
    this._updateSwapStatus(swapId, '已取消', '', '申請人取消');

    return { success: true };
  },

  /**
   * 更新換班申請狀態
   */
  _updateSwapStatus: function(swapId, status, approverId, notes) {
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === swapId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex === -1) return;

    const timestamp = getTimestamp();

    sheet.getRange(rowIndex + 1, 6).setValue(status);
    sheet.getRange(rowIndex + 1, 7).setValue(approverId);
    sheet.getRange(rowIndex + 1, 8).setValue(timestamp);
    sheet.getRange(rowIndex + 1, 9).setValue(notes);
  },

  /**
   * 取得換班市集（所有待審核的換班，供其他志工認領）
   */
  getMarketplace: function() {
    const pendingResult = this.getPending();
    if (!pendingResult.success) {
      return pendingResult;
    }

    const marketplace = [];

    for (const swap of pendingResult.data) {
      // 只顯示尚未有替換人的申請
      if (!swap.targetUserId) {
        const assignmentResult = AssignmentService.getById(swap.assignmentId);
        if (!assignmentResult.success) continue;

        const assignment = assignmentResult.data;

        const eventResult = EventService.getById(assignment.eventId);
        if (!eventResult.success) continue;

        const event = eventResult.data;

        const userResult = UserService.getById(swap.applicantId);
        const applicant = userResult.success ? userResult.data : null;

        marketplace.push({
          swapId: swap.swapId,
          assignmentId: swap.assignmentId,
          event: event,
          role: assignment.role,
          applicant: applicant,
          reason: swap.reason,
          requestedAt: swap.requestedAt
        });
      }
    }

    return { success: true, data: marketplace };
  },

  /**
   * 認領換班
   */
  claim: function(swapId, claimerId) {
    const swapResult = this.getById(swapId);
    if (!swapResult.success) {
      return { success: false, error: swapResult.error };
    }

    const swap = swapResult.data;

    if (swap.status !== '待審核') {
      return { success: false, error: '此申請已處理' };
    }

    if (swap.targetUserId) {
      return { success: false, error: '此申請已有替換人' };
    }

    // 檢查認領人資格
    const candidatesResult = this.getCandidates(swap.assignmentId);
    if (!candidatesResult.success) {
      return { success: false, error: candidatesResult.error };
    }

    const candidate = candidatesResult.data.candidates.find(c => c.userId === claimerId);
    if (!candidate) {
      return { success: false, error: '您不在候選人名單中' };
    }

    if (!candidate.eligible) {
      return {
        success: false,
        error: '您不符合資格',
        issues: candidate.issues
      };
    }

    // 更新替換人
    const sheet = getSheet(CONFIG.SHEETS.SWAP_REQUESTS);
    const data = sheet.getDataRange().getValues();

    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === swapId) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex !== -1) {
      sheet.getRange(rowIndex + 1, 4).setValue(claimerId);
    }

    return { success: true };
  },

  /**
   * 將資料列轉換為物件
   */
  _rowToObject: function(headers, row) {
    const obj = {};

    const fieldMap = {
      'SwapID': 'swapId',
      'AssignmentID': 'assignmentId',
      '申請人ID': 'applicantId',
      '替換人ID': 'targetUserId',
      '申請原因': 'reason',
      '狀態': 'status',
      '審核人ID': 'approverId',
      '審核時間': 'approvedAt',
      '審核備註': 'approvalNotes',
      '申請時間': 'requestedAt'
    };

    headers.forEach((header, index) => {
      let value = row[index];

      // 格式化時間
      if ((header === '審核時間' || header === '申請時間') && value instanceof Date) {
        value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      }

      obj[fieldMap[header] || header] = value;
    });

    return obj;
  }
};
